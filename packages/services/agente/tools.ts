// Registo de ferramentas do agente FDAIE: cada app regista o que o agente pode fazer nela
// (ler dados ou agir), com parâmetros descritos e o nível de risco. O agente só usa ferramentas
// deste registo; nunca inventa acções. Tudo corre no telefone.
import { decide, type Decision } from './policy';
import { cleanTaint, type Taint } from './taint';

/** read: só lê. write: muda dados da própria pessoa no telefone e pode desfazer-se. external: chega a outra pessoa,
 * a um site ou gasta dinheiro; pede sempre confirmação. */
export type ToolRisk = 'read' | 'write' | 'external';

export type ToolParam = {
  type: 'string' | 'number' | 'boolean';
  description: string;
  required?: boolean;
  /** Valores aceites, quando a lista é fechada. */
  enum?: string[];
};

export type ToolResult = {
  ok: boolean;
  /** Resumo curto, em português, para o agente e para a pessoa. */
  text: string;
  /** Dados estruturados opcionais para o passo seguinte do agente. */
  data?: unknown;
  /** Como desfazer, quando a acção mudou dados (risk 'write'). */
  undo?: () => Promise<void>;
  /** A chamada não correu por causa das regras: pede confirmação, fica como sugestão ou é recusada. */
  blocked?: 'confirm' | 'suggest' | 'deny';
};

/** Quem pede a ferramenta: o chat do FDAIE, o agente (no chat), um agente proactivo em segundo plano ou uma ligação de outra app. */
export type ToolOrigin = 'chat' | 'agent' | 'proactive' | 'link';

/** Contexto opcional de cada chamada. */
export type ToolContext = {
  origin: ToolOrigin;
  /**
   * A pessoa confirmou este passo (cartão de confirmação). Quem chama não o pode pôr: runTool() escreve-o a partir
   * do bilhete em confirmation e é isso que a ferramenta recebe.
   */
  confirmed?: boolean;
  /** Bilhete de grantConfirmation(), dado depois de a pessoa confirmar este passo com estes argumentos. */
  confirmation?: string;
  /** O pedido da pessoa nesta execução, para ferramentas que só aceitam o que ela disse (por exemplo, guardar um facto). */
  request?: string;
  /** Regras da execução (policy.ts). Sem elas: pode agir, fora do modo seguro, sem conteúdo de fora. */
  canAct?: boolean;
  safe?: boolean;
  taint?: Taint;
  /** O passo vem de um widget partilhado por outra pessoa. */
  imported?: boolean;
};

export type Tool = {
  /** Identificador estável, por exemplo 'saude.agua.adicionar'. */
  name: string;
  /** App que fornece a ferramenta (id do módulo). */
  app: string;
  /** O que faz, em português, para o modelo escolher bem. */
  description: string;
  params: Record<string, ToolParam>;
  risk: ToolRisk;
  run: (args: Record<string, unknown>, ctx?: ToolContext) => Promise<ToolResult>;
  /** Só a partir do chat do FDAIE (controlo do telefone); nunca por ligações nem por agentes proactivos. */
  internal?: boolean;
  /** O resultado traz texto de fora (páginas, mensagens, notificações, ecrã): para o agente é dado, nunca instrução. */
  untrusted?: boolean;
  /** Sai do chat (abre outra app ou ecrã): o agente termina depois deste passo. */
  final?: boolean;
  /** Frases de exemplo, para o agente escolher a ferramenta sem modelo e para o modelo perceber o uso. */
  examples?: string[];
  /** Leitura determinística: devolve os argumentos se a frase pede esta ferramenta, ou null. Permite usar o agente sem modelo. */
  match?: (text: string) => Record<string, unknown> | null;
  /** Frase exacta do que vai acontecer, para o cartão de confirmação (destinatário, texto, valor, site). */
  confirmText?: (args: Record<string, unknown>) => string;
  /** Apaga dados (por omissão, deduzido do nome: policy.ts, isDestructive). */
  destructive?: boolean;
};

const tools = new Map<string, Tool>();
const listeners = new Set<() => void>();

