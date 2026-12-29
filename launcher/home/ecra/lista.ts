/*
 * Modo Lista do ecrã inicial: lógica pura (letras, índice alfabético, efeito de onda, favoritas e gestos das
 * linhas). Testada em __tests__/lista.test.ts. A interface está em listaUi.tsx.
 */

/** Ordem do índice: A a Z e, no fim, # para nomes que começam por número ou símbolo. */
export const LETRAS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];

const dobrar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Letra de um nome, sem acentos (Árvore vai para A, Ébano para E); números e símbolos vão para #. */
export function letraDe(nome: string): string {
  const c = dobrar((nome ?? '').trim()).charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
}

/** Compara nomes como se lê em português: sem distinguir acentos nem maiúsculas; # fica no fim. */
export function compararNomes(a: string, b: string): number {
  const la = letraDe(a), lb = letraDe(b);
  if (la === '#' && lb !== '#') return 1;
  if (lb === '#' && la !== '#') return -1;
  return dobrar(a).localeCompare(dobrar(b), 'pt', { sensitivity: 'base' });
}

export type Seccao<T> = { letra: string; itens: T[] };

/** Agrupa por letra, já ordenado. */
export function seccoes<T>(itens: T[], nome: (t: T) => string): Seccao<T>[] {
  const ord = [...itens].sort((a, b) => compararNomes(nome(a), nome(b)));
  const out: Seccao<T>[] = [];
  for (const it of ord) {
    const l = letraDe(nome(it));
    const last = out[out.length - 1];
    if (last && last.letra === l) last.itens.push(it); else out.push({ letra: l, itens: [it] });
  }
  return out;
}

/** Letras que têm pelo menos uma app (as outras aparecem esbatidas no índice). */
export const letrasComApps = <T,>(itens: T[], nome: (t: T) => string) => new Set(itens.map((t) => letraDe(nome(t))));

/**
 * Letra sob o dedo: y medido desde o topo do índice, com a altura total do índice. Fora dos limites fica na
 * primeira ou na última letra.
 */
export function letraNaPosicao(y: number, altura: number, letras: string[] = LETRAS): { indice: number; letra: string } {
  const n = letras.length;
  if (!n || altura <= 0) return { indice: 0, letra: letras[0] ?? 'A' };
  const i = Math.max(0, Math.min(n - 1, Math.floor((y / altura) * n)));
  return { indice: i, letra: letras[i] };
}

/** A letra pedida não tem apps: salta para a secção seguinte que tenha (ou a anterior, no fim). */
export function seccaoMaisProxima<T>(secs: Seccao<T>[], letra: string): number {
  if (!secs.length) return -1;
  const alvo = LETRAS.indexOf(letra);
  for (let i = 0; i < secs.length; i++) if (LETRAS.indexOf(secs[i].letra) >= alvo) return i;
  return secs.length - 1;
}

/**
 * Efeito de onda no índice: as letras perto do dedo crescem e afastam-se da beira. Devolve a escala (1 longe do
 * dedo, até `max` na letra activa) e o desvio para dentro do ecrã, em pontos.
 */
export function onda(i: number, activo: number | null, raio = 3, max = 2.1, desvioMax = 34): { escala: number; desvio: number } {
  if (activo === null) return { escala: 1, desvio: 0 };
  const d = Math.abs(i - activo);
  if (d >= raio) return { escala: 1, desvio: 0 };
  const t = Math.cos((d / raio) * (Math.PI / 2)); // 1 na letra activa, 0 no limite do raio
  return { escala: 1 + (max - 1) * t * t, desvio: desvioMax * t * t };
}

/* ---------------------------------------------------------------- favoritas */

export const MAX_FAVORITAS = 12;

/** Favoritas iniciais: as sugeridas e depois as mais usadas, sem repetir, até `n`. */
export function favoritasIniciais(sugeridas: string[], maisUsadas: string[], n = 7): string[] {
  const out: string[] = [];
  for (const k of [...sugeridas, ...maisUsadas]) if (k && !out.includes(k)) { out.push(k); if (out.length >= n) break; }
  return out;
}

/** Favoritas ainda existentes (uma app desinstalada desaparece sem deixar buraco). */
export const favoritasValidas = (favs: string[], existentes: Set<string>) => favs.filter((k) => existentes.has(k));

export function juntarFavorita(favs: string[], key: string): string[] {
  if (favs.includes(key)) return favs;
  return [...favs, key].slice(-MAX_FAVORITAS);
}

export type Desfazer = { key: string; pos: number };

/** Tira uma favorita e devolve o que é preciso para Desfazer (a posição onde estava). */
export function tirarFavorita(favs: string[], key: string): { favs: string[]; desfazer: Desfazer | null } {
  const pos = favs.indexOf(key);
  if (pos < 0) return { favs, desfazer: null };
  return { favs: favs.filter((k) => k !== key), desfazer: { key, pos } };
}

/** Repõe a favorita no mesmo lugar. */
export function reporFavorita(favs: string[], d: Desfazer | null): string[] {
  if (!d || favs.includes(d.key)) return favs;
  const out = [...favs];
  out.splice(Math.max(0, Math.min(d.pos, out.length)), 0, d.key);
  return out;
}

export function moverFavorita(favs: string[], key: string, delta: number): string[] {
  const i = favs.indexOf(key);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= favs.length) return favs;
  const out = [...favs];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/* ---------------------------------------------------------------- gestos das linhas */

export type GestoLinha = 'atalhos' | 'tirar' | null;

/**
 * Deslizar uma linha: para a direita abre os atalhos da app, para a esquerda tira-a das favoritas.
 * Só conta um gesto claramente horizontal e com pelo menos 28% da largura (ou 96 pontos).
 */
export function gestoLinha(dx: number, dy: number, largura: number): GestoLinha {
  if (Math.abs(dx) < Math.abs(dy) * 1.8) return null;
  const limite = Math.min(96, Math.max(48, largura * 0.28));
  if (dx >= limite) return 'atalhos';
  if (dx <= -limite) return 'tirar';
  return null;
}

/* ---------------------------------------------------------------- notificações na linha */

export type NotifResumo = { n: number; texto: string };

/** Resumo por app: quantas notificações e a mais recente (título e texto). Ignora as contínuas e as de música. */
export function resumoNotificacoes(lista: { package: string; title?: string; text?: string; time?: number; ongoing?: boolean; media?: boolean }[] | null | undefined): Record<string, NotifResumo> {
  const out: Record<string, NotifResumo & { t: number }> = {};
  for (const n of lista ?? []) {
    if (!n?.package || n.ongoing || n.media) continue;
    const texto = [n.title, n.text].filter((x) => x && x.trim()).join(': ').replace(/\s+/g, ' ').trim();
    const cur = out[n.package];
    const t = n.time ?? 0;
    if (!cur) out[n.package] = { n: 1, texto, t };
    else { cur.n += 1; if (t >= cur.t && texto) { cur.texto = texto; cur.t = t; } }
  }
  const res: Record<string, NotifResumo> = {};
  for (const [k, v] of Object.entries(out)) res[k] = { n: v.n, texto: v.texto };
  return res;
}

/** Pacote Android de uma chave da lista ("a:pacote" ou "a:pacote:actividade"); null para apps do NOTHING. */
export function pacoteDe(key: string): string | null {
  if (!key.startsWith('a:')) return null;
  return key.slice(2).split(':')[0] || null;
}
