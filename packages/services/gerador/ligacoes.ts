import type { Point } from '../dados/metrics';
import type { ToolResult } from '../agente/tools';
import { CAMPOS } from './catalogo';
import { folhas, type Agregacao, type Espec, type Fonte, type No } from './espec';

/*
 * Ligações dos widgets gerados aos dados: lê as métricas e corre as ferramentas de leitura, uma vez por fonte e por
 * actualização, e transforma o resultado no que cada peça mostra (número, progresso, série por dia, itens, estado).
 * As dependências (ler métrica, correr ferramenta, relógio) entram por parâmetro: assim a lógica é testável e o
 * desenho nunca chama ferramentas que não sejam de leitura.
 */

export type Dependencias = {
  lerMetrica: (id: string, dias: number) => Promise<Point[]>;
  correrLeitura: (nome: string, args: Record<string, unknown>) => Promise<ToolResult>;
  agora: () => number;
};

/** Resultado de uma fonte, já lido. */
export type Leitura =
  | { k: 'metrica'; pontos: Point[] }
  | { k: 'ferramenta'; ok: boolean; texto: string; data: unknown }
  | { k: 'hora' }
  | { k: 'data' };

export type Leituras = Record<string, Leitura>;

/** Chave estável de uma fonte (mesma métrica ou mesma ferramenta com os mesmos argumentos lêem-se uma vez). */
export function chaveFonte(f: Fonte): string {
  if (f.k === 'metrica') return `m:${f.id}`;
  if (f.k === 'ferramenta') return `f:${f.nome}:${JSON.stringify(Object.keys(f.args ?? {}).sort().map((k) => [k, f.args![k]]))}`;
  return f.k;
}

const DIA = 86400000;
/** Dias de histórico que cada peça precisa (o máximo por métrica). */
function diasPorMetrica(raiz: No): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of folhas(raiz)) {
    const f = 'fonte' in x ? x.fonte : undefined;
    if (f?.k !== 'metrica') continue;
    const d = x.t === 'barras' || x.t === 'tendencia' ? x.dias ?? 7 : f.agg === 'media7' ? 7 : 2;
    out[f.id] = Math.max(out[f.id] ?? 0, d);
  }
  return out;
}

/** Todas as fontes de uma especificação, sem repetições. */
export function fontesDe(e: Pick<Espec, 'raiz'>): Fonte[] {
  const m = new Map<string, Fonte>();
  for (const x of folhas(e.raiz)) {
    if ('fonte' in x && x.fonte) m.set(chaveFonte(x.fonte), x.fonte);
  }
  return [...m.values()];
}

/** Lê todas as fontes, em paralelo, sem nunca lançar erro. Ferramentas que falham mostram o seu texto. */
export async function lerFontes(e: Pick<Espec, 'raiz'>, d: Dependencias): Promise<Leituras> {
  const dias = diasPorMetrica(e.raiz);
  const out: Leituras = {};
  await Promise.all(fontesDe(e).map(async (f) => {
    const k = chaveFonte(f);
    if (f.k === 'hora' || f.k === 'data') { out[k] = { k: f.k }; return; }
    if (f.k === 'metrica') {
      try { out[k] = { k: 'metrica', pontos: await d.lerMetrica(f.id, dias[f.id] ?? 2) }; } catch { out[k] = { k: 'metrica', pontos: [] }; }
      return;
    }
    try {
      const r = await d.correrLeitura(f.nome, f.args ?? {});
      out[k] = { k: 'ferramenta', ok: !!r?.ok, texto: typeof r?.text === 'string' ? r.text : '', data: r?.data };
    } catch { out[k] = { k: 'ferramenta', ok: false, texto: 'Não consegui ler.', data: undefined }; }
  }));
  return out;
}

