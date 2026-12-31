import { contrast, ensureContrast, hexToHsl, hsl, inkOn, isHex, mix, normHex } from './cor';


/*
 * Modelo de tema do NOTHING. Cada tema é um estilo completo: paleta clara e escura, letra, forma, densidade,
 * ícones, superfícies dos widgets, movimento, ecrã inicial e bloqueio sugeridos, receita do fundo para o
 * Android tirar as cores do sistema (Material You) e cores do teclado, tiradas da paleta.
 * Tudo aqui é lógica pura, sem React Native, para poder ser testado.
 */

export type Paleta = {
  bg: string; card: string; ink: string; soft: string; muted: string; line: string;
  invert: string; onInvert: string; accent: string; accentInk: string;
  success: string; warning: string; danger: string;
};
export const CHAVES_PALETA: (keyof Paleta)[] = ['bg', 'card', 'ink', 'soft', 'muted', 'line', 'invert', 'onInvert', 'accent', 'accentInk', 'success', 'warning', 'danger'];

export type Modo = 'light' | 'dark';

/** 'propria' é a letra própria do FDAIE (assets/fonts/Propria-*, docs/PERSONALIZAR.md); sem ficheiros, cai na do sistema. */
export type FonteId = 'sistema' | 'grotesca' | 'outfit' | 'plex' | 'mono' | 'propria';
export type Titulos = 'pontos' | 'grotesca' | 'sistema' | 'corpo' | 'propria';
export type Raio = 'recto' | 'suave' | 'redondo' | 'amplo';
export type Traco = 'fino' | 'normal' | 'forte';
export type Densidade = 'compacta' | 'normal' | 'espacosa';
export type Icones = 'traco' | 'cheio' | 'pontos';
export type Superficie = 'plano' | 'cartao' | 'contorno' | 'vidro';
export type Movimento = 'completo' | 'reduzido' | 'nenhum';
/** Elemento de assinatura: o Cursor do FDAIE (traço vertical na cor de destaque), o ponto, ou nenhum. */
export type Assinatura = 'cursor' | 'ponto' | 'nenhuma';
/** Etiquetas pequenas (títulos de secção, datas, metadados): letra mono ou a letra do texto. */
export type Etiquetas = 'mono' | 'texto';
/** Mesmos valores de HomeStyle (packages/core/launcher.ts). */
export type EstiloInicio = 'widgets' | 'grelha' | 'inteligente' | 'minimal' | 'paginas' | 'painel' | 'lista'
  | 'editorial' | 'colunas' | 'foco' | 'matriz' | 'periferico' | 'laterais' | 'linha' | 'mosaico';
/** Mesmos valores de LOCK_STYLES (launcher/system.ts); o teste confirma. */
export type EstiloBloqueio = 'semana' | 'data' | 'grelha' | 'anel' | 'linha' | 'minimo' | 'papel' | 'foto';
export type ModoPreferido = 'claro' | 'escuro' | 'livre';

export type Familia =
  | 'fdaie' | 'nothing' | 'pontos' | 'tonal' | 'clareza' | 'contraste' | 'amoled' | 'papel'
  | 'natureza' | 'angola' | 'terminal' | 'pastel' | 'mono';

export const FAMILIAS: { id: Familia; nome: string }[] = [
  { id: 'fdaie', nome: 'FDAIE' },
  { id: 'nothing', nome: 'NOTHING' },
  { id: 'pontos', nome: 'Matriz de pontos' },
  { id: 'tonal', nome: 'Tonais' },
  { id: 'clareza', nome: 'Clareza' },
  { id: 'contraste', nome: 'Alto contraste' },
  { id: 'amoled', nome: 'Preto AMOLED' },
  { id: 'papel', nome: 'Papel e tinta' },
  { id: 'natureza', nome: 'Natureza' },
  { id: 'angola', nome: 'Angola' },
  { id: 'terminal', nome: 'Terminal' },
  { id: 'pastel', nome: 'Pastel' },
  { id: 'mono', nome: 'Monocromáticos' },
];

