/*
 * Intenção de compra em português corrente, sem rede e sem modelo (docs/MAPAS.md, Procurar para comprar).
 *
 * "quero comprar carne", "onde há pão barato", "farmácia aberta agora", "arroz 25 kg", "gasolina",
 * "cabeleireiro perto", "uma botija de gás até 12 mil kz" dão o produto (ou o tipo de lugar), a quantidade, o preço
 * máximo e as restrições (barato, aberto agora, perto, entrega). O dicionário está em produtos.ts.
 *
 * O modelo do telefone só entra para frases que o dicionário não conhece, e a resposta dele é validada contra o
 * mesmo dicionário (validarSugestao): um nome que não exista aqui não passa.
 */
import { fold } from '@nothing/core/texto';
import { CATEGORIAS, LUGARES, PRODUTOS, categoria, type Produto } from './produtos';

export type UnidadeQt = 'kg' | 'g' | 'l' | 'ml' | 'un';
export type Quantidade = { valor: number; unidade: UnidadeQt };
export type Restricoes = { barato: boolean; abertoAgora: boolean; perto: boolean; entrega: boolean };
export type Intencao = {
  texto: string;
  tipo: 'produto' | 'lugar' | 'desconhecido';
  produto: Produto | null;
  /** Outros produtos da mesma frase ("arroz e feijão"). */
  outros: Produto[];
  /** Categoria de lugar pedida pelo nome ("farmácia", "shoprite"). */
  lugar: string | null;
  /** Categorias a procurar no mapa, da mais provável para a menos provável. */
  categorias: string[];
  quantidade: Quantidade | null;
  precoMax: number | null;
  restricoes: Restricoes;
  /** Expressou vontade de comprar ou de saber o preço. */
  comprar: boolean;
  /** Palavras que ficaram por perceber. */
  resto: string;
};

const NUMEROS: Record<string, number> = {
  meio: 0.5, meia: 0.5, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, doze: 12, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cem: 100,
};
const NUM = `(\\d+(?:[.,]\\d+)?|${Object.keys(NUMEROS).join('|')})`;
const UNIDADES: [RegExp, UnidadeQt, number][] = [
  [/^(kg|kgs|quilos?|kilos?|quilogramas?|kilogramas?)$/, 'kg', 1],
  [/^(g|gr|grs|gramas?)$/, 'g', 1],
  [/^(l|lt|lts|litros?)$/, 'l', 1],
  [/^(ml|mililitros?)$/, 'ml', 1],
  [/^(duzias?)$/, 'un', 12],
  [/^(grades?)$/, 'un', 24],
  [/^(unidades?|un|pecas?)$/, 'un', 1],
];
const UNIDADE_RE = /(kg|kgs|quilos?|kilos?|quilogramas?|kilogramas?|g|gr|grs|gramas?|l|lt|lts|litros?|ml|mililitros?|duzias?|grades?|unidades?|un|pecas?)/;
/** Embalagens ditas sem peso ("um saco de arroz", "uma botija de gás"): usam a embalagem do produto quando existe. */
const EMBALAGENS = /\b(sacos?|botijas?|bilhas?|garrafoes?|caixas?|bandejas?|cartoes?|pacotes?|latas?|garrafas?)\b/;

const lerNumero = (s: string): number => (s in NUMEROS ? NUMEROS[s] : Number(s.replace(',', '.')));

const RESTRICOES: [keyof Restricoes, RegExp][] = [
  ['barato', /\b(mais barat[oa]s?|barat[oa]s?|em conta|mais em conta|economic[oa]s?|menor preco|preco baixo|precos baixos|promoc\w*|descontos?|saldos de precos)\b/g],
  ['abertoAgora', /\b(abert[oa]s? agora|abert[oa]s?|agora|neste momento|24 horas|24h|de noite|a noite|de madrugada|ao domingo|aos domingos)\b/g],
  ['perto', /\b(mais perto|perto de mim|perto daqui|perto|proxim[oa]s?|por aqui|aqui perto|ao pe|nas redondezas|na zona|no bairro|vizinhanca)\b/g],
  ['entrega', /\b(entregas?|entregam|entregar|delivery|ao domicilio|em casa|trazer a casa|levar a casa)\b/g],
];
const VERBOS = /\b(quero comprar|queria comprar|preciso de comprar|preciso comprar|vou comprar|gostaria de comprar|onde (ha|tem|compro|comprar|posso comprar|se compra|encontro|se encontra|vendem|vende|e que vendem|fica|ficam|esta|estao)|quanto custam?|quanto e|quanto esta|quanto estao|qual o preco|preco d[aoe]s?|precos d[aoe]s?|preco|precos|compro|comprar|quero|queria|preciso de|preciso|procuro|procurar|encontrar|tem|ha|vende-se|vendem|vende|mostra|mostrar|ver|lojas? (de|que vendem|com))\b/g;
const COMPRA = /\b(compr\w*|preco|precos|custa|custam|quanto|vende|vendem|vende-se|barat\w*)\b/;
const VAZIAS = new Set(['o', 'a', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'um', 'uma', 'uns', 'umas', 'para', 'pra', 'no', 'na', 'nos', 'nas', 'em', 'com', 'e', 'ou', 'que', 'me', 'eu', 'mim', 'se', 'por', 'favor', 'faz', 'onde', 'qual', 'quais', 'algum', 'alguma', 'bom', 'boa', 'bons', 'boas', 'melhor', 'loja', 'lojas', 'sitio', 'lugar', 'lugares', 'hoje', 'kz', 'kwanzas', 'akz', 'mil', 'fresco', 'fresca', 'frescos', 'frescas', 'qualidade', 'sff', 'pf']);

