/*
 * Ficheiros da letra própria, registados em App.tsx com os mesmos nomes que o React Native e o Kotlin procuram.
 * Escrito por `node scripts/letra-propria.mjs` (docs/PERSONALIZAR.md, secção Letra própria). Não editar à mão.
 * Vazio enquanto não houver ficheiros Propria-*.ttf ou Propria-*.otf em assets/fonts.
 */

export const FICHEIROS_LETRA_PROPRIA: Record<string, number> = {
  'Propria-Regular': require('../../../assets/fonts/Propria-Regular.ttf'),
  'Propria-Medium': require('../../../assets/fonts/Propria-Medium.ttf'),
  'Propria-Bold': require('../../../assets/fonts/Propria-Bold.ttf'),
  'Propria-Display': require('../../../assets/fonts/Propria-Display.ttf'),
  'Propria-Italic': require('../../../assets/fonts/Propria-Italic.ttf'),
  'Propria-Mono': require('../../../assets/fonts/Propria-Mono.ttf'),
};
