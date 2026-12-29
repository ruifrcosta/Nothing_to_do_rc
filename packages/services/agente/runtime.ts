import { listTools, runTool, type Tool, type ToolResult, type ToolRisk } from './tools';
import { rankTools, MAX_TOOLS } from './rank';
import { callKey, describeCall, parseStep, stepSchema } from './step';
import { addResult, asData, cleanTaint, isUntrusted, type Taint } from './taint';
import { decide } from './policy';
import { planGoal, stripGoalPrefix, type PlannedStep } from './planner';
import { AGENT_SYSTEM, stepUser } from './prompt';
import { cut } from './texto';
import type { FbKind } from './feedback';

/*
 * Motor do agente FDAIE: recebe um objectivo, planeia e executa passo a passo (ao estilo ReAct).
 * Com modelo: em cada passo o modelo vê o objectivo, até 8 ferramentas escolhidas pelas palavras do pedido e os
 * passos feitos, e devolve um JSON com esquema fixo. Sem modelo (ou quando o pedido é claro): o planeador por
 * regras. Em ambos, cada chamada passa pelas regras de segurança (policy.ts) e fica no registo da execução.
 * Limites: 6 passos, tempo máximo por passo, botão Parar, pára ao repetir ou ao falhar duas vezes seguidas.
 */

export const MAX_STEPS = 6;
export const STEP_TIMEOUT_MS = 45_000;
export const TOOL_TIMEOUT_MS = 20_000;

export type RunStatus = 'run' | 'ok' | 'fail' | 'wait' | 'stop' | 'skip' | 'suggest' | 'undone';
export type RunStep = {
  n: number;
  /** Porquê (do modelo), vazio no planeador por regras. */
  thought: string;
  tool: string | null;
  /** O que o passo faz, em português (o mesmo texto do cartão de confirmação). */
  label: string;
  status: RunStatus;
  result?: string;
  args?: Record<string, unknown>;
  risk?: ToolRisk;
  /** O passo pode desfazer-se (a função fica na interface, não no registo). */
  undo?: boolean;
  /** Ecrã que a ferramenta sugere abrir (data.open), para o botão Abrir no chat. */
  open?: { module: string; screen?: string; params?: Record<string, unknown> };
  warn?: string | null;
};
export type Suggestion = { tool: string; args: Record<string, unknown>; label: string; reason: string };
export type RunTrace = {
  id: string;
  goal: string;
  mode: 'modelo' | 'regras';
  startedAt: number;
  endedAt?: number;
  steps: RunStep[];
  final?: string;
  suggestions: Suggestion[];
  tainted: boolean;
  sources: string[];
  stopped?: boolean;
  /** Nenhuma ferramenta serve o pedido: quem chamou pode responder por conversa. */
  noTools?: boolean;
};

export type ConfirmRequest = { tool: Tool; args: Record<string, unknown>; text: string; warn: string | null; step: RunStep };
export type AgentHooks = {
  onUpdate?: (t: RunTrace) => void;
  /** Cartão de confirmação no chat; devolve true só se a pessoa confirmar nesse momento. */
  confirm: (c: ConfirmRequest) => Promise<boolean>;
  shouldStop: () => boolean;
  /** Recebe a função de desfazer de um passo, para o botão Desfazer. */
  onUndo?: (step: number, undo: () => Promise<void>, runId: string) => void;
};

/** Modelo: mensagens, esquema e limite de texto; devolve o JSON (ou texto com JSON). */
export type StepModel = (messages: { role: 'system' | 'user' | 'assistant'; content: string }[], schema: object, maxTokens: number) => Promise<unknown>;

export type AgentOptions = {
  origin?: 'agent' | 'proactive';
  tools?: Tool[];
  model?: StepModel | null;
  /** Interrompe o modelo quando um passo passa do tempo ou a pessoa pára. */
  cancelModel?: () => void;
  canAct?: boolean;
  isSafe?: (app: string) => boolean;
  weights?: Record<string, number>;
  /** Linha de contexto curta (hora, bateria, factos da pessoa). */
  context?: string;
  split?: (s: string) => string[];
  maxSteps?: number;
  stepTimeoutMs?: number;
  toolTimeoutMs?: number;
  /** Níveis de risco permitidos (proactivos: leitura e escrita). */
  allowRisk?: ToolRisk[];
  feedback?: (tool: string, kind: FbKind) => void;
  now?: () => number;
};

