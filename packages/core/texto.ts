// Texto sem acentos e em minúsculas, para comparar pesquisas, nomes e comandos em português.
// Uma só definição para todo o NOTHING (antes havia uma cópia em cada app).

/** "Água Fria" passa a "agua fria". Aceita null e undefined (devolve ""). */
export const fold = (s: string | null | undefined) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O mesmo que fold, sem espaços nas pontas. */
export const foldTrim = (s: string | null | undefined) => fold(s).trim();
