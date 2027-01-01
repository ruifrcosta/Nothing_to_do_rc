import {
  COMPONENTES, CONTENTORES, ESPEC_VERSAO, LIMITES, MINIMO, eContentor, folhas,
  type Accao, type Args, type Componente, type Espec, type Fonte, type No, type Tamanho,
} from './espec';
import { argsValidos, ferramentaDe, metricaDe, serveAccao, serveLeitura, type Catalogo } from './catalogo';

/*
 * Validação de cada especificação, venha do modelo, das regras, de um código partilhado ou da biblioteca.
 * Regras: esquema fechado, ligações só a métricas e ferramentas que existem neste telefone, fontes só de leitura,
 * acções nunca internas, textos e números cortados, tamanho dentro da grelha. Uma peça inválida sai e fica um aviso;
 * a especificação só é recusada quando não sobra nenhuma peça.
 */

export type Validacao = { ok: true; espec: Espec; avisos: string[] } | { ok: false; erros: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const SEM_CONTROLO = /[\u0000-\u001f\u007f\u2013\u2014\u00b7\u00ab\u00bb]/g;
/** Texto limpo: sem caracteres de controlo nem travessões, espaços juntos, cortado. */
export function limparTexto(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(SEM_CONTROLO, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const inteiro = (v: unknown, a: number, b: number, omissao: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), a, b) : omissao);

function limparArgs(v: unknown): Args | undefined {
  if (!isObj(v)) return undefined;
  const out: Args = {};
  for (const [k, x] of Object.entries(v).slice(0, LIMITES.args)) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(k)) continue;
    if (typeof x === 'string') out[k] = x.slice(0, 120);
    else if (typeof x === 'number' && Number.isFinite(x)) out[k] = x;
    else if (typeof x === 'boolean') out[k] = x;
  }
  return Object.keys(out).length ? out : undefined;
}

const CAMPO = /^[a-zA-Z][a-zA-Z0-9]{0,30}$/;

function validarFonte(v: unknown, cat: Catalogo, avisos: string[]): Fonte | null {
  if (!isObj(v)) return null;
  if (v.k === 'hora') return { k: 'hora' };
  if (v.k === 'data') return { k: 'data' };
  if (v.k === 'metrica') {
    const id = typeof v.id === 'string' ? v.id : '';
    if (!metricaDe(cat, id)) { avisos.push(`Não há a métrica ${id || 'sem nome'} neste telefone.`); return null; }
    const agg = v.agg === 'ultimo' || v.agg === 'media7' ? v.agg : v.agg === 'hoje' ? 'hoje' : undefined;
    return { k: 'metrica', id, ...(agg ? { agg } : {}) };
  }
  if (v.k === 'ferramenta') {
    const nome = typeof v.nome === 'string' ? v.nome : '';
    const t = ferramentaDe(cat, nome);
    if (!t) { avisos.push(`Não há a ferramenta ${nome || 'sem nome'} neste telefone.`); return null; }
    if (!serveLeitura(t)) { avisos.push(`${nome} não é só de leitura: não pode alimentar um widget.`); return null; }
    const a = argsValidos(t, limparArgs(v.args) ?? {});
    if (!a.ok) { avisos.push(`${nome}: ${a.erro}`); return null; }
    const campo = typeof v.campo === 'string' && (v.campo === '' || CAMPO.test(v.campo)) ? v.campo : undefined;
    return { k: 'ferramenta', nome, ...(Object.keys(a.args).length ? { args: a.args } : {}), ...(campo !== undefined ? { campo } : {}) };
  }
  return null;
}

function validarAccao(v: unknown, cat: Catalogo, avisos: string[]): Accao | null {
  if (!isObj(v)) return null;
  const nome = typeof v.ferramenta === 'string' ? v.ferramenta : '';
  const t = ferramentaDe(cat, nome);
  if (!t) { avisos.push(`Não há a acção ${nome || 'sem nome'} neste telefone.`); return null; }
  if (!serveAccao(t)) { avisos.push(`${nome} só corre a partir do chat do FDAIE.`); return null; }
  const a = argsValidos(t, limparArgs(v.args) ?? {});
  if (!a.ok) { avisos.push(`${nome}: ${a.erro}`); return null; }
  return { ferramenta: nome, ...(Object.keys(a.args).length ? { args: a.args } : {}) };
}

type Estado = { pecas: number };

