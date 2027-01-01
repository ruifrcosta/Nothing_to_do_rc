// Funções antigas dos Mapas (1.x) que outras partes ainda chamam: pesquisa do Nominatim e rota simples do OSRM.
import { getJson } from '@nothing/core/http';
import type { LatLon } from '@nothing/services/mapas/geo';
import { routeUrl, type Modo } from './logica';
export { nominatim } from './rede';

export async function osrm(from: LatLon, to: LatLon, modo: Modo = 'carro') {
  const r = await getJson<{ routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }>(
    routeUrl(modo, from, to), { ttlMs: 10 * 60000, timeoutMs: 15000, headers: { 'User-Agent': 'NOTHING-launcher/1.0 (Android)' } });
  const best = r.routes?.[0];
  return best ? { km: best.distance / 1000, min: best.duration / 60, line: best.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]) } : null;
}