const TIMEOUT = Symbol('timeout');
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => resolve(TIMEOUT), ms);
    p.then((v) => { clearTimeout(id); resolve(v); }, (e) => { clearTimeout(id); reject(e); });
  });
}

let seq = 0;
const newId = (now: number) => `r${now.toString(36)}${(seq++).toString(36)}`;

/** Ferramentas que o agente pode usar nesta execução (origem, riscos permitidos, modo seguro). */
export function availableTools(tools: Tool[], o: Pick<AgentOptions, 'origin' | 'allowRisk' | 'isSafe'>): Tool[] {
  return tools.filter((t) => !(o.origin === 'proactive' && t.internal) && (!o.allowRisk || o.allowRisk.includes(t.risk)) && !(o.isSafe?.(t.app)));
}

/** Estado de uma execução e o passo comum às duas formas de planear. */
class Run {
  trace: RunTrace;
  taint: Taint = cleanTaint();
  history: string[] = [];
  done = false;
  constructor(public goal: string, mode: RunTrace['mode'], public hooks: AgentHooks, public o: AgentOptions, now: number) {
    this.trace = { id: newId(now), goal, mode, startedAt: now, steps: [], suggestions: [], tainted: false, sources: [] };
  }
  update() { this.trace.tainted = this.taint.tainted; this.trace.sources = [...this.taint.sources]; this.hooks.onUpdate?.({ ...this.trace, steps: this.trace.steps.map((s) => ({ ...s })) }); }
  push(s: Omit<RunStep, 'n'>): RunStep { const st = { n: this.trace.steps.length + 1, ...s }; this.trace.steps.push(st); this.update(); return st; }
  set(st: RunStep, p: Partial<RunStep>) { Object.assign(st, p); this.update(); }
  stopped() {
    if (this.hooks.shouldStop()) { this.trace.stopped = true; this.done = true; return true; }
    return false;
  }

  /** Corre uma chamada com as regras de segurança. Devolve o resultado, ou null se não correu. */
  async call(tool: Tool, args: Record<string, unknown>, thought: string): Promise<ToolResult | null> {
    const o = this.o;
    const label = describeCall(tool, args);
    const d = decide(tool, args, { origin: o.origin ?? 'agent', canAct: o.canAct ?? true, safe: !!o.isSafe?.(tool.app), taint: this.taint, goal: this.goal });
    const base = { thought, tool: tool.name, label, args, risk: tool.risk };
    if (d.action === 'deny') {
      this.push({ ...base, status: 'skip', result: d.reason });
      this.history.push(`${tool.name}: não permitido (${d.reason})`);
      return null;
    }
    if (d.action === 'suggest') {
      this.push({ ...base, status: 'suggest', result: d.reason });
      this.trace.suggestions.push({ tool: tool.name, args, label, reason: d.reason });
      this.history.push(`${tool.name}: ficou como sugestão para a pessoa`);
      return null;
    }
    let confirmed = false;
    if (d.action === 'confirm') {
      const st = this.push({ ...base, status: 'wait', warn: d.warn });
      let yes = false;
      try { yes = await this.hooks.confirm({ tool, args, text: label, warn: d.warn, step: { ...st } }); } catch { yes = false; }
      if (this.hooks.shouldStop()) { this.set(st, { status: 'stop', result: 'Parado por si.' }); this.trace.stopped = true; this.done = true; return null; }
      if (!yes) {
        this.set(st, { status: 'stop', result: 'Não confirmado. Parei.' });
        o.feedback?.(tool.name, 'recusado');
        this.trace.final = `Não fiz: ${label}. Parei aqui.`;
        this.done = true;
        return null;
      }
      o.feedback?.(tool.name, 'aceite');
      confirmed = true;
      this.set(st, { status: 'run' });
      return this.exec(tool, args, st, confirmed);
    }
    const st = this.push({ ...base, status: 'run' });
    return this.exec(tool, args, st, confirmed);
  }

