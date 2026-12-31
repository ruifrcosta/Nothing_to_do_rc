/*
 * Lógica pura do Centro de som (testada em __tests__/som-logica.test.ts): curva do equalizador, risco de distorção,
 * perfis guardados pela pessoa e adaptação de um perfil às bandas de outro telefone.
 * Ideias de funcionalidades do Wavelet (documentação pública, sem licença de código: só ideias): perfis próprios,
 * atenção à distorção quando os ganhos somam demasiado e comparar com e sem efeitos. Nenhum código foi copiado.
 */

export type Banda = { index: number; hz: number; level: number };
/** Ponto de um perfil: frequência em Hz e ganho em milibéis (100 mB = 1 dB). */
export type PontoPerfil = { hz: number; mb: number };
export type Perfil = { id: string; name: string; points: PontoPerfil[]; bass: number; virt: number; loud: number; at: number };
export const MAX_PERFIS = 12;

/** Ganho em milibéis numa frequência, por interpolação em escala logarítmica entre os pontos do perfil. */
export function ganhoEm(points: PontoPerfil[], hz: number): number {
  const pts = points.filter((p) => p.hz > 0 && Number.isFinite(p.mb)).sort((a, b) => a.hz - b.hz);
  if (!pts.length) return 0;
  const x = Math.log10(Math.max(20, hz));
  if (x <= Math.log10(pts[0].hz)) return pts[0].mb;
  if (x >= Math.log10(pts[pts.length - 1].hz)) return pts[pts.length - 1].mb;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = Math.log10(pts[i].hz), b = Math.log10(pts[i + 1].hz);
    if (x >= a && x <= b) return pts[i].mb + ((x - a) / (b - a || 1)) * (pts[i + 1].mb - pts[i].mb);
  }
  return 0;
}

/** Níveis de um perfil para as bandas deste telefone, dentro dos limites do equalizador. */
export function niveisPara(points: PontoPerfil[], bandas: Banda[], min: number, max: number): { index: number; level: number }[] {
  return bandas.map((b) => ({ index: b.index, level: Math.round(Math.max(min, Math.min(max, ganhoEm(points, b.hz)))) }));
}

/** Curva do equalizador normalizada (0 em baixo, 1 em cima), com n pontos de 20 Hz a 20 kHz, para desenhar. */
export function curva(bandas: Banda[], min: number, max: number, n = 32): number[] {
  const pts = bandas.map((b) => ({ hz: b.hz, mb: b.level }));
  const span = Math.max(1, max - min);
  return Array.from({ length: n }, (_, i) => {
    const hz = Math.pow(10, Math.log10(20) + (i / Math.max(1, n - 1)) * (Math.log10(20000) - Math.log10(20)));
    return Math.max(0, Math.min(1, (ganhoEm(pts, hz) - min) / span));
  });
}

export type Risco = 'baixo' | 'medio' | 'alto';

/**
 * Risco de distorção: soma do maior ganho das bandas, do reforço de volume e de uma estimativa do reforço de graves
 * (até 6 dB no máximo). Acima de 9 dB é alto; acima de 5 dB, médio.
 */
export function riscoDistorcao(bandas: Banda[], loudnessMb: number, bass: number): { risco: Risco; db: number } {
  const maxBand = Math.max(0, ...bandas.map((b) => b.level));
  const db = (maxBand + Math.max(0, loudnessMb)) / 100 + (Math.max(0, Math.min(1000, bass)) / 1000) * 6;
  const r = Math.round(db * 10) / 10;
  return { risco: r > 9 ? 'alto' : r > 5 ? 'medio' : 'baixo', db: r };
}

/** Nome de perfil limpo: sem espaços a mais, até 24 letras. Vazio devolve null. */
export function nomePerfil(v: string): string | null {
  const t = v.replace(/\s+/g, ' ').trim().slice(0, 24);
  return t || null;
}

/** Guarda o estado actual como perfil. Um nome igual (sem contar maiúsculas) substitui o anterior. */
export function guardarPerfil(lista: Perfil[], name: string, s: { bands: Banda[]; bass: number; virtualizer: number; loudness: number }, id: string, agora = Date.now()): Perfil[] {
  const n = nomePerfil(name);
  if (!n) return lista;
  const p: Perfil = { id, name: n, points: s.bands.map((b) => ({ hz: b.hz, mb: b.level })), bass: s.bass, virt: s.virtualizer, loud: s.loudness, at: agora };
  return [p, ...lista.filter((x) => x.name.toLowerCase() !== n.toLowerCase())].slice(0, MAX_PERFIS);
}

/** Lista guardada válida (dados antigos ou estragados ficam de fora). */
export function limparPerfis(v: unknown): Perfil[] {
  if (!Array.isArray(v)) return [];
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  return v.filter((p) => p && typeof p === 'object' && typeof p.name === 'string' && typeof p.id === 'string' && Array.isArray(p.points))
    .map((p) => ({ id: p.id, name: p.name, at: num(p.at), bass: num(p.bass), virt: num(p.virt), loud: num(p.loud),
      points: (p.points as unknown[]).filter((q): q is PontoPerfil => !!q && typeof q === 'object' && num((q as PontoPerfil).hz) > 0).map((q) => ({ hz: q.hz, mb: num(q.mb) })) }))
    .slice(0, MAX_PERFIS);
}