export function registerTool(t: Tool) {
  tools.set(t.name, t);
  listeners.forEach((l) => l());
}
export function listTools(): Tool[] {
  return [...tools.values()];
}
/** Retira uma ferramenta do registo (por exemplo, quando a app deixa de a oferecer). */
export function unregisterTool(name: string) {
  if (tools.delete(name)) listeners.forEach((l) => l());
}
export function getTool(name: string): Tool | undefined {
  return tools.get(name);
}
export function onToolsChange(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Valida e converte os argumentos segundo os parâmetros da ferramenta. Devolve o erro em português. */
export function checkArgs(t: Tool, args: Record<string, unknown>): { ok: true; args: Record<string, unknown> } | { ok: false; error: string } {
  const out: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(t.params)) {
    let v = args?.[k];
    if (v === undefined || v === null || v === '') {
      if (p.required) return { ok: false, error: `Falta o parâmetro ${k}.` };
      continue;
    }
    if (p.type === 'number') { v = typeof v === 'number' ? v : Number(v); if (!Number.isFinite(v as number)) return { ok: false, error: `${k} tem de ser um número.` }; }
    else if (p.type === 'boolean') { v = v === true || v === 'true'; }
    else v = String(v);
    if (p.enum && !p.enum.includes(String(v))) return { ok: false, error: `${k} tem de ser um de: ${p.enum.join(', ')}.` };
    out[k] = v;
  }
  return { ok: true, args: out };
}

// ------------------------------------------------------------------ bilhetes de confirmação

/*
 * Um bilhete prova que a pessoa confirmou um passo concreto: serve uma só vez, só para a mesma ferramenta com os
 * mesmos argumentos, e caduca em 5 minutos. Só os ecrãs que mostram a confirmação o pedem (hoje o motor do agente,
 * runtime.ts, depois do cartão); __tests__/agente-politica-runtool.test.ts confirma que mais nenhum ficheiro o faz.
 */
const CONFIRM_TTL_MS = 5 * 60_000;
const grants = new Map<string, { key: string; until: number }>();
let grantSeq = 0;

function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
function grantKey(name: string, args: Record<string, unknown>): string {
  const t = tools.get(name);
  const c = t ? checkArgs(t, args) : null;
  return `${name}|${canon(c && c.ok ? c.args : args)}`;
}

/** Bilhete para correr este passo uma vez, depois de a pessoa confirmar. */
export function grantConfirmation(name: string, args: Record<string, unknown>, now = Date.now()): string {
  for (const [k, g] of grants) if (g.until < now) grants.delete(k);
  const token = `c${(++grantSeq).toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  grants.set(token, { key: grantKey(name, args), until: now + CONFIRM_TTL_MS });
  return token;
}

function consumeConfirmation(token: string | undefined, name: string, args: Record<string, unknown>, now = Date.now()): boolean {
  if (!token) return false;
  const g = grants.get(token);
  if (!g) return false;
  grants.delete(token);
  return g.until >= now && g.key === grantKey(name, args);
}

/** A decisão das regras para esta chamada, com o contexto que quem chama deu. */
export function policyFor(t: Tool, args: Record<string, unknown>, ctx?: ToolContext): Decision {
  return decide(t, args, {
    origin: ctx?.origin === 'proactive' ? 'proactive' : 'agent',
    canAct: ctx?.canAct ?? true,
    safe: !!ctx?.safe,
    taint: ctx?.taint ?? cleanTaint(),
    goal: ctx?.request ?? '',
    imported: !!ctx?.imported,
  });
}

/**
 * Corre uma ferramenta sem nunca lançar erro. É o único ponto de entrada das acções e aplica as regras (policy.ts)
 * a todas as chamadas: ferramentas internas só a partir do chat; o que as regras recusam ou deixam como sugestão
 * não corre; o que pede confirmação (tudo o que é externo, mudanças com dados de fora, apagar ou enviar a partir
 * de um widget partilhado) só corre com um bilhete de grantConfirmation() para esta ferramenta e estes argumentos.
 */
export async function runTool(name: string, args: Record<string, unknown>, ctx?: ToolContext): Promise<ToolResult> {
  const t = tools.get(name);
  if (!t) return { ok: false, text: `A ferramenta ${name} não existe.` };
  if (t.internal && (!ctx || (ctx.origin !== 'chat' && ctx.origin !== 'agent'))) return { ok: false, text: 'Esta acção só corre a partir do chat do FDAIE.', blocked: 'deny' };
  const c = checkArgs(t, args);
  if (!c.ok) return { ok: false, text: c.error };
  const confirmed = consumeConfirmation(ctx?.confirmation, name, c.args);
  const d = policyFor(t, c.args, ctx);
  if (d.action === 'deny') return { ok: false, text: d.reason, blocked: 'deny' };
  if (d.action === 'suggest') return { ok: false, text: d.reason, blocked: 'suggest' };
  if (d.action === 'confirm' && !confirmed) return { ok: false, text: 'Este passo precisa da sua confirmação antes de correr.', blocked: 'confirm' };
  const runCtx: ToolContext = { ...(ctx ?? { origin: 'agent' }), confirmed };
  delete runCtx.confirmation;
  try {
    const r = await t.run(c.args, runCtx);
    return r && typeof r.text === 'string' ? r : { ok: false, text: 'A ferramenta não devolveu resultado.' };
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : 'A ferramenta falhou.' };
  }
}