  private async exec(tool: Tool, args: Record<string, unknown>, st: RunStep, confirmed: boolean): Promise<ToolResult> {
    let r: ToolResult;
    try {
      const out = await withTimeout(runTool(tool.name, args, { origin: this.o.origin ?? 'agent', confirmed, request: this.goal }), this.o.toolTimeoutMs ?? TOOL_TIMEOUT_MS);
      r = out === TIMEOUT ? { ok: false, text: 'A ferramenta demorou demasiado.' } : out;
    } catch (e) {
      r = { ok: false, text: e instanceof Error ? e.message : 'A ferramenta falhou.' };
    }
    const untrusted = isUntrusted(tool);
    this.taint = addResult(this.taint, tool, r);
    if (r.ok && r.undo) this.hooks.onUndo?.(st.n, r.undo, this.trace.id);
    if (r.ok && tool.risk !== 'read') this.o.feedback?.(tool.name, 'feito');
    this.set(st, { status: r.ok ? 'ok' : 'fail', result: cut(r.text, 300), undo: !!(r.ok && r.undo), open: r.ok ? openOf(r.data) : undefined });
    let shown = r.text;
    if (r.data !== undefined) { try { shown += ` ${JSON.stringify(r.data).slice(0, 300)}`; } catch {} }
    this.history.push(`${st.n}. ${tool.name} ${JSON.stringify(args)} -> ${r.ok ? 'ok' : 'falhou'}: ${untrusted ? asData(shown, 400) : cut(shown, 300)}`);
    return r;
  }

  finish(now: number): RunTrace {
    this.trace.endedAt = now;
    if (this.trace.stopped && !this.trace.final) this.trace.final = 'Parei, como pediu.';
    if (!this.trace.final) {
      const ok = this.trace.steps.filter((s) => s.status === 'ok');
      this.trace.final = ok.length ? ok.map((s) => s.result).filter(Boolean).join(' ') : 'Não consegui cumprir o objectivo.';
    }
    this.update();
    return this.trace;
  }
}

/** Corre passos já decididos (planeador por regras ou sugestão tocada pela pessoa). */
export async function runSteps(goal: string, steps: Pick<PlannedStep, 'tool' | 'args'>[], hooks: AgentHooks, o: AgentOptions = {}, unmatched: string[] = []): Promise<RunTrace> {
  const now = o.now ?? Date.now;
  const run = new Run(goal, 'regras', hooks, o, now());
  run.update();
  let fails = 0;
  for (const s of steps.slice(0, o.maxSteps ?? MAX_STEPS)) {
    if (run.stopped() || run.done) break;
    const r = await run.call(s.tool, s.args, '');
    if (run.done) break;
    if (r && !r.ok) { fails++; if (fails >= 2) { run.trace.final = 'Parei: dois passos seguidos falharam.'; break; } } else fails = 0;
    if (r?.ok && s.tool.final) break;
  }
  if (!run.trace.final && unmatched.length && !run.trace.stopped) {
    const ok = run.trace.steps.filter((x) => x.status === 'ok').map((x) => x.result).filter(Boolean).join(' ');
    run.trace.final = `${ok ? `${ok} ` : ''}Não percebi: ${unmatched.join('; ')}.`.trim();
  }
  return run.finish(now());
}

/**
 * Corre um objectivo. Usa o planeador por regras quando ele percebe todo o pedido ou quando não há modelo;
 * caso contrário, o ciclo com o modelo.
 */
