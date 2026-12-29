import { checkArgs, type Tool } from './tools';
import { cut } from './texto';

/*
 * Cada passo do agente é um JSON com esquema fixo: {thought, tool, args} para usar uma ferramenta, ou
 * tool "final" com o texto da resposta em final. O esquema só aceita as ferramentas oferecidas nesse passo,
 * para o modelo pequeno não inventar nomes.
 */

export const FINAL = 'final';

export type RawStep = { thought?: unknown; tool?: unknown; args?: unknown; final?: unknown };
export type Step =
  | { kind: 'tool'; thought: string; tool: Tool; args: Record<string, unknown> }
  | { kind: 'final'; thought: string; text: string }
  | { kind: 'invalid'; error: string };

/** Esquema dos argumentos: a união dos parâmetros das ferramentas oferecidas. */
export function argsSchema(tools: Tool[]) {
  const args: Record<string, object> = {};
  for (const t of tools) {
    for (const [k, p] of Object.entries(t.params)) {
      if (args[k]) continue;
      args[k] = p.type === 'number' ? { type: 'number' } : p.type === 'boolean' ? { type: 'boolean' } : { type: 'string', maxLength: 300 };
    }
  }
  return { type: 'object', additionalProperties: false, properties: args };
}

/** Esquema JSON de um passo, com os nomes e os parâmetros das ferramentas oferecidas. */
export function stepSchema(tools: Tool[]) {
  const args = argsSchema(tools).properties;
  return {
    type: 'object', additionalProperties: false, required: ['thought', 'tool'],
    properties: {
      thought: { type: 'string', maxLength: 120 },
      tool: { type: 'string', enum: [...tools.map((t) => t.name), FINAL] },
      args: { type: 'object', additionalProperties: false, properties: args },
      final: { type: 'string', maxLength: 400 },
    },
  };
}

function toObject(raw: unknown): RawStep | null {
  if (raw && typeof raw === 'object') return raw as RawStep;
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw) as RawStep; } catch {}
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(raw.slice(a, b + 1)) as RawStep; } catch {} }
  return null;
}

/** Lê e valida um passo do modelo contra as ferramentas oferecidas. Nunca lança erro. */
export function parseStep(raw: unknown, tools: Tool[]): Step {
  const o = toObject(raw);
  if (!o) return { kind: 'invalid', error: 'Resposta sem JSON.' };
  const thought = typeof o.thought === 'string' ? cut(o.thought, 120) : '';
  const name = typeof o.tool === 'string' ? o.tool.trim() : '';
  if (name === FINAL || (!name && typeof o.final === 'string')) {
    const text = typeof o.final === 'string' ? o.final.trim() : '';
    return { kind: 'final', thought, text: text || thought || 'Terminei.' };
  }
  const tool = tools.find((t) => t.name === name);
  if (!tool) return { kind: 'invalid', error: name ? `A ferramenta ${name} não foi oferecida.` : 'Falta a ferramenta.' };
  const args = o.args && typeof o.args === 'object' && !Array.isArray(o.args) ? (o.args as Record<string, unknown>) : {};
  const c = checkArgs(tool, args);
  if (!c.ok) return { kind: 'invalid', error: c.error };
  return { kind: 'tool', thought, tool, args: c.args };
}

/** Frase exacta do que um passo vai fazer, para o registo e para o cartão de confirmação. */
export function describeCall(tool: Tool, args: Record<string, unknown>): string {
  if (tool.confirmText) {
    try { const s = tool.confirmText(args); if (s) return s; } catch {}
  }
  const parts = Object.entries(tool.params)
    .filter(([k]) => args[k] !== undefined && args[k] !== '')
    .map(([k, p]) => `${p.description.replace(/\s*\(opcional\)\s*/i, '')}: ${typeof args[k] === 'boolean' ? (args[k] ? 'sim' : 'não') : cut(String(args[k]), 160)}`);
  return parts.length ? `${tool.description} (${parts.join('; ')})` : tool.description;
}

/** Chave de uma chamada, para detectar repetições. */
export const callKey = (tool: string, args: Record<string, unknown>) => `${tool}|${JSON.stringify(Object.keys(args).sort().map((k) => [k, args[k]]))}`;
