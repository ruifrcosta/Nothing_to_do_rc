/*
 * Transportes públicos. Não encontrámos um feed GTFS aberto e confirmado para Luanda (pesquisa de 01/01/2027 no
 * Transitland e na Mobility Database), por isso a app usa o que está no OpenStreetMap: paragens de autocarro e de
 * candongueiro (táxi colectivo, share_taxi), estações e as linhas (relações route=bus, minibus, share_taxi, train)
 * que lá passam, mais o percurso a pé até à paragem. Quando houver um GTFS aberto, entra aqui.
 */
import { haversineM, type LatLon } from './geo';

export type Paragem = { id: number; nome: string; lat: number; lon: number; tipos: ('autocarro' | 'candongueiro' | 'comboio' | 'barco')[]; linhas: string[]; distM: number };

/** Pergunta ao Overpass: paragens num raio e as relações de linha que as incluem. */
export function perguntaParagens(p: LatLon, raioM = 800): string {
  const a = `(around:${raioM},${p.lat},${p.lon})`;
  return `[out:json][timeout:25];(node["highway"="bus_stop"]${a};node["public_transport"~"platform|stop_position"]${a};node["amenity"~"bus_station|ferry_terminal"]${a};node["railway"~"station|halt"]${a};node["share_taxi"="yes"]${a};)->.p;.p out body;rel(bn.p)["route"~"bus|minibus|share_taxi|train|ferry"];out tags;`;
}

type El = { type: string; id: number; lat?: number; lon?: number; tags?: Record<string, string>; members?: { type: string; ref: number }[] };

/** Paragens da resposta, com os tipos e as linhas de cada uma, da mais perto para a mais longe. */
export function lerParagens(r: { elements?: El[] }, p: LatLon): Paragem[] {
  const els = r.elements ?? [];
  const linhas = new Map<number, Set<string>>();
  const tipoLinha = new Map<number, Set<string>>();
  for (const e of els) {
    if (e.type !== 'relation') continue;
    const t = e.tags ?? {};
    const nome = [t.ref, t.name].filter(Boolean).join(' ').trim() || 'Linha sem nome';
    for (const m of e.members ?? []) {
      if (m.type !== 'node') continue;
      (linhas.get(m.ref) ?? linhas.set(m.ref, new Set()).get(m.ref)!).add(nome);
      (tipoLinha.get(m.ref) ?? tipoLinha.set(m.ref, new Set()).get(m.ref)!).add(t.route);
    }
  }
  const out: Paragem[] = [];
  for (const e of els) {
    if (e.type !== 'node' || e.lat === undefined || e.lon === undefined) continue;
    const t = e.tags ?? {};
    const tipos = new Set<Paragem['tipos'][number]>();
    const rotas = tipoLinha.get(e.id) ?? new Set();
    if (t.share_taxi === 'yes' || rotas.has('share_taxi') || rotas.has('minibus')) tipos.add('candongueiro');
    if (t.highway === 'bus_stop' || t.bus === 'yes' || rotas.has('bus') || t.amenity === 'bus_station') tipos.add('autocarro');
    if (t.railway || t.train === 'yes' || rotas.has('train')) tipos.add('comboio');
    if (t.amenity === 'ferry_terminal' || t.ferry === 'yes' || rotas.has('ferry')) tipos.add('barco');
    if (!tipos.size) tipos.add('autocarro');
    out.push({ id: e.id, nome: t['name:pt'] || t.name || 'Paragem sem nome', lat: e.lat, lon: e.lon, tipos: [...tipos], linhas: [...(linhas.get(e.id) ?? [])].sort(), distM: haversineM(p, { lat: e.lat, lon: e.lon }) });
  }
  return out.sort((a, b) => a.distM - b.distM);
}

/** Minutos a pé a 4,8 km/h, com um factor de 1,3 para as ruas não serem rectas. */
export const minutosAPe = (m: number) => Math.max(1, Math.round((m * 1.3) / 80));
