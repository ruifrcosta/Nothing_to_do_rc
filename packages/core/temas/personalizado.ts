import { hsl, normHex } from './cor';
import { TEMAS, TEMA_ORIGEM, temaPorId } from './catalogo';
import { comDestaque, construirTema, OPCOES, validarTema, type Estilo, type ModoPreferido, type Tema } from './modelo';

/*
 * Temas feitos pela pessoa: partem de um tema do catálogo (ou de neutros gerados) e mudam a cor de destaque,
 * as letras, a forma, a densidade, os ícones, as superfícies e o movimento. Guardam-se como uma especificação
 * pequena, que também se partilha como código de texto (NT1-...).
 */

export type Neutros = { matiz: number; croma: number; luzClaro: number; luzEscuro: number };

export type EspecPersonalizado = {
  /** id de um tema do catálogo, ou "g" para neutros gerados. */
  base: string;
  destaque?: string | null;
  estilo?: Partial<Estilo>;
  modo?: ModoPreferido;
  neutros?: Neutros;
};

export type TemaPersonalizado = { id: string; nome: string; espec: EspecPersonalizado; criado: number };

export const PREFIXO_PERSONALIZADO = 'meu-';

/** Tema completo a partir de uma especificação. Valores desconhecidos voltam aos do tema de base. */
export function resolverEspec(e: EspecPersonalizado, id = 'personalizado', nome = 'Personalizado'): Tema {
  let base: Tema;
  if (e.base === 'g' && e.neutros) {
    const n = e.neutros;
    const d = normHex(e.destaque ?? '') ?? hsl(n.matiz + 180, 0.7, 0.5);
    base = construirTema({
      id, nome, nota: 'Tema gerado.', familia: 'tonal',
      claro: { matiz: n.matiz, croma: n.croma, luz: n.luzClaro, destaque: d },
      escuro: { matiz: n.matiz, croma: n.croma, luz: n.luzEscuro, destaque: d },
    });
  } else {
    base = temaPorId(e.base) ?? temaPorId(TEMA_ORIGEM)!;
  }
  const estilo: Partial<Estilo> = {};
  for (const [k, list] of Object.entries({ fonte: OPCOES.fonte, titulos: OPCOES.titulos, raio: OPCOES.raio, traco: OPCOES.traco, densidade: OPCOES.densidade, icones: OPCOES.icones, superficie: OPCOES.superficie, movimento: OPCOES.movimento, assinatura: OPCOES.assinatura, etiquetas: OPCOES.etiquetas })) {
    const v = (e.estilo as any)?.[k];
    if (v && (list as readonly (readonly [string, string])[]).some(([x]) => x === v)) (estilo as any)[k] = v;
  }
  const modo = e.modo && OPCOES.modo.some(([m]) => m === e.modo) ? e.modo : base.modo;
  const t: Tema = { ...base, ...estilo, modo, id, nome, nota: base.id === id ? base.nota : `A partir de ${base.nome}.` };
  return e.destaque && normHex(e.destaque) && e.base !== 'g' ? comDestaque(t, e.destaque) : t;
}

/* ---------------------------------------------------------------- código de partilha */

const ORDEM: (keyof Estilo)[] = ['fonte', 'titulos', 'raio', 'traco', 'densidade', 'icones', 'superficie', 'movimento', 'assinatura', 'etiquetas'];
/** Códigos antigos tinham só as oito primeiras escolhas; continuam a ser aceites. */
const ORDEM_ANTIGA = 8;
const LETRAS: Record<keyof Estilo | 'modo', string[]> = {
  fonte: OPCOES.fonte.map(([v]) => v), titulos: OPCOES.titulos.map(([v]) => v), raio: OPCOES.raio.map(([v]) => v),
  traco: OPCOES.traco.map(([v]) => v), densidade: OPCOES.densidade.map(([v]) => v), icones: OPCOES.icones.map(([v]) => v),
  superficie: OPCOES.superficie.map(([v]) => v), movimento: OPCOES.movimento.map(([v]) => v), modo: OPCOES.modo.map(([v]) => v),
  assinatura: OPCOES.assinatura.map(([v]) => v), etiquetas: OPCOES.etiquetas.map(([v]) => v),
};

function soma(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return (h % 1296).toString(36).padStart(2, '0').toUpperCase();
}

/**
 * Código curto de um tema, por exemplo NT1-NOTHING.D71921.0213.1101.0-4K. Leva o tema de base, a cor de
 * destaque, dez escolhas de estilo (um algarismo cada; os códigos antigos têm oito), o modo e, nos temas gerados, os neutros.
 */
export function exportarCodigo(e: EspecPersonalizado, estiloEfectivo: Estilo): string {
  const destaque = (normHex(e.destaque ?? '') ?? '').replace('#', '');
  const estilo = ORDEM.map((k) => Math.max(0, LETRAS[k].indexOf(estiloEfectivo[k]))).join('');
  const modo = Math.max(0, LETRAS.modo.indexOf(e.modo ?? 'livre'));
  const n = e.base === 'g' && e.neutros ? [Math.round(e.neutros.matiz), Math.round(e.neutros.croma * 100), Math.round(e.neutros.luzClaro * 100), Math.round(e.neutros.luzEscuro * 100)].join('_') : '';
  const corpo = [e.base.toUpperCase(), destaque || '0', estilo, String(modo), n || '0'].join('.');
  return `NT1-${corpo}-${soma(corpo)}`;
}

export type ResultadoImportar = { ok: true; espec: EspecPersonalizado } | { ok: false; motivo: string };

