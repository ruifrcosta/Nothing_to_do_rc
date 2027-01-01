// Números pseudo-aleatórios com semente, iguais no telefone e no servidor (função academia da Neon).
// mulberry32 (domínio público) para o gerador e cyrb53 (domínio público) para passar texto a semente.
// Nenhuma parte do jogo usa Math.random: a mesma semente dá sempre a mesma ronda.

/** Resumo de 53 bits de um texto (cyrb53). */
export function resumo(texto: string, semente = 0): number {
  let h1 = 0xdeadbeef ^ semente;
  let h2 = 0x41c6ce57 ^ semente;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export type Rng = {
  /** Número em [0, 1). */
  real: () => number;
  /** Inteiro entre a e b, ambos incluídos. */
  inteiro: (a: number, b: number) => number;
  escolher: <T>(lista: readonly T[]) => T;
  baralhar: <T>(lista: readonly T[]) => T[];
  /** Gerador independente para uma parte da ronda, para que mudar uma parte não mude as outras. */
  ramo: (nome: string) => Rng;
};

export function criarRng(semente: string | number): Rng {
  const base = typeof semente === 'number' ? semente >>> 0 : resumo(semente) >>> 0;
  let a = base || 0x9e3779b9;
  const real = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const inteiro = (x: number, y: number) => x + Math.floor(real() * (y - x + 1));
  const escolher = <T,>(l: readonly T[]): T => l[Math.floor(real() * l.length)];
  const baralhar = <T,>(l: readonly T[]): T[] => {
    const c = [...l];
    for (let i = c.length - 1; i > 0; i--) {
      const j = Math.floor(real() * (i + 1));
      [c[i], c[j]] = [c[j], c[i]];
    }
    return c;
  };
  return { real, inteiro, escolher, baralhar, ramo: (nome) => criarRng(`${base}:${nome}`) };
}

/** Semente nova para uma ronda local (no servidor, a semente vem de crypto.getRandomValues). */
export function sementeLocal(agora = Date.now(), extra = ''): string {
  return `local-${agora.toString(36)}-${resumo(`${agora}:${extra}`).toString(36)}`;
}
