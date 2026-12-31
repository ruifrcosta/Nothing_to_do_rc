// Ferramentas do FDAIE nos Mapas: procurar um local, calcular a rota (carro, a pé ou bicicleta) e os lugares guardados.
// Usam o OpenStreetMap (Nominatim, com a fila de um pedido por segundo da app) e o OSRM; os locais abrem dentro dos Mapas.
import { getPlace } from '@nothing/services/geo/location';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { getSaved, nominatim, osrm, setSaved, type Hit } from './index';
import { MODO_FRASE, alternarGuardado, estaGuardado, type Modo } from './logica';

const APP = 'maps';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });

const valid = (h: Hit | undefined | null): h is Hit => !!h && Number.isFinite(+h.lat) && Number.isFinite(+h.lon);
const nameOf = (h: Hit) => h.name || h.display_name.split(',')[0];
const addrOf = (h: Hit) => h.display_name.split(',').slice(1, 4).join(',').trim();
const km = (d: number) => (d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1).replace('.', ',')} km`);
const mins = (m: number) => (m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`);
function distanceKm(a: { lat: number; lon: number }, lat: number, lon: number) {
  const R = 6371, dLat = ((lat - a.lat) * Math.PI) / 180, dLon = ((lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const modoDe = (v: unknown): Modo => { const t = String(v ?? '').toLowerCase(); return /p[eé]|andar|caminh/.test(t) ? 'pe' : /bici/.test(t) ? 'bicicleta' : 'carro'; };
const openOf = (h: Hit) => ({ module: APP, screen: 'place', params: { hit: h } });

registerTool({
  name: 'mapas.local.procurar',
  app: APP,
  description: 'Procura um lugar ou morada no mapa, perto da pessoa quando a localização é conhecida.',
  params: {
    pesquisa: { type: 'string', description: 'Nome do lugar ou morada, por exemplo "farmácia Talatona".', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o lugar.');
    const me = await getPlace().catch(() => null);
    let hits: Hit[];
    try { hits = (await nominatim(q, me ?? undefined)).filter(valid).slice(0, 6); } catch { return fail('O OpenStreetMap não respondeu. Verifique a ligação à Internet.'); }
    if (!hits.length) return ok(`Não encontrei "${q}" no mapa.`, { locais: [] });
    const list = hits.map((h) => ({
      nome: nameOf(h), morada: addrOf(h), lat: +h.lat, lon: +h.lon,
      distancia: me && !me.approximate ? km(distanceKm(me, +h.lat, +h.lon)) : null, open: openOf(h),
    }));
    return ok(`${list.length} locais: ${list.map((l) => `${l.nome}${l.distancia ? ` (${l.distancia})` : ''}`).join('; ')}.`, { locais: list });
  },
});

registerTool({
  name: 'mapas.rota.calcular',
  app: APP,
  description: 'Distância e tempo de viagem (carro, a pé ou de bicicleta) desde a localização da pessoa até um lugar.',
  params: {
    destino: { type: 'string', description: 'Lugar ou morada de destino.', required: true },
    modo: { type: 'string', description: 'carro (por omissão), a pé ou bicicleta.' },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.destino ?? '').trim();
    if (!q) return fail('Indique o destino.');
    const me = await getPlace().catch(() => null);
    if (!me || me.approximate) return fail('Sem a localização exacta do telefone não consigo calcular a rota. Abra os Mapas e autorize a localização.');
    let hit: Hit | undefined;
    try { hit = (await nominatim(q, me)).find(valid); } catch { return fail('O OpenStreetMap não respondeu. Verifique a ligação à Internet.'); }
    if (!hit) return fail(`Não encontrei "${q}" no mapa.`);
    let r: Awaited<ReturnType<typeof osrm>>;
    const modo = modoDe(a.modo);
    try { r = await osrm(me, { lat: +hit.lat, lon: +hit.lon }, modo); } catch { return fail('O serviço de rotas não respondeu. Tente de novo.'); }
    if (!r) return fail(`Não há rota ${MODO_FRASE[modo]} até ${nameOf(hit)}.`);
    return ok(`Até ${nameOf(hit)}: ${km(r.km)}, cerca de ${mins(r.min)} ${MODO_FRASE[modo]}.`, { destino: nameOf(hit), morada: addrOf(hit), modo, km: Math.round(r.km * 10) / 10, minutos: Math.round(r.min), open: openOf(hit) });
  },
});

registerTool({
  name: 'mapas.guardados.ver',
  app: APP,
  description: 'Lugares que a pessoa guardou nos Mapas, do mais recente para o mais antigo.',
  params: {},
  risk: 'read',
  run: async () => {
    const list = await getSaved();
    if (!list.length) return ok('Ainda não há lugares guardados nos Mapas.', { lugares: [] });
    const top = list.slice(0, 20).map((g) => ({ nome: g.name, morada: g.addr, lat: g.lat, lon: g.lon }));
    return ok(`${list.length} lugares guardados: ${top.map((g) => g.nome).join('; ')}.`, { lugares: top });
  },
});

registerTool({
  name: 'mapas.lugar.guardar',
  app: APP,
  description: 'Procura um lugar ou morada e guarda-o nos lugares guardados dos Mapas.',
  params: {
    lugar: { type: 'string', description: 'Lugar ou morada a guardar.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const q = String(a.lugar ?? '').trim();
    if (!q) return fail('Indique o lugar.');
    const me = await getPlace().catch(() => null);
    let hit: Hit | undefined;
    try { hit = (await nominatim(q, me ?? undefined)).find(valid); } catch { return fail('O OpenStreetMap não respondeu. Verifique a ligação à Internet.'); }
    if (!hit) return fail(`Não encontrei "${q}" no mapa.`);
    const before = await getSaved();
    if (estaGuardado(before, +hit.lat, +hit.lon)) return ok(`${nameOf(hit)} já está nos guardados.`, { lugar: nameOf(hit), open: openOf(hit) });
    setSaved(alternarGuardado(before, { name: nameOf(hit), addr: addrOf(hit), lat: +hit.lat, lon: +hit.lon }));
    return { ok: true, text: `${nameOf(hit)} guardado nos Mapas.`, data: { lugar: nameOf(hit), morada: addrOf(hit), open: openOf(hit) }, undo: async () => { setSaved(before); } };
  },
});