/** Lê um código NT1. Aceita espaços à volta e minúsculas. */
export function importarCodigo(texto: string): ResultadoImportar {
  const c = (texto ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const m = /^NT1-([A-Z0-9._-]+)-([0-9A-Z]{2})$/.exec(c);
  if (!m) return { ok: false, motivo: 'Este texto não é um código de tema do NOTHING.' };
  const [, corpo, cs] = m;
  if (soma(corpo) !== cs) return { ok: false, motivo: 'O código está incompleto ou tem um erro.' };
  const [baseRaw, destaque, estilo, modo, n] = corpo.split('.');
  if (!baseRaw || !estilo || (estilo.length !== ORDEM.length && estilo.length !== ORDEM_ANTIGA) || !/^\d+$/.test(estilo)) return { ok: false, motivo: 'O código tem um formato desconhecido.' };
  const base = baseRaw.toLowerCase();
  if (base !== 'g' && !temaPorId(base)) return { ok: false, motivo: 'O código refere um tema que esta versão não tem.' };
  const out: EspecPersonalizado = { base, estilo: {} };
  if (destaque && destaque !== '0') {
    const h = normHex(`#${destaque}`);
    if (!h) return { ok: false, motivo: 'A cor de destaque do código não é válida.' };
    out.destaque = h;
  }
  ORDEM.slice(0, estilo.length).forEach((k, i) => {
    const v = LETRAS[k][Number(estilo[i])];
    if (v) (out.estilo as any)[k] = v;
  });
  out.modo = (LETRAS.modo[Number(modo)] as ModoPreferido) ?? 'livre';
  if (base === 'g') {
    const parts = (n ?? '').split('_').map(Number);
    if (parts.length !== 4 || parts.some((x) => !Number.isFinite(x))) return { ok: false, motivo: 'Faltam as cores de base do tema gerado.' };
    const [matiz, croma, lc, le] = parts;
    out.neutros = { matiz: ((matiz % 360) + 360) % 360, croma: clamp(croma / 100, 0, 1), luzClaro: clamp(lc / 100, 0.8, 1), luzEscuro: clamp(le / 100, 0, 0.2) };
  }
  return { ok: true, espec: out };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ---------------------------------------------------------------- gerador */

/** Gerador pseudo-aleatório com semente (mulberry32), para os testes repetirem o mesmo resultado. */
export function aleatorio(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tema ao acaso, sempre legível: neutros com uma matiz, destaque numa matiz afastada, estilo sorteado. As paletas
 * são construídas com as mesmas regras de contraste do catálogo; se uma falhasse, tenta outra semente.
 */
export function gerarEspec(semente = Date.now()): EspecPersonalizado {
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    const r = aleatorio(semente + tentativa * 7919);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length) % xs.length];
    const matiz = Math.round(r() * 360);
    const croma = Math.round((0.04 + r() * 0.4) * 100) / 100;
    const salto = pick([150, 180, 210, 30, 0]);
    const destaque = hsl(matiz + salto + (r() - 0.5) * 30, 0.6 + r() * 0.3, 0.45 + r() * 0.1);
    const espec: EspecPersonalizado = {
      base: 'g', destaque, modo: pick(['livre', 'claro', 'escuro'] as const),
      neutros: { matiz, croma, luzClaro: Math.round((0.9 + r() * 0.08) * 100) / 100, luzEscuro: Math.round((0.02 + r() * 0.08) * 100) / 100 },
      estilo: {
        fonte: pick(LETRAS.fonte) as Estilo['fonte'], titulos: pick(LETRAS.titulos) as Estilo['titulos'], raio: pick(LETRAS.raio) as Estilo['raio'],
        traco: pick(LETRAS.traco) as Estilo['traco'], densidade: pick(LETRAS.densidade) as Estilo['densidade'], icones: pick(LETRAS.icones) as Estilo['icones'],
        superficie: pick(LETRAS.superficie) as Estilo['superficie'], movimento: 'completo',
      },
    };
    if (validarTema(resolverEspec(espec, 'gerado', 'Gerado')).length === 0) return espec;
  }
  return { base: TEMA_ORIGEM };
}

/** Lista de temas para a galeria: catálogo seguido dos temas da pessoa. */
export function todosTemas(meus: TemaPersonalizado[]): Tema[] {
  return [...TEMAS, ...meus.map((m) => resolverEspec(m.espec, m.id, m.nome))];
}

/* ---------------------------------------------------------------- ajustes ao tema activo */

const CHAVES_AJUSTE: (keyof Estilo)[] = ['fonte', 'titulos', 'raio', 'traco', 'densidade', 'icones', 'superficie', 'movimento', 'assinatura', 'etiquetas'];

/**
 * Ajustes que a pessoa faz ao tema escolhido em Personalizar (cantos, superfícies, densidade, traço, assinatura),
 * sem criar um tema novo. Só ficam as chaves e os valores conhecidos.
 */
export function normalizarAjustes(x: unknown): Partial<Estilo> {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const out: Partial<Estilo> = {};
  for (const k of CHAVES_AJUSTE) {
    const v = o[k];
    if (typeof v === 'string' && (OPCOES[k] as readonly (readonly [string, string])[]).some(([x]) => x === v)) (out as Record<string, string>)[k] = v;
  }
  return out;
}

/** Tema com os ajustes da pessoa por cima. Sem ajustes devolve o mesmo objecto (as memorizações não mudam). */
export function comAjustes(t: Tema, ajustes: Partial<Estilo> | null | undefined): Tema {
  const a = normalizarAjustes(ajustes);
  const ks = Object.keys(a) as (keyof Estilo)[];
  if (!ks.length || ks.every((k) => t[k] === a[k])) return t;
  return { ...t, ...a };
}
