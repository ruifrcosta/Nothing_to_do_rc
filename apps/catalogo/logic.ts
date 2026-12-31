// Catálogo de APIs: pesquisa com ordem de relevância e lista das guardadas. Lógica pura, testada.
import { fold } from '@nothing/core/texto';

export type ApiLike = { cat: string; name: string; desc: string; url: string; auth: string; https: boolean; cors: string };
export type Filtros = { free: boolean; https: boolean; cors: boolean };
export const SEM_FILTROS: Filtros = { free: false, https: false, cors: false };

export const passa = (a: ApiLike, f: Filtros) => (!f.free || !a.auth) && (!f.https || a.https) && (!f.cors || a.cors === 'yes');

/**
 * Procura com todas as palavras no nome ou na descrição, sem acentos nem maiúsculas. Primeiro o nome igual,
 * depois o nome que começa pela pesquisa, o nome que a contém e por fim só a descrição.
 */
export function procurarApis<T extends ApiLike>(lista: T[], q: string, f: Filtros = SEM_FILTROS, limite = 60): T[] {
  const alvo = fold(q).trim();
  const palavras = alvo.split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];
  const pontos: [T, number][] = [];
  for (const a of lista) {
    if (!passa(a, f)) continue;
    const nome = fold(a.name);
    const tudo = `${nome} ${fold(a.desc)}`;
    if (!palavras.every((p) => tudo.includes(p))) continue;
    const p = nome === alvo ? 0 : nome.startsWith(alvo) ? 1 : palavras.every((w) => nome.includes(w)) ? 2 : 3;
    pontos.push([a, p]);
  }
  return pontos.sort((x, y) => x[1] - y[1] || x[0].name.localeCompare(y[0].name)).slice(0, limite).map((x) => x[0]);
}

/** Chave estável de uma API (categoria e nome). */
export const chaveApi = (a: { cat: string; name: string }) => `${a.cat}|${a.name}`;

/** Guarda ou retira uma API (as mais recentes primeiro, no máximo 100). */
export const alternarGuardada = (lista: string[], chave: string) => (lista.includes(chave) ? lista.filter((x) => x !== chave) : [chave, ...lista].slice(0, 100));

/** As APIs guardadas, pela ordem em que foram guardadas, ignorando as que saíram do catálogo. */
export function guardadas<T extends ApiLike>(lista: T[], chaves: string[]): T[] {
  const porChave = new Map(lista.map((a) => [chaveApi(a), a]));
  return chaves.map((k) => porChave.get(k)).filter((a): a is T => !!a);
}
