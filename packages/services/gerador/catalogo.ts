import { listMetrics, type Metric } from '../dados/metrics';
import { listTools, type Tool, type ToolParam, type ToolRisk } from '../agente/tools';

/*
 * O que um widget gerado pode usar neste telefone: as métricas registadas pelas apps e as ferramentas do agente.
 * O validador, o compositor por regras e o modelo só vêem este catálogo, por isso nunca ligam um widget a dados
 * ou acções que não existem aqui.
 */

export type MetricaInfo = Pick<Metric, 'id' | 'label' | 'unit' | 'daily' | 'app'>;
export type FerramentaInfo = { name: string; app: string; description: string; risk: ToolRisk; internal?: boolean; untrusted?: boolean; params: Record<string, ToolParam> };
export type Catalogo = { metricas: MetricaInfo[]; ferramentas: FerramentaInfo[] };

export function catalogoDe(metrics: Pick<Metric, 'id' | 'label' | 'unit' | 'daily' | 'app'>[], tools: Pick<Tool, 'name' | 'app' | 'description' | 'risk' | 'internal' | 'untrusted' | 'params'>[]): Catalogo {
  return {
    metricas: metrics.map((m) => ({ id: m.id, label: m.label, unit: m.unit, daily: m.daily, app: m.app })),
    ferramentas: tools.map((t) => ({ name: t.name, app: t.app, description: t.description, risk: t.risk, internal: t.internal, untrusted: t.untrusted, params: t.params })),
  };
}

/** Catálogo actual do telefone (registos das métricas e das ferramentas). */
export const catalogoActual = (): Catalogo => catalogoDe(listMetrics(), listTools());

export const metricaDe = (c: Catalogo, id: string) => c.metricas.find((m) => m.id === id);
export const ferramentaDe = (c: Catalogo, nome: string) => c.ferramentas.find((t) => t.name === nome);

/** Apps cujo resultado traz texto de terceiros (a mesma lista do agente, docs/AGENTE.md). */
const APPS_DE_FORA = new Set(['news', 'browser', 'web', 'mail', 'chat', 'reading', 'catalog', 'anime', 'streaming', 'store']);
export const deFora = (t: Pick<FerramentaInfo, 'app' | 'untrusted'>) => t.untrusted ?? APPS_DE_FORA.has(t.app);

/** Uma ferramenta pode alimentar um widget: só leitura e nunca interna (controlo do telefone). */
export const serveLeitura = (t?: FerramentaInfo) => !!t && t.risk === 'read' && !t.internal;
/** Uma ferramenta pode ser acção de um widget: não interna. As externas abrem sempre a confirmação no FDAIE. */
export const serveAccao = (t?: FerramentaInfo) => !!t && !t.internal;

/**
 * Campos conhecidos do resultado (data) de algumas ferramentas de leitura: número principal, meta, lista e estado.
 * Ajuda o compositor e o modelo a ligar um anel ou uma lista sem adivinhar. Ferramentas fora desta tabela mostram o texto.
 */
export const CAMPOS: Record<string, { numero?: string; meta?: string; unidade?: string; lista?: string; estado?: string; titulo?: string; detalhe?: string }> = {
  'saude.agua.ver': { numero: 'hoje', meta: 'meta', unidade: 'ml' },
  'saude.jejum.ver': { numero: 'horas', meta: 'metaHoras', unidade: 'h', estado: 'activo' },
  'musica.leitor.ver': { estado: 'aTocar', titulo: 'titulo', detalhe: 'detalhe' },
  'agenda.eventos.listar': { lista: 'eventos' },
  'tarefas.tarefa.listar': { lista: 'tarefas' },
  'fdaie.tarefas': { lista: '' },
  'noticias.principais.listar': { lista: 'noticias' },
  'conversas.conversa.listar': { lista: 'conversas' },
};

/** Argumentos por omissão das acções conhecidas; uma acção com parâmetros obrigatórios sem valor não entra. */
export const ARGS_ACCAO: Record<string, Record<string, string | number | boolean>> = {
  'saude.agua.adicionar': { ml: 250 },
  'relogio.temporizador.iniciar': { duracao: '10 minutos' },
};

/** Valida argumentos segundo os parâmetros (a mesma regra de checkArgs, sem correr nada). */
export function argsValidos(t: FerramentaInfo, args: Record<string, unknown> = {}): { ok: true; args: Record<string, string | number | boolean> } | { ok: false; erro: string } {
  const out: Record<string, string | number | boolean> = {};
  for (const k of Object.keys(args)) if (!(k in t.params)) return { ok: false, erro: `Parâmetro desconhecido: ${k}.` };
  for (const [k, p] of Object.entries(t.params)) {
    let v = args[k];
    if (v === undefined || v === null || v === '') {
      if (p.required) return { ok: false, erro: `Falta o parâmetro ${k}.` };
      continue;
    }
    if (p.type === 'number') { v = typeof v === 'number' ? v : Number(v); if (!Number.isFinite(v as number)) return { ok: false, erro: `${k} tem de ser um número.` }; }
    else if (p.type === 'boolean') v = v === true || v === 'true';
    else v = String(v).slice(0, 120);
    if (p.enum && !p.enum.includes(String(v))) return { ok: false, erro: `${k} tem de ser um de: ${p.enum.join(', ')}.` };
    out[k] = v as string | number | boolean;
  }
  return { ok: true, args: out };
}
