import { load } from '@nothing/core/storage';
import type { Tool, ToolResult, ToolRisk } from '@nothing/services/agente/tools';
import type { CardSuggestion, Schedule } from '@nothing/services/agente/proactivos';
import { readMetric } from '@nothing/services/dados/metrics';
import { getNews, initNews, refreshNews } from '@nothing/app-noticias/store';

/*
 * Os agentes proactivos do FDAIE. Cada um lê dados com ferramentas de leitura, pode mudar dados da própria
 * pessoa com ferramentas de escrita e deixa um cartão no FDAIE. O que chega a outra pessoa ou a outra app
 * fica como sugestão no cartão, para a pessoa tocar. Todos começam desligados (ecrã Agentes).
 */

export type ProactiveCtx = {
  /** Corre uma ferramenta com as regras dos proactivos (leitura e escrita; externas viram sugestão). */
  use: (name: string, args?: Record<string, unknown>) => Promise<ToolResult | null>;
  /** Procura uma ferramenta pelo nome (as apps registam as suas). */
  find: (re: RegExp, risk?: ToolRisk) => Tool | undefined;
  suggest: (s: CardSuggestion) => void;
  now: number;
};
export type ProactiveResult = { text: string | null; outside?: boolean };
export type ProactiveDef = { id: string; title: string; description: string; schedule: Schedule; run: (ctx: ProactiveCtx) => Promise<ProactiveResult> };

const H = 3600000;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Primeiro parâmetro numérico de uma ferramenta (para sugerir, por exemplo, 250 ml de água). */
function numberParam(t: Tool): string | null {
  return Object.entries(t.params).find(([, p]) => p.type === 'number')?.[0] ?? null;
}

export const PROACTIVE: ProactiveDef[] = [
  {
    id: 'resumo-manha',
    title: 'Resumo da manhã',
    description: 'Tempo, próximo evento, tarefas, leituras dos seus dados e bateria, num cartão no FDAIE.',
    schedule: { kind: 'diario', minute: 7 * 60 + 30 },
    run: async (ctx) => {
      const parts: string[] = [];
      for (const name of ['fdaie.tempo', 'fdaie.agenda', 'fdaie.tarefas', 'dados.leituras', 'telefone.battery']) {
        const r = await ctx.use(name);
        if (r?.ok && r.text) parts.push(r.text);
      }
      return { text: parts.length ? parts.join(' ') : null };
    },
  },
  {
    id: 'agua-jejum',
    title: 'Água durante o jejum',
    description: 'Com um jejum a decorrer, lembra de beber água e diz quanto já bebeu hoje. Não avisa fora do jejum.',
    schedule: { kind: 'intervalo', every: 90, from: 8 * 60, to: 22 * 60 },
    run: async (ctx) => {
      const st = await load<{ active?: { start: number; targetH: number } | null }>('fasting:state', {});
      const a = st?.active;
      if (!a || typeof a.start !== 'number') return { text: null };
      const hours = Math.max(0, (ctx.now - a.start) / H);
      let ml = 0;
      try { ml = (await readMetric('saude.agua.ml', 1)).filter((p) => p.t >= startOfDay(ctx.now)).reduce((s, p) => s + p.v, 0); } catch {}
      const water = ctx.find(/agua/, 'write');
      const k = water ? numberParam(water) : null;
      if (water && k) ctx.suggest({ label: 'Registar 250 ml', tool: water.name, args: { [k]: 250 } });
      const h = hours >= 1 ? `${Math.floor(hours)} h` : `${Math.round(hours * 60)} min`;
      return { text: `Está em jejum há ${h}. Hoje registou ${Math.round(ml)} ml de água. Beba um copo agora.${water && k ? '' : ' Pode registar a água na app Jejum.'}` };
    },
  },
  {
    id: 'noticias-ia',
    title: 'Notícias de IA',
    description: 'As cinco notícias de inteligência artificial mais recentes das fontes da app Notícias.',
    schedule: { kind: 'diario', minute: 18 * 60 },
    run: async (ctx) => {
      // A ferramenta da app Notícias, quando existe; senão, a lista guardada pela própria app.
      const r = await ctx.use('noticias.ia.listar', { limite: 5 });
      if (r?.ok && r.text) return { text: r.text, outside: true };
      await initNews();
      try { await refreshNews(); } catch {}
      const items = getNews().items.filter((i) => i.sections.includes('ia')).slice(0, 5);
      if (!items.length) return { text: null };
      return { text: `Notícias de IA: ${items.map((i, n) => `${n + 1}. ${i.title.trim()} (${i.source})`).join('; ')}.`, outside: true };
    },
  },
];