function validarNo(v: unknown, cat: Catalogo, avisos: string[], prof: number, st: Estado): No | null {
  if (!isObj(v) || typeof v.t !== 'string') return null;
  const t = v.t;
  if ((CONTENTORES as readonly string[]).includes(t)) {
    if (prof >= LIMITES.profundidade) { avisos.push('Demasiados níveis: simplifiquei a disposição.'); }
    const brutos = Array.isArray(v.filhos) ? v.filhos : [];
    if (brutos.length > LIMITES.filhosPorContentor) avisos.push(`Mais de ${LIMITES.filhosPorContentor} peças juntas: fiquei com as primeiras.`);
    const filhos: No[] = [];
    for (const f of brutos.slice(0, LIMITES.filhosPorContentor)) {
      // Abaixo do limite de níveis, um contentor passa a ser os seus filhos (achatado).
      const n = validarNo(f, cat, avisos, prof + 1, st);
      if (!n) continue;
      if (prof + 1 >= LIMITES.profundidade && eContentor(n)) filhos.push(...n.filhos.slice(0, LIMITES.filhosPorContentor - filhos.length));
      else filhos.push(n);
    }
    if (!filhos.length) return null;
    if (filhos.length === 1) return filhos[0];
    if (t === 'grelha') return { t: 'grelha', colunas: v.colunas === 3 ? 3 : 2, filhos };
    return { t: t as 'linha' | 'coluna' | 'pilha', filhos };
  }
  if (!(COMPONENTES as readonly string[]).includes(t)) { avisos.push(`Peça desconhecida ignorada: ${limparTexto(t, 20)}.`); return null; }
  if (st.pecas >= LIMITES.pecas) { avisos.push(`Mais de ${LIMITES.pecas} peças: fiquei com as primeiras.`); return null; }
  const rotulo = limparTexto(v.rotulo, LIMITES.rotulo) || undefined;
  const c = t as Componente;
  let n: No | null = null;
  switch (c) {
    case 'numero': {
      const fonte = validarFonte(v.fonte, cat, avisos);
      if (fonte) n = { t: 'numero', fonte, ...(rotulo ? { rotulo } : {}), ...(limparTexto(v.unidade, 8) ? { unidade: limparTexto(v.unidade, 8) } : {}), ...(v.casas === 1 ? { casas: 1 as const } : {}) };
      break;
    }
    case 'anel': {
      const fonte = validarFonte(v.fonte, cat, avisos);
      if (!fonte) break;
      const meta = typeof v.meta === 'number' && Number.isFinite(v.meta) && v.meta > 0 ? Math.min(v.meta, 1e7) : undefined;
      const metaCampo = typeof v.metaCampo === 'string' && CAMPO.test(v.metaCampo) && fonte.k === 'ferramenta' ? v.metaCampo : undefined;
      if (!meta && !metaCampo) { avisos.push('Um anel precisa de uma meta: passei a número.'); n = { t: 'numero', fonte, ...(rotulo ? { rotulo } : {}) }; break; }
      n = { t: 'anel', fonte, ...(meta ? { meta } : {}), ...(metaCampo ? { metaCampo } : {}), ...(rotulo ? { rotulo } : {}), ...(limparTexto(v.unidade, 8) ? { unidade: limparTexto(v.unidade, 8) } : {}) };
      break;
    }
    case 'barras':
    case 'tendencia': {
      const fonte = validarFonte(v.fonte, cat, avisos);
      if (!fonte) break;
      if (fonte.k !== 'metrica') { avisos.push('Barras e tendências só mostram métricas com histórico.'); break; }
      const dias = c === 'barras' ? (v.dias === 14 ? 14 : 7) : v.dias === 30 ? 30 : v.dias === 7 ? 7 : 14;
      n = { t: c, fonte, dias, ...(rotulo ? { rotulo } : {}) } as No;
      break;
    }
    case 'lista': {
      const fonte = validarFonte(v.fonte, cat, avisos);
      if (!fonte) break;
      if (fonte.k !== 'ferramenta') { avisos.push('Uma lista vem sempre de uma ferramenta de leitura.'); break; }
      n = { t: 'lista', fonte, max: inteiro(v.max, 1, LIMITES.itensLista, 3), ...(rotulo ? { rotulo } : {}) };
      break;
    }
    case 'texto': {
      const texto = limparTexto(v.texto, LIMITES.texto) || undefined;
      const fonte = v.fonte !== undefined ? validarFonte(v.fonte, cat, avisos) : null;
      if (!texto && !fonte) break;
      const tam = v.tam === 'p' || v.tam === 'g' ? v.tam : 'm';
      n = { t: 'texto', ...(texto ? { texto } : {}), ...(fonte ? { fonte } : {}), tam };
      break;
    }
    case 'botao': {
      const accao = validarAccao(v.accao, cat, avisos);
      if (accao) n = { t: 'botao', rotulo: rotulo ?? 'Fazer', accao };
      break;
    }
    case 'interruptor': {
      const fonte = validarFonte(v.fonte, cat, avisos);
      const ligar = validarAccao(v.ligar, cat, avisos);
      const desligar = validarAccao(v.desligar, cat, avisos);
      if (fonte && ligar && desligar) n = { t: 'interruptor', rotulo: rotulo ?? 'Ligar', fonte, ligar, desligar };
      break;
    }
    case 'temporizador': {
      const accao = v.accao !== undefined ? validarAccao(v.accao, cat, avisos) : null;
      n = { t: 'temporizador', minutos: inteiro(v.minutos, 1, LIMITES.minutos, 10), ...(rotulo ? { rotulo } : {}), ...(accao ? { accao } : {}) };
      break;
    }
  }
  if (n) st.pecas++;
  return n;
}

