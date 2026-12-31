/*
 * Estantes e ritmo de leitura da Leitura: Quero ler, A ler e Lidos, páginas lidas por dia e dias seguidos.
 * Ideias do Openreads (GPL-2.0, só ideias: estantes fixas para não confundir) e do Readest (AGPL-3.0, só ideias:
 * progresso e hábito de leitura). Código escrito de raiz. Lógica pura em cima; o armazenamento no fim.
 */
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';

export type EstanteId = 'a-ler' | 'quero' | 'lido';
export const ESTANTES: [EstanteId, string][] = [['a-ler', 'A ler'], ['quero', 'Quero ler'], ['lido', 'Lidos']];
export const nomeEstante = (e: EstanteId) => ESTANTES.find(([id]) => id === e)?.[1] ?? 'A ler';

export type LivroEstante = {
  /** "g:<id do Gutenberg>"; outras fontes com o seu prefixo. */
  key: string;
  title: string;
  author?: string;
  cover?: string;
  estante: EstanteId;
  /** Última mudança, em ms. */
  at: number;
  /** Quando passou a Lido, em ms. */
  lidoEm?: number;
  pagina?: number;
  total?: number;
};

const MAX_LIVROS = 300;

/** Põe o livro na estante (novo ou mudado), à frente da lista. Ao passar a Lido guarda a data; ao sair de Lido esquece-a. */
export function porNaEstante(lista: LivroEstante[], livro: Omit<LivroEstante, 'at' | 'estante' | 'lidoEm'> & { estante: EstanteId }, agora = Date.now()): LivroEstante[] {
  const antes = lista.find((x) => x.key === livro.key);
  const lidoEm = livro.estante === 'lido' ? (antes?.estante === 'lido' && antes.lidoEm ? antes.lidoEm : agora) : undefined;
  const novo: LivroEstante = { ...antes, ...livro, at: agora, ...(lidoEm ? { lidoEm } : {}) };
  if (!lidoEm) delete novo.lidoEm;
  return [novo, ...lista.filter((x) => x.key !== livro.key)].slice(0, MAX_LIVROS);
}

export const tirarDaEstante = (lista: LivroEstante[], key: string) => lista.filter((x) => x.key !== key);

export const naEstante = (lista: LivroEstante[], e: EstanteId) => lista.filter((x) => x.estante === e);

export function contagens(lista: LivroEstante[]): Record<EstanteId, number> {
  const c: Record<EstanteId, number> = { 'a-ler': 0, quero: 0, lido: 0 };
  for (const x of lista) c[x.estante] = (c[x.estante] ?? 0) + 1;
  return c;
}

/**
 * Página virada num livro: entra em A ler (se ainda não estiver em Lidos) e, na última página, passa a Lido.
 * Devolve a lista nova e se acabou agora, para a app dar os parabéns uma só vez.
 */
export function paginaVirada(lista: LivroEstante[], livro: Omit<LivroEstante, 'at' | 'estante' | 'lidoEm'>, pagina: number, total: number, agora = Date.now()): { lista: LivroEstante[]; acabou: boolean } {
  const antes = lista.find((x) => x.key === livro.key);
  const ultima = total > 0 && pagina >= total - 1;
  if (antes?.estante === 'lido') return { lista: porNaEstante(lista, { ...livro, estante: 'lido', pagina, total }, agora), acabou: false };
  if (ultima) return { lista: porNaEstante(lista, { ...livro, estante: 'lido', pagina, total }, agora), acabou: true };
  return { lista: porNaEstante(lista, { ...livro, estante: 'a-ler', pagina, total }, agora), acabou: false };
}

/** Livros lidos num ano. */
export const lidosNoAno = (lista: LivroEstante[], ano: number) =>
  lista.filter((x) => x.estante === 'lido' && x.lidoEm && new Date(x.lidoEm).getFullYear() === ano).length;

// ---- ritmo: páginas por dia

/** Páginas lidas por dia, "AAAA-MM-DD" para número. */
export type Ritmo = Record<string, number>;
export const MAX_DIAS = 400;

