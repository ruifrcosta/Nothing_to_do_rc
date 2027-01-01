/*
 * Geometria das janelas que crescem a partir do que se tocou (pasta, mosaico de categoria, menu).
 * Lógica pura, sem React Native, para os testes. Regras em docs/MOVIMENTO.md.
 */

export type Retangulo = { x: number; y: number; width: number; height: number };

/** Transformação inicial de uma janela no destino para parecer que está no lugar da origem. */
export type TransformOrigem = { translateX: number; translateY: number; scale: number };

const IDENTIDADE: TransformOrigem = { translateX: 0, translateY: 0, scale: 1 };

/** Um rectângulo com medidas utilizáveis (medições a zero ou NaN aparecem antes do primeiro desenho). */
export function valido(r: Retangulo | null | undefined): r is Retangulo {
  return !!r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0;
}

/**
 * Deslocação e escala que põem o centro do destino no centro da origem, com a escala uniforme que faz o destino
 * caber por cima da origem (o lado maior manda, para o conteúdo não se deformar). A escala nunca passa de 1 nem
 * desce abaixo de `minimo`: nada nasce de escala 0.
 */
export function transformDaOrigem(origem: Retangulo | null | undefined, destino: Retangulo | null | undefined, minimo = 0.2): TransformOrigem {
  if (!valido(origem) || !valido(destino)) return IDENTIDADE;
  const cx = origem.x + origem.width / 2, cy = origem.y + origem.height / 2;
  const dx = destino.x + destino.width / 2, dy = destino.y + destino.height / 2;
  const s = Math.max(origem.width / destino.width, origem.height / destino.height);
  return { translateX: cx - dx, translateY: cy - dy, scale: Math.min(1, Math.max(minimo, s)) };
}

/** Sem origem (aberto por código, por exemplo pelo assistente): cresce um pouco a partir do centro, de 0,96. */
export const SEM_ORIGEM: TransformOrigem = { translateX: 0, translateY: 0, scale: 0.96 };

/** Valor intermédio da transformação para um progresso de 0 (na origem) a 1 (no destino). */
export function emProgresso(t: TransformOrigem, p: number): TransformOrigem {
  const k = Math.min(1, Math.max(0, p));
  // + 0 tira o zero negativo (-0) quando k chega a 1.
  return { translateX: t.translateX * (1 - k) + 0, translateY: t.translateY * (1 - k) + 0, scale: t.scale + (1 - t.scale) * k };
}

/**
 * Opacidade do conteúdo da janela ao longo do progresso: invisível no primeiro quinto (ainda do tamanho do ícone)
 * e inteira a meio. Assim o ícone parece abrir-se em vez de aparecer uma cópia minúscula do painel.
 */
export const OPACIDADE_CONTEUDO = { inputRange: [0, 0.2, 0.55, 1], outputRange: [0, 0, 1, 1] } as const;

/** Fecho a arrastar: a partir de que distância ou velocidade (px/ms) um gesto para baixo fecha a janela. */
export function deveFechar(dy: number, vy: number, altura: number) {
  if (vy > 0.5) return true;
  if (vy < -0.2) return false;
  return dy > Math.min(160, Math.max(80, altura * 0.25));
}