/** Espaço mínimo que a árvore precisa (soma nas linhas, máximo nas colunas). */
export function tamanhoMinimo(n: No): Tamanho {
  if (!eContentor(n)) return MINIMO[n.t as Componente] ?? { w: 1, h: 1 };
  const m = n.filhos.map(tamanhoMinimo);
  // Lado a lado as peças repartem a largura em partes iguais; em coluna, a altura é proporcional ao mínimo de cada uma.
  if (n.t === 'linha') return { w: Math.max(...m.map((x) => x.w)) * m.length, h: Math.max(...m.map((x) => x.h)) };
  if (n.t === 'coluna') return { w: Math.max(...m.map((x) => x.w)), h: m.reduce((a, x) => a + x.h, 0) };
  if (n.t === 'pilha') return { w: Math.max(...m.map((x) => x.w)), h: Math.max(...m.map((x) => x.h)) };
  const cols = n.t === 'grelha' ? n.colunas ?? 2 : 2;
  const rows = Math.ceil(m.length / cols);
  return { w: Math.max(...m.map((x) => x.w)) * Math.min(cols, m.length), h: Math.max(...m.map((x) => x.h)) * rows };
}

/**
 * Tamanho final na grelha do início: nunca abaixo do mínimo do conteúdo (quando cabe) nem acima de 4 x 4.
 * Um conteúdo que não cabe em 4 x 4 fica com 4 x 4 e o desenho reduz as peças.
 */
export function ajustarTamanho(pedido: Partial<Tamanho> | undefined, raiz: No): Tamanho {
  const min = tamanhoMinimo(raiz);
  // Listas e textos longos lêem-se melhor a toda a largura.
  const largo = folhas(raiz).some((f) => f.t === 'lista' || (f.t === 'texto' && f.fonte?.k === 'ferramenta'));
  const w = inteiro(pedido?.w, 1, LIMITES.colunas, Math.min(LIMITES.colunas, Math.max(largo ? 4 : 2, min.w)));
  const h = inteiro(pedido?.h, 1, LIMITES.linhas, Math.min(LIMITES.linhas, Math.max(1, min.h)));
  return { w: clamp(Math.max(w, min.w), 1, LIMITES.colunas), h: clamp(Math.max(h, min.h), 1, LIMITES.linhas) };
}

/** Valida uma especificação vinda de qualquer origem. */
export function validarEspec(v: unknown, cat: Catalogo): Validacao {
  if (!isObj(v)) return { ok: false, erros: ['A especificação não é um objecto.'] };
  if (v.v !== undefined && v.v !== ESPEC_VERSAO) return { ok: false, erros: [`Versão ${String(v.v)} não suportada.`] };
  const avisos: string[] = [];
  const raiz = validarNo(v.raiz, cat, avisos, 0, { pecas: 0 });
  if (!raiz) return { ok: false, erros: ['Nenhuma peça válida para este telefone.', ...avisos] };
  const titulo = limparTexto(v.titulo, LIMITES.titulo) || tituloDe(raiz, cat);
  const tamanho = ajustarTamanho(isObj(v.tamanho) ? (v.tamanho as Partial<Tamanho>) : undefined, raiz);
  // A marca de importado nunca se perde ao validar de novo (ajustes, início, biblioteca).
  const origem = v.origem === 'partilha' ? { origem: 'partilha' as const } : {};
  return { ok: true, espec: { v: ESPEC_VERSAO, titulo, tamanho, raiz, ...origem }, avisos: [...new Set(avisos)] };
}

/** Título por omissão: os nomes das métricas e das ferramentas usadas. */
export function tituloDe(raiz: No, cat: Catalogo): string {
  const nomes: string[] = [];
  for (const f of folhas(raiz)) {
    const fonte = 'fonte' in f ? f.fonte : undefined;
    if (fonte?.k === 'metrica') nomes.push(metricaDe(cat, fonte.id)?.label ?? fonte.id);
    else if (fonte?.k === 'hora') nomes.push('Hora');
    else if (f.t === 'temporizador') nomes.push('Temporizador');
    else if (f.t === 'botao') nomes.push(f.rotulo);
  }
  const unicos = [...new Set(nomes)].slice(0, 3);
  return (unicos.length ? unicos.join(' e ') : 'O meu widget').slice(0, LIMITES.titulo);
}
