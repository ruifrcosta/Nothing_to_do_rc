import type { Assinatura, Densidade, Estilo, FonteId, Modo, Paleta, Raio, Tema, Titulos, Traco } from './modelo';
import { LETRA_BASE, type Letra, type PesoLetra } from './letra';
import { LETRA_PROPRIA } from './letraPropria';

/*
 * Tradução de um tema em valores para os ecrãs: cores do modo activo, cantos, traço, espaços, letras,
 * ícones, superfícies e movimento. Os componentes de packages/ui/kit.tsx lêem só daqui.
 */

/** Ficheiros de letra incluídos (assets/fonts), registados em App.tsx com estes nomes. */
export const FONTES: Record<FonteId, { nome: string; regular?: string; negrito?: string; medio?: string }> = {
  sistema: { nome: 'Sistema' },
  grotesca: { nome: 'Space Grotesk', regular: 'SpaceGrotesk', negrito: 'SpaceGrotesk-Bold' },
  outfit: { nome: 'Outfit', regular: 'Outfit', negrito: 'Outfit-Bold' },
  plex: { nome: 'IBM Plex Sans', regular: 'IBMPlexSans', negrito: 'IBMPlexSans-Bold' },
  mono: { nome: 'JetBrains Mono', regular: 'JetBrainsMono', negrito: 'JetBrainsMono-Bold' },
  // Letra FDAIE (docs/PERSONALIZAR.md, secção Letra própria): nomes fixos dos ficheiros, registados em App.tsx a
  // partir de letraPropriaFicheiros.ts. Sem ficheiros, fica sem nome de família e os textos usam a do sistema.
  propria: {
    nome: LETRA_PROPRIA?.nome ?? 'Letra própria',
    regular: LETRA_PROPRIA?.regular ? 'Propria-Regular' : undefined,
    negrito: LETRA_PROPRIA?.negrito ? 'Propria-Bold' : LETRA_PROPRIA?.regular ? 'Propria-Regular' : undefined,
    medio: LETRA_PROPRIA?.medio ? 'Propria-Medium' : undefined,
  },
};
/** Títulos e números da letra própria: o ficheiro Display quando existe, senão o negrito ou o normal. */
const PROPRIA_DISPLAY = LETRA_PROPRIA?.display ? 'Propria-Display' : undefined;
const PROPRIA_ITALICO = LETRA_PROPRIA?.italico ? 'Propria-Italic' : undefined;
const PROPRIA_MONO = LETRA_PROPRIA?.mono ? 'Propria-Mono' : undefined;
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
  /** Peso médio (500) da família do texto, quando a família o tem (letra FDAIE). */
  fontMedium?: string;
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
  /** Papéis da letra (letra.ts): títulos (o mesmo que `dot`), mono e números (o mesmo que `numeral`). */
  display?: string;
  /** Display itálico estreito para palavras de destaque (letra FDAIE); sem ele, a letra dos títulos. */
  displayItalic?: string;
  mono: string;
  /** Escala do texto escolhida em Personalizar, Letra (1 é o tamanho de origem). */
  fontScale: number;
  /** Peso dos títulos escolhido em Personalizar, Letra. */
  displayWeight: PesoLetra;
};

export function tokensDe(e: Estilo, hairline = 0.5, letra: Letra = LETRA_BASE): Tokens {
  const k = RAIO_FACTOR[e.raio] ?? 1;
  const d = DENSIDADE_FACTOR[e.densidade] ?? 1;
  const t = TRACO_LARGURA[e.traco] ?? 1;
  const f = FONTES[e.fonte] ?? FONTES.sistema;
  // Títulos leves: o ficheiro normal da família dos títulos (a matriz de pontos só tem um peso).
  // Na letra FDAIE os números usam o Display; os títulos leves usam o texto a negrito.
  const leve = e.titulos === 'propria' ? FONTES.propria.negrito : familiaNumeros(e.titulos, e.fonte);
  const titulo = letra.peso === 'leve' && e.titulos !== 'pontos' ? leve ?? familiaTitulos(e.titulos, e.fonte) : familiaTitulos(e.titulos, e.fonte);
  const mono = e.fonte === 'propria' && PROPRIA_MONO ? PROPRIA_MONO : FONTE_ETIQUETA;
  return {
    r: { s: Math.round(10 * k), m: Math.round(16 * k), l: Math.round(28 * k), xl: Math.round(28 * Math.min(k, 1.1)), pill: e.raio === 'recto' ? 6 : 999 },
    rad: (base: number) => (base >= 999 ? (e.raio === 'recto' ? 6 : 999) : Math.round(base * k)),
    stroke: t === 0 ? hairline : t,
    sp: (base: number) => Math.round(base * d),
    touch: (base: number) => Math.max(44, Math.round(base * Math.max(0.9, d))),
    font: f.regular, fontBold: f.negrito ?? f.regular, fontMedium: f.medio,
    dot: titulo,
    dotSpacing: e.titulos === 'pontos' ? 0.5 : e.titulos === 'grotesca' || e.titulos === 'propria' ? -0.4 : 0,
    dotIsMatrix: e.titulos === 'pontos',
    signature: e.assinatura ?? 'ponto',
    label: e.etiquetas === 'mono' ? mono : undefined,
    numeral: familiaNumeros(e.titulos, e.fonte),
    display: titulo,
    displayItalic: e.titulos === 'propria' && PROPRIA_ITALICO ? PROPRIA_ITALICO : titulo,
    mono,
    fontScale: letra.escala || 1,
    displayWeight: letra.peso,
  };
}

/** Letra dos números grandes: pontos nos temas de pontos; nos outros, a família dos títulos em peso normal. */
export function familiaNumeros(t: Titulos, corpo: FonteId): string | undefined {
  if (t === 'pontos') return FONTE_PONTOS;
  if (t === 'grotesca') return FONTES.grotesca.regular;
  if (t === 'corpo') return FONTES[corpo]?.regular;
  if (t === 'propria') return PROPRIA_DISPLAY ?? FONTES.propria.regular;
  return undefined;
}

export function familiaTitulos(t: Titulos, corpo: FonteId): string | undefined {
  if (t === 'pontos') return FONTE_PONTOS;
  if (t === 'grotesca') return FONTES.grotesca.negrito;
  if (t === 'corpo') return FONTES[corpo]?.negrito;
  if (t === 'propria') return PROPRIA_DISPLAY ?? FONTES.propria.negrito;
  return undefined;
}

/** Estilo de letra de um texto: escolhe o ficheiro negrito em vez de engrossar a letra (que fica borrada). */
export function estiloLetra(tk: Pick<Tokens, 'font' | 'fontBold'> & Partial<Pick<Tokens, 'fontMedium'>>, weight?: string | number): { fontFamily?: string; fontWeight?: any } {
  const w = typeof weight === 'number' ? weight : weight === 'bold' ? 700 : weight ? parseInt(weight, 10) || 400 : 400;
  if (!tk.font) return weight !== undefined ? { fontWeight: weight } : {};
  if (w >= 600) return { fontFamily: tk.fontBold ?? tk.font, fontWeight: 'normal' };
  return w >= 500 && tk.fontMedium ? { fontFamily: tk.fontMedium, fontWeight: 'normal' } : { fontFamily: tk.font };
}

/** Paleta do modo activo. */
export const paletaDe = (t: Tema, modo: Modo): Paleta => (modo === 'dark' ? t.escuro : t.claro);
