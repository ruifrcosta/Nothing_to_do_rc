import { useEffect, useState } from 'react';
import { chat, structured, useLlm, type ChatMsg } from '@nothing/core/llm';
import { defineMigrations, safeAll, safeRun } from '@nothing/core/db';
import { load, save } from '@nothing/core/storage';
import { extractiveSummary, interestMap, interestScore, topicsOf, type Signal } from './aiText';

/*
 * FDAIE dentro das apps. Todas as apps NOTHING usam este serviço para resumir, traduzir, explicar e
 * fazer perguntas com o modelo de linguagem do próprio telefone. Sem modelo descarregado, as funções
 * devolvem uma alternativa sem IA (resumo por extracção) ou null, e a app mostra o texto original.
 *
 * Aprendizagem contínua: cada app regista sinais (lido, guardado, saltado, estudado, refeição) com um tema.
 * Os interesses resultam desses sinais com esquecimento (metade a cada 21 dias) e ordenam notícias,
 * sugestões de estudo e outras listas. Tudo em SQLite, no telefone; nada sai do aparelho.
 */

const PT = 'Responde sempre em português europeu, com a ortografia anterior ao Acordo Ortográfico de 1990 (acção, direcção, óptimo). Sê claro e conciso.';

/** O modelo local está pronto a usar? */
export function useAi() {
  const llm = useLlm();
  return { ready: llm.status === 'ready', state: llm };
}

let cacheMem = new Map<string, string>();
async function cached(key: string, make: () => Promise<string | null>): Promise<string | null> {
  const k = `ai:${key}`;
  const hit = cacheMem.get(k) ?? (await load<string | null>(k, null));
  if (hit) return hit;
  const v = await make();
  if (v) { cacheMem.set(k, v); if (cacheMem.size > 400) cacheMem = new Map([...cacheMem].slice(-200)); save(k, v); }
  return v;
}
const keyOf = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length; };

async function ask(messages: ChatMsg[], maxTokens: number, onText?: (s: string) => void): Promise<string | null> {
  try { const out = (await chat(messages, onText, { maxTokens, temperature: 0.3 })).trim(); return out || null; } catch { return null; }
}

/** Resumo em português: com o modelo, 2 a 4 frases; sem modelo, as frases mais importantes do texto. */
export async function summarize(text: string, opts: { title?: string; sentences?: number; useModel?: boolean; onText?: (s: string) => void } = {}): Promise<{ text: string; byModel: boolean }> {
  const n = opts.sentences ?? 3;
  if (opts.useModel !== false) {
    const out = await cached(`sum:${n}:${keyOf(text)}`, () => ask([
      { role: 'system', content: `${PT} Resume o texto em ${n} frases curtas, só com factos do texto. Sem introdução.` },
      { role: 'user', content: `${opts.title ? `Título: ${opts.title}\n\n` : ''}${text.slice(0, 6000)}` },
    ], 90 * n, opts.onText));
    if (out) return { text: out, byModel: true };
  }
  return { text: extractiveSummary(text, n, opts.title).join(' '), byModel: false };
}

/** Tradução para português (null sem modelo). Guarda o resultado para não traduzir duas vezes. */
export function translatePt(text: string, onText?: (s: string) => void): Promise<string | null> {
  return cached(`pt:${keyOf(text)}`, () => ask([
    { role: 'system', content: `${PT} Traduz o texto para português. Mantém nomes próprios, nomes de produtos e siglas. Responde só com a tradução.` },
    { role: 'user', content: text.slice(0, 3000) },
  ], Math.min(900, 40 + Math.round(text.length / 2.5)), onText));
}

/** Explicação ao nível pedido (null sem modelo). */
export function explain(text: string, level: 'simples' | 'estudante' | 'especialista' = 'estudante', onText?: (s: string) => void): Promise<string | null> {
  const how = level === 'simples' ? 'como a alguém sem formação na área, com um exemplo do dia a dia' : level === 'especialista' ? 'com rigor técnico, para um especialista' : 'para um estudante universitário, com os conceitos-chave';
  return ask([
    { role: 'system', content: `${PT} Explica o texto ${how}. No máximo 8 frases.` },
    { role: 'user', content: text.slice(0, 6000) },
  ], 420, onText);
}

/** Pergunta livre sobre um texto (null sem modelo). */
export function askAbout(context: string, question: string, onText?: (s: string) => void): Promise<string | null> {
  return ask([
    { role: 'system', content: `${PT} Responde só com base no texto dado. Se o texto não tiver a resposta, diz que não tem.` },
    { role: 'user', content: `Texto:\n${context.slice(0, 6000)}\n\nPergunta: ${question}` },
  ], 360, onText);
}

/**
 * Resposta com esquema JSON fixo (gramática do llama.rn) a partir de instruções e de um texto (null sem modelo).
 * Quem chama valida o resultado: o modelo pode devolver valores fora do esperado.
 */