export const OPCOES = {
  fonte: [['sistema', 'Sistema'], ['grotesca', 'Space Grotesk'], ['outfit', 'Outfit'], ['plex', 'IBM Plex Sans'], ['mono', 'JetBrains Mono'], ['propria', 'Letra própria']] as [FonteId, string][],
  titulos: [['pontos', 'Pontos'], ['grotesca', 'Grotesca'], ['sistema', 'Sistema'], ['corpo', 'Igual ao texto'], ['propria', 'Letra própria']] as [Titulos, string][],
  raio: [['recto', 'Recto'], ['suave', 'Suave'], ['redondo', 'Redondo'], ['amplo', 'Amplo']] as [Raio, string][],
  traco: [['fino', 'Fino'], ['normal', 'Normal'], ['forte', 'Forte']] as [Traco, string][],
  densidade: [['compacta', 'Compacta'], ['normal', 'Normal'], ['espacosa', 'Espaçosa']] as [Densidade, string][],
  icones: [['traco', 'Traço fino'], ['cheio', 'Cheios'], ['pontos', 'Pontos']] as [Icones, string][],
  superficie: [['cartao', 'Cartão'], ['plano', 'Plano'], ['contorno', 'Contorno'], ['vidro', 'Vidro']] as [Superficie, string][],
  movimento: [['completo', 'Completo'], ['reduzido', 'Reduzido'], ['nenhum', 'Sem animações']] as [Movimento, string][],
  modo: [['livre', 'Segue o sistema'], ['claro', 'Claro'], ['escuro', 'Escuro']] as [ModoPreferido, string][],
  assinatura: [['cursor', 'Cursor'], ['ponto', 'Ponto'], ['nenhuma', 'Nenhuma']] as [Assinatura, string][],
  etiquetas: [['mono', 'Mono'], ['texto', 'Como o texto']] as [Etiquetas, string][],
} as const;

/** Receita do fundo gerado para "Aplicar ao telefone": base e cor de partida viva para o Material You. */
export type ReceitaFundo = { base: Modo; semente: string };

export type Estilo = {
  fonte: FonteId; titulos: Titulos; raio: Raio; traco: Traco; densidade: Densidade;
  icones: Icones; superficie: Superficie; movimento: Movimento;
  assinatura: Assinatura; etiquetas: Etiquetas;
};

export type Tema = Estilo & {
  id: string; nome: string; nota: string; familia: Familia;
  modo: ModoPreferido;
  claro: Paleta; escuro: Paleta;
  inicio: EstiloInicio; bloqueio: EstiloBloqueio;
  fundo: ReceitaFundo;
};

export const ESTILO_BASE: Estilo = {
  fonte: 'sistema', titulos: 'pontos', raio: 'redondo', traco: 'normal', densidade: 'normal',
  icones: 'traco', superficie: 'cartao', movimento: 'completo',
  assinatura: 'ponto', etiquetas: 'texto',
};

/* ---------------------------------------------------------------- construção de paletas */

/** Descrição curta de uma paleta: tom dos neutros e cor de destaque, com cores explícitas opcionais. */
export type EspecPaleta = {
  /** Matiz dos neutros (0 a 360) e a sua saturação (0 a 1, normalmente baixa). */
  matiz?: number; croma?: number;
  /** Luminosidade do fundo (0 a 1). Por omissão 0,93 no claro e 0,05 no escuro. */
  luz?: number;
  destaque: string;
  /** Cores explícitas: ganham às calculadas, mas continuam a ser corrigidas para cumprir o contraste. */
  fixo?: Partial<Paleta>;
};

const STATUS = { success: '#1E9A5A', warning: '#C98A0B', danger: '#D71921' };

/** Requisitos de contraste aplicados a todas as paletas (e verificados nos testes). */
export const REQUISITOS = {
  texto: 4.5,       // ink, soft e muted sobre bg e card
  destaque: 3,      // accent sobre bg e card (elementos grandes, ícones, linhas)
  sobreDestaque: 4.5, // accentInk sobre accent
  invertido: 4.5,   // onInvert sobre invert
  estado: 3,        // success, warning, danger sobre bg
} as const;

/**
 * Constrói a paleta completa de um modo e corrige o que não cumpre o contraste mínimo. A correcção só mexe
 * na luminosidade: a matiz de cada cor mantém-se.
 */
