import { grantConfirmation, listTools, runTool, type Tool, type ToolResult, type ToolRisk } from './tools';
import { MAX_TOOLS, scoreTool } from './rank';
import { callKey, describeCall, parseStep, stepSchema } from './step';
import { addResult, asData, cleanTaint, isUntrusted, type Taint } from './taint';
import { decide } from './policy';
import { splitGoal, stripGoalPrefix, type PlannedStep } from './planner';
import { AGENT_SYSTEM, planSchema, stepUser } from './prompt';
import { cut, fold } from './texto';
import { candidatos, encaminhar, pronta, type Rota } from './intencao';
import { extractiveSummary } from '../aiText';
import type { FbKind } from './feedback';

/*
 * Motor do agente FDAIE: recebe um objectivo, planeia e executa.
 * 1. Caminho rápido, sem modelo: o pedido é dividido em partes e cada parte passa pelo encaminhador de
 *    intenções (intencao.ts). Se todas têm rota segura, os passos correm já. Falta um valor? Pergunta à pessoa.
 * 2. Com modelo: as ferramentas oferecidas são escolhidas uma vez por execução (o início do pedido fica igual
 *    entre chamadas e o llama.rn reaproveita a leitura já feita). Pedidos em várias partes pedem primeiro um
 *    plano completo numa só chamada; se o plano falhar, segue o ciclo de pensar e agir, um passo de cada vez.
 *    Um pedido de uma só parte termina com o resultado da ferramenta, sem chamada extra para escrever o fim.
 * Em todos, cada chamada passa pelas regras de segurança (policy.ts) e fica no registo da execução.
 * Leituras seguidas correm em paralelo. Limites: 6 passos, tempo máximo por passo, botão Parar, pára ao
 * repetir ou ao falhar duas vezes seguidas.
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
  /** O modelo está a pensar (texto parcial do porquê, quando há), para a interface mostrar logo actividade. */
  thinking?: string | null;
  /** Falta um valor à pessoa: a resposta seguinte completa este passo (completar() em intencao.ts). */
  pending?: { tool: string; args: Record<string, unknown>; falta: string[]; pergunta: string } | null;
  /** Chamadas ao modelo nesta execução (medição de desempenho). */
  modelCalls?: number;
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

