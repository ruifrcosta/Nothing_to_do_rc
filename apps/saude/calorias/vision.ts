import { visionStructured } from '@nothing/core/vision';
import { FOOD_PROMPT, FOOD_SCHEMA, itemsFromDetected, parseVisionOutput, type MealItem } from './logic';

/*
 * Análise da fotografia com o modelo de visão do telefone (packages/core/vision.ts).
 * O modelo só propõe: devolve nomes e gramas, que passam pela tabela e que a pessoa confirma ou corrige.
 */

export type AnalysisPhase = 'loading' | 'analysing';

export async function analysePhoto(uri: string, onPhase?: (p: AnalysisPhase) => void): Promise<MealItem[]> {
  onPhase?.('analysing');
  const r = await visionStructured<unknown>(uri, FOOD_PROMPT, FOOD_SCHEMA, {
    maxTokens: 360,
    onLoading: (l) => onPhase?.(l ? 'loading' : 'analysing'),
  });
  return itemsFromDetected(parseVisionOutput(r.data ?? r.raw));
}