export async function runAgent(goalIn: string, hooks: AgentHooks, o: AgentOptions = {}): Promise<RunTrace> {
  const now = o.now ?? Date.now;
  const goal = stripGoalPrefix(goalIn) || goalIn.trim();
  const tools = availableTools(o.tools ?? listTools(), o);
  const plan = planGoal(goal, tools, { split: o.split, weights: o.weights, max: o.maxSteps ?? MAX_STEPS });
  if (plan.steps.length && (!plan.unmatched.length || !o.model)) return runSteps(goal, plan.steps, hooks, o, plan.unmatched);
  if (!o.model) {
    const run = new Run(goal, 'regras', hooks, o, now());
    run.trace.noTools = true;
    run.trace.final = 'Sem modelo no telefone, só percebo pedidos simples, como "volume 30 e depois bateria". Escolha um modelo em Modelos para objectivos mais livres.';
    return run.finish(now());
  }

  const run = new Run(goal, 'modelo', hooks, o, now());
  run.update();
  const max = o.maxSteps ?? MAX_STEPS;
  let invalid = 0, fails = 0, lastKey = '', lastThought = '';
  for (let i = 0; i < max; i++) {
    if (run.stopped() || run.done) break;
    const offered = rankTools(`${goal} ${lastThought}`, tools, { k: MAX_TOOLS, weights: o.weights });
    if (!offered.length) {
      if (i === 0) run.trace.noTools = true;
      run.trace.final = i === 0 ? 'Não tenho ferramentas para este pedido.' : run.trace.final;
      break;
    }
    const list = offered.map((x) => x.tool);
    const messages = [{ role: 'system' as const, content: AGENT_SYSTEM }, { role: 'user' as const, content: stepUser(goal, list, run.history, o.context) }];
    let raw: unknown;
    try {
      const out = await withTimeout(o.model(messages, stepSchema(list), 160), o.stepTimeoutMs ?? STEP_TIMEOUT_MS);
      if (out === TIMEOUT) { o.cancelModel?.(); run.push({ thought: '', tool: null, label: 'Pensar no próximo passo', status: 'fail', result: 'O modelo demorou demasiado.' }); run.trace.final = 'Parei: o modelo demorou demasiado a decidir.'; break; }
      raw = out;
    } catch (e) {
      run.push({ thought: '', tool: null, label: 'Pensar no próximo passo', status: 'fail', result: e instanceof Error ? cut(e.message, 200) : 'O modelo falhou.' });
      run.trace.final = 'O modelo do telefone não respondeu. Tente de novo ou feche outras apps.';
      break;
    }
    if (run.stopped()) break;
    const step = parseStep(raw, list);
    if (step.kind === 'invalid') {
      invalid++;
      run.history.push(`passo inválido: ${step.error}`);
      if (invalid >= 2) { run.push({ thought: '', tool: null, label: 'Pensar no próximo passo', status: 'fail', result: step.error }); run.trace.final = 'Não consegui decidir os passos. Tente pedir de outra forma.'; break; }
      continue;
    }
    if (step.kind === 'final') { run.trace.final = step.text; break; }
    const key = callKey(step.tool.name, step.args);
    if (key === lastKey) { run.push({ thought: step.thought, tool: step.tool.name, label: describeCall(step.tool, step.args), status: 'skip', result: 'Passo repetido.' }); run.trace.final = 'Parei: estava a repetir o mesmo passo.'; break; }
    lastKey = key;
    lastThought = step.thought;
    const r = await run.call(step.tool, step.args, step.thought);
    if (run.done) break;
    if (r && !r.ok) { fails++; if (fails >= 2) { run.trace.final = 'Parei: dois passos seguidos falharam.'; break; } } else if (r) fails = 0;
    if (r?.ok && step.tool.final) { run.trace.final = r.text; break; }
  }
  if (!run.trace.final && !run.trace.stopped && run.trace.steps.length >= max) {
    const ok = run.trace.steps.filter((s) => s.status === 'ok').map((s) => s.result).filter(Boolean).join(' ');
    run.trace.final = `${ok ? `${ok} ` : ''}Cheguei ao limite de ${max} passos.`.trim();
  }
  return run.finish(now());
}

/** Resumo de uma execução para guardar no registo (sem funções). */
export function traceSummary(t: RunTrace): RunTrace {
  return { ...t, steps: t.steps.map((s) => ({ ...s, args: s.args ? Object.fromEntries(Object.entries(s.args).map(([k, v]) => [k, typeof v === 'string' ? cut(v, 120) : v])) : undefined })) };
}

/** Lê data.open de um resultado (as ferramentas das apps não navegam; o chat mostra o botão Abrir). */
export function openOf(data: unknown): RunStep['open'] {
  const o = (data as { open?: unknown } | null | undefined)?.open as { module?: unknown; screen?: unknown; params?: unknown } | undefined;
  if (!o || typeof o.module !== 'string' || !o.module) return undefined;
  return { module: o.module, screen: typeof o.screen === 'string' ? o.screen : undefined, params: o.params && typeof o.params === 'object' ? (o.params as Record<string, unknown>) : undefined };
}
