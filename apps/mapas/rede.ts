/*
 * Pedidos dos Mapas, todos por @nothing/core/http (tempo limite, nova tentativa, cache) e com as regras de cada
 * serviço público:
 * - Nominatim: no máximo um pedido por segundo (fila), sem pesquisa a cada letra, agente da app, cache de 1 h;
 * - Photon (Komoot): só como recurso quando o Nominatim falha, para pesquisas ocasionais, como pede o servidor;
 * - Overpass: uso moderado, cache de 30 min;
 * - OSRM da FOSSGIS: um pedido por segundo (fila), alternativas e passos; se o servidor recusar o exclude,
 *   repete sem ele e diz à app que o evitamento não foi aplicado;
 * - Valhalla e GraphHopper só com endereço próprio configurado (.env), nunca os servidores de demonstração.
 */
import { getJson, qs } from '@nothing/core/http';
import { VALHALLA_URL } from './config';
import { lerOsrm, lerValhalla, pedidoValhalla, semRepetidas, urlOsrm, urlTabelaOsrm, type Evitar, type Modo, type Rota } from '@nothing/services/mapas/rotas';
import { limiteDaVia, type Limite } from '@nothing/services/mapas/velocidade';
import { lerParagens, perguntaParagens, type Paragem } from '@nothing/services/mapas/transportes';
import type { LatLon } from '@nothing/services/mapas/geo';

export type Hit = { place_id: number; display_name: string; lat: string; lon: string; type: string; name?: string; tags?: Record<string, string>; extratags?: Record<string, string> | null };
const AGENT = { 'User-Agent': 'NOTHING-launcher/1.0 (Android)' };

/** Fila que espaça os pedidos a um servidor (um por segundo, com folga). */
function fila(intervaloMs: number) {
  let cadeia: Promise<unknown> = Promise.resolve();
  let ultimo = 0;
  return <T>(f: () => Promise<T>): Promise<T> => {
    const run = cadeia.then(async () => {
      const w = intervaloMs - (Date.now() - ultimo);
      if (w > 0) await new Promise((r) => setTimeout(r, w));
      ultimo = Date.now();
      return f();
    });
    cadeia = run.catch(() => {});
    return run;
  };
}
const filaNominatim = fila(1100);
const filaOsrm = fila(1100);

export function nominatim(q: string, near?: LatLon, bounded = false): Promise<Hit[]> {
  return filaNominatim(async () => {
    const box = near ? { viewbox: `${near.lon - 0.08},${near.lat + 0.08},${near.lon + 0.08},${near.lat - 0.08}`, bounded: bounded ? 1 : 0 } : {};
    const r = await getJson<Hit[]>(`https://nominatim.openstreetmap.org/search?${qs({ q, format: 'jsonv2', limit: 15, extratags: 1, 'accept-language': 'pt', ...box })}`,
      { ttlMs: 60 * 60000, retries: 0, headers: { ...AGENT, 'Accept-Language': 'pt' } });
    return Array.isArray(r) ? r : [];
  });
}

/** Lugar num ponto (toque longo no mapa): Nominatim reverse, na mesma fila. */
export function inverso(p: LatLon): Promise<Hit | null> {
  return filaNominatim(async () => {
    const r = await getJson<Hit & { error?: string }>(`https://nominatim.openstreetmap.org/reverse?${qs({ lat: p.lat, lon: p.lon, format: 'jsonv2', zoom: 18, extratags: 1, 'accept-language': 'pt' })}`,
      { ttlMs: 60 * 60000, retries: 0, headers: { ...AGENT, 'Accept-Language': 'pt' } });
    return r && !r.error && r.lat ? r : null;
  });
}

type PhotonF = { geometry: { coordinates: [number, number] }; properties: { osm_id: number; name?: string; street?: string; housenumber?: string; city?: string; district?: string; country?: string; osm_value?: string } };
/** Photon: recurso para quando o Nominatim não responde. Pesquisas ocasionais, como o servidor pede. */
export async function photon(q: string, near?: LatLon): Promise<Hit[]> {
  const r = await getJson<{ features?: PhotonF[] }>(`https://photon.komoot.io/api/?${qs({ q, limit: 10, ...(near ? { lat: near.lat, lon: near.lon } : {}) })}`, { ttlMs: 60 * 60000, retries: 0, headers: AGENT });
  return (r.features ?? []).map((f) => {
    const p = f.properties;
    const nome = p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || 'Lugar';
    return { place_id: p.osm_id, name: nome, lat: String(f.geometry.coordinates[1]), lon: String(f.geometry.coordinates[0]), type: p.osm_value ?? '', display_name: [nome, p.street && p.name ? p.street : '', p.district, p.city, p.country].filter(Boolean).join(', ') };
  });
}