export function diaIso(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function diaAntes(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return diaIso(new Date(y, m - 1, d - 1));
}

/** Soma páginas ao dia e esquece os dias mais antigos do que MAX_DIAS registos. */
export function registarPaginas(r: Ritmo, dia: string, n = 1): Ritmo {
  const out: Ritmo = { ...r, [dia]: Math.max(0, (r[dia] ?? 0) + n) };
  const dias = Object.keys(out).sort();
  for (const velho of dias.slice(0, Math.max(0, dias.length - MAX_DIAS))) delete out[velho];
  return out;
}

/** Dias seguidos com leitura até hoje. Hoje ainda sem páginas não quebra a série (conta a partir de ontem). */
export function diasSeguidos(r: Ritmo, hoje: string): number {
  let dia = (r[hoje] ?? 0) > 0 ? hoje : diaAntes(hoje);
  let n = 0;
  while ((r[dia] ?? 0) > 0) { n++; dia = diaAntes(dia); }
  return n;
}

/** Frase curta do ritmo para o topo da Leitura; vazia quando ainda não há leitura registada. */
export function fraseRitmo(r: Ritmo, hoje: string): string {
  const pags = r[hoje] ?? 0;
  const serie = diasSeguidos(r, hoje);
  const partes: string[] = [];
  if (pags) partes.push(`Hoje: ${pags} ${pags === 1 ? 'página' : 'páginas'}`);
  if (serie > 1) partes.push(`${serie} dias seguidos a ler`);
  else if (!pags && serie === 1) partes.push('Leu ontem. Uma página hoje mantém a série');
  return partes.join('. ');
}

// ---- armazenamento (um só para todos os ecrãs)

const K_ESTANTES = 'reading:estantes';
const K_RITMO = 'reading:ritmo';
type Estado = { livros: LivroEstante[]; ritmo: Ritmo; pronto: boolean };
let estado: Estado = { livros: [], ritmo: {}, pronto: false };
let aCarregar: Promise<void> | null = null;
const subs = new Set<(e: Estado) => void>();

const limpos = (v: unknown): LivroEstante[] => (Array.isArray(v) ? v.filter((x) => x && typeof x.key === 'string' && typeof x.title === 'string' && ['a-ler', 'quero', 'lido'].includes(x.estante)) : []);

function garantir() {
  if (estado.pronto) return Promise.resolve();
  aCarregar ??= Promise.all([load<unknown>(K_ESTANTES, []), load<Ritmo>(K_RITMO, {})])
    .then(([l, r]) => { estado = { livros: limpos(l), ritmo: r && typeof r === 'object' ? r : {}, pronto: true }; subs.forEach((f) => f(estado)); })
    .catch(() => { estado = { ...estado, pronto: true }; });
  return aCarregar;
}

function mudar(next: Partial<Estado>) {
  estado = { ...estado, ...next };
  if (next.livros) save(K_ESTANTES, estado.livros);
  if (next.ritmo) save(K_RITMO, estado.ritmo);
  subs.forEach((f) => f(estado));
}

export async function lerEstantes(): Promise<LivroEstante[]> { await garantir(); return estado.livros; }
export async function lerRitmo(): Promise<Ritmo> { await garantir(); return estado.ritmo; }

export async function guardarNaEstante(livro: Omit<LivroEstante, 'at' | 'estante' | 'lidoEm'>, e: EstanteId) {
  await garantir();
  mudar({ livros: porNaEstante(estado.livros, { ...livro, estante: e }) });
}
export async function tirarLivro(key: string) {
  await garantir();
  mudar({ livros: tirarDaEstante(estado.livros, key) });
}
/** Regista a página virada (estantes e ritmo). Devolve true quando o livro acabou agora. */
export async function registarLeitura(livro: Omit<LivroEstante, 'at' | 'estante' | 'lidoEm'>, pagina: number, total: number, contaPagina: boolean): Promise<boolean> {
  await garantir();
  const r = paginaVirada(estado.livros, livro, pagina, total);
  mudar({ livros: r.lista, ...(contaPagina ? { ritmo: registarPaginas(estado.ritmo, diaIso()) } : {}) });
  return r.acabou;
}
/** Só o ritmo (textos de outras fontes, que não entram nas estantes). */
export async function contarPagina() {
  await garantir();
  mudar({ ritmo: registarPaginas(estado.ritmo, diaIso()) });
}

export function useEstantes() {
  const [e, setE] = useState(estado);
  useEffect(() => {
    subs.add(setE);
    garantir().then(() => setE(estado));
    return () => { subs.delete(setE); };
  }, []);
  return e;
}
