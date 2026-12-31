import { fold } from './texto';
import { registerTool, getTool } from './tools';

/*
 * Índice local sobre os dados da própria pessoa, sem rede nem modelo: notas, tarefas, agenda, despesas, treinos,
 * métricas de saúde, ficheiros e conversas (só nomes e datas). Cada app regista uma fonte (registarFonte) que lê
 * os seus registos; o índice junta-os e procura com BM25 (pontuação clássica de pesquisa por palavras, com raízes
 * curtas em português e o título a contar a dobrar).
 *
 * A ferramenta dados.registos.procurar responde a "o que escrevi sobre o judo", "onde guardei o contrato",
 * "quanto gastei em combustível este mês" e "quando foi o último treino de pernas" com os registos encontrados e
 * a fonte de cada um. A frase da resposta é montada a partir desses registos; o modelo nunca a escreve sozinho.
 */

export type Doc = {
  id: string;
  titulo: string;
  texto: string;
  /** Data do registo (ms). */
  t?: number;
  /** Valor numérico (despesas): permite somar. */
  valor?: number;
  unidade?: string;
  abrir?: { module: string; screen?: string; params?: Record<string, unknown> };
};
export type Fonte = { id: string; nome: string; app: string; ler: () => Promise<Doc[]> };
export type DocFonte = Doc & { fonte: string; fonteNome: string; app: string };
export type Achado = { doc: DocFonte; score: number };

const fontes = new Map<string, Fonte>();
/** Regista (ou substitui) uma fonte de registos para o índice. */
export function registarFonte(f: Fonte) { fontes.set(f.id, f); cache = null; }
export function listarFontes(): Fonte[] { return [...fontes.values()]; }

// ------------------------------------------------------------------ texto

const VAZIAS = new Set(('a o os as um uma uns umas de do da dos das em no na nos nas por para pra com sem que se e ou mas nao me te lhe meu minha meus minhas '
  + 'seu sua eu tu ele ela isto isso este esta esse essa como quando onde qual quais ja foi ser tem ter vai sobre ao aos ate entre o que e que tenho fiz '
  + 'escrevi anotei guardei pus quanto quantos quantas gastei paguei ultimo ultima ultimos ultimas vez notas nota registos registo procura procurar').split(' '));

/** Raiz curta: sem acentos, sem plural, até 6 letras ("combustível" e "combustíveis" coincidem). */
export function raiz(w: string): string {
  if (/^\d+$/.test(w)) return w;
  let r = w;
  if (r.length > 4 && /oes$/.test(r)) r = r.slice(0, -3);
  else if (r.length > 4 && /(es|s)$/.test(r)) r = r.replace(/(es|s)$/, '');
  return r.slice(0, 6);
}

export function termos(texto: string): string[] {
  return fold(texto).split(/[^a-z0-9]+/).filter((w) => w && (w.length >= 2 || /^\d$/.test(w)) && !VAZIAS.has(w)).map(raiz);
}

// ------------------------------------------------------------------ BM25

const K1 = 1.2, B = 0.75;
export class Indice {
  private docs: DocFonte[];
  private tf: Map<string, number>[] = [];
  private len: number[] = [];
  private df = new Map<string, number>();
  private avg = 1;
  constructor(docs: DocFonte[]) {
    this.docs = docs;
    for (const d of docs) {
      const ts = [...termos(d.titulo), ...termos(d.titulo), ...termos(d.texto)];
      const m = new Map<string, number>();
      for (const t of ts) m.set(t, (m.get(t) ?? 0) + 1);
      this.tf.push(m);
      this.len.push(ts.length || 1);
      for (const t of m.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    this.avg = this.len.reduce((s, x) => s + x, 0) / Math.max(1, this.len.length);
  }
  get tamanho() { return this.docs.length; }
  /** Os k registos mais relevantes (pontuação acima de zero), os mais recentes primeiro em caso de empate. */
  procurar(q: string, k = 8, filtro?: (d: DocFonte) => boolean): Achado[] {
    const qs = [...new Set(termos(q))];
    if (!qs.length) return [];
    const N = this.docs.length;
    const out: Achado[] = [];
    for (let i = 0; i < N; i++) {
      const d = this.docs[i];
      if (filtro && !filtro(d)) continue;
      let s = 0;
      for (const t of qs) {
        const f = this.tf[i].get(t);
        if (!f) continue;
        const df = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        s += idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * this.len[i]) / this.avg)));
      }
      if (s > 0) out.push({ doc: d, score: s });
    }
    return out.sort((a, b) => b.score - a.score || (b.doc.t ?? 0) - (a.doc.t ?? 0)).slice(0, k);
  }
}

