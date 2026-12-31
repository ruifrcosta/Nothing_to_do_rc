import type { Etiquetas, FonteId, Tema, Titulos } from './modelo';
import { LETRA_PROPRIA } from './letraPropria';

/*
 * Sistema de letra do FDAIE: quatro papéis (títulos, texto, mono e números) resolvidos num só sítio a partir do
 * tema e da escolha da pessoa (par de letras, tamanho, peso dos títulos e matriz de pontos). Os componentes lêem
 * os papéis já resolvidos nos tokens (tokens.ts); o teclado, o centro e o fundo animado recebem o tema já com a
 * letra aplicada. Lógica pura, testada em __tests__/personalizar.test.ts.
 */

export type ParLetra = 'fdaie' | 'grotesca' | 'geometrica' | 'editorial' | 'tecnica' | 'pontos' | 'sistema' | 'propria';
/** Peso dos títulos: leve usa o ficheiro normal da família dos títulos, forte o negrito. */
export type PesoLetra = 'leve' | 'forte';

export type Letra = {
  /** Par escolhido; null segue o tema. */
  par: ParLetra | null;
  /** Escala do texto (0,9 a 1,25), multiplicada pelos tamanhos de origem. */
  escala: number;
  peso: PesoLetra;
  /** Títulos e números em matriz de pontos, com qualquer par. */
  pontos: boolean;
};

export const LETRA_BASE: Letra = { par: null, escala: 1, peso: 'forte', pontos: false };

export type InfoPar = { id: ParLetra; nome: string; nota: string; fonte: FonteId; titulos: Titulos; etiquetas: Etiquetas };

export const PARES_LETRA: InfoPar[] = [
  { id: 'propria', nome: 'FDAIE', nota: 'A letra FDAIE: títulos pesados e largos, texto FDAIE e etiquetas em mono.', fonte: 'propria', titulos: 'propria', etiquetas: 'mono' },
  // O id 'fdaie' fica para as escolhas já guardadas: é o par de 2026 (Space Grotesk e IBM Plex).
  { id: 'fdaie', nome: 'Clássica', nota: 'Grotesca nos títulos, Plex no texto e etiquetas em mono.', fonte: 'plex', titulos: 'grotesca', etiquetas: 'mono' },
  { id: 'grotesca', nome: 'Grotesca', nota: 'Space Grotesk em tudo, firme e técnica.', fonte: 'grotesca', titulos: 'grotesca', etiquetas: 'mono' },
  { id: 'geometrica', nome: 'Geométrica', nota: 'Outfit, redonda e leve, nos títulos e no texto.', fonte: 'outfit', titulos: 'corpo', etiquetas: 'texto' },
  { id: 'editorial', nome: 'Editorial', nota: 'Plex nos títulos e no texto, como uma revista.', fonte: 'plex', titulos: 'corpo', etiquetas: 'texto' },
  { id: 'tecnica', nome: 'Técnica', nota: 'JetBrains Mono em tudo, como um terminal.', fonte: 'mono', titulos: 'corpo', etiquetas: 'mono' },
  { id: 'pontos', nome: 'Matriz', nota: 'Títulos e números em pontos de luz, texto em grotesca.', fonte: 'grotesca', titulos: 'pontos', etiquetas: 'mono' },
  { id: 'sistema', nome: 'Sistema', nota: 'A letra do telefone, sem ficheiros próprios.', fonte: 'sistema', titulos: 'sistema', etiquetas: 'texto' },
];

export const ESCALAS_LETRA: [number, string][] = [[0.9, 'Pequena'], [1, 'Normal'], [1.1, 'Grande'], [1.25, 'Muito grande']];
export const PESOS_LETRA: [PesoLetra, string][] = [['leve', 'Leve'], ['forte', 'Forte']];

/** A letra própria está incluída nesta compilação (ficheiros Propria-* em assets/fonts). */
export const temLetraPropria = (l = LETRA_PROPRIA) => !!l && (l.regular || l.display);

/** Pares que esta compilação pode mostrar: o da letra própria só aparece com os ficheiros. */
export function paresDisponiveis(propria = temLetraPropria()): InfoPar[] {
  return PARES_LETRA.filter((p) => p.id !== 'propria' || propria).map((p) => (p.id === 'propria' && LETRA_PROPRIA ? { ...p, nome: LETRA_PROPRIA.nome || p.nome } : p));
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Lê uma letra guardada ou recebida num código; valores desconhecidos voltam aos de origem. */
export function normalizarLetra(x: unknown): Letra {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<Letra>;
  const par = PARES_LETRA.some((p) => p.id === o.par) ? (o.par as ParLetra) : null;
  const escala = typeof o.escala === 'number' && Number.isFinite(o.escala) ? Math.round(clamp(o.escala, 0.85, 1.3) * 100) / 100 : 1;
  const peso: PesoLetra = o.peso === 'leve' ? 'leve' : 'forte';
  return { par, escala, peso, pontos: o.pontos === true };
}

export const mesmaLetra = (a: Letra, b: Letra) => a.par === b.par && a.escala === b.escala && a.peso === b.peso && a.pontos === b.pontos;

/**
 * Tema com a letra escolhida: o par troca a letra do texto, a dos títulos e as etiquetas; a matriz de pontos põe os
 * títulos em pontos. O par da letra própria é ignorado quando a compilação não tem os ficheiros.
 */
export function comLetra(t: Tema, l: Letra, propria = temLetraPropria()): Tema {
  const par = l.par ? PARES_LETRA.find((p) => p.id === l.par) : undefined;
  const usa = par && (par.id !== 'propria' || propria) ? par : undefined;
  const fonte = usa?.fonte ?? t.fonte;
  const titulos: Titulos = l.pontos ? 'pontos' : usa?.titulos ?? t.titulos;
  const etiquetas = usa?.etiquetas ?? t.etiquetas;
  if (fonte === t.fonte && titulos === t.titulos && etiquetas === t.etiquetas) return t;
  return { ...t, fonte, titulos, etiquetas };
}

/** Par que corresponde às letras de um tema (para marcar a escolha actual quando a pessoa segue o tema). */
export function parDoTema(t: Pick<Tema, 'fonte' | 'titulos'>): ParLetra | null {
  return PARES_LETRA.find((p) => p.fonte === t.fonte && p.titulos === t.titulos)?.id ?? null;
}
