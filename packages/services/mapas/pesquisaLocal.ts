/*
 * Pesquisa sem rede: índice de lugares e moradas de um pacote, feito a partir do Overpass na altura da descarga
 * (nós e vias com nome ou com morada). Procura por palavras sem acentos, com prefixos ("farm tal" encontra
 * "Farmácia Talatona"), e ordena pela qualidade da coincidência e pela distância.
 */
import { fold } from '@nothing/core/texto';
import { haversineM, type Caixa, type LatLon } from './geo';

export type LugarLocal = { n: string; c: string; lat: number; lon: number; a?: string; tel?: string; h?: string; w?: string };
export type Indice = { versao: 1; caixa: Caixa; criado: number; lugares: LugarLocal[] };

type Elemento = { type?: string; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

/** Categoria legível a partir das etiquetas principais. */
export function categoria(t: Record<string, string>): string {
  const par = t.amenity ? ['amenity', t.amenity] : t.shop ? ['shop', t.shop] : t.tourism ? ['tourism', t.tourism] : t.leisure ? ['leisure', t.leisure] : t.office ? ['office', t.office] : t.healthcare ? ['healthcare', t.healthcare] : t.public_transport ? ['public_transport', t.public_transport] : t.highway === 'bus_stop' ? ['highway', 'bus_stop'] : t.place ? ['place', t.place] : null;
  if (!par) return t['addr:street'] ? 'morada' : 'lugar';
  return NOMES[par[1]] ?? par[1].replace(/_/g, ' ');
}

const NOMES: Record<string, string> = {
  pharmacy: 'farmácia', hospital: 'hospital', clinic: 'clínica', doctors: 'médico', dentist: 'dentista', restaurant: 'restaurante', cafe: 'café',
  fast_food: 'comida rápida', bar: 'bar', pub: 'bar', bank: 'banco', atm: 'multicaixa', fuel: 'combustível', school: 'escola', university: 'universidade',
  college: 'escola', kindergarten: 'jardim de infância', place_of_worship: 'igreja ou templo', police: 'esquadra', post_office: 'correios', marketplace: 'mercado',
  supermarket: 'supermercado', convenience: 'loja de conveniência', bakery: 'padaria', butcher: 'talho', hairdresser: 'cabeleireiro', clothes: 'roupa',
  mobile_phone: 'telemóveis', electronics: 'electrónica', hardware: 'ferragens', car_repair: 'oficina', hotel: 'hotel', guest_house: 'pensão',
  museum: 'museu', attraction: 'atracção', park: 'parque', stadium: 'estádio', pitch: 'campo', sports_centre: 'pavilhão', bus_stop: 'paragem',
  platform: 'paragem', station: 'estação', city: 'cidade', town: 'vila', suburb: 'bairro', neighbourhood: 'bairro', village: 'aldeia',
  parking: 'estacionamento', taxi: 'praça de táxis', townhall: 'administração', courthouse: 'tribunal', embassy: 'embaixada', library: 'biblioteca',
};

/** Índice compacto a partir dos elementos do Overpass (out center tags). */
export function criarIndice(elementos: Elemento[], caixa: Caixa, agora = Date.now()): Indice {
  const vistos = new Set<string>();
  const lugares: LugarLocal[] = [];
  for (const e of elementos) {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, t = e.tags ?? {};
    if (lat === undefined || lon === undefined) continue;
    const rua = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
    const n = (t['name:pt'] || t.name || t.brand || (rua ? rua : '')).trim();
    if (!n) continue;
    const chave = `${fold(n)}|${lat.toFixed(4)}|${lon.toFixed(4)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const l: LugarLocal = { n, c: categoria(t), lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
    const a = [rua && rua !== n ? rua : '', t['addr:suburb'] || t['addr:city'] || ''].filter(Boolean).join(', ');
    if (a) l.a = a;
    if (t.phone || t['contact:phone']) l.tel = (t.phone || t['contact:phone']).split(';')[0].trim();
    if (t.opening_hours) l.h = t.opening_hours;
    if (t.website || t['contact:website']) l.w = (t.website || t['contact:website']).split(';')[0].trim();
    lugares.push(l);
  }
  return { versao: 1, caixa, criado: agora, lugares };
}

/** Pergunta ao Overpass para o índice de uma caixa: tudo o que tem nome ou morada, sem geometria. */
export function perguntaOverpass(c: Caixa): string {
  const b = `${c[1]},${c[0]},${c[3]},${c[2]}`;
  return `[out:json][timeout:90];(node["name"](${b});way["name"]["highway"!~"."](${b});node["addr:street"](${b});way["addr:street"](${b}););out center tags;`;
}

const palavras = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

export type Achado = LugarLocal & { pontos: number; distM: number | null };

/** Procura no índice. Cada palavra da pesquisa tem de aparecer (inteira ou como início de uma palavra). */
export function procurarLocal(ind: Indice, q: string, perto?: LatLon | null, max = 20): Achado[] {
  const pq = palavras(q);
  if (!pq.length) return [];
  const out: Achado[] = [];
  for (const l of ind.lugares) {
    const pn = palavras(`${l.n} ${l.c} ${l.a ?? ''}`);
    let pontos = 0, ok = true;
    for (const w of pq) {
      let melhor = 0;
      for (const x of pn) { if (x === w) { melhor = 3; break; } if (x.startsWith(w)) melhor = Math.max(melhor, 2); else if (w.length >= 4 && x.includes(w)) melhor = Math.max(melhor, 1); }
      if (!melhor) { ok = false; break; }
      pontos += melhor;
    }
    if (!ok) continue;
    if (fold(l.n).startsWith(fold(q.trim()))) pontos += 2;
    const distM = perto ? haversineM(perto, l) : null;
    out.push({ ...l, pontos, distM });
  }
  return out.sort((a, b) => b.pontos - a.pontos || (a.distM ?? 0) - (b.distM ?? 0)).slice(0, max);
}

/** Lugares de uma categoria perto de um ponto, do mais perto para o mais longe. */
export function pertoLocal(ind: Indice, cat: string, p: LatLon, raioM = 3000, max = 40): Achado[] {
  const c = fold(cat);
  return ind.lugares.filter((l) => fold(l.c) === c).map((l) => ({ ...l, pontos: 0, distM: haversineM(p, l) }))
    .filter((l) => l.distM <= raioM).sort((a, b) => a.distM - b.distM).slice(0, max);
}