// ------------------------------------------------------------------ leitura das fontes

let cache: { at: number; indice: Indice } | null = null;
const CACHE_MS = 60_000;
export function limparCacheIndice() { cache = null; }

function comTempo<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const id = setTimeout(() => resolve(fallback), ms);
    p.then((v) => { clearTimeout(id); resolve(v); }, () => { clearTimeout(id); resolve(fallback); });
  });
}

/** Lê todas as fontes (3 s no máximo cada uma) e monta o índice; fica um minuto em memória. */
export async function indiceActual(now = Date.now()): Promise<Indice> {
  if (cache && now - cache.at < CACHE_MS) return cache.indice;
  const lidos = await Promise.all(listarFontes().map(async (f) => {
    const docs = await comTempo(f.ler().catch(() => [] as Doc[]), 3000, [] as Doc[]);
    return (Array.isArray(docs) ? docs : []).slice(0, 2000).filter((d) => d && (d.titulo || d.texto)).map((d) => ({ ...d, titulo: String(d.titulo ?? ''), texto: String(d.texto ?? ''), fonte: f.id, fonteNome: f.nome, app: f.app }));
  }));
  const indice = new Indice(lidos.flat());
  cache = { at: now, indice };
  return indice;
}

// ------------------------------------------------------------------ respostas

export type Periodo = 'hoje' | 'ontem' | 'semana' | 'mes' | '30dias' | 'ano';
export const PERIODOS_REG: Periodo[] = ['hoje', 'ontem', 'semana', 'mes', '30dias', 'ano'];
const DIA = 86_400_000;
export function intervaloReg(p: Periodo, now: number): { de: number; ate: number } {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  const hoje = d.getTime();
  if (p === 'hoje') return { de: hoje, ate: hoje + DIA };
  if (p === 'ontem') return { de: hoje - DIA, ate: hoje };
  if (p === 'semana') return { de: hoje - ((d.getDay() + 6) % 7) * DIA, ate: hoje + DIA };
  if (p === 'mes') return { de: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), ate: hoje + DIA };
  if (p === 'ano') return { de: new Date(d.getFullYear(), 0, 1).getTime(), ate: hoje + DIA };
  return { de: hoje - 29 * DIA, ate: hoje + DIA };
}
const PER_TXT: Record<Periodo, string> = { hoje: 'Hoje', ontem: 'Ontem', semana: 'Esta semana', mes: 'Este mês', '30dias': 'Nos últimos 30 dias', ano: 'Este ano' };

const p2 = (n: number) => String(n).padStart(2, '0');
export const dataCurta = (t: number) => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`; };
/** Número em português, com espaço nos milhares ("12 500"). */
export const numPt = (n: number) => { const [i, dec] = (Math.round(n * 100) / 100).toString().split('.'); return `${i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${dec ? `,${dec}` : ''}`; };
const corta = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 3).trim()}...` : t; };

export type Pedido = { pesquisa: string; tipo?: 'lista' | 'soma' | 'ultimo'; periodo?: Periodo; fonte?: string };

