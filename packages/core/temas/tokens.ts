import type { Assinatura, Densidade, Estilo, FonteId, Modo, Paleta, Raio, Tema, Titulos, Traco } from './modelo';

/*
 * Tradução de um tema em valores para os ecrãs: cores do modo activo, cantos, traço, espaços, letras,
 * ícones, superfícies e movimento. Os componentes de packages/ui/kit.tsx lêem só daqui.
 */

/** Ficheiros de letra incluídos (assets/fonts), registados em App.tsx com estes nomes. */
export const FONTES: Record<FonteId, { nome: string; regular?: string; negrito?: string }> = {
  sistema: { nome: 'Sistema' },
  grotesca: { nome: 'Space Grotesk', regular: 'SpaceGrotesk', negrito: 'SpaceGrotesk-Bold' },
  outfit: { nome: 'Outfit', regular: 'Outfit', negrito: 'Outfit-Bold' },
  plex: { nome: 'IBM Plex Sans', regular: 'IBMPlexSans', negrito: 'IBMPlexSans-Bold' },
  mono: { nome: 'JetBrains Mono', regular: 'JetBrainsMono', negrito: 'JetBrainsMono-Bold' },
};
export const FONTE_PONTOS = 'DotoRedondo';
/** Letra das etiquetas em mono (identidade FDAIE). */
export const FONTE_ETIQUETA = 'JetBrainsMono';

/** Factor dos cantos: os componentes multiplicam os seus raios de origem por este valor. */
export const RAIO_FACTOR: Record<Raio, number> = { recto: 0.25, suave: 0.6, redondo: 1, amplo: 1.2 };
/** Espessura das linhas e contornos, em píxeis independentes (0 quer dizer a linha mais fina do ecrã). */
export const TRACO_LARGURA: Record<Traco, number> = { fino: 0, normal: 1, forte: 2 };
export const DENSIDADE_FACTOR: Record<Densidade, number> = { compacta: 0.82, normal: 1, espacosa: 1.2 };

export type Tokens = {
  /** Cantos: s (caixas pequenas), m (campos), l (cartões), xl (folhas), pill (botões e etiquetas). */
  r: { s: number; m: number; l: number; xl: number; pill: number };
  /** Raio de um componente com raio de origem `base`. */
  rad: (base: number) => number;
  stroke: number;
  /** Espaço de um valor de origem, ajustado à densidade. */
  sp: (base: number) => number;
  /** Altura mínima de botões e linhas tocáveis (nunca abaixo de 44). */
  touch: (base: number) => number;
  font?: string; fontBold?: string;
  /** Família dos títulos (pontos, grotesca ou do sistema). Mantém o nome antigo `dot`. */
  dot?: string;
  dotSpacing: number;
  /** Os títulos usam a letra de pontos (que já é grossa). */
  dotIsMatrix: boolean;
  /** Elemento de assinatura (Cursor do FDAIE, ponto ou nenhum). */
  signature: Assinatura;
  /** Letra das etiquetas pequenas (mono) ou undefined para a letra do texto. */
  label?: string;
  /** Letra dos números grandes (relógio): a dos títulos em peso normal, para ficar leve e calma. */
  numeral?: string;
};

export function tokensDe(e: Estilo, hairline = 0.5): Tokens {
  const k = RAIO_FACTOR[e.raio] ?? 1;
  const d = DENSIDADE_FACTOR[e.densidade] ?? 1;
  const t = TRACO_LARGURA[e.traco] ?? 1;
  const f = FONTES[e.fonte] ?? FONTES.sistema;
  const titulo = familiaTitulos(e.titulos, e.fonte);
  return {
    r: { s: Math.round(10 * k), m: Math.round(16 * k), l: Math.round(28 * k), xl: Math.round(28 * Math.min(k, 1.1)), pill: e.raio === 'recto' ? 6 : 999 },
    rad: (base: number) => (base >= 999 ? (e.raio === 'recto' ? 6 : 999) : Math.round(base * k)),
    stroke: t === 0 ? hairline : t,
    sp: (base: number) => Math.round(base * d),
    touch: (base: number) => Math.max(44, Math.round(base * Math.max(0.9, d))),
    font: f.regular, fontBold: f.negrito ?? f.regular,
    dot: titulo,
    dotSpacing: e.titulos === 'pontos' ? 0.5 : e.titulos === 'grotesca' ? -0.4 : 0,
    dotIsMatrix: e.titulos === 'pontos',
    signature: e.assinatura ?? 'ponto',
    label: e.etiquetas === 'mono' ? FONTE_ETIQUETA : undefined,
    numeral: familiaNumeros(e.titulos, e.fonte),
  };
}

/** Letra dos números grandes: pontos nos temas de pontos; nos outros, a família dos títulos em peso normal. */
export function familiaNumeros(t: Titulos, corpo: FonteId): string | undefined {
  if (t === 'pontos') return FONTE_PONTOS;
  if (t === 'grotesca') return FONTES.grotesca.regular;
  if (t === 'corpo') return FONTES[corpo]?.regular;
  return undefined;
}

export function familiaTitulos(t: Titulos, corpo: FonteId): string | undefined {
  if (t === 'pontos') return FONTE_PONTOS;
  if (t === 'grotesca') return FONTES.grotesca.negrito;
  if (t === 'corpo') return FONTES[corpo]?.negrito;
  return undefined;
}

/** Estilo de letra de um texto: escolhe o ficheiro negrito em vez de engrossar a letra (que fica borrada). */
export function estiloLetra(tk: Pick<Tokens, 'font' | 'fontBold'>, weight?: string | number): { fontFamily?: string; fontWeight?: any } {
  const w = typeof weight === 'number' ? weight : weight === 'bold' ? 700 : weight ? parseInt(weight, 10) || 400 : 400;
  if (!tk.font) return weight !== undefined ? { fontWeight: weight } : {};
  return w >= 600 ? { fontFamily: tk.fontBold ?? tk.font, fontWeight: 'normal' } : { fontFamily: tk.font };
}

/** Paleta do modo activo. */
export const paletaDe = (t: Tema, modo: Modo): Paleta => (modo === 'dark' ? t.escuro : t.claro);