/** Pesquisa de texto: Nominatim e, se falhar, Photon. */
export async function procurar(q: string, near?: LatLon, bounded = false): Promise<Hit[]> {
  try { return await nominatim(q, near, bounded); } catch (e) {
    try { return await photon(q, near); } catch { throw e; }
  }
}

export async function overpassJson<T>(pergunta: string, ttlMin = 30, timeoutMs = 25000): Promise<T> {
  return getJson<T>(`https://overpass-api.de/api/interpreter?${qs({ data: pergunta })}`, { ttlMs: ttlMin * 60000, timeoutMs, headers: AGENT });
}

/** Lugares perto por categoria (Overpass). */
export async function overpass(tag: string, near: LatLon, radius = 3000): Promise<Hit[]> {
  const query = `[out:json][timeout:20];(node[${tag}](around:${radius},${near.lat},${near.lon});way[${tag}](around:${radius},${near.lat},${near.lon}););out center 40;`;
  const r = await overpassJson<{ elements?: { id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] }>(query);
  return (r.elements ?? []).map((e) => {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat === undefined || lon === undefined) return null;
    const t = e.tags ?? {};
    const addr = [t['addr:street'], t['addr:housenumber'], t['addr:city'] ?? t['addr:suburb']].filter(Boolean).join(' ');
    const name = t['name:pt'] || t.name || t.brand || t.operator || 'Sem nome';
    return { place_id: e.id, lat: String(lat), lon: String(lon), type: t.amenity || t.shop || '', name, tags: t, display_name: [name, addr || 'Morada não indicada'].join(', ') } as Hit;
  }).filter(Boolean) as Hit[];
}

export type Resultado = { rotas: Rota[]; evitarNaoAplicado: boolean };

/** Rotas: OSRM da FOSSGIS, ou Valhalla próprio quando configurado e a pessoa pediu para evitar terra batida. */
export async function calcularRotas(modo: Modo, pontos: LatLon[], evitar: Evitar = {}): Promise<Resultado> {
  const valhalla = VALHALLA_URL;
  if (valhalla && (evitar.terraBatida || modo !== 'carro')) {
    const r = await getJson<any>(`${valhalla.replace(/\/+$/, '')}/route`, { method: 'POST', body: pedidoValhalla(modo, pontos, evitar), ttlMs: 10 * 60000, timeoutMs: 20000, headers: AGENT });
    return { rotas: semRepetidas(lerValhalla(r, evitar, modo)), evitarNaoAplicado: false };
  }
  const pedir = (semExcluir: boolean) => filaOsrm(() => getJson<any>(urlOsrm(modo, pontos, { evitar, semExcluir }), { ttlMs: 10 * 60000, timeoutMs: 20000, headers: AGENT, retries: 1 }));
  const querExcluir = !!(evitar.portagens || evitar.autoestradas || evitar.ferries) && modo === 'carro';
  try {
    const r = await pedir(false);
    return { rotas: semRepetidas(lerOsrm(r, evitar, modo)), evitarNaoAplicado: !!evitar.terraBatida && modo === 'carro' };
  } catch (e) {
    if (!querExcluir) throw e;
    const r = await pedir(true);
    return { rotas: semRepetidas(lerOsrm(r, {}, modo)), evitarNaoAplicado: true };
  }
}

/** Tempos entre todos os pares (ordem das paragens). */
export async function tabela(modo: Modo, pontos: LatLon[]): Promise<number[][] | null> {
  try {
    const r = await filaOsrm(() => getJson<{ durations?: (number | null)[][] }>(urlTabelaOsrm(modo, pontos), { ttlMs: 10 * 60000, timeoutMs: 20000, headers: AGENT }));
    return r.durations ? r.durations.map((l) => l.map((x) => (x == null ? 1e9 : x))) : null;
  } catch { return null; }
}

/** Limite de velocidade da via mais próxima (Overpass, com cache de 6 h por célula de ~100 m). */
export async function limiteAqui(p: LatLon): Promise<Limite> {
  const lat = Math.round(p.lat * 1000) / 1000, lon = Math.round(p.lon * 1000) / 1000;
  const q = `[out:json][timeout:10];way(around:25,${lat},${lon})["highway"]["maxspeed"];out tags 3;`;
  try {
    const r = await overpassJson<{ elements?: { tags?: Record<string, string> }[] }>(q, 360, 12000);
    for (const e of r.elements ?? []) { const l = limiteDaVia(e.tags); if (l) return l; }
  } catch {}
  return null;
}

export async function paragensPerto(p: LatLon): Promise<Paragem[]> {
  return lerParagens(await overpassJson(perguntaParagens(p), 60), p);
}
