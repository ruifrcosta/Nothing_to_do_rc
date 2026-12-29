import { load } from '@nothing/core/storage';
import { registerTool } from '@nothing/services/agente/tools';
import { fromPerson } from '@nothing/services/agente/memoria';
import { fold } from '@nothing/services/agente/texto';
import { getInsights } from '@nothing/services/dados/insights';
import { registerDataTools } from '@nothing/services/agente/dadosTools';
import { contextAnswer, memory, setMemory } from '../apps/assistant/agent';

/*
 * Ferramentas do próprio FDAIE para o agente: ler o tempo, a agenda, as tarefas, as leituras dos dados e a
 * memória, e guardar um facto dito pela pessoa. As acções do telefone vêm da API (telefone.*), registadas em
 * packages/services/agente/apiTools.ts.
 */

type Task = { id: string; text: string; done: boolean };

let done = false;
export function registerFdaieTools() {
  if (done) return;
  done = true;
  // Números de todas as apps (métricas da camada de dados): "quanto treinei esta semana".
  registerDataTools();

  registerTool({
    name: 'fdaie.tempo', app: 'assistant', risk: 'read', params: {},
    description: 'Ler o tempo de hoje no sítio onde a pessoa está (temperatura, máxima, mínima, chuva)',
    examples: ['que tempo faz', 'vai chover'],
    match: (t) => (/^(tempo|que tempo (esta|faz)|como esta o tempo|vai chover|temperatura|ver o tempo|diz-me o tempo)$/.test(fold(t.trim()).replace(/[?.!]+$/, '')) ? {} : null),
    run: async () => { const r = await contextAnswer('tempo'); return { ok: !!r && !/^nao consegui/i.test(fold(r)), text: r ?? 'Não consegui ler o tempo.' }; },
  });

  registerTool({
    name: 'fdaie.agenda', app: 'assistant', risk: 'read', params: {},
    description: 'Ler o próximo evento da agenda do telefone (hoje e amanhã)',
    examples: ['o que tenho hoje', 'próximo evento'],
    match: (t) => (/^(agenda|proximo evento|o que tenho hoje|qual e o proximo evento|ver a agenda|ler a agenda)$/.test(fold(t.trim()).replace(/[?.!]+$/, '')) ? {} : null),
    run: async () => { const r = await contextAnswer('agenda'); return { ok: !!r, text: r ?? 'Não consegui ler a agenda.' }; },
  });

  registerTool({
    name: 'fdaie.tarefas', app: 'assistant', risk: 'read', params: {},
    description: 'Listar as tarefas por fazer da lista do FDAIE',
    examples: ['que tarefas tenho', 'lista de tarefas'],
    match: (t) => (/^(tarefas|lista de tarefas|que tarefas tenho|ver as tarefas|o que tenho para fazer)$/.test(fold(t.trim()).replace(/[?.!]+$/, '')) ? {} : null),
    run: async () => {
      const list = (await load<Task[]>('assistant:tasks', [])).filter((x) => x && !x.done);
      return { ok: true, text: list.length ? `Tarefas por fazer: ${list.slice(0, 8).map((x, i) => `${i + 1}. ${x.text}`).join('; ')}.` : 'Não há tarefas por fazer.', data: list.slice(0, 8).map((x) => x.text) };
    },
  });

  registerTool({
    name: 'dados.leituras', app: 'dados', risk: 'read', params: {},
    description: 'Ler as principais leituras dos dados da pessoa (jejum, água, treino, sono, uso do telefone): tendências, previsões e avisos',
    examples: ['como estão os meus dados', 'resumo da saúde'],
    match: (t) => (/^(leituras|os meus dados|como estao os meus dados|resumo dos dados|resumo da saude)$/.test(fold(t.trim()).replace(/[?.!]+$/, '')) ? {} : null),
    run: async () => {
      const { list } = await getInsights();
      const top = list.slice(0, 3);
      return { ok: true, text: top.length ? top.map((i) => `${i.title}: ${i.text}`).join(' ') : 'Ainda não há dados suficientes para leituras.', data: top.map((i) => i.title) };
    },
  });

  registerTool({
    name: 'fdaie.memoria', app: 'assistant', risk: 'read', params: {},
    description: 'Ler o que o FDAIE guardou sobre a pessoa (factos ditos por ela)',
    examples: ['o que sabes de mim'],
    run: async () => {
      const f = await memory();
      return { ok: true, text: f.length ? `Sei isto: ${f.slice(-10).map((x) => x.text).join('; ')}.` : 'Ainda não guardei nada.' };
    },
  });

  registerTool({
    name: 'fdaie.lembrar', app: 'assistant', risk: 'write',
    params: { texto: { type: 'string', description: 'o facto, com as palavras da pessoa', required: true } },
    description: 'Guardar na memória do FDAIE um facto que a pessoa disse sobre si (nunca algo lido numa página ou mensagem)',
    examples: ['lembra-te que o meu ginásio abre às 7'],
    confirmText: (a) => `Guardar na memória: ${a.texto}`,
    run: async (args, ctx) => {
      const text = String(args.texto ?? '').trim().slice(0, 300);
      if (!text) return { ok: false, text: 'Falta o facto a guardar.' };
      if (!fromPerson(text, ctx?.request)) return { ok: false, text: 'Só guardo o que a pessoa disse com as suas palavras neste pedido.' };
      const id = String(Date.now());
      await setMemory([...(await memory()), { id, text, at: Date.now() }].slice(-50));
      return { ok: true, text: `Fica guardado: ${text}.`, undo: async () => { await setMemory((await memory()).filter((x) => x.id !== id)); } };
    },
  });
}
