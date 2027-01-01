/*
 * Rede do Procurar para comprar (docs/MAPAS.md):
 * - lojas e lugares pelo Overpass: um só pedido por pesquisa, fila de um pedido a cada 2 s, cache de 30 min, agente
 *   da app (uso moderado, como pede o servidor público);
 * - preços agregados da comunidade pela função precos da Neon, só com EXPO_PUBLIC_NEON_PRECOS_URL; sem servidor, só
 *   os relatos feitos neste telefone;
 * - Open Prices (Open Food Facts, ODbL) para um código de barras, um pedido por segundo no máximo (o servidor aceita
 *   2 por segundo por IP e bloqueia um dia quem insiste depois de 429), só quando a pessoa pede.
 * O modelo do telefone só ajuda a perceber frases que o dicionário não conhece (validarSugestao).
 */
import { getJson, qs } from '@nothing/core/http';
import { accessToken } from '@nothing/services/neon';
import { askStructured } from '@nothing/services/ai';
import { categoriaDeTags, categoriasPara, perguntaCategorias, type Categoria } from '@nothing/services/mapas/produtos';
import { esquemaSugestao, INSTRUCAO_SUGESTAO, lerIntencao, validarSugestao, type Intencao, type Sugestao } from '@nothing/services/mapas/procurarCompra';
import { lerOpenPrices, urlOpenPrices, type Agregado, type RelatoPreco } from '@nothing/services/mapas/precos';
import type { Caixa, LatLon } from '@nothing/services/mapas/geo';
import { NEON_PRECOS_URL } from './config';
import { overpassJson, type Hit } from './rede';

const AGENT = { 'User-Agent': 'NOTHING-launcher/1.0 (Android)' };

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
const filaOverpass = fila(2000);
const filaOpenPrices = fila(1000);

export type LugarCompra = Hit & { osm: string; categoria: Categoria | null };

type Elemento = { type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

/** Lugares das categorias à volta de um ponto. Alarga uma vez (de 3 a 6 km) quando há menos de 5. */
export async function lugaresParaComprar(ids: string[], perto: LatLon, raioM = 3000): Promise<LugarCompra[]> {
  const cats = categoriasPara(ids);
  if (!cats.length) return [];
  const pedir = (r: number) => filaOverpass(() => overpassJson<{ elements?: Elemento[] }>(perguntaCategorias(cats, perto.lat, perto.lon, r), 30, 30000));
  let res = await pedir(raioM);
  if ((res.elements?.length ?? 0) < 5 && raioM < 6000) res = await pedir(6000);
  const out: LugarCompra[] = [];
  for (const e of res.elements ?? []) {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat === undefined || lon === undefined) continue;
    const t = e.tags ?? {};
    const nome = t['name:pt'] || t.name || t.brand || t.operator || '';
    const categoria = categoriaDeTags(t);
    const addr = [t['addr:street'], t['addr:housenumber'], t['addr:suburb'] ?? t['addr:city']].filter(Boolean).join(' ');
    const mostrar = nome || categoria?.nome || 'Lugar sem nome';
    out.push({
      place_id: e.id, osm: `${e.type[0]}${e.id}`, categoria, lat: String(lat), lon: String(lon), type: t.shop || t.amenity || '', name: mostrar, tags: t,
      display_name: [mostrar, addr || (nome ? categoria?.nome : '') || 'Morada não indicada'].filter(Boolean).join(', '),
    });
  }
  return out;
}

/** Id do lugar para os preços: OpenStreetMap quando se sabe, senão a posição arredondada (só no telefone). */
export function lugarId(h: Hit & { osm?: string; osm_type?: string; osm_id?: number }): string {
  if (h.osm) return h.osm;
  if (h.osm_type && h.osm_id) return `${h.osm_type[0]}${h.osm_id}`;
  return `local-${(+h.lat).toFixed(4)},${(+h.lon).toFixed(4)}`;
}

/** Percebe a frase: dicionário primeiro; o modelo só quando o dicionário não conhece, validado pelo dicionário. */
export async function perceber(texto: string, usarModelo = true): Promise<Intencao> {
  const i = lerIntencao(texto);
  if (i.tipo !== 'desconhecido' || !usarModelo || texto.trim().length < 3) return i;
  const s = await askStructured<Sugestao>(INSTRUCAO_SUGESTAO, texto, esquemaSugestao(), 80).catch(() => null);
  return validarSugestao(i, s) ?? i;
}

export const temServidorPrecos = () => !!NEON_PRECOS_URL;

export type PrecoRemoto = { lugar: string; agregado: Agregado };

/** Preços agregados da comunidade numa caixa (k de 3 pessoas já aplicado no servidor). Lista vazia sem servidor. */
export async function precosDaZona(produto: string, c: Caixa): Promise<PrecoRemoto[]> {
  if (!NEON_PRECOS_URL) return [];
  const r = await getJson<{ lugares?: { lugar: string; base: Agregado['base']; min: number; max: number; mediana: number; n: number; relatores: number; recente: string; antigo: boolean }[] }>(
    `${NEON_PRECOS_URL}/v1/precos?${qs({ produto, caixa: c.map((x) => x.toFixed(4)).join(',') })}`, { ttlMs: 5 * 60000, timeoutMs: 12000 });
  return (r.lugares ?? []).map((l) => ({ lugar: l.lugar, agregado: { base: l.base, min: l.min, max: l.max, mediana: l.mediana, n: l.n, relatores: l.relatores, recente: Date.parse(`${l.recente}T12:00:00Z`), antigo: l.antigo, rejeitados: 0 } }));
}

/** Envia um relato ao servidor (só lugares do OpenStreetMap; sem sessão ou sem servidor fica no telefone). */
export async function enviarPreco(r: RelatoPreco): Promise<string | null> {
  if (!NEON_PRECOS_URL || r.exemplo || !/^[nwr]\d+$/.test(r.lugar)) return null;
  const tok = await accessToken().catch(() => null);
  if (!tok) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const d = new Date(r.data);
    const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const res = await fetch(`${NEON_PRECOS_URL}/v1/precos`, {
      method: 'POST', signal: ctrl.signal, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ produto: r.produto, preco: r.preco, quantidade: r.quantidade, unidade: r.unidade, lugar: r.lugar, lat: r.lat, lon: r.lon, dia }),
    });
    if (!res.ok) return null;
    return String((await res.json())?.id ?? '') || null;
  } catch { return null; } finally { clearTimeout(t); }
}

/** Preços do Open Prices para um código de barras, em kwanzas (cobertura em Angola provavelmente baixa). */
export async function openPrices(codigo: string, produto: string): Promise<RelatoPreco[]> {
  if (!/^\d{8,14}$/.test(codigo)) return [];
  const r = await filaOpenPrices(() => getJson<{ items?: unknown[] }>(urlOpenPrices(codigo), { ttlMs: 60 * 60000, timeoutMs: 15000, retries: 0, headers: AGENT }));
  return lerOpenPrices(r as never, produto, codigo);
}