/** Procura e monta a resposta, sempre a partir dos registos encontrados, com a fonte de cada um. */
export async function responderRegistos(p: Pedido, now = Date.now()) {
  const ix = await indiceActual(now);
  const per = p.periodo ? intervaloReg(p.periodo, now) : null;
  const fonte = p.fonte ? fold(p.fonte) : null;
  const filtro = (d: DocFonte) => (!per || (d.t !== undefined && d.t >= per.de && d.t < per.ate)) && (!fonte || fold(d.fonte) === fonte || fold(d.fonteNome) === fonte);
  const achados = ix.procurar(p.pesquisa, p.tipo === 'soma' ? 200 : 8, filtro);
  const q = p.pesquisa.trim();
  if (!ix.tamanho) return { ok: false, text: 'Ainda não há registos no telefone para procurar.', achados };
  if (!achados.length) return { ok: true, text: `Não encontrei registos sobre "${q}"${p.periodo ? ` (${PER_TXT[p.periodo].toLowerCase()})` : ''}.`, achados };
  const fontesTxt = [...new Set(achados.map((a) => a.doc.fonteNome))].join(', ');
  if (p.tipo === 'soma') {
    const com = achados.filter((a) => typeof a.doc.valor === 'number');
    if (com.length) {
      const total = com.reduce((s, a) => s + (a.doc.valor ?? 0), 0);
      const un = com[0].doc.unidade ? ` ${com[0].doc.unidade}` : '';
      const partes = com.slice(0, 5).sort((a, b) => (a.doc.t ?? 0) - (b.doc.t ?? 0)).map((a) => `${numPt(a.doc.valor!)}${un}${a.doc.t ? ` (${dataCurta(a.doc.t)})` : ''}`);
      const head = p.periodo ? `${PER_TXT[p.periodo]} gastou` : 'Gastou';
      return { ok: true, text: `${head} ${numPt(total)}${un} em ${q}: ${partes.join(', ')}${com.length > 5 ? ` e mais ${com.length - 5}` : ''}. Fonte: ${fontesTxt}.`, achados: com };
    }
  }
  if (p.tipo === 'ultimo') {
    // Entre os que respondem bem à pesquisa (perto da melhor pontuação), o mais recente.
    const max = achados[0].score;
    const ord = achados.filter((a) => a.doc.t && a.score >= max * 0.75).sort((a, b) => (b.doc.t ?? 0) - (a.doc.t ?? 0));
    const a = ord[0] ?? achados[0];
    return { ok: true, text: `O último foi a ${a.doc.t ? dataCurta(a.doc.t) : 'data desconhecida'}: ${a.doc.titulo}${a.doc.texto ? `, ${corta(a.doc.texto, 120)}` : ''} (${a.doc.fonteNome}).`, achados: [a] };
  }
  const top = achados.slice(0, 3);
  const linhas = top.map((a) => `${a.doc.fonteNome}${a.doc.t ? `, ${dataCurta(a.doc.t)}` : ''}: "${a.doc.titulo}"${a.doc.texto && a.doc.texto !== a.doc.titulo ? `, ${corta(a.doc.texto, 140)}` : ''}`);
  return { ok: true, text: `Encontrei ${achados.length} ${achados.length === 1 ? 'registo' : 'registos'} sobre "${q}". ${linhas.join('. ')}.`, achados: top };
}

// ------------------------------------------------------------------ ferramenta

let feito = false;
/** Regista dados.registos.procurar (pode chamar-se mais de uma vez). */
export function registarFerramentaRegistos() {
  if (feito && getTool('dados.registos.procurar')) return;
  feito = true;
  registerTool({
    name: 'dados.registos.procurar',
    app: 'dados',
    description: 'Procura nos registos da pessoa no telefone: notas, tarefas, agenda, despesas, treinos, saúde, ficheiros e conversas. Responde com os registos e a fonte; soma despesas.',
    params: {
      pesquisa: { type: 'string', description: 'Palavras a procurar, por exemplo judo, contrato ou combustível.', required: true },
      tipo: { type: 'string', description: 'lista (por omissão), soma (somar valores) ou ultimo (o mais recente).', enum: ['lista', 'soma', 'ultimo'] },
      periodo: { type: 'string', description: 'Limitar a um período.', enum: PERIODOS_REG },
      fonte: { type: 'string', description: 'Só uma fonte: notas, tarefas, agenda, despesas, treinos, ficheiros.' },
    },
    risk: 'read',
    examples: ['o que escrevi sobre o judo', 'onde guardei o contrato', 'quanto gastei em combustível este mês'],
    run: async (a) => {
      const tipo = a.tipo === 'soma' || a.tipo === 'ultimo' ? a.tipo : 'lista';
      const periodo = (PERIODOS_REG as string[]).includes(String(a.periodo)) ? (a.periodo as Periodo) : undefined;
      const r = await responderRegistos({ pesquisa: String(a.pesquisa ?? ''), tipo, periodo, fonte: typeof a.fonte === 'string' ? a.fonte : undefined });
      const primeiro = r.achados[0]?.doc.abrir;
      return {
        ok: r.ok,
        text: r.text,
        data: {
          registos: r.achados.slice(0, 5).map((x) => ({ fonte: x.doc.fonteNome, titulo: x.doc.titulo, data: x.doc.t ? dataCurta(x.doc.t) : null, valor: x.doc.valor ?? null })),
          ...(primeiro ? { open: primeiro } : {}),
        },
      };
    },
  });
}
