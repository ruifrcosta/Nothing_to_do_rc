// Calculadora de discos: que discos pôr de cada lado da barra para chegar a uma carga, com os discos que a pessoa tem.

export type PlateResult = {
  /** Discos de um lado, do mais pesado para o mais leve. */
  perSide: number[];
  /** Carga que se consegue montar (barra mais discos dos dois lados). */
  total: number;
  /** Diferença para a carga pedida (0 quando é exacta). */
  missing: number;
  /** A carga pedida é menor do que a barra. */
  belowBar: boolean;
};

const U = 20; // unidades de 0,05 kg
const toU = (kg: number) => Math.round(kg * U);

/**
 * Melhor combinação por lado: a maior carga que não passa do alvo, com o menor número de discos.
 * `counts` limita os pares de cada disco (por omissão 10 pares de cada).
 */
export function plates(targetKg: number, barKg = 20, available: number[] = [25, 20, 15, 10, 5, 2.5, 1.25], counts?: Record<string, number>): PlateResult {
  const bar = Math.max(0, barKg);
  if (!(targetKg > 0) || targetKg < bar) return { perSide: [], total: bar, missing: Math.max(0, Math.round((targetKg - bar) * 100) / 100), belowBar: targetKg < bar };
  const side = toU((targetKg - bar) / 2);
  const list = [...new Set(available.filter((p) => p > 0))].sort((a, b) => b - a);
  // best[v] = menor número de discos para somar v unidades; from[v] = disco usado.
  const INF = 1e9;
  const best = new Array<number>(side + 1).fill(INF);
  const from = new Array<number>(side + 1).fill(-1);
  best[0] = 0;
  for (let pi = 0; pi < list.length; pi++) {
    const w = toU(list[pi]);
    const max = Math.max(0, Math.floor(counts?.[String(list[pi])] ?? 10));
    for (let c = 0; c < max; c++) {
      let changed = false;
      for (let v = side; v >= w; v--) {
        if (best[v - w] + 1 < best[v]) { best[v] = best[v - w] + 1; from[v] = pi; changed = true; }
      }
      if (!changed) break;
    }
  }
  let v = side;
  while (v > 0 && best[v] >= INF) v--;
  const perSide: number[] = [];
  let cur = v;
  while (cur > 0 && from[cur] >= 0) { const p = list[from[cur]]; perSide.push(p); cur -= toU(p); }
  perSide.sort((a, b) => b - a);
  const total = Math.round((bar + (2 * v) / U) * 100) / 100;
  return { perSide, total, missing: Math.round((targetKg - total) * 100) / 100, belowBar: false };
}

/** Texto curto: "2 x 20 + 1 x 5 de cada lado". */
export function platesText(r: PlateResult): string {
  if (r.belowBar) return 'Menos do que a barra.';
  if (!r.perSide.length) return 'Só a barra.';
  const groups: [number, number][] = [];
  for (const p of r.perSide) { const g = groups.find((x) => x[0] === p); if (g) g[1]++; else groups.push([p, 1]); }
  return `${groups.map(([p, n]) => `${n} x ${String(p).replace('.', ',')}`).join(' + ')} de cada lado`;
}