export function construirPaleta(e: EspecPaleta, modo: Modo): Paleta {
  const h = e.matiz ?? 0, s = e.croma ?? 0;
  const dark = modo === 'dark';
  const L = e.luz ?? (dark ? 0.05 : 0.93);
  const f = e.fixo ?? {};
  const bg = normHex(f.bg ?? '') ?? hsl(h, s, L);
  const card = normHex(f.card ?? '') ?? (dark ? hsl(h, s, Math.min(1, L + 0.05)) : hsl(h, s * 0.6, Math.min(1, L + (L > 0.97 ? -0.03 : 0.06))));
  const line = normHex(f.line ?? '') ?? (dark ? hsl(h, s, Math.min(1, L + 0.14)) : hsl(h, s, Math.max(0, L - 0.12)));
  const backs = [bg, card];
  const ink = ensureContrast(f.ink ?? (dark ? hsl(h, s * 0.4, 0.94) : hsl(h, s * 0.6, 0.08)), backs, 7);
  const soft = ensureContrast(f.soft ?? (dark ? hsl(h, s * 0.4, 0.8) : hsl(h, s * 0.6, 0.2)), backs, REQUISITOS.texto);
  const muted = ensureContrast(f.muted ?? (dark ? hsl(h, s * 0.5, 0.62) : hsl(h, s * 0.5, 0.38)), backs, REQUISITOS.texto);
  const invert = normHex(f.invert ?? '') ?? ink;
  const onInvert = ensureContrast(f.onInvert ?? bg, [invert], REQUISITOS.invertido);
  const { accent, accentInk } = afinarDestaque(e.destaque, backs, dark ? bg : ink);
  const status = (k: keyof typeof STATUS) => ensureContrast(f[k] ?? STATUS[k], [bg], REQUISITOS.estado + 0.5);
  return { bg, card, ink, soft, muted, line, invert, onInvert, accent, accentInk, success: status('success'), warning: status('warning'), danger: status('danger') };
}


/**
 * Cor de destaque e texto por cima dela. O destaque precisa de 3:1 sobre o fundo e o cartão, e o texto por cima
 * de 4,5:1. Prefere texto branco (como os botões do NOTHING) quando basta escurecer um pouco o destaque; senão
 * usa a tinta escura; em último caso muda a luminosidade do destaque o mínimo possível.
 */
export function afinarDestaque(cor: string, backs: string[], escura: string): { accent: string; accentInk: string } {
  const base = ensureContrast(cor, backs, REQUISITOS.destaque);
  const okBacks = (c: string) => backs.every((b) => contrast(c, b) >= REQUISITOS.destaque);
  const [h, s, l0] = hexToHsl(base);
  const procura = (dir: number, tinta: string, max: number) => {
    for (let d = 0; d <= max + 1e-9; d += 0.005) {
      const c = hsl(h, s, l0 + dir * d);
      if (okBacks(c) && contrast(tinta, c) >= REQUISITOS.sobreDestaque) return { accent: c, accentInk: tinta, d };
    }
    return null;
  };
  const branco = procura(-1, '#FFFFFF', 0.06);
  if (branco) return { accent: branco.d === 0 ? base : branco.accent, accentInk: '#FFFFFF' };
  if (contrast(escura, base) >= REQUISITOS.sobreDestaque) return { accent: base, accentInk: escura };
  const a = procura(-1, '#FFFFFF', 1), b = procura(1, escura, 1);
  const best = a && b ? (a.d <= b.d ? a : b) : a ?? b;
  return best ? { accent: best.accent, accentInk: best.accentInk } : { accent: base, accentInk: inkOn(base, escura) };
}

/** Problemas de contraste de uma paleta (lista vazia quando cumpre tudo). */
export function problemasContraste(p: Paleta): string[] {
  const out: string[] = [];
  const need = (a: keyof Paleta, b: keyof Paleta, min: number) => {
    const r = contrast(p[a], p[b]);
    if (r < min) out.push(`${a} sobre ${b}: ${r.toFixed(2)} (mínimo ${min})`);
  };
  for (const k of ['ink', 'soft', 'muted'] as const) { need(k, 'bg', REQUISITOS.texto); need(k, 'card', REQUISITOS.texto); }
  need('accent', 'bg', REQUISITOS.destaque);
  need('accent', 'card', REQUISITOS.destaque);
  need('accentInk', 'accent', REQUISITOS.sobreDestaque);
  need('onInvert', 'invert', REQUISITOS.invertido);
  for (const k of ['success', 'warning', 'danger'] as const) need(k, 'bg', REQUISITOS.estado);
  return out;
}

