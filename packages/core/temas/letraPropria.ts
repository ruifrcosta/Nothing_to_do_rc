/*
 * Letra própria do FDAIE: descrição dos ficheiros que estão em assets/fonts com o prefixo Propria-.
 * Este ficheiro é escrito por `node scripts/letra-propria.mjs`. Não editar à mão: o guião lê os ficheiros, tira o
 * nome da família de dentro de cada um e volta a escrever este ficheiro e letraPropriaFicheiros.ts.
 * Instruções em docs/PERSONALIZAR.md, secção Letra própria.
 */

export type LetraPropria = {
  /** Nome da família, lido do próprio ficheiro de letra. */
  nome: string;
  /** Que ficheiros existem: Propria-Regular, Propria-Medium, Propria-Bold, Propria-Display, Propria-Italic e Propria-Mono. */
  regular: boolean;
  medio: boolean;
  negrito: boolean;
  display: boolean;
  /** Display itálico estreito, para palavras de destaque (como as colecções da marca FDE/AI). */
  italico: boolean;
  mono: boolean;
};

export const LETRA_PROPRIA = { nome: "FDAIE", regular: true, medio: true, negrito: true, display: true, italico: true, mono: true } as LetraPropria | null;
