/*
 * Versículos guardados da Bíblia: marcar um versículo no capítulo e encontrá-lo depois no início da app.
 * Lógica pura em cima (testada em __tests__/biblia-guardados.test.ts); o armazenamento no fim.
 */
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';

export type Guardado = { bookId: string; book: string; chapter: number; verse: number; text: string; at: number };
export const MAX_GUARDADOS = 500;

const chaveVersiculo = (bookId: string, chapter: number, verse: number) => `${bookId}.${chapter}.${verse}`;
const chave = (g: Pick<Guardado, 'bookId' | 'chapter' | 'verse'>) => chaveVersiculo(g.bookId, g.chapter, g.verse);

/** Referência legível, por exemplo "João 3:16". */
export const referencia = (g: Pick<Guardado, 'book' | 'chapter' | 'verse'>) => `${g.book} ${g.chapter}:${g.verse}`;

/** Guarda ou tira o versículo; o mais recente fica à frente. Devolve a lista e se ficou guardado. */
export function alternarGuardado(lista: Guardado[], g: Omit<Guardado, 'at'>, agora = Date.now()): { lista: Guardado[]; guardado: boolean } {
  const k = chave(g);
  if (lista.some((x) => chave(x) === k)) return { lista: lista.filter((x) => chave(x) !== k), guardado: false };
  return { lista: [{ ...g, text: g.text.trim(), at: agora }, ...lista].slice(0, MAX_GUARDADOS), guardado: true };
}

/** Versículos guardados de um capítulo, para os marcar no leitor. */
export function guardadosNoCapitulo(lista: Guardado[], bookId: string, chapter: number): Set<number> {
  return new Set(lista.filter((x) => x.bookId === bookId && x.chapter === chapter).map((x) => x.verse));
}

/** Texto para partilhar: o versículo entre aspas e a referência com a tradução. */
export const textoPartilha = (g: Pick<Guardado, 'book' | 'chapter' | 'verse' | 'text'>) =>
  `"${g.text.trim()}" ${referencia(g)}, Almeida Revista e Corrigida (1911).`;

const limpos = (v: unknown): Guardado[] => (Array.isArray(v)
  ? v.filter((x) => x && typeof x.bookId === 'string' && typeof x.text === 'string' && Number.isFinite(x.chapter) && Number.isFinite(x.verse))
  : []);

// ---- armazenamento

const K = 'bible:saved';
let estado: Guardado[] = [];
let pronto = false;
let aCarregar: Promise<void> | null = null;
const subs = new Set<(l: Guardado[]) => void>();

function garantir() {
  if (pronto) return Promise.resolve();
  aCarregar ??= load<unknown>(K, []).then((v) => { estado = limpos(v); pronto = true; subs.forEach((f) => f(estado)); }).catch(() => { pronto = true; });
  return aCarregar;
}

export async function lerGuardados(): Promise<Guardado[]> { await garantir(); return estado; }

export async function alternar(g: Omit<Guardado, 'at'>): Promise<boolean> {
  await garantir();
  const r = alternarGuardado(estado, g);
  estado = r.lista;
  save(K, estado);
  subs.forEach((f) => f(estado));
  return r.guardado;
}

export function useGuardados() {
  const [l, setL] = useState(estado);
  useEffect(() => {
    subs.add(setL);
    garantir().then(() => setL(estado));
    return () => { subs.delete(setL); };
  }, []);
  return l;
}
