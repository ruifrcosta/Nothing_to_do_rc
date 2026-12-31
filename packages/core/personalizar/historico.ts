/*
 * Desfazer e refazer do Personalizar. Lógica pura: cada mudança empurra o estado anterior para o passado; mudanças
 * seguidas da mesma chave (por exemplo, arrastar a escala da letra) juntam-se numa só entrada se chegarem em menos
 * de `juntarMs`. Um valor igual ao presente não cria entrada.
 */

export type Historico<T> = {
  passado: T[];
  presente: T;
  futuro: T[];
  /** Chave e hora da última mudança, para juntar mudanças seguidas. */
  chave: string | null;
  em: number;
};

export const LIMITE_HISTORICO = 60;
export const JUNTAR_MS = 700;

export const criarHistorico = <T,>(inicial: T): Historico<T> => ({ passado: [], presente: inicial, futuro: [], chave: null, em: 0 });

const igual = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function mudar<T>(h: Historico<T>, proximo: T, opts: { chave?: string; agora?: number; juntarMs?: number } = {}): Historico<T> {
  if (igual(h.presente, proximo)) return h;
  const agora = opts.agora ?? Date.now();
  const juntar = !!opts.chave && opts.chave === h.chave && agora - h.em < (opts.juntarMs ?? JUNTAR_MS) && h.passado.length > 0;
  const passado = juntar ? h.passado : [...h.passado, h.presente].slice(-LIMITE_HISTORICO);
  return { passado, presente: proximo, futuro: [], chave: opts.chave ?? null, em: agora };
}

export function desfazer<T>(h: Historico<T>): Historico<T> {
  if (!h.passado.length) return h;
  const anterior = h.passado[h.passado.length - 1];
  return { passado: h.passado.slice(0, -1), presente: anterior, futuro: [h.presente, ...h.futuro], chave: null, em: 0 };
}

export function refazer<T>(h: Historico<T>): Historico<T> {
  if (!h.futuro.length) return h;
  const [seguinte, ...resto] = h.futuro;
  return { passado: [...h.passado, h.presente].slice(-LIMITE_HISTORICO), presente: seguinte, futuro: resto, chave: null, em: 0 };
}

export const podeDesfazer = (h: Historico<unknown>) => h.passado.length > 0;
export const podeRefazer = (h: Historico<unknown>) => h.futuro.length > 0;