export async function askStructured<T>(instructions: string, text: string, schema: object, maxTokens = 400): Promise<T | null> {
  try {
    return await structured<T>([
      { role: 'system', content: `${PT} ${instructions}` },
      { role: 'user', content: text.slice(0, 5000) },
    ], schema, maxTokens);
  } catch { return null; }
}

/** Reescreve um texto curto segundo as instruções, sem acrescentar factos (null sem modelo). */
export function rewrite(instructions: string, text: string, maxTokens = 120): Promise<string | null> {
  return ask([
    { role: 'system', content: `${PT} ${instructions} Não acrescentes factos, números nem nomes que o texto não tenha. Responde só com o texto reescrito.` },
    { role: 'user', content: text.slice(0, 1500) },
  ], maxTokens);
}

export type QuizItem = { pergunta: string; opcoes: string[]; certa: number; porque: string };
/** Perguntas de escolha múltipla sobre um texto (lista vazia sem modelo). */
export async function quiz(text: string, n = 4): Promise<QuizItem[]> {
  const schema = {
    type: 'object', additionalProperties: false, required: ['perguntas'],
    properties: { perguntas: { type: 'array', minItems: 1, maxItems: n, items: {
      type: 'object', additionalProperties: false, required: ['pergunta', 'opcoes', 'certa', 'porque'],
      properties: { pergunta: { type: 'string' }, opcoes: { type: 'array', minItems: 3, maxItems: 4, items: { type: 'string' } }, certa: { type: 'integer', minimum: 0, maximum: 3 }, porque: { type: 'string' } },
    } } },
  };
  try {
    const r = await structured<{ perguntas: QuizItem[] }>([
      { role: 'system', content: `${PT} Cria ${n} perguntas de escolha múltipla para estudar o texto. Uma só opção certa (índice a partir de 0) e uma frase a explicar porquê.` },
      { role: 'user', content: text.slice(0, 5000) },
    ], schema, 700);
    return (r?.perguntas ?? []).filter((q) => q && q.opcoes?.length >= 3 && q.certa >= 0 && q.certa < q.opcoes.length);
  } catch { return []; }
}

/* ---------- aprendizagem contínua ---------- */

defineMigrations('ai', [
  `create table if not exists ai_signals (
     id integer primary key autoincrement,
     at integer not null,
     app text not null,
     kind text not null,
     topic text not null,
     weight real not null
   );`,
  'create index if not exists ai_signals_app on ai_signals (app, at);',
]);

export type SignalKind = 'lido' | 'guardado' | 'saltado' | 'estudado' | 'refeicao' | 'pesquisa';
const KIND_WEIGHT: Record<SignalKind, number> = { lido: 1, guardado: 2, saltado: -0.6, estudado: 1.5, refeicao: 1, pesquisa: 1.2 };
const subs = new Set<() => void>();

/** Regista que a pessoa interagiu com algo (os temas saem do texto). Não bloqueia a interface. */
export async function learnFrom(app: string, kind: SignalKind, text: string, topics?: string[]) {
  const list = (topics?.length ? topics : topicsOf(text)).map((t) => t.toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 6);
  if (!list.length) return;
  const at = Date.now();
  const w = KIND_WEIGHT[kind];
  for (const t of list) await safeRun('insert into ai_signals (at, app, kind, topic, weight) values (?, ?, ?, ?, ?)', [at, app, kind, t, w]);
  // Guarda só 90 dias de sinais.
  await safeRun('delete from ai_signals where at < ?', [at - 90 * 86_400_000]);
  subs.forEach((f) => f());
}

/** Interesses actuais de uma app (ou de todas), com esquecimento. */
export async function interests(app?: string): Promise<Record<string, number>> {
  const rows = await safeAll<Signal>(app ? 'select at, topic, weight from ai_signals where app = ?' : 'select at, topic, weight from ai_signals', app ? [app] : []);
  return interestMap(rows);
}

/** Interesses que se actualizam quando a pessoa usa as apps. */
export function useInterests(app?: string) {
  const [m, setM] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    const read = () => { interests(app).then((v) => { if (live) setM(v); }).catch(() => {}); };
    read();
    subs.add(read);
    return () => { live = false; subs.delete(read); };
  }, [app]);
  return m;
}

/** Os temas mais fortes, para mostrar à pessoa o que o NOTHING aprendeu (e deixá-la apagar). */
export const topInterests = (m: Record<string, number>, n = 8) => Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([t]) => t);

/** Apaga o que foi aprendido numa app, ou num tema. */
export async function forgetInterests(app?: string, topic?: string) {
  if (topic) await safeRun(app ? 'delete from ai_signals where app = ? and topic = ?' : 'delete from ai_signals where topic = ?', app ? [app, topic] : [topic]);
  else await safeRun(app ? 'delete from ai_signals where app = ?' : 'delete from ai_signals', app ? [app] : []);
  subs.forEach((f) => f());
}

export { interestScore, extractiveSummary };