/** Valida um tema inteiro: campos, valores conhecidos e contraste das duas paletas. */
export function validarTema(t: Tema): string[] {
  const out: string[] = [];
  if (!t.id || !/^[a-z0-9-]+$/.test(t.id)) out.push('id inválido');
  if (!t.nome?.trim()) out.push('sem nome');
  if (!t.nota?.trim()) out.push('sem descrição');
  if (!FAMILIAS.some((f) => f.id === t.familia)) out.push('família desconhecida');
  for (const [k, list] of [['fonte', OPCOES.fonte], ['titulos', OPCOES.titulos], ['raio', OPCOES.raio], ['traco', OPCOES.traco], ['densidade', OPCOES.densidade], ['icones', OPCOES.icones], ['superficie', OPCOES.superficie], ['movimento', OPCOES.movimento], ['modo', OPCOES.modo], ['assinatura', OPCOES.assinatura], ['etiquetas', OPCOES.etiquetas]] as const) {
    if (!(list as readonly (readonly [string, string])[]).some(([v]) => v === (t as any)[k])) out.push(`${k} desconhecido`);
  }
  for (const m of ['claro', 'escuro'] as const) {
    const p = t[m];
    for (const k of CHAVES_PALETA) if (!isHex(p?.[k])) out.push(`${m}.${k} não é cor`);
    if (CHAVES_PALETA.every((k) => isHex(p?.[k]))) out.push(...problemasContraste(p).map((x) => `${m}: ${x}`));
  }
  if (!isHex(t.fundo?.semente)) out.push('fundo sem cor de partida');
  return out;
}

/** Cor de partida para o Android escolher as cores do sistema: a cor de destaque, mais viva se for neutra. */
export function sementeViva(accent: string, fallbackHue = 0): string {
  const [h, s, l] = hexToHsl(accent);
  if (s >= 0.35) return hsl(h, Math.max(s, 0.55), Math.min(0.6, Math.max(0.4, l)));
  return hsl(s < 0.05 ? fallbackHue : h, 0.6, 0.5);
}

/** Paleta escura e clara do mesmo tema, a partir de duas especificações. */
export type EspecTema = Partial<Estilo> & {
  id: string; nome: string; nota: string; familia: Familia; modo?: ModoPreferido;
  claro: EspecPaleta; escuro: EspecPaleta;
  inicio?: EstiloInicio; bloqueio?: EstiloBloqueio;
  /** Cor de partida do fundo; por omissão, a cor de destaque tornada viva. */
  semente?: string;
};

export function construirTema(e: EspecTema): Tema {
  const claro = construirPaleta(e.claro, 'light');
  const escuro = construirPaleta(e.escuro, 'dark');
  const modo = e.modo ?? 'livre';
  const base: Modo = modo === 'claro' ? 'light' : 'dark';
  const ref = base === 'light' ? claro : escuro;
  return {
    ...ESTILO_BASE,
    fonte: e.fonte ?? ESTILO_BASE.fonte, titulos: e.titulos ?? ESTILO_BASE.titulos, raio: e.raio ?? ESTILO_BASE.raio,
    traco: e.traco ?? ESTILO_BASE.traco, densidade: e.densidade ?? ESTILO_BASE.densidade, icones: e.icones ?? ESTILO_BASE.icones,
    superficie: e.superficie ?? ESTILO_BASE.superficie, movimento: e.movimento ?? ESTILO_BASE.movimento,
    assinatura: e.assinatura ?? ESTILO_BASE.assinatura, etiquetas: e.etiquetas ?? ESTILO_BASE.etiquetas,
    id: e.id, nome: e.nome, nota: e.nota, familia: e.familia, modo,
    claro, escuro,
    inicio: e.inicio ?? 'widgets', bloqueio: e.bloqueio ?? 'semana',
    fundo: { base, semente: normHex(e.semente ?? '') ?? sementeViva(ref.accent, e.claro.matiz ?? 0) },
  };
}

/** Troca a cor de destaque das duas paletas (cor escolhida pela pessoa), mantendo o contraste. */
export function comDestaque(t: Tema, hex: string): Tema {
  const c = normHex(hex);
  if (!c) return t;
  const ajusta = (p: Paleta, dark: boolean): Paleta => {
    return { ...p, ...afinarDestaque(c, [p.bg, p.card], dark ? p.bg : p.ink) };
  };
  return { ...t, claro: ajusta(t.claro, false), escuro: ajusta(t.escuro, true), fundo: { ...t.fundo, semente: sementeViva(c) } };
}

/** Mistura neutra usada por pré-visualizações (fundo do cartão sobre o fundo do ecrã). */
export const tomIntermedio = (p: Paleta) => mix(p.bg, p.card, 0.5);