/** Modelo: mensagens, esquema e limite de texto; devolve o JSON (ou texto com JSON). onText recebe o texto parcial. */
export type StepModel = (messages: { role: 'system' | 'user' | 'assistant'; content: string }[], schema: object, maxTokens: number, onText?: (partial: string) => void) => Promise<unknown>;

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
  /** Os passos vêm de um widget partilhado por outra pessoa: apagar e enviar pedem confirmação (policy.ts). */
  imported?: boolean;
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

  /** Contexto das regras para esta execução; o mesmo vai para runTool(), que volta a decidir. */
  private policyCtx(tool: Tool) {
    const o = this.o;
    return { origin: o.origin ?? 'agent', canAct: o.canAct ?? true, safe: !!o.isSafe?.(tool.app), taint: this.taint, goal: this.goal, imported: !!o.imported } as const;
  }

  /** A chamada corre já, sem confirmação nem sugestão (leitura permitida)? Serve para correr leituras em paralelo. */
  runsFreely(tool: Tool, args: Record<string, unknown>): boolean {
    return tool.risk === 'read' && decide(tool, args, this.policyCtx(tool)).action === 'run';
  }

  /** Corre várias leituras ao mesmo tempo; os passos aparecem pela ordem pedida. */
  async callReads(list: { tool: Tool; args: Record<string, unknown>; thought: string }[]): Promise<ToolResult[]> {
    const sts = list.map((x) => this.push({ thought: x.thought, tool: x.tool.name, label: describeCall(x.tool, x.args), args: x.args, risk: x.tool.risk, status: 'run' }));
    return Promise.all(list.map((x, i) => this.exec(x.tool, x.args, sts[i], false)));
  }

  /** Corre uma chamada com as regras de segurança. Devolve o resultado, ou null se não correu. */
  async call(tool: Tool, args: Record<string, unknown>, thought: string): Promise<ToolResult | null> {
    const o = this.o;
    const label = describeCall(tool, args);
    const d = decide(tool, args, this.policyCtx(tool));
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
      // A pessoa disse que sim neste cartão: o bilhete vale uma vez, para esta ferramenta e estes argumentos.
      const p = this.policyCtx(tool);
      const out = await withTimeout(runTool(tool.name, args, {
        origin: p.origin, request: this.goal, canAct: p.canAct, safe: p.safe, taint: p.taint, imported: p.imported,
        ...(confirmed ? { confirmation: grantConfirmation(tool.name, args) } : {}),
      }), this.o.toolTimeoutMs ?? TOOL_TIMEOUT_MS);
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

/** Corre passos já decididos (caminho rápido, plano do modelo ou sugestão tocada pela pessoa). */
export async function runSteps(goal: string, steps: Pick<PlannedStep, 'tool' | 'args'>[], hooks: AgentHooks, o: AgentOptions = {}, unmatched: string[] = [], mode: RunTrace['mode'] = 'regras'): Promise<RunTrace> {
  const now = o.now ?? Date.now;
  const run = new Run(goal, mode, hooks, o, now());
  run.update();
  await execSteps(run, steps, o);
  if (!run.trace.final && unmatched.length && !run.trace.stopped) {
    const ok = run.trace.steps.filter((x) => x.status === 'ok').map((x) => x.result).filter(Boolean).join(' ');
    run.trace.final = `${ok ? `${ok} ` : ''}Não percebi: ${unmatched.join('; ')}.`.trim();
  }
  return run.finish(now());
}

/** Executa uma lista de passos numa execução: leituras seguidas em paralelo, o resto pela ordem. */
async function execSteps(run: Run, steps: Pick<PlannedStep, 'tool' | 'args'>[], o: AgentOptions): Promise<boolean> {
  let fails = 0;
  const list = steps.slice(0, o.maxSteps ?? MAX_STEPS);
  for (let i = 0; i < list.length;) {
    if (run.stopped() || run.done) return false;
    // Leituras seguidas (sem passo final pelo meio) correm ao mesmo tempo.
    const group: Pick<PlannedStep, 'tool' | 'args'>[] = [];
    while (i + group.length < list.length && run.runsFreely(list[i + group.length].tool, list[i + group.length].args) && !list[i + group.length].tool.final) group.push(list[i + group.length]);
    if (group.length >= 2) {
      const rs = await run.callReads(group.map((g) => ({ ...g, thought: '' })));
      i += group.length;
      const bad = rs.filter((r) => !r.ok).length;
      if (bad === rs.length) { fails += bad; if (fails >= 2) { run.trace.final = 'Parei: dois passos seguidos falharam.'; return false; } } else fails = 0;
      continue;
    }
    const s = list[i++];
    const r = await run.call(s.tool, s.args, '');
    if (run.done) return false;
    if (r && !r.ok) { fails++; if (fails >= 2) { run.trace.final = 'Parei: dois passos seguidos falharam.'; return false; } } else fails = 0;
    if (r?.ok && s.tool.final) return true;
  }
  return !run.trace.steps.some((x) => x.status === 'fail');
}

/** Pede resumo ou explicação (o resultado longo de uma ferramenta não chega tal como está). */
const PEDE_RESUMO = /^(?:resume|resumir|resumo|explica|explicar|compara|comparar|analisa|analisar|traduz|traduzir)\b/;

/** Resposta final de um pedido de uma só parte, a partir do resultado da ferramenta (sem chamada ao modelo). */
export function finalFromResult(goal: string, r: ToolResult): string {
  const text = r.text.trim();
  if (PEDE_RESUMO.test(fold(goal.trim())) && text.length > 500) return extractiveSummary(text, 3).join(' ') || cut(text, 500);
  return text;
}

export type FastPlan = { steps: { tool: Tool; args: Record<string, unknown>; part: string; origem: Rota['origem'] }[]; unmatched: string[]; pending: Rota | null };

/**
 * Partes de uma lista sem verbos ("agenda de hoje, tarefas e as notícias"): divide em vírgulas e "e" só quando
 * cada pedaço tem rota segura sozinho. Um cabeçalho com dois pontos ("prepara a manhã: ...") sai.
 */
export function refinePart(part: string, tools: Tool[], weights?: Record<string, number>): string[] {
  const body = part.includes(':') ? part.slice(part.indexOf(':') + 1).trim() || part : part;
  const pieces = body.split(/\s*[,;]\s*|\s+e\s+(?=(?:as|os|a|o|ver|ler|diz|mostra)?\s*\S)/i).map((x) => x.trim()).filter(Boolean);
  if (pieces.length >= 2 && pieces.every((x) => pronta(encaminhar(x, tools, { weights })))) return pieces;
  return body !== part && pronta(encaminhar(body, tools, { weights })) ? [body] : [part];
}

/** Caminho rápido: cada parte do pedido passa pelo encaminhador de intenções. */
export function planFast(goal: string, tools: Tool[], o: Pick<AgentOptions, 'split' | 'weights' | 'maxSteps'> = {}): FastPlan {
  const parts = (o.split ?? splitGoal)(goal).flatMap((p) => refinePart(p, tools, o.weights)).slice(0, o.maxSteps ?? MAX_STEPS);
  const steps: FastPlan['steps'] = [];
  const unmatched: string[] = [];
  let pending: Rota | null = null;
  for (const part of parts) {
    const r = encaminhar(part, tools, { weights: o.weights });
    if (r && pronta(r)) steps.push({ tool: r.tool, args: r.args, part, origem: r.origem });
    else if (r?.falta && !pending) { pending = r; unmatched.push(part); }
    else unmatched.push(part);
  }
  // Passos que abrem outra app ou ecrã (final) terminam a execução: ficam para o fim, para os outros correrem.
  steps.sort((a, b) => Number(!!a.tool.final) - Number(!!b.tool.final));
  return { steps, unmatched, pending };
}

/**
 * Corre um objectivo: caminho rápido quando cada parte tem rota segura (ou quando não há modelo); pergunta
 * quando falta um valor; caso contrário, o modelo com plano numa só chamada e, se preciso, passo a passo.
 */
export async function runAgent(goalIn: string, hooks: AgentHooks, o: AgentOptions = {}): Promise<RunTrace> {
  const now = o.now ?? Date.now;
  const goal = stripGoalPrefix(goalIn) || goalIn.trim();
  const tools = availableTools(o.tools ?? listTools(), o);
  const fast = planFast(goal, tools, o);
  if (fast.steps.length && !fast.unmatched.length) return runSteps(goal, fast.steps, hooks, o);
  if (fast.pending && fast.unmatched.length === 1) {
    // Falta um valor numa parte: corre as outras e pergunta pelo que falta.
    const run = new Run(goal, 'regras', hooks, o, now());
    run.update();
    if (fast.steps.length) await execSteps(run, fast.steps, o);
    if (!run.trace.stopped && !run.trace.final) {
      const p = fast.pending;
      run.trace.pending = { tool: p.tool.name, args: p.args, falta: p.falta ?? [], pergunta: p.pergunta ?? 'Pode dizer mais?' };
      const ok = run.trace.steps.filter((x) => x.status === 'ok').map((x) => x.result).filter(Boolean).join(' ');
      run.trace.final = `${ok ? `${ok} ` : ''}${run.trace.pending.pergunta}`;
    }
    return run.finish(now());
  }
  if (fast.steps.length && !o.model) return runSteps(goal, fast.steps, hooks, o, fast.unmatched);
  if (!o.model) {
    const run = new Run(goal, 'regras', hooks, o, now());
    run.trace.noTools = true;
    run.trace.final = 'Sem modelo no telefone, só percebo pedidos simples, como "volume 30 e depois bateria". Escolha um modelo em Modelos para objectivos mais livres.';
    return run.finish(now());
  }

  const run = new Run(goal, 'modelo', hooks, o, now());
  run.trace.modelCalls = 0;
  run.update();
  const max = o.maxSteps ?? MAX_STEPS;
  // Ferramentas escolhidas uma vez: o início do pedido fica igual entre chamadas (cache do modelo).
  const parts = (o.split ?? splitGoal)(goal);
  const pool = new Map<string, Tool>();
  for (const part of parts.length > 1 ? parts : []) for (const t of candidatos(part, tools, 3, { weights: o.weights })) pool.set(t.name, t);
  for (const t of candidatos(goal, tools, MAX_TOOLS, { weights: o.weights })) if (pool.size < MAX_TOOLS) pool.set(t.name, t);
  // Ordem pela pontuação no pedido inteiro com o peso aprendido (o que a pessoa costuma aceitar vem primeiro).
  const sc = (t: Tool) => scoreTool(t, goal) * (o.weights?.[t.name] ?? 1);
  const list = [...pool.values()].slice(0, MAX_TOOLS).sort((a, b) => sc(b) - sc(a));
  if (!list.length) {
    run.trace.noTools = true;
    run.trace.final = 'Não tenho ferramentas para este pedido.';
    return run.finish(now());
  }
  const ask = async (schema: object, maxTokens: number, plano = false): Promise<unknown | typeof TIMEOUT | Error> => {
    const messages = [{ role: 'system' as const, content: AGENT_SYSTEM }, { role: 'user' as const, content: stepUser(goal, list, run.history, o.context, plano) }];
    run.trace.thinking = '';
    run.update();
    run.trace.modelCalls = (run.trace.modelCalls ?? 0) + 1;
    try {
      const onText = (partial: string) => { const m = partial.match(/"thought"\s*:\s*"([^"]*)/); if (m && m[1] !== run.trace.thinking) { run.trace.thinking = m[1]; run.update(); } };
      return await withTimeout(o.model!(messages, schema, maxTokens, onText), o.stepTimeoutMs ?? STEP_TIMEOUT_MS);
    } catch (e) {
      return e instanceof Error ? e : new Error('O modelo falhou.');
    } finally {
      run.trace.thinking = null;
    }
  };
  const failModel = (out: typeof TIMEOUT | Error) => {
    if (out === TIMEOUT) { o.cancelModel?.(); run.push({ thought: '', tool: null, label: 'Pensar no próximo passo', status: 'fail', result: 'O modelo demorou demasiado.' }); run.trace.final = 'Parei: o modelo demorou demasiado a decidir.'; return; }
    run.push({ thought: '', tool: null, label: 'Pensar no próximo passo', status: 'fail', result: cut(out.message, 200) });
    run.trace.final = 'O modelo do telefone não respondeu. Tente de novo ou feche outras apps.';
  };

  // Plano completo numa só chamada, quando o pedido tem várias partes. Se o modelo responder com um só passo
  // em vez do plano, esse passo é o primeiro do ciclo (nada se perde).
  let pre: unknown = undefined;
  if (parts.length > 1) {
    const out = await ask(planSchema(list, Math.min(max, 4)), 60 + 60 * Math.min(parts.length, 4), true);
    if (out === TIMEOUT || out instanceof Error) { failModel(out); return run.finish(now()); }
    if (run.stopped()) return run.finish(now());
    const planned = parsePlan(out, list).slice(0, max);
    if (!planned.length) pre = out;
    if (planned.length) {
      const allOk = await execSteps(run, planned, o);
      if (run.done || run.trace.stopped || run.trace.final) return run.finish(now());
      if (allOk) return run.finish(now());
    }
  }

  let invalid = 0, fails = 0, lastKey = '';
  for (let i = run.trace.steps.length; i < max; i++) {
    if (run.stopped() || run.done) break;
    const out = pre !== undefined ? pre : await ask(stepSchema(list), 160);
    pre = undefined;
    if (out === TIMEOUT || out instanceof Error) { failModel(out as typeof TIMEOUT | Error); break; }
    if (run.stopped()) break;
    const step = parseStep(out, list);
    if (step.kind === 'invalid') {
      invalid++;
      run.history.push(`passo inválido: ${step.error}`);
      if (invalid >= 2) { run.push({ thought: '', tool: null, label: 'Pensar no próximo passo', status: 'fail', result: step.error }); run.trace.final = 'Não consegui decidir os passos. Tente pedir de outra forma.'; break; }
      i--;
      continue;
    }
    if (step.kind === 'final') { run.trace.final = step.text; break; }
    const key = callKey(step.tool.name, step.args);
    if (key === lastKey) { run.push({ thought: step.thought, tool: step.tool.name, label: describeCall(step.tool, step.args), status: 'skip', result: 'Passo repetido.' }); run.trace.final = 'Parei: estava a repetir o mesmo passo.'; break; }
    lastKey = key;
    const r = await run.call(step.tool, step.args, step.thought);
    if (run.done) break;
    if (r && !r.ok) { fails++; if (fails >= 2) { run.trace.final = 'Parei: dois passos seguidos falharam.'; break; } } else if (r) fails = 0;
    if (r?.ok && step.tool.final) { run.trace.final = r.text; break; }
    // Pedido de uma só parte: o resultado da ferramenta é a resposta (sem chamada extra ao modelo).
    if (r?.ok && parts.length <= 1) { run.trace.final = finalFromResult(goal, r); break; }
  }
  if (!run.trace.final && !run.trace.stopped && run.trace.steps.length >= max) {
    const ok = run.trace.steps.filter((s) => s.status === 'ok').map((s) => s.result).filter(Boolean).join(' ');
    run.trace.final = `${ok ? `${ok} ` : ''}Cheguei ao limite de ${max} passos.`.trim();
  }
  return run.finish(now());
}

/** Lê o plano do modelo: só ferramentas oferecidas, com argumentos válidos; passos inválidos saem. */
export function parsePlan(raw: unknown, tools: Tool[]): { tool: Tool; args: Record<string, unknown> }[] {
  let o: unknown = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { const a = raw.indexOf('{'), b = raw.lastIndexOf('}'); try { o = a >= 0 && b > a ? JSON.parse(raw.slice(a, b + 1)) : null; } catch { o = null; } } }
  const passos = (o as { passos?: unknown })?.passos;
  if (!Array.isArray(passos)) return [];
  const out: { tool: Tool; args: Record<string, unknown> }[] = [];
  for (const p of passos) {
    const st = parseStep({ thought: '', tool: (p as RawLike)?.tool, args: (p as RawLike)?.args }, tools);
    if (st.kind === 'tool') out.push({ tool: st.tool, args: st.args });
  }
  return out;
}
type RawLike = { tool?: unknown; args?: unknown };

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
