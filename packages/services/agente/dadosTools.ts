import { listMetrics, readMetric, type Metric, type Point } from '../dados/metrics';
import { fmtValue } from '../dados/format';
import { registerTool, getTool } from './tools';
import { stem, stems, wordsWithSynonyms } from './texto';
import { periodoDe, type Periodo } from './slots';
import { registarFerramentaRegistos, registarFonte, type Doc } from './indice';

/*
 * Ferramenta genérica sobre a camada de dados: qualquer métrica que uma app registe (registerMetric) passa a
 * responder a perguntas como "quanto treinei esta semana", "quanta água bebi hoje" ou "quantos passos dei
 * ontem", sem ferramenta própria e sem modelo. A resposta é um modelo de frase com os números, não texto do
 * modelo de linguagem.
 */

export const PERIODOS: Periodo[] = ['hoje', 'ontem', 'semana', 'mes', '7dias', '30dias'];

const DIA = 86_400_000;
/** Início e fim (exclusivo) de um período, na hora local. */
export function intervalo(p: Periodo, now = Date.now()): { de: number; ate: number; dias: number } {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  const hoje = d.getTime();
  if (p === 'hoje') return { de: hoje, ate: now + 1, dias: 1 };
  if (p === 'ontem') return { de: hoje - DIA, ate: hoje, dias: 2 };
  if (p === 'semana') { const wd = (d.getDay() + 6) % 7; return { de: hoje - wd * DIA, ate: now + 1, dias: wd + 1 }; }
  if (p === 'mes') { const m = new Date(d); m.setDate(1); return { de: m.getTime(), ate: now + 1, dias: d.getDate() }; }
  const n = p === '7dias' ? 7 : 30;
  return { de: hoje - (n - 1) * DIA, ate: now + 1, dias: n };
}

export const PERIODO_TEXTO: Record<Periodo, string> = { hoje: 'Hoje', ontem: 'Ontem', semana: 'Esta semana', mes: 'Este mês', '7dias': 'Nos últimos 7 dias', '30dias': 'Nos últimos 30 dias' };

