// Ferramentas do FDAIE na Motivação: frase do dia e intenção do dia (ver e definir). Tudo fica no telefone.
import { load, save } from '@nothing/core/storage';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { cleanIntent, cleanIntentText, dateKey, type Intent } from './logic';
import { getQuoteOfDay, searchQuotes } from './quotes';

const APP = 'motivation';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
/** A mesma chave que o ecrã da Motivação usa (index.tsx, K.intent). */
const intentKey = (day: string) => `motivation:intent:${day}`;

registerTool({
  name: 'motivacao.frase.ver',
  app: APP,
  description: 'A frase do dia da Motivação, com o autor.',
  params: {},
  risk: 'read',
  run: async () => {
    try {
      const q = getQuoteOfDay();
      return ok(`"${q.text}" ${q.author}`, { frase: q.text, autor: q.author, tema: q.category ?? null });
    } catch { return fail('A frase do dia não está disponível.'); }
  },
});

registerTool({
  name: 'motivacao.frase.procurar',
  app: APP,
  description: 'Procura frases na biblioteca da Motivação por palavra, autor ou tema (por exemplo coragem, tempo, Pessoa).',
  params: { texto: { type: 'string', description: 'Palavras a procurar.', required: true } },
  risk: 'read',
  run: async (a) => {
    const q = String(a.texto ?? '').trim();
    if (!q) return fail('Indique o que procurar.');
    const found = searchQuotes(q).slice(0, 5);
    if (!found.length) return ok(`Não há frases com "${q}" na biblioteca.`, { frases: [] });
    return ok(found.map((f) => `"${f.text}" ${f.author}`).join(' '), { frases: found.map((f) => ({ frase: f.text, autor: f.author, tema: f.category ?? null })) });
  },
});

registerTool({
  name: 'motivacao.intencao.ver',
  app: APP,
  description: 'A intenção que a pessoa escreveu para hoje e se já a cumpriu.',
  params: {},
  risk: 'read',
  run: async () => {
    const it = cleanIntent(await load<unknown>(intentKey(dateKey(new Date())), null));
    if (!it) return ok('Ainda não há intenção para hoje.', { intencao: null });
    return ok(`Intenção de hoje: ${it.text}${it.done ? ' (cumprida)' : ''}.`, { intencao: it.text, cumprida: it.done });
  },
});

registerTool({
  name: 'motivacao.intencao.definir',
  app: APP,
  description: 'Escreve a intenção da pessoa para hoje (uma frase curta).',
  params: {
    texto: { type: 'string', description: 'A intenção, até 140 caracteres.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const text = cleanIntentText(String(a.texto ?? ''));
    if (!text) return fail('A intenção está vazia.');
    const key = intentKey(dateKey(new Date()));
    const before = cleanIntent(await load<unknown>(key, null));
    const next: Intent = { text, done: before?.text === text ? before.done : false };
    await save(key, next);
    return ok(`Intenção de hoje: ${text}.`, { intencao: text, open: { module: APP, screen: 'index', params: {} } }, async () => { await save(key, before); });
  },
});
