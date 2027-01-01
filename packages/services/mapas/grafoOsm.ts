/*
 * Grafo de estradas a partir dos elementos do Overpass, no telefone (pacote sem rede). Igual a
 * py/mapas/mapas/osm.py: a mesma entrada dá o mesmo GrafoJson (vectores.json).
 */
import { classeDeHighway, type Classe } from './eta';
import { haversineM, type Caixa } from './geo';
import type { GrafoJson } from './grafo';
import { ZONAS } from './velocidade';

export const VIAS_CARRO = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service', 'track']);
export const VIAS_PE = new Set([...[...VIAS_CARRO].filter((v) => v !== 'motorway' && v !== 'motorway_link'), 'footway', 'path', 'pedestrian', 'steps', 'cycleway']);
const LIVRE: Record<Classe, number> = { autoestrada: 90, principal: 60, secundaria: 45, local: 30, servico: 15 };
const PE_KMH = 5;

/** Como o round do Python para números positivos com .5 afastados (os dados reais nunca caem no meio exacto). */
const arred = (x: number, casas: number) => { const f = 10 ** casas; return Math.round(x * f) / f; };

/** Igual a ler_maxspeed do Python (e a lerMaxspeed de velocidade.ts, só o número). */
function kmhDe(v: string | undefined): number | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const p = s.split(';')[0].trim();
  const m = /^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh|knots)?$/i.exec(p);
  if (m) {
    let n = parseFloat(m[1]);
    const u = (m[2] ?? '').toLowerCase();
    if (u === 'mph') n *= 1.609344; else if (u === 'knots') n *= 1.852;
    n = Math.floor(n + 0.5);
    return n > 0 && n <= 200 ? n : null;
  }
  return ZONAS[p] ?? null;
}

export function sentido(t: Record<string, string>, modo: 'carro' | 'pe'): -1 | 0 | 1 {
  if (modo === 'pe') return 0;
  const o = t.oneway ?? '';
  if (o === 'yes' || o === '1' || o === 'true') return 1;
  if (o === '-1') return -1;
  if (o === 'no') return 0;
  if (t.highway === 'motorway' || t.highway === 'motorway_link' || t.junction === 'roundabout' || t.junction === 'circular') return 1;
  return 0;
}

type El = { type?: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> };

export function grafoDeElementos(els: El[], modo: 'carro' | 'pe' = 'carro'): GrafoJson {
  const vias = modo === 'carro' ? VIAS_CARRO : VIAS_PE;
  const coords = new Map<number, [number, number]>();
  for (const e of els) if (e.type === 'node' && e.lat !== undefined && e.lon !== undefined) coords.set(e.id, [e.lat, e.lon]);
  const indice = new Map<number, number>();
  const nos: [number, number][] = [];
  const arestas: GrafoJson['arestas'] = [];
  let vmax = PE_KMH;
  const no = (id: number) => { let i = indice.get(id); if (i === undefined) { i = nos.length; indice.set(id, i); nos.push(coords.get(id)!); } return i; };
  for (const w of els) {
    if (w.type !== 'way') continue;
    const t = w.tags ?? {};
    const h = t.highway;
    if (!h || !vias.has(h) || t.access === 'no' || t.access === 'private' || (modo === 'carro' && t.motor_vehicle === 'no')) continue;
    const ids = (w.nodes ?? []).filter((n) => coords.has(n));
    if (ids.length < 2) continue;
    const classe = classeDeHighway(h);
    const kmh = modo === 'pe' ? PE_KMH : kmhDe(t.maxspeed) ?? LIVRE[classe];
    vmax = Math.max(vmax, kmh);
    const s = sentido(t, modo);
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1], b = ids[i];
      const ia = no(a), ib = no(b);
      const m0 = haversineM({ lat: coords.get(a)![0], lon: coords.get(a)![1] }, { lat: coords.get(b)![0], lon: coords.get(b)![1] });
      const seg = arred(m0 / (kmh / 3.6), 2), m = arred(m0, 1);
      if (s >= 0) arestas.push([ia, ib, seg, m, classe]);
      if (s <= 0) arestas.push([ib, ia, seg, m, classe]);
    }
  }
  return { versao: 1, nos, arestas, vmaxKmh: vmax };
}

/** Pergunta ao Overpass para o grafo de uma caixa (vias com carro ou a pé, nós incluídos). */
export function perguntaGrafo(c: Caixa, modo: 'carro' | 'pe' = 'carro'): string {
  const vias = [...(modo === 'carro' ? VIAS_CARRO : VIAS_PE)].join('|');
  return `[out:json][timeout:120];way["highway"~"^(${vias})$"](${c[1]},${c[0]},${c[3]},${c[2]});(._;>;);out body qt;`;
}
