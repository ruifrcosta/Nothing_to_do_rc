/*
 * Preços dos Mapas (Procurar para comprar, docs/MAPAS.md). Lógica pura, igual em py/mapas/mapas/precos.py e na
 * migração db/neon/015_precos.sql; os vectores de teste saem do Python (precos-vectores.json).
 *
 * Fontes, e nunca preços inventados:
 * - relatos da comunidade: produto, preço pago, quantidade e unidade, lugar, data e, se a pessoa quiser, a fotografia
 *   da etiqueta (fica no telefone);
 * - listas dos comerciantes (formato publicado em docs/MAPAS.md, validado por validarLista), mostradas à parte;
 * - Open Prices (Open Food Facts, ODbL) para produtos com código de barras, quando há dados.
 *
 * Agregação: preço por kg, litro ou unidade; atípicos fora pelo desvio absoluto mediano (MAD); só os relatos dos
 * últimos 30 dias, ou todos até 180 dias marcados como antigos quando não há recentes; mínimo, máximo e mediana.
 */

export type Unidade = 'kg' | 'g' | 'l' | 'ml' | 'un';
export type Base = 'kg' | 'l' | 'un';
export type Fonte = 'comunidade' | 'comerciante' | 'openprices';

export type RelatoPreco = {
  id: string;
  produto: string;
  /** Preço pago, em kwanzas, pela quantidade indicada. */
  preco: number;
  quantidade: number;
  unidade: Unidade;
  /** Lugar: id do OpenStreetMap ("n123", "w45") ou id local. */
  lugar: string;
  lugarNome?: string;
  lat: number;
  lon: number;
  /** Data do preço (ms). */
  data: number;
  /** Quem relatou: id anónimo da conta ou "eu" no telefone. Serve só para contar pessoas distintas. */
  autor: string;
  fonte: Fonte;
  /** Fotografia da etiqueta, só no telefone. */
  foto?: string;
  codigoBarras?: string;
  /** Dados de exemplo (capturas e demonstração), nunca enviados. */
  exemplo?: boolean;
};

export type Agregado = {
  base: Base;
  n: number;
  relatores: number;
  min: number;
  max: number;
  mediana: number;
  /** Data do relato mais recente usado. */
  recente: number;
  /** Nenhum relato dos últimos 30 dias: os números vêm de relatos antigos (até 180 dias). */
  antigo: boolean;
  rejeitados: number;
};

export const DIA_MS = 86_400_000;
export const DIAS_RECENTE = 30;
export const DIAS_MAX = 180;
export const K_PRECOS = 3;
export const MAD_K = 3;
export const MAD_ESCALA = 1.4826;
/** Tolerância mínima à volta da mediana, para não rejeitar 2 600 quando todos os outros dizem 2 500. */
export const TOLERANCIA_MIN = 0.2;
export const PRECO_MAX = 10_000_000;
export const QUANTIDADE_MAX = 1000;

/** Arredondamento a casas decimais, meio para longe de zero (igual em Python com math.floor). */
export function arred(x: number, casas = 2): number {
  const f = 10 ** casas;
  const s = x < 0 ? -1 : 1;
  return (s * Math.floor(Math.abs(x) * f + 0.5)) / f;
}

export const baseDe = (u: Unidade): Base => (u === 'kg' || u === 'g' ? 'kg' : u === 'l' || u === 'ml' ? 'l' : 'un');
const FACTOR: Record<Unidade, number> = { kg: 1, g: 0.001, l: 1, ml: 0.001, un: 1 };

/** Preço por kg, litro ou unidade. null com quantidade ou preço inválidos. */
export function precoPorBase(preco: number, quantidade: number, unidade: Unidade): { valor: number; base: Base } | null {
  if (!(preco > 0) || !(quantidade > 0) || !(unidade in FACTOR)) return null;
  return { valor: arred(preco / (quantidade * FACTOR[unidade]), 2), base: baseDe(unidade) };
}

