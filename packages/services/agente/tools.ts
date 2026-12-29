// Registo de ferramentas do agente FDAIE: cada app regista o que o agente pode fazer nela
// (ler dados ou agir), com parâmetros descritos e o nível de risco. O agente só usa ferramentas
// deste registo; nunca inventa acções. Tudo corre no telefone.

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
};

/** Quem pede a ferramenta: o chat do FDAIE, o agente (no chat), um agente proactivo em segundo plano ou uma ligação de outra app. */
export type ToolOrigin = 'chat' | 'agent' | 'proactive' | 'link';

/** Contexto opcional de cada chamada. */
export type ToolContext = {
  origin: ToolOrigin;
  /** A pessoa confirmou este passo no chat, nesta mesma vez (cartão de confirmação). */
  confirmed?: boolean;
  /** O pedido da pessoa nesta execução, para ferramentas que só aceitam o que ela disse (por exemplo, guardar um facto). */
  request?: string;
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

/** Corre uma ferramenta sem nunca lançar erro. Ferramentas internas só correm a partir do chat ou do agente no chat. */
export async function runTool(name: string, args: Record<string, unknown>, ctx?: ToolContext): Promise<ToolResult> {
  const t = tools.get(name);
  if (!t) return { ok: false, text: `A ferramenta ${name} não existe.` };
  if (t.internal && (!ctx || (ctx.origin !== 'chat' && ctx.origin !== 'agent'))) return { ok: false, text: 'Esta acção só corre a partir do chat do FDAIE.' };
  const c = checkArgs(t, args);
  if (!c.ok) return { ok: false, text: c.error };
  try {
    const r = await t.run(c.args, ctx);
    return r && typeof r.text === 'string' ? r : { ok: false, text: 'A ferramenta não devolveu resultado.' };
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : 'A ferramenta falhou.' };
  }
}
