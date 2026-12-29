// Conversas: "Resumo do FDAIE" (lógica pura, testável; o modelo é passado de fora).
//
// Em grupos com muitas mensagens por ler, o modelo local do telefone (llama.rn, packages/core/llm.ts) faz
// um resumo curto. As mensagens decifradas nunca saem do telefone: não há pedido a nenhum servidor.
// Conversas longas são partidas em pedaços que cabem no contexto do modelo; cada pedaço é resumido e
// depois os resumos são juntos num só.

export type Line = { from: string; at: number; text: string };
export type ChatFn = (messages: { role: 'system' | 'user' | 'assistant'; content: string }[], opts?: { maxTokens?: number; temperature?: number }) => Promise<string>;

export const SUMMARY_MIN_MESSAGES = 15;
/** Caracteres por pedaço (cerca de 1500 fichas, para caber em modelos com contexto de 4096). */
export const CHUNK_CHARS = 6000;

const SYSTEM = [
  'É o FDAIE, o assistente do telefone. Resume conversas de grupo em português de Angola, com a ortografia anterior ao Acordo de 1990.',
  'Escreva de forma clara e curta, sem inventar nada que não esteja nas mensagens.',
  'Indique as decisões tomadas, as perguntas que ficaram sem resposta e o que foi pedido a quem.',
  'Use no máximo 6 pontos, cada um numa linha começada por um hífen. Não use travessões.',
].join(' ');

const hhmm = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Transcrição compacta, numa linha por mensagem. */
export function transcript(lines: Line[], nameOf: (id: string) => string): string[] {
  return lines.filter((l) => l.text.trim()).map((l) => `[${hhmm(l.at)}] ${nameOf(l.from)}: ${l.text.replace(/\s+/g, ' ').trim().slice(0, 600)}`);
}

export function chunks(rows: string[], max = CHUNK_CHARS): string[] {
  const out: string[] = [];
  let cur = '';
  for (const r of rows) {
    if (cur && cur.length + r.length + 1 > max) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + r;
  }
  if (cur) out.push(cur);
  return out;
}

/** Limpa a resposta do modelo: só linhas de pontos, sem travessões, no máximo 6. */
export function cleanSummary(raw: string): string {
  const lines = raw.replace(/[\u2013\u2014]/g, ',').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => l.replace(/^[*\u2022\d.)\s-]+/, '').trim()).filter(Boolean).slice(0, 6);
  return lines.map((l) => `- ${l}`).join('\n');
}

export async function summarise(lines: Line[], nameOf: (id: string) => string, chat: ChatFn, title = 'Grupo'): Promise<string> {
  const parts = chunks(transcript(lines, nameOf));
  if (!parts.length) return '';
  const partial: string[] = [];
  for (const p of parts) {
    partial.push(cleanSummary(await chat([
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Conversa "${title}". Mensagens:\n${p}\n\nResumo:` },
    ], { maxTokens: 220, temperature: 0.2 })));
  }
  if (partial.length === 1) return partial[0];
  return cleanSummary(await chat([
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `Junte estes resumos parciais da conversa "${title}" num só resumo:\n${partial.join('\n')}\n\nResumo:` },
  ], { maxTokens: 260, temperature: 0.2 }));
}