/** Métricas que o texto pede, pela pontuação das palavras no nome, no identificador e na app. As da mesma app que a melhor vêm juntas (até 3). */
export function metricasPara(texto: string, list: Metric[] = listMetrics()): Metric[] {
  const ws = new Set(wordsWithSynonyms(texto).map(stem));
  if (!ws.size) return [];
  const scored = list.map((m) => {
    const label = stems(m.label), id = stems(m.id.replace(/[._-]+/g, ' ')), unit = stems(m.unit);
    let s = 0;
    for (const w of ws) s += label.has(w) ? 3 : id.has(w) ? 2 : unit.has(w) ? 1 : 0;
    // Nome de uma só palavra que coincide ("Treinos", "Passos") ganha a quem tem a palavra no meio.
    if (s > 0) s += 1 / Math.max(1, label.size);
    return { m, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!scored.length) return [];
  const best = scored[0];
  return scored.filter((x) => x.s === best.s || (x.m.app === best.m.app && x.s >= best.s - 1)).slice(0, 3).map((x) => x.m);
}

/** Valor de uma métrica num período: soma (daily 'sum') ou média dos valores por dia ('mean', 'max'), ou o último ('last'). */
export function agregar(m: Pick<Metric, 'daily'>, pts: Point[]): number | null {
  if (!pts.length) return m.daily === 'sum' ? 0 : null;
  if (m.daily === 'sum') return pts.reduce((s, p) => s + p.v, 0);
  if (m.daily === 'last') return pts[pts.length - 1].v;
  const byDay = new Map<string, number[]>();
  for (const p of pts) { const k = new Date(p.t).toDateString(); byDay.set(k, [...(byDay.get(k) ?? []), p.v]); }
  const daily = [...byDay.values()].map((vs) => (m.daily === 'max' ? Math.max(...vs) : vs.reduce((s, v) => s + v, 0) / vs.length));
  return daily.reduce((s, v) => s + v, 0) / daily.length;
}

/** Lê e resume as métricas pedidas num período. */
export async function lerMetricas(texto: string, periodo: Periodo, now = Date.now()) {
  const ms = metricasPara(texto);
  if (!ms.length) return null;
  const { de, ate, dias } = intervalo(periodo, now);
  const out: { id: string; label: string; unit: string; valor: number | null; media: boolean }[] = [];
  for (const m of ms) {
    const pts = (await readMetric(m.id, dias + 1)).filter((p) => p.t >= de && p.t < ate);
    out.push({ id: m.id, label: m.label, unit: m.unit, valor: agregar(m, pts), media: m.daily === 'mean' || m.daily === 'max' });
  }
  return out;
}

/** Frase da resposta: "Esta semana: 3 treinos; Minutos de treino: 145 min." */
export function fraseMetricas(periodo: Periodo, vals: { label: string; unit: string; valor: number | null; media: boolean }[]): string {
  const parts = vals.map((v) => (v.valor === null ? `${v.label}: sem registos` : `${v.label}: ${fmtValue(v.valor, v.unit)}${v.media && periodo !== 'hoje' && periodo !== 'ontem' ? ' por dia, em média' : ''}`));
  return `${PERIODO_TEXTO[periodo]}, ${parts.join('; ')}.`;
}

/** Registos diários de todas as métricas (últimos 60 dias) para o índice local: "quando foi a última vez que jejuei". */
async function docsMetricas(): Promise<Doc[]> {
  const out: Doc[] = [];
  for (const m of listMetrics()) {
    let pts: Point[] = [];
    try { pts = await readMetric(m.id, 60); } catch { pts = []; }
    const porDia = new Map<string, Point[]>();
    for (const p of pts) { const k = new Date(p.t).toDateString(); porDia.set(k, [...(porDia.get(k) ?? []), p]); }
    for (const [k, ps] of porDia) {
      const v = agregar(m, ps);
      if (v === null) continue;
      out.push({ id: `${m.id}:${k}`, titulo: m.label, texto: `${m.label}: ${fmtValue(v, m.unit)}`, t: ps[ps.length - 1].t, abrir: { module: 'dados', screen: 'index', params: {} } });
    }
  }
  return out;
}

let done = false;
/** Regista dados.metrica.ler e dados.registos.procurar (pode chamar-se mais de uma vez). */
export function registerDataTools() {
  registarFerramentaRegistos();
  if (done && getTool('dados.metrica.ler')) return;
  done = true;
  registarFonte({ id: 'metricas', nome: 'Dados', app: 'dados', ler: docsMetricas });
  registerTool({
    name: 'dados.metrica.ler',
    app: 'dados',
    description: 'Lê os números registados pelas apps num período: treinos, minutos de treino, água, passos, sono, jejum, humor, peso, despesas, tarefas feitas.',
    params: {
      metrica: { type: 'string', description: 'O que medir, nas palavras da pessoa, por exemplo treino, água, passos ou sono.', required: true },
      periodo: { type: 'string', description: 'Período (por omissão os últimos 7 dias).', enum: PERIODOS },
    },
    risk: 'read',
    examples: ['quanto treinei esta semana', 'quanta água bebi hoje', 'quantos passos dei ontem'],
    match: (t) => {
      const m = t.match(/^(?:quanto|quantos|quantas|qual foi|como (?:vai|vao|esta|estao|foi|foram))\s+(.+)$/i);
      return m && metricasPara(m[1]).length ? { metrica: m[1], periodo: periodoDe(m[1]) ?? undefined } : null;
    },
    run: async (a) => {
      const periodo = (PERIODOS as string[]).includes(String(a.periodo)) ? (a.periodo as Periodo) : '7dias';
      const vals = await lerMetricas(String(a.metrica ?? ''), periodo);
      if (!vals) return { ok: false, text: `Não encontrei dados sobre "${a.metrica}". Há registos de: ${listMetrics().map((m) => m.label.toLowerCase()).join(', ') || 'nada ainda'}.` };
      return { ok: true, text: fraseMetricas(periodo, vals), data: { periodo, valores: vals } };
    },
  });
}
