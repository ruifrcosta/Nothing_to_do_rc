import type { Modo, Tema } from './modelo';
import { coresTeclado, juntarCoresTeclado, type CoresTeclado } from './teclado';

/*
 * Tema activo fora dos componentes: para o teclado, para módulos nativos e para quem precise das cores sem
 * React (por exemplo, ao desenhar uma imagem). Actualizado pelo ThemeProvider.
 */

type Actual = { tema: Tema; modo: Modo };
let actual: Actual | null = null;
const ouvintes = new Set<(a: Actual) => void>();

export function definirTemaActual(tema: Tema, modo: Modo) {
  if (actual && actual.tema === tema && actual.modo === modo) return;
  actual = { tema, modo };
  ouvintes.forEach((f) => { try { f(actual!); } catch {} });
}

export const temaActual = (): Actual | null => actual;

/** Cores do teclado do tema activo (null antes de o tema carregar). */
export function coresTecladoActuais(): CoresTeclado | null {
  return actual ? coresTeclado(actual.tema, actual.modo) : null;
}

/** Avisa quando o tema activo ou o modo mudam. Devolve a função para deixar de ouvir. */
export function aoMudarTema(f: (a: Actual) => void): () => void {
  ouvintes.add(f);
  return () => { ouvintes.delete(f); };
}

/**
 * Para o ecrã do teclado: junta as cores do tema activo ao JSON de keyboardPayload antes de o enviar ao teclado.
 * Sem tema carregado, ou com um tema de teclado escolhido à mão, devolve o JSON como veio.
 */
export function juntarTemaActual(payload: Record<string, string | boolean>): Record<string, string | boolean> {
  const c = coresTecladoActuais();
  return c ? juntarCoresTeclado(payload, c) : payload;
}
