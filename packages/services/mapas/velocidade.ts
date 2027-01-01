/*
 * Limite de velocidade a partir das etiquetas do OpenStreetMap (maxspeed, maxspeed:forward, maxspeed:backward).
 * Só mostra números escritos no mapa ou zonas com valor conhecido; uma zona sem valor certo (por exemplo AO:urban)
 * fica sem limite, em vez de inventar um número.
 */

export type Limite = { kmh: number; fonte: 'sinal' | 'zona' } | null;

/** Zonas implícitas com valor legal conhecido. Angola fica de fora até haver fonte confirmada. */
export const ZONAS: Record<string, number> = {
  'PT:urban': 50, 'PT:rural': 90, 'PT:trunk': 100, 'PT:motorway': 120,
  'BR:urban': 60, 'BR:rural': 80,
  'ZA:urban': 60, 'ZA:rural': 100, 'ZA:motorway': 120,
  'NA:urban': 60, 'NA:rural': 100,
};

/** Lê um valor de maxspeed: "50", "50 mph", "80;60", "PT:urban", "none", "walk", "signals". */
export function lerMaxspeed(v: string | undefined | null): Limite {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const primeiro = s.split(';')[0].trim();
  const m = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh|knots)?$/i.exec(primeiro);
  if (m) {
    let n = parseFloat(m[1]);
    const u = (m[2] ?? '').toLowerCase();
    if (u === 'mph') n *= 1.609344;
    else if (u === 'knots') n *= 1.852;
    n = Math.round(n);
    return n > 0 && n <= 200 ? { kmh: n, fonte: 'sinal' } : null;
  }
  const z = ZONAS[primeiro];
  return z ? { kmh: z, fonte: 'zona' } : null;
}

/** Limite de uma via no sentido de marcha: maxspeed:forward ou :backward primeiro, depois maxspeed. */
export function limiteDaVia(tags: Record<string, string> | null | undefined, sentido: 'frente' | 'tras' = 'frente'): Limite {
  const t = tags ?? {};
  const dirigido = lerMaxspeed(sentido === 'frente' ? t['maxspeed:forward'] : t['maxspeed:backward']);
  return dirigido ?? lerMaxspeed(t.maxspeed) ?? lerMaxspeed(t['zone:maxspeed']) ?? lerMaxspeed(t['source:maxspeed']);
}

/** Está acima do limite com margem (5 km/h ou 5%, o maior)? */
export function excesso(velocidadeKmh: number, limite: Limite): boolean {
  if (!limite || !Number.isFinite(velocidadeKmh)) return false;
  return velocidadeKmh > limite.kmh + Math.max(5, limite.kmh * 0.05);
}
