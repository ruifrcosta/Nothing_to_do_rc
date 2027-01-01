/*
 * Ligação à função mapas da Neon (db/neon/functions/mapas), só quando EXPO_PUBLIC_NEON_MAPAS_URL está definido.
 * Enviar pede sessão (a quota diária); os dados que vão não levam a conta. Sem servidor ou sem sessão, as amostras
 * esperam no telefone (no máximo 2000) e os relatos ficam só aqui.
 */
import { getJson, qs } from '@nothing/core/http';
import { accessToken } from '@nothing/services/neon';
import { baralhar, type Amostra, type Relato, type TipoRelato } from '@nothing/services/mapas/multidao';
import type { Caixa } from '@nothing/services/mapas/geo';
import { NEON_MAPAS_URL } from './config';
import { pendentes, prefs } from './estado';

export const temServidor = () => !!NEON_MAPAS_URL;

async function post(caminho: string, corpo: unknown): Promise<any> {
  const tok = await accessToken();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`${NEON_MAPAS_URL}${caminho}`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(corpo), signal: ctrl.signal });
    if (!r.ok) throw new Error(`mapas ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

/** Junta amostras ao lote (só com o consentimento ligado) e tenta enviar quando há 50 ou mais. */
export async function juntarAmostras(novas: Amostra[]) {
  if (!prefs.agora().partilharVelocidade || !novas.length) return;
  const lista = [...(await pendentes.ler()), ...novas].slice(-2000);
  pendentes.escrever(lista);
  if (lista.length >= 50) enviarPendentes().catch(() => {});
}

export async function enviarPendentes(): Promise<number> {
  if (!temServidor() || !prefs.agora().partilharVelocidade) return 0;
  const lista = await pendentes.ler();
  if (!lista.length) return 0;
  const lote = baralhar(lista).slice(0, 500);
  await post('/v1/amostras', { amostras: lote });
  const foram = new Set(lote);
  pendentes.escrever(lista.filter((a) => !foram.has(a)));
  return lote.length;
}

export async function enviarRelato(tipo: TipoRelato, lat: number, lon: number): Promise<string | null> {
  if (!temServidor()) return null;
  try { return (await post('/v1/relatos', { tipo, lat, lon })).id ?? null; } catch { return null; }
}

export async function votarRelato(id: string, sim: boolean): Promise<boolean> {
  if (!temServidor() || id.startsWith('l-')) return false;
  try { await post('/v1/relatos/votar', { id, sim }); return true; } catch { return false; }
}

export async function relatosDaZona(c: Caixa): Promise<Relato[]> {
  if (!temServidor()) return [];
  const r = await getJson<{ relatos?: Relato[] }>(`${NEON_MAPAS_URL}/v1/relatos?${qs({ caixa: c.map((x) => x.toFixed(4)).join(',') })}`, { ttlMs: 60_000, timeoutMs: 10000 });
  return r.relatos ?? [];
}