export function mediana(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Desvio absoluto mediano. */
export const mad = (xs: number[]) => { const m = mediana(xs); return mediana(xs.map((x) => Math.abs(x - m))); };

/** Mediana e limite dos atípicos: max(3 x 1,4826 x MAD, 20% da mediana). null com menos de 3 valores (fica tudo). */
export function limiteAtipicos(xs: number[]): { m: number; limite: number } | null {
  if (xs.length < 3) return null;
  const m = mediana(xs);
  return { m, limite: Math.max(MAD_K * MAD_ESCALA * mad(xs), TOLERANCIA_MIN * m) };
}
const dentro = (x: number, l: { m: number; limite: number } | null) => !l || Math.abs(x - l.m) <= l.limite + 1e-9;

/** Separa os valores atípicos (limiteAtipicos). */
export function semAtipicos(xs: number[]): { mantidos: number[]; rejeitados: number[] } {
  const l = limiteAtipicos(xs);
  const mantidos: number[] = [], rejeitados: number[] = [];
  for (const x of xs) (dentro(x, l) ? mantidos : rejeitados).push(x);
  return { mantidos, rejeitados };
}

/** Agregado de relatos de um produto (num lugar ou numa zona). null sem relatos válidos ou com poucos relatores. */
export function agregar(relatos: RelatoPreco[], agora: number, minRelatores = 1): Agregado | null {
  type Item = { v: number; base: Base; data: number; autor: string };
  const itens: Item[] = [];
  for (const r of relatos) {
    if (r.fonte === 'comerciante') continue;
    const p = precoPorBase(r.preco, r.quantidade, r.unidade);
    if (!p || r.data > agora + 5 * 60_000 || agora - r.data > DIAS_MAX * DIA_MS) continue;
    itens.push({ v: p.valor, base: p.base, data: r.data, autor: r.autor });
  }
  if (!itens.length) return null;
  // Uma só base por agregado: a mais frequente (a do produto).
  const contagem = new Map<Base, number>();
  for (const i of itens) contagem.set(i.base, (contagem.get(i.base) ?? 0) + 1);
  const base = [...contagem.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
  const mesma = itens.filter((i) => i.base === base);
  const recentes = mesma.filter((i) => agora - i.data <= DIAS_RECENTE * DIA_MS);
  const usar = recentes.length ? recentes : mesma;
  // Pessoas distintas contam-se depois de tirar os atípicos, como na vista precos.por_lugar.
  const l = limiteAtipicos(usar.map((i) => i.v));
  const ficam = usar.filter((i) => dentro(i.v, l));
  const relatores = new Set(ficam.map((i) => i.autor)).size;
  if (relatores < minRelatores) return null;
  const mantidos = ficam.map((i) => i.v);
  return {
    base, n: mantidos.length, relatores,
    min: arred(Math.min(...mantidos), 2), max: arred(Math.max(...mantidos), 2), mediana: arred(mediana(mantidos), 2),
    recente: Math.max(...ficam.map((i) => i.data)), antigo: !recentes.length, rejeitados: usar.length - ficam.length,
  };
}

/** Agregados por lugar. */
export function porLugar(relatos: RelatoPreco[], produto: string, agora: number, minRelatores = 1): Map<string, Agregado> {
  const grupos = new Map<string, RelatoPreco[]>();
  for (const r of relatos) if (r.produto === produto) { const g = grupos.get(r.lugar) ?? []; g.push(r); grupos.set(r.lugar, g); }
  const out = new Map<string, Agregado>();
  for (const [l, g] of grupos) { const a = agregar(g, agora, minRelatores); if (a) out.set(l, a); }
  return out;
}

// ------------------------------------------------------------------ ordenar por preço, distância ou valor

export type Oferta = { id: string; distM: number; minutos?: number | null; preco: Agregado | null };
export type ModoOrdem = 'barato' | 'perto' | 'valor';
export type Custos = { quantidadeBase: number; custoKm: number; valorMinuto: number };
export const CUSTOS_OMISSAO: Custos = { quantidadeBase: 1, custoKm: 100, valorMinuto: 0 };
/** Velocidade média para estimar minutos quando não há rota: 25 km/h de carro em Luanda. */
export const KMH_ESTIMADA = 25;

export const minutosEstimados = (distM: number, kmh = KMH_ESTIMADA) => arred((distM / 1000 / kmh) * 60, 1);

/** Custo total de ir comprar: produto mais ida e volta (combustível ou transporte por km e, se quiser, o tempo). */
export function custoTotal(o: Oferta, c: Custos = CUSTOS_OMISSAO): number | null {
  if (!o.preco) return null;
  const km = o.distM / 1000;
  const min = o.minutos ?? minutosEstimados(o.distM);
  return arred(o.preco.mediana * c.quantidadeBase + 2 * km * c.custoKm + 2 * min * c.valorMinuto, 2);
}

/** Ordena as ofertas. Com preço primeiro nos modos barato e valor; os antigos depois dos recentes; desempate por distância e id. */
export function ordenar(ofertas: Oferta[], modo: ModoOrdem, c: Custos = CUSTOS_OMISSAO): Oferta[] {
  const chave = (o: Oferta): number[] => {
    if (modo === 'perto') return [o.distM];
    if (!o.preco) return [2, 0, o.distM];
    const v = modo === 'barato' ? o.preco.mediana : custoTotal(o, c)!;
    return [o.preco.antigo ? 1 : 0, v, o.distM];
  };
  return [...ofertas].sort((a, b) => {
    const ka = chave(a), kb = chave(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

// ------------------------------------------------------------------ texto

const SUFIXO: Record<Base, string> = { kg: 'kg', l: 'l', un: 'unidade' };
export const sufixoBase = (b: Base) => SUFIXO[b];

const milhares = (v: number) => {
  const [int, dec] = Math.abs(v).toFixed(0).split('.');
  return `${v < 0 ? '-' : ''}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${dec ? `,${dec}` : ''}`;
};

/** "2 500 a 3 200 Kz/kg", ou "2 500 Kz/kg" quando só há um valor. Arredonda ao kwanza. */
export function fmtIntervalo(a: Pick<Agregado, 'min' | 'max' | 'base'>): string {
  const lo = Math.round(a.min), hi = Math.round(a.max);
  return `${lo === hi ? milhares(lo) : `${milhares(lo)} a ${milhares(hi)}`} Kz/${SUFIXO[a.base]}`;
}

/** Texto curto para o pino do mapa: "2 500 a 3 200" (a unidade vai no cabeçalho da lista). */
export const fmtPino = (a: Pick<Agregado, 'min' | 'max'>) => {
  const lo = Math.round(a.min), hi = Math.round(a.max);
  return lo === hi ? `${milhares(lo)} Kz` : `${milhares(lo)} a ${milhares(hi)} Kz`;
};

/** "Há 3 dias, 4 relatos" ou "Há 2 meses, 1 relato, antigo". */
export function fmtFrescura(a: Agregado, agora: number): string {
  const dias = Math.max(0, Math.floor((agora - a.recente) / DIA_MS));
  const quando = dias === 0 ? 'Hoje' : dias === 1 ? 'Ontem' : dias < 60 ? `Há ${dias} dias` : `Há ${Math.floor(dias / 30)} meses`;
  return `${quando}, ${a.n} ${a.n === 1 ? 'relato' : 'relatos'}${a.relatores > 1 ? ` de ${a.relatores} pessoas` : ''}${a.antigo ? ', antigo' : ''}`;
}

// ------------------------------------------------------------------ validação

export type Erro = string;

/** Relato escrito pela pessoa: erros em português, ou lista vazia. */
export function validarRelato(r: Partial<RelatoPreco>, agora: number, produtosConhecidos: string[]): Erro[] {
  const e: Erro[] = [];
  if (!r.produto || !produtosConhecidos.includes(r.produto)) e.push('Escolha o produto da lista.');
  if (!(typeof r.preco === 'number' && r.preco > 0 && r.preco <= PRECO_MAX)) e.push('Escreva o preço pago, em kwanzas.');
  if (!(typeof r.quantidade === 'number' && r.quantidade > 0 && r.quantidade <= QUANTIDADE_MAX)) e.push('Escreva a quantidade, por exemplo 1 ou 25.');
  if (!r.unidade || !(r.unidade in FACTOR)) e.push('Escolha a unidade.');
  if (!r.lugar || typeof r.lat !== 'number' || typeof r.lon !== 'number' || Math.abs(r.lat) > 90 || Math.abs(r.lon) > 180) e.push('Escolha a loja no mapa.');
  if (typeof r.data !== 'number' || r.data > agora + 5 * 60_000) e.push('A data não pode ser no futuro.');
  else if (agora - r.data > DIAS_MAX * DIA_MS) e.push('Só se aceitam preços dos últimos 6 meses.');
  return e;
}

/** Um preço muito longe da mediana da zona pede confirmação antes de guardar (erro de zeros a mais ou a menos). */
export function foraDoComum(valorBase: number, zona: Agregado | null): boolean {
  if (!zona || zona.n < K_PRECOS) return false;
  return valorBase > zona.mediana * 3 || valorBase < zona.mediana / 3;
}

// ------------------------------------------------------------------ listas dos comerciantes

export type ItemLista = { produto: string; nome: string; preco: number; quantidade: number; unidade: Unidade; codigoBarras?: string; promocao?: boolean; stock?: 'ha' | 'pouco' | 'esgotado' };
export type ListaComerciante = {
  versao: 1;
  comerciante: { nome: string; osm?: string; lat: number; lon: number; telefone?: string; site?: string };
  moeda: 'AOA';
  actualizado: string;
  validade: string;
  entrega?: { raioKm: number; preco: number };
  itens: ItemLista[];
};

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Valida uma lista publicada por um comerciante (docs/MAPAS.md). Devolve a lista limpa e os erros. */
export function validarLista(v: unknown, produtosConhecidos: string[]): { lista: ListaComerciante | null; erros: Erro[] } {
  const e: Erro[] = [];
  const x = v as ListaComerciante;
  if (!x || typeof x !== 'object') return { lista: null, erros: ['A lista não é um objecto JSON.'] };
  if (x.versao !== 1) e.push('versao tem de ser 1.');
  if (x.moeda !== 'AOA') e.push('moeda tem de ser AOA (kwanzas).');
  const c = x.comerciante;
  if (!c || typeof c.nome !== 'string' || !c.nome.trim() || typeof c.lat !== 'number' || typeof c.lon !== 'number' || Math.abs(c.lat) > 90 || Math.abs(c.lon) > 180) e.push('comerciante precisa de nome, lat e lon.');
  if (c?.osm !== undefined && !/^[nwr]\d+$/.test(String(c.osm))) e.push('comerciante.osm tem a forma n123, w123 ou r123.');
  if (!DATA_RE.test(String(x.actualizado)) || !DATA_RE.test(String(x.validade)) || String(x.validade) < String(x.actualizado)) e.push('actualizado e validade são datas AAAA-MM-DD, com a validade depois.');
  if (!Array.isArray(x.itens) || !x.itens.length || x.itens.length > 2000) e.push('itens tem de ter entre 1 e 2000 produtos.');
  const itens: ItemLista[] = [];
  (Array.isArray(x.itens) ? x.itens : []).forEach((i, k) => {
    const ok = i && produtosConhecidos.includes(i.produto) && typeof i.nome === 'string' && i.nome.trim().length > 0
      && typeof i.preco === 'number' && i.preco > 0 && i.preco <= PRECO_MAX && typeof i.quantidade === 'number' && i.quantidade > 0 && i.quantidade <= QUANTIDADE_MAX
      && i.unidade in FACTOR && (i.codigoBarras === undefined || /^\d{8,14}$/.test(String(i.codigoBarras)))
      && (i.stock === undefined || ['ha', 'pouco', 'esgotado'].includes(i.stock));
    if (ok) itens.push({ produto: i.produto, nome: i.nome.trim(), preco: i.preco, quantidade: i.quantidade, unidade: i.unidade, ...(i.codigoBarras ? { codigoBarras: String(i.codigoBarras) } : {}), ...(i.promocao ? { promocao: true } : {}), ...(i.stock ? { stock: i.stock } : {}) });
    else e.push(`itens[${k}] inválido.`);
  });
  if (e.length) return { lista: null, erros: e };
  return { lista: { ...x, comerciante: { ...c, nome: c.nome.trim() }, itens }, erros: [] };
}

/** Preço de um produto numa lista válida (o mais barato por base), para mostrar ao lado do da comunidade. */
export function precoDaLista(l: ListaComerciante, produto: string, hoje: string): { valor: number; base: Base; nome: string; promocao: boolean; esgotado: boolean } | null {
  if (hoje > l.validade) return null;
  let melhor: { valor: number; base: Base; nome: string; promocao: boolean; esgotado: boolean } | null = null;
  for (const i of l.itens) {
    if (i.produto !== produto) continue;
    const p = precoPorBase(i.preco, i.quantidade, i.unidade);
    if (p && (!melhor || p.valor < melhor.valor)) melhor = { ...p, nome: i.nome, promocao: !!i.promocao, esgotado: i.stock === 'esgotado' };
  }
  return melhor;
}

// ------------------------------------------------------------------ Open Prices (Open Food Facts)

/** Preços do Open Prices para um código de barras, em kwanzas. Parâmetros a confirmar em prices.openfoodfacts.org/api/docs. */
export const urlOpenPrices = (codigo: string) => `https://prices.openfoodfacts.org/api/v1/prices?product_code=${encodeURIComponent(codigo)}&currency=AOA&order_by=-date&size=50`;

type PrecoOP = { id?: number; price?: number; currency?: string; date?: string; price_per?: string; location_osm_id?: number; location_osm_type?: string; location?: { osm_name?: string; osm_lat?: number; osm_lon?: number } };
/** Converte a resposta do Open Prices em relatos (só kwanzas, com data e posição). O preço é por unidade do produto. */
export function lerOpenPrices(r: { items?: PrecoOP[] } | null | undefined, produto: string, codigo: string): RelatoPreco[] {
  const out: RelatoPreco[] = [];
  for (const i of r?.items ?? []) {
    const data = Date.parse(String(i.date ?? ''));
    const lat = i.location?.osm_lat, lon = i.location?.osm_lon;
    if (i.currency !== 'AOA' || !(Number(i.price) > 0) || !Number.isFinite(data) || typeof lat !== 'number' || typeof lon !== 'number') continue;
    const tipo = String(i.location_osm_type ?? '').toUpperCase();
    const unidade: Unidade = i.price_per === 'KILOGRAM' ? 'kg' : 'un';
    out.push({
      id: `op-${i.id ?? out.length}`, produto, preco: Number(i.price), quantidade: 1, unidade,
      lugar: i.location_osm_id ? `${tipo === 'WAY' ? 'w' : tipo === 'RELATION' ? 'r' : 'n'}${i.location_osm_id}` : `op-${lat},${lon}`,
      lugarNome: i.location?.osm_name, lat, lon, data, autor: `op-${i.id ?? out.length}`, fonte: 'openprices', codigoBarras: codigo,
    });
  }
  return out;
}
