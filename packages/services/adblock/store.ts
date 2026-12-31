import { useEffect, useState } from 'react';
import { getText } from '@nothing/core/http';
import { load, save } from '@nothing/core/storage';
import { CANAL } from '@nothing/core/solo';
import { PontoAdBlock, type AdBlockUpstream } from '@nothing/native/adblock';
import { BASE_ID, BASE_VERSION, BUILTIN, LISTS, compact, isStale, listById, normaliseHost, parseListAsync, validateList } from './lists';

/*
 * Preferências e actualização das listas de bloqueio. As listas são descarregadas no telefone, lidas aqui
 * (lists.ts) e entregues ao módulo nativo, que as guarda na pasta da app e as usa no serviço VPN e nas WebViews.
 * Actualização automática uma vez por semana, por defeito só em Wi-Fi.
 */

export type AdBlockPrefs = {
  /** Listas escolhidas (identificadores de LISTS). */
  lists: string[];
  wifiOnly: boolean;
  autoUpdate: boolean;
  /** Bloqueio dentro das páginas abertas no NOTHING (Navegador e páginas das apps). */
  inApp: boolean;
  upstream: AdBlockUpstream;
  allow: string[];
};

export type ListMeta = { updatedAt?: number; domains?: number; error?: string | null; tried?: number; version?: number };
type MetaMap = Record<string, ListMeta>;

const DEFAULT: AdBlockPrefs = {
  lists: LISTS.filter((l) => l.defaultOn).map((l) => l.id),
  wifiOnly: true,
  autoUpdate: true,
  inApp: true,
  upstream: 'sistema',
  allow: [],
};
// Lista do filtro da Família (packages/services/familia/filtro.ts): escrita pela Família, nunca escolhida aqui.
const FAMILIA_ID = 'familia';
const KEY = 'adblock:prefs';
const META = 'adblock:meta';

let prefs: AdBlockPrefs = DEFAULT;
let meta: MetaMap = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function clean(v: unknown): AdBlockPrefs {
  const p = { ...DEFAULT, ...((v as Partial<AdBlockPrefs>) ?? {}) };
  return {
    lists: Array.isArray(p.lists) ? p.lists.filter((id) => !!listById(String(id))).map(String) : DEFAULT.lists,
    wifiOnly: p.wifiOnly !== false,
    autoUpdate: p.autoUpdate !== false,
    inApp: p.inApp !== false,
    upstream: (['sistema', 'cloudflare', 'quad9', 'adguard', 'familia'] as const).includes(p.upstream) ? p.upstream : 'sistema',
    allow: Array.isArray(p.allow) ? p.allow.map((d) => normaliseHost(String(d))).filter((d): d is string => !!d) : [],
  };
}

export const ready: Promise<void> = Promise.all([load<unknown>(KEY, DEFAULT), load<MetaMap>(META, {})]).then(([p, m]) => {
  prefs = clean(p);
  meta = m && typeof m === 'object' ? m : {};
  emit();
});

export const getPrefs = () => prefs;
export const getMeta = () => meta;

export async function setPrefs(patch: Partial<AdBlockPrefs>) {
  await ready;
  prefs = clean({ ...prefs, ...patch });
  await save(KEY, prefs);
  if (patch.upstream) try { PontoAdBlock?.setUpstream(prefs.upstream); } catch {}
  if (patch.allow) try { await PontoAdBlock?.setAllowlist(prefs.allow); } catch {}
  if (patch.lists) await applyLists();
  emit();
}

async function setMeta(id: string, m: ListMeta) {
  meta = { ...meta, [id]: { ...meta[id], ...m } };
  await save(META, meta);
  emit();
}

/** A Família regista (domínios) ou retira (null) a lista do filtro, para applyLists a manter. */
export async function setListaFamilia(domains: number | null): Promise<void> {
  await ready;
  if (domains && domains > 0) return setMeta(FAMILIA_ID, { updatedAt: Date.now(), domains, error: null });
  if (!meta[FAMILIA_ID]) return;
  const { [FAMILIA_ID]: _fora, ...resto } = meta;
  meta = resto;
  await save(META, meta);
  emit();
}

/** Estado das preferências e das listas, actualizado quando mudam. */
export function useAdBlockPrefs(): { prefs: AdBlockPrefs; meta: MetaMap } {
  const [, setN] = useState(0);
  useEffect(() => {
    const l = () => setN((n) => n + 1);
    listeners.add(l);
    ready.then(l);
    return () => { listeners.delete(l); };
  }, []);
  return { prefs, meta };
}

/** O bloqueio de todo o telefone (VPN) existe nesta compilação. Nunca na versão da Play Store. */
export function systemWideAvailable(): boolean {
  if (CANAL === 'play' || !PontoAdBlock) return false;
  try { return PontoAdBlock.supported(); } catch { return false; }
}