/** Início do dia local de um instante. */
export function inicioDoDia(t: number): number { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

/** Soma dos pontos por dia local (água, passos) ou o último (peso), conforme o tipo de agregação. */
export function porDia(pontos: Point[], agora: number, dias: number, modo: 'sum' | 'last' | 'max' | 'mean' = 'sum'): number[] {
  const hoje = inicioDoDia(agora);
  const baldes: number[][] = Array.from({ length: dias }, () => []);
  for (const p of pontos) {
    const i = dias - 1 - Math.round((hoje - inicioDoDia(p.t)) / DIA);
    if (i >= 0 && i < dias) baldes[i].push(p.v);
  }
  return baldes.map((b) => {
    if (!b.length) return 0;
    if (modo === 'last') return b[b.length - 1];
    if (modo === 'max') return Math.max(...b);
    if (modo === 'mean') return b.reduce((a, x) => a + x, 0) / b.length;
    return b.reduce((a, x) => a + x, 0);
  });
}

/** Número de uma métrica: total de hoje, último valor ou média de 7 dias (só dias com dados). */
export function numeroDaMetrica(pontos: Point[], agora: number, agg: Agregacao = 'hoje', daily: 'sum' | 'last' | 'max' | 'mean' = 'sum'): number | null {
  if (!pontos.length) return null;
  if (agg === 'ultimo') return pontos[pontos.length - 1].v;
  if (agg === 'media7') {
    const hoje = inicioDoDia(agora);
    const comDados = new Set(pontos.map((p) => Math.round((hoje - inicioDoDia(p.t)) / DIA)).filter((i) => i >= 0 && i < 7));
    const dias = porDia(pontos, agora, 7, daily).filter((_, i) => comDados.has(6 - i));
    return dias.length ? dias.reduce((a, x) => a + x, 0) / dias.length : null;
  }
  const hoje = inicioDoDia(agora);
  const deHoje = pontos.filter((p) => inicioDoDia(p.t) === hoje);
  if (!deHoje.length) return daily === 'sum' ? 0 : null;
  return porDia(deHoje, agora, 1, daily)[0];
}

/** Valor de um campo, com caminho por pontos ('a.b'). Campo vazio devolve o próprio objecto. */
export function valorDe(data: unknown, campo?: string): unknown {
  if (campo === undefined || campo === '') return data;
  let v: unknown = data;
  for (const p of campo.split('.')) {
    if (!v || typeof v !== 'object') return undefined;
    v = (v as Record<string, unknown>)[p];
  }
  return v;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

export type Item = { titulo: string; detalhe?: string };

const p2 = (n: number) => String(n).padStart(2, '0');
/** Hora curta de uma data ISO ou instante, ou o texto tal como veio. */
function quando(v: unknown): string | undefined {
  if (typeof v === 'number' && v > 1e11) { const d = new Date(v); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; }
  if (typeof v !== 'string' || !v) return undefined;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) { const d = new Date(v); if (!Number.isNaN(d.getTime())) return `${p2(d.getHours())}:${p2(d.getMinutes())}`; }
  return v.slice(0, 16);
}

/** Itens de uma lista: array de textos ou de objectos (titulo, nome, texto); sem array, as partes do texto. */
export function itensDe(data: unknown, texto: string, max: number, campo?: string): Item[] {
  const v = valorDe(data, campo);
  if (Array.isArray(v)) {
    return v.slice(0, max).map((x): Item | null => {
      if (typeof x === 'string') return { titulo: x.slice(0, 80) };
      if (!x || typeof x !== 'object') return null;
      const o = x as Record<string, unknown>;
      const titulo = [o.titulo, o.title, o.nome, o.name, o.texto, o.text].find((s) => typeof s === 'string' && s) as string | undefined;
      if (!titulo) return null;
      const det = o.todoODia === true ? 'todo o dia' : quando(o.inicio ?? o.hora ?? o.data ?? o.quando);
      return { titulo: titulo.slice(0, 80), ...(det ? { detalhe: det } : {}) };
    }).filter((x): x is Item => !!x);
  }
  // Sem dados estruturados: "Tarefas por fazer: 1. a; 2. b." passa a itens.
  const corpo = texto.includes(':') ? texto.slice(texto.indexOf(':') + 1) : texto;
  return corpo.split(';').map((s) => s.replace(/^\s*\d+\.\s*/, '').replace(/[.\s]+$/, '').trim()).filter(Boolean).slice(0, max).map((s) => ({ titulo: s.slice(0, 80) }));
}

/** Formata um número em português (vírgula decimal, espaço nos milhares). */
export function formatarNumero(v: number, casas = 0): string {
  const f = Math.abs(v) >= 100 ? 0 : casas;
  const [i, d] = Math.abs(v).toFixed(f).split('.');
  const milhares = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${v < 0 ? '-' : ''}${milhares}${d ? `,${d}` : ''}`;
}

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const textoHora = (t: number) => { const d = new Date(t); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const textoData = (t: number) => { const d = new Date(t); return `${DIAS_SEMANA[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`; };

/** O que uma peça mostra, já resolvido. */
export type Valor =
  | { k: 'numero'; valor: number | null; texto: string; unidade?: string }
  | { k: 'progresso'; valor: number | null; meta: number | null; fraccao: number; texto: string; unidade?: string }
  | { k: 'serie'; valores: number[]; ultimo: number | null }
  | { k: 'itens'; itens: Item[]; vazio: string }
  | { k: 'texto'; texto: string }
  | { k: 'estado'; ligado: boolean | null; disponivel: boolean; texto: string }
  | { k: 'nada'; texto: string };

export type InfoMetrica = { unit: string; daily: 'sum' | 'last' | 'max' | 'mean' };

/** Resolve o valor de uma peça a partir das leituras. Nunca lança erro. */
export function resolver(n: No, l: Leituras, agora: number, metrica: (id: string) => InfoMetrica | undefined): Valor {
  if (!('fonte' in n) || !n.fonte) return n.t === 'texto' && n.texto ? { k: 'texto', texto: n.texto } : { k: 'nada', texto: '' };
  const f = n.fonte;
  const r = l[chaveFonte(f)];
  if (!r) return { k: 'nada', texto: 'A ler' };
  if (r.k === 'hora') return n.t === 'numero' || n.t === 'texto' ? { k: 'texto', texto: textoHora(agora) } : { k: 'nada', texto: textoHora(agora) };
  if (r.k === 'data') return { k: 'texto', texto: textoData(agora) };
  if (r.k === 'metrica' && f.k === 'metrica') {
    const info = metrica(f.id);
    const daily = info?.daily ?? 'sum';
    if (n.t === 'barras' || n.t === 'tendencia') {
      const valores = porDia(r.pontos, agora, n.dias ?? 7, daily);
      return { k: 'serie', valores, ultimo: r.pontos.length ? valores[valores.length - 1] : null };
    }
    const v = numeroDaMetrica(r.pontos, agora, f.agg ?? 'hoje', daily);
    const unidade = (n.t === 'numero' || n.t === 'anel') && n.unidade ? n.unidade : info?.unit;
    const texto = v === null ? 'Sem dados' : formatarNumero(v, n.t === 'numero' && n.casas === 1 ? 1 : daily === 'mean' ? 1 : 0);
    if (n.t === 'anel') { const meta = n.meta ?? null; return { k: 'progresso', valor: v, meta, fraccao: v !== null && meta ? Math.max(0, Math.min(1, v / meta)) : 0, texto, unidade }; }
    if (n.t === 'texto') return { k: 'texto', texto: v === null ? 'Sem dados' : `${texto} ${unidade ?? ''}`.trim() };
    return { k: 'numero', valor: v, texto, unidade };
  }
  if (r.k !== 'ferramenta' || f.k !== 'ferramenta') return { k: 'nada', texto: '' };
  const hint = CAMPOS[f.nome] ?? {};
  const data = r.data as Record<string, unknown> | undefined;
  if (n.t === 'lista') {
    const itens = r.ok ? itensDe(data, r.texto, n.max ?? 3, f.campo ?? hint.lista) : [];
    return { k: 'itens', itens, vazio: r.texto || 'Nada para mostrar.' };
  }
  if (n.t === 'interruptor') {
    const est = valorDe(data, f.campo ?? hint.estado);
    const disponivel = r.ok && (data as { disponivel?: unknown } | undefined)?.disponivel !== false;
    return { k: 'estado', ligado: typeof est === 'boolean' ? est : null, disponivel, texto: r.texto };
  }
  if (n.t === 'numero' || n.t === 'anel') {
    const v = r.ok ? num(valorDe(data, f.campo ?? hint.numero)) : null;
    const unidade = n.unidade ?? hint.unidade;
    const texto = v === null ? (r.ok ? 'Sem dados' : 'Indisponível') : formatarNumero(v, n.t === 'numero' && n.casas === 1 ? 1 : v < 10 && v % 1 ? 1 : 0);
    if (n.t === 'anel') {
      const meta = n.meta ?? (n.metaCampo ? num(valorDe(data, n.metaCampo)) : null);
      return { k: 'progresso', valor: v, meta, fraccao: v !== null && meta ? Math.max(0, Math.min(1, v / meta)) : 0, texto, unidade };
    }
    return { k: 'numero', valor: v, texto, unidade };
  }
  if (n.t === 'texto') {
    if (f.campo) { const v = valorDe(data, f.campo); if (typeof v === 'string' || typeof v === 'number') return { k: 'texto', texto: String(v).slice(0, 160) }; }
    if (hint.titulo && r.ok) {
      const t = valorDe(data, hint.titulo); const d = hint.detalhe ? valorDe(data, hint.detalhe) : undefined;
      if (typeof t === 'string' && t) return { k: 'texto', texto: `${t}${typeof d === 'string' && d ? `, ${d}` : ''}`.slice(0, 160) };
    }
    return { k: 'texto', texto: (r.texto || 'Nada para mostrar.').slice(0, 220) };
  }
  return { k: 'nada', texto: r.texto };
}

/** Frase para o leitor de ecrã com o que a peça mostra agora. */
export function rotuloAcessivel(n: No, v: Valor): string {
  const nome = ('rotulo' in n && n.rotulo) || '';
  switch (v.k) {
    case 'numero': return `${nome} ${v.texto} ${v.unidade ?? ''}`.trim();
    case 'progresso': return `${nome} ${v.texto}${v.meta ? ` de ${formatarNumero(v.meta)}` : ''} ${v.unidade ?? ''}, ${Math.round(v.fraccao * 100)} por cento`.replace(/\s+/g, ' ').trim();
    case 'serie': return `${nome} últimos ${v.valores.length} dias${v.ultimo !== null ? `, hoje ${formatarNumero(v.ultimo)}` : ''}`.trim();
    case 'itens': return v.itens.length ? `${nome} ${v.itens.map((i) => `${i.detalhe ? `${i.detalhe} ` : ''}${i.titulo}`).join('; ')}`.trim() : `${nome} ${v.vazio}`.trim();
    case 'texto': return `${nome} ${v.texto}`.trim();
    case 'estado': return `${nome} ${v.ligado === null ? '' : v.ligado ? 'ligado' : 'desligado'}`.trim();
    default: return nome || v.texto;
  }
}

/** Intervalo de actualização: com hora ao segundo nunca; hora ao minuto; métricas e ferramentas de 5 em 5 minutos. */
export function intervaloDe(e: Pick<Espec, 'raiz'>): { tique: 60000 | null; dados: number | null } {
  const f = fontesDe(e);
  const temHora = f.some((x) => x.k === 'hora' || x.k === 'data') || folhas(e.raiz).some((x) => x.t === 'temporizador');
  const temDados = f.some((x) => x.k === 'metrica' || x.k === 'ferramenta');
  return { tique: temHora ? 60000 : null, dados: temDados ? 5 * 60000 : null };
}