type Entrada = { frase: string; toks: number; produto?: Produto; lugar?: string };
let INDICE: Entrada[] | null = null;
function indice(): Entrada[] {
  if (INDICE) return INDICE;
  const out: Entrada[] = [];
  for (const p of PRODUTOS) for (const s of [p.nome, ...p.sinonimos]) { const f = fold(s).replace(/-/g, ' '); out.push({ frase: f, toks: f.split(' ').length, produto: p }); }
  for (const l of LUGARES) for (const s of l.palavras) { const f = fold(s); out.push({ frase: f, toks: f.split(' ').length, lugar: l.cat }); }
  for (const c of CATEGORIAS) for (const s of [c.nome, c.plural]) { const f = fold(s); out.push({ frase: f, toks: f.split(' ').length, lugar: c.id }); }
  INDICE = out;
  return out;
}

/** Distância de edição limitada (Levenshtein), para erros de uma letra ("carnne", "farmacai"). */
export function edicao(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let antes: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let melhor = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // Troca de duas letras seguidas conta como um erro ("farmacai").
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], antes[j - 2] + 1);
      melhor = Math.min(melhor, cur[j]);
    }
    if (melhor > max) return max + 1;
    antes = prev;
    prev = cur;
  }
  return prev[b.length];
}

const singular = (t: string) => (t.length > 4 && t.endsWith('es') && !t.endsWith('ques') ? t.slice(0, -2) : t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t);

/** Procura a frase do dicionário que cobre mais palavras a partir da posição i. */
function casar(toks: string[], i: number): { e: Entrada; n: number } | null {
  const idx = indice();
  for (let n = Math.min(4, toks.length - i); n >= 1; n--) {
    const frase = toks.slice(i, i + n).join(' ');
    const sing = toks.slice(i, i + n).map(singular).join(' ');
    const exacta = idx.find((e) => e.toks === n && (e.frase === frase || e.frase === sing || singular(e.frase) === sing));
    if (exacta) return { e: exacta, n };
    if (n === 1 && frase.length >= 5) {
      const perto = idx.filter((e) => e.toks === 1 && e.frase.length >= 5).map((e) => ({ e, d: edicao(frase, e.frase, 1) })).filter((x) => x.d <= 1);
      if (perto.length) return { e: perto[0].e, n: 1 };
    }
  }
  return null;
}

