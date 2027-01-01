import { tMapas } from './i18n';
/*
 * Lógica pura dos Mapas (testada em __tests__/mapas-logica.test.ts): modos de rota, durações, detalhes de um lugar
 * a partir das etiquetas do OpenStreetMap e lugares guardados.
 * Ideias de funcionalidades do Organic Maps (Apache-2.0): rotas a pé e de bicicleta, lugares guardados, acções da
 * ficha do lugar (ligar, site, horário, abrir noutra app). Nenhum código do Organic Maps foi copiado.
 */

export type LatLon = { lat: number; lon: number };
export type Modo = 'carro' | 'pe' | 'bicicleta';
export const MODOS = (): [Modo, string][] => ([['carro', tMapas('logica.carro')], ['pe', tMapas('logica.pe')], ['bicicleta', tMapas('logica.bicicleta')]]);
export const MODO_FRASE: Record<Modo, string> = { carro: 'de carro', pe: 'a pé', bicicleta: 'de bicicleta' };

/**
 * Endereço da rota. Carro: servidor de demonstração do OSRM. A pé e de bicicleta: servidores OSRM da FOSSGIS
 * (routing.openstreetmap.de), com os perfis próprios de cada modo.
 */
export function routeUrl(modo: Modo, from: LatLon, to: LatLon): string {
  const pts = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  const q = 'overview=simplified&geometries=geojson';
  if (modo === 'carro') return `https://router.project-osrm.org/route/v1/driving/${pts}?${q}`;
  const perfil = modo === 'pe' ? 'routed-foot' : 'routed-bike';
  return `https://routing.openstreetmap.de/${perfil}/route/v1/driving/${pts}?${q}`;
}

/** Duração legível: "8 min", "1 h", "1 h 20 min". */
export function fmtMin(min: number): string {
  if (!Number.isFinite(min) || min < 0) return '';
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export type Detalhes = { telefone: string | null; site: string | null; horario: string | null };

const primeiro = (v: string | undefined) => (v ?? '').split(';').map((x) => x.trim()).find(Boolean) ?? null;

/** Telefone, site e horário a partir das etiquetas do OpenStreetMap (Overpass ou extratags do Nominatim). */
export function detalhesDeTags(tags: Record<string, string> | null | undefined): Detalhes {
  const t = tags ?? {};
  const tel = primeiro(t.phone ?? t['contact:phone'] ?? t['contact:mobile']);
  const telLimpo = tel ? tel.replace(/[^\d+]/g, '') : '';
  let site = primeiro(t.website ?? t['contact:website'] ?? t.url);
  if (site && !/^https?:\/\//i.test(site)) site = `https://${site}`;
  if (site && !/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(site)) site = null;
  const h = (t.opening_hours ?? '').trim();
  const horario = !h ? null : h === '24/7' ? 'Aberto 24 horas' : h;
  return { telefone: telLimpo.length >= 6 ? telLimpo : null, site, horario };
}

/** Endereço geo: que as apps de mapas do telefone abrem (Organic Maps, OsmAnd, outras). */
export function geoUri(lat: number, lon: number, nome?: string): string {
  const ll = `${lat},${lon}`;
  return `geo:${ll}?q=${ll}${nome ? `(${encodeURIComponent(nome)})` : ''}`;
}

export type Guardado = { id: string; name: string; addr: string; lat: number; lon: number; at: number };
export const MAX_GUARDADOS = 200;

/** Identificador estável de um lugar: coordenadas arredondadas a cerca de um metro. */
export const idLugar = (lat: number, lon: number) => `${lat.toFixed(5)},${lon.toFixed(5)}`;

export const estaGuardado = (lista: Guardado[], lat: number, lon: number) => lista.some((g) => g.id === idLugar(lat, lon));

/** Guarda ou retira um lugar. O mais recente fica primeiro; sem repetidos; no máximo MAX_GUARDADOS. */
export function alternarGuardado(lista: Guardado[], l: { name: string; addr: string; lat: number; lon: number }, agora = Date.now()): Guardado[] {
  if (!Number.isFinite(l.lat) || !Number.isFinite(l.lon)) return lista;
  const id = idLugar(l.lat, l.lon);
  if (lista.some((g) => g.id === id)) return lista.filter((g) => g.id !== id);
  return [{ id, name: l.name.trim() || 'Lugar sem nome', addr: l.addr.trim(), lat: l.lat, lon: l.lon, at: agora }, ...lista].slice(0, MAX_GUARDADOS);
}

/** Lista guardada válida (dados antigos ou estragados ficam de fora). */
export function limparGuardados(v: unknown): Guardado[] {
  if (!Array.isArray(v)) return [];
  return v.filter((g): g is Guardado => !!g && typeof g === 'object' && typeof (g as Guardado).name === 'string'
    && Number.isFinite((g as Guardado).lat) && Number.isFinite((g as Guardado).lon))
    .map((g) => ({ ...g, id: idLugar(g.lat, g.lon), addr: typeof g.addr === 'string' ? g.addr : '', at: Number.isFinite(g.at) ? g.at : 0 }));
}