/** Escreve a lista mínima incluída na app (uma vez por versão). */
export async function ensureBase(): Promise<void> {
  await ready;
  if (!PontoAdBlock) return;
  if ((meta[BASE_ID]?.domains ?? 0) > 0 && meta[BASE_ID]?.version === BASE_VERSION) return;
  try {
    const n = await PontoAdBlock.writeList(BASE_ID, BUILTIN.join('\n'));
    await setMeta(BASE_ID, { updatedAt: Date.now(), domains: n, error: null, version: BASE_VERSION });
    await applyLists();
  } catch {}
}

/**
 * Diz ao módulo nativo que listas usar: a mínima, as escolhidas que já foram descarregadas e, se a Família tiver
 * ligado o filtro, a lista da família (packages/services/familia/filtro.ts), para não a perder numa mudança aqui.
 */
export async function applyLists(): Promise<number> {
  if (!PontoAdBlock) return 0;
  const ids = [BASE_ID, ...prefs.lists.filter((id) => id !== FAMILIA_ID && (meta[id]?.domains ?? 0) > 0), ...((meta[FAMILIA_ID]?.domains ?? 0) > 0 ? [FAMILIA_ID] : [])];
  try {
    await PontoAdBlock.setAllowlist(prefs.allow);
    return await PontoAdBlock.setLists(ids);
  } catch { return 0; }
}

export type RefreshResult = { ok: string[]; failed: { id: string; error: string }[]; skipped?: 'rede' | 'sem-modulo' | 'a-decorrer' };

let running: Promise<RefreshResult> | null = null;

/** Descarrega e valida as listas escolhidas. force ignora a regra do Wi-Fi e a idade das listas. */
export function refreshLists(opts: { force?: boolean; onProgress?: (msg: string) => void } = {}): Promise<RefreshResult> {
  if (running) return running.then(() => ({ ok: [], failed: [], skipped: 'a-decorrer' as const }));
  running = doRefresh(opts).finally(() => { running = null; });
  return running;
}

export const isRefreshing = () => !!running;

async function doRefresh({ force, onProgress }: { force?: boolean; onProgress?: (msg: string) => void }): Promise<RefreshResult> {
  await ready;
  const native = PontoAdBlock;
  if (!native) return { ok: [], failed: [], skipped: 'sem-modulo' };
  await ensureBase();
  if (!force && prefs.wifiOnly) {
    let net = { connected: true, unmetered: true, wifi: true };
    try { net = native.network(); } catch {}
    if (!net.connected || !net.unmetered) return { ok: [], failed: [], skipped: 'rede' };
  }
  const result: RefreshResult = { ok: [], failed: [] };
  for (const id of prefs.lists) {
    const list = listById(id);
    if (!list) continue;
    if (!force && !isStale(meta[id]?.updatedAt)) continue;
    try {
      onProgress?.(`A descarregar ${list.name}`);
      const text = await getText(list.url, 90000);
      onProgress?.(`A preparar ${list.name}`);
      const domains = await parseListAsync(text);
      const error = validateList(text, domains, list.minDomains);
      if (error) throw new Error(error);
      const n = await native.writeList(id, compact(domains).join('\n'));
      await setMeta(id, { updatedAt: Date.now(), domains: n, error: null });
      result.ok.push(id);
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : 'Não foi possível descarregar a lista.';
      await setMeta(id, { error: msg, tried: Date.now() });
      result.failed.push({ id, error: msg });
    }
  }
  await applyLists();
  onProgress?.('');
  return result;
}

/** Chamada ao abrir o NOTHING: actualiza em segundo plano as listas com mais de uma semana. */
export async function maybeAutoRefresh(): Promise<void> {
  await ready;
  if (!PontoAdBlock) return;
  await ensureBase();
  const due = prefs.autoUpdate && prefs.lists.some((id) => isStale(meta[id]?.updatedAt) && Date.now() - (meta[id]?.tried ?? 0) > 6 * 60 * 60 * 1000);
  if (due) { await refreshLists().catch(() => {}); return; }
  // O filtro nativo já está carregado neste processo: não volta a ler as listas do disco.
  let loaded = 0;
  try { loaded = PontoAdBlock.status().domains; } catch {}
  if (!loaded) await applyLists();
}

/** Lista de permitidos: junta ou retira um domínio. Devolve o domínio normalizado, ou null se não for válido. */
export async function addAllowed(input: string): Promise<string | null> {
  const d = normaliseHost(input);
  if (!d) return null;
  await setPrefs({ allow: [...prefs.allow.filter((x) => x !== d), d].sort() });
  return d;
}

export async function removeAllowed(domain: string) {
  await setPrefs({ allow: prefs.allow.filter((x) => x !== domain) });
}