export function lerIntencao(textoOriginal: string): Intencao {
  let t = ` ${fold(textoOriginal).replace(/[?!;:"()]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const restricoes: Restricoes = { barato: false, abertoAgora: false, perto: false, entrega: false };
  const comprar = COMPRA.test(t);

  // Preço máximo: "até 5000 kz", "no máximo 3 mil", "menos de 2.500 kwanzas".
  let precoMax: number | null = null;
  t = t.replace(/\b(ate|menos de|no maximo|maximo|abaixo de)\s+(\d[\d. ]*(?:,\d+)?)\s*(mil)?\s*(kz|kwanzas|akz)?\b/g, (m, _a, n: string, mil?: string, kz?: string) => {
    if (!mil && !kz) return m;
    const v = Number(n.replace(/[. ]/g, '').replace(',', '.')) * (mil ? 1000 : 1);
    if (Number.isFinite(v) && v > 0) precoMax = Math.round(v);
    return ' ';
  });

  for (const [k, re] of RESTRICOES) t = t.replace(re, () => { restricoes[k] = true; return ' '; });

  // Quantidade: "25 kg", "25kg", "1,5 litros", "meio quilo", "uma dúzia", "uma grade".
  let quantidade: Quantidade | null = null;
  const reQt = new RegExp(`\\b${NUM}\\s*${UNIDADE_RE.source}\\b`, 'g');
  t = t.replace(reQt, (m, n: string, u: string) => {
    if (quantidade) return m;
    const un = UNIDADES.find(([re]) => re.test(u));
    const v = lerNumero(n);
    if (!un || !Number.isFinite(v) || v <= 0) return m;
    quantidade = { valor: Math.round(v * un[2] * 1000) / 1000, unidade: un[1] };
    return ' ';
  });
  // "duzia" e "grade" sem número: uma.
  if (!quantidade) t = t.replace(/\b(duzia|grade)\b/, (_m, u: string) => { quantidade = { valor: u === 'duzia' ? 12 : 24, unidade: 'un' }; return ' '; });
  const embalagem = EMBALAGENS.exec(t);
  const numSolto = /\b(\d+)\b/.exec(t);

  t = t.replace(VERBOS, ' ');
  const toks = t.split(' ').filter(Boolean);

  const produtos: Produto[] = [];
  let lugar: string | null = null;
  const resto: string[] = [];
  for (let i = 0; i < toks.length;) {
    const c = VAZIAS.has(toks[i]) || /^\d+$/.test(toks[i]) || EMBALAGENS.test(` ${toks[i]} `) ? null : casar(toks, i);
    if (!c) {
      if (!VAZIAS.has(toks[i]) && !/^\d+$/.test(toks[i]) && !EMBALAGENS.test(` ${toks[i]} `)) resto.push(toks[i]);
      i++;
      continue;
    }
    if (c.e.produto && !produtos.includes(c.e.produto)) produtos.push(c.e.produto);
    if (c.e.lugar && !lugar) lugar = c.e.lugar;
    i += c.n;
  }
  const produto = produtos[0] ?? null;

  // Embalagem sem peso ou número solto: usa a embalagem comum do produto ("um saco de arroz" é 25 kg).
  if (!quantidade && produto) {
    if (embalagem && produto.embalagem) quantidade = { valor: produto.embalagem.qt, unidade: produto.embalagem.un as UnidadeQt };
    else if (numSolto && produto.unidade === 'un') quantidade = { valor: Number(numSolto[1]), unidade: 'un' };
  }

  const categorias: string[] = [];
  const junta = (ids: string[]) => { for (const id of ids) if (categoria(id) && !categorias.includes(id)) categorias.push(id); };
  if (lugar) junta([lugar]);
  else for (const p of produtos) junta(p.onde);

  return {
    texto: textoOriginal.trim(),
    tipo: produto ? 'produto' : lugar ? 'lugar' : 'desconhecido',
    produto, outros: produtos.slice(1), lugar, categorias, quantidade, precoMax, restricoes,
    comprar: comprar || !!produto,
    resto: resto.join(' '),
  };
}

/** Quantidade legível: "25 kg", "1,5 l", "12 unidades". */
export function fmtQuantidade(q: Quantidade): string {
  const v = String(q.valor).replace('.', ',');
  return q.unidade === 'un' ? `${v} ${q.valor === 1 ? 'unidade' : 'unidades'}` : `${v} ${q.unidade}`;
}

/** Resumo da intenção para o cabeçalho da lista ("Carne, barato, aberto agora"). */
export function resumoIntencao(i: Intencao): string {
  const partes: string[] = [];
  if (i.produto) partes.push([i.produto, ...i.outros].map((p) => p.nome).join(' e '));
  else if (i.lugar) partes.push(categoria(i.lugar)!.plural);
  if (i.quantidade) partes.push(fmtQuantidade(i.quantidade));
  if (i.precoMax) partes.push(`até ${fmtKz(i.precoMax)}`);
  if (i.restricoes.barato) partes.push('mais barato');
  if (i.restricoes.abertoAgora) partes.push('aberto agora');
  if (i.restricoes.perto) partes.push('perto');
  if (i.restricoes.entrega) partes.push('com entrega');
  return partes.join(', ');
}

/** Kwanzas com espaço nos milhares: "2 500 Kz". */
export function fmtKz(v: number, casas = 0): string {
  if (!Number.isFinite(v)) return '';
  const neg = v < 0;
  const [int, dec] = Math.abs(v).toFixed(casas).split('.');
  const mil = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '-' : ''}${mil}${dec && Number(dec) > 0 ? `,${dec}` : ''} Kz`;
}

// ------------------------------------------------------------------ ajuda do modelo do telefone (opcional)

export type Sugestao = { produto?: string | null; categoria?: string | null };
/** Esquema para askStructured: o modelo escolhe um nome da lista ou nada. */
export function esquemaSugestao() {
  return {
    type: 'object', additionalProperties: false, required: ['produto', 'categoria'],
    properties: {
      produto: { type: ['string', 'null'], description: 'Nome do produto em português, do dicionário, ou null.' },
      categoria: { type: ['string', 'null'], enum: [...CATEGORIAS.map((c) => c.id), null] },
    },
  };
}
export const INSTRUCAO_SUGESTAO = `A pessoa quer encontrar algo para comprar ou um lugar num mapa de Angola. Produtos conhecidos: ${PRODUTOS.map((p) => p.nome).join(', ')}. Responde com o produto mais próximo desta lista, ou com a categoria de lugar, ou null. Não inventes produtos.`;

/** Aceita a resposta do modelo só se bater com o dicionário; devolve a intenção corrigida ou null. */
export function validarSugestao(base: Intencao, s: Sugestao | null | undefined): Intencao | null {
  if (!s) return null;
  if (s.produto) {
    const i = lerIntencao(String(s.produto));
    if (i.produto) return { ...base, tipo: 'produto', produto: i.produto, categorias: [...i.produto.onde], comprar: true };
  }
  if (s.categoria && categoria(String(s.categoria))) return { ...base, tipo: 'lugar', lugar: String(s.categoria), categorias: [String(s.categoria)] };
  return null;
}
