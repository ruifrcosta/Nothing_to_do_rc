import type { TextStyle } from 'react-native';

/**
 * Sombra do texto desenhado directamente sobre a imagem de fundo do início (theme.sobreImagem). Sem ela, a data, o
 * relógio e os nomes dos ícones desapareciam sobre imagens claras ou cheias de detalhe. Fora da imagem, nada.
 * Lógica pura, para os testes.
 */
export function sombraTexto(theme: { sobreImagem?: boolean; sombra?: string }, px = 14): TextStyle | null {
  if (!theme.sobreImagem || !theme.sombra) return null;
  return { textShadowColor: theme.sombra, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: Math.max(3, Math.min(8, Math.round(px / 4))) };
}
