// Conversas: estado local partilhado entre ecrãs (definições, Cofre, autocolantes, agendadas, estados).
// O que é pessoal (autocolantes, agendadas, preferências de cada conversa) fica cifrado no telefone (armazem.ts).
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { load, save } from '@nothing/core/storage';
import { authenticate } from '@nothing/core/security';
import { sealedLoad, sealedSave } from './armazem';
import { cleanChatPrefs, cleanSettings, DEFAULT_CHAT, DEFAULT_SETTINGS, vaultStillOpen, type ChatPrefs, type Settings } from './definicoes';
import { cleanScheduled, type Scheduled } from './agenda';
import { decodePack, encodePack, type StickerPack } from './stickers';
import { cleanAudience, DEFAULT_AUDIENCE, type AudiencePrefs } from './estados';

type Listener = () => void;
function store<T>(initial: T) {
  let value = initial;
  const subs = new Set<Listener>();
  return {
    get: () => value,
    set: (v: T) => { value = v; subs.forEach((f) => f()); },
    use(): T {
      const [, force] = useState(0);
      useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
      return value;
    },
  };
}

// ---------------------------------------------------------------------------
// Definições (não são segredo: armazenamento normal)
// ---------------------------------------------------------------------------

const settingsStore = store<Settings>(DEFAULT_SETTINGS);
let settingsLoaded = false;
export async function loadSettings(): Promise<Settings> {
  if (!settingsLoaded) { settingsStore.set(cleanSettings(await load('chat:settings', null))); settingsLoaded = true; }
  return settingsStore.get();
}
export const useSettings = () => { useEffect(() => { loadSettings(); }, []); return settingsStore.use(); };
export const getSettings = () => settingsStore.get();
export async function updateSettings(fn: (s: Settings) => Settings) {
  const next = cleanSettings(fn(await loadSettings()));
  settingsStore.set(next);
  await save('chat:settings', next);
}

// ---------------------------------------------------------------------------
// Preferências de cada conversa (cifradas: dizem quais conversas estão no Cofre)
// ---------------------------------------------------------------------------

const prefsStore = store<Record<string, ChatPrefs>>({});
let prefsFor = '';
export async function loadChatPrefs(uid: string) {
  if (prefsFor !== uid) { prefsStore.set(cleanChatPrefs(await sealedLoad(uid, 'prefs', {}))); prefsFor = uid; }
  return prefsStore.get();
}
export function useChatPrefs(uid: string | null | undefined) {
  useEffect(() => { if (uid) loadChatPrefs(uid); }, [uid]);
  return prefsStore.use();
}
export async function setChatPrefs(uid: string, cid: string, patch: Partial<ChatPrefs>) {
  const cur = await loadChatPrefs(uid);
  const next = { ...cur, [cid]: { ...DEFAULT_CHAT, ...cur[cid], ...patch } };
  prefsStore.set(next);
  await sealedSave(uid, 'prefs', next);
}

// ---------------------------------------------------------------------------
// Cofre: abre com a impressão digital (ou o PIN do NOTHING), fecha ao sair da app ou passados 5 minutos.
// ---------------------------------------------------------------------------

const vaultStore = store<number | null>(null);
AppState.addEventListener('change', (s) => { if (s !== 'active') vaultStore.set(null); });
export function useVault() {
  const at = vaultStore.use();
  const [, tick] = useState(0);
  useEffect(() => { if (!at) return; const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, [at]);
  return vaultStillOpen(at);
}
export const vaultOpen = () => vaultStillOpen(vaultStore.get());
export const touchVault = () => { if (vaultOpen()) vaultStore.set(Date.now()); };
export const closeVault = () => vaultStore.set(null);
/** Pede a impressão digital. Sem leitor nem PIN, explica e não abre. */
export async function openVault(): Promise<{ ok: boolean; message?: string }> {
  const r = await authenticate('Abrir o Cofre', 'Conversas escondidas');
  if (r.result === 'ok') { vaultStore.set(Date.now()); return { ok: true }; }
  if (r.result === 'none') return { ok: false, message: r.message ?? 'Defina um PIN ou uma impressão digital no NOTHING para usar o Cofre.' };
  return { ok: false, message: r.message };
}

// ---------------------------------------------------------------------------
// Autocolantes (cifrados no telefone)
// ---------------------------------------------------------------------------

const packsStore = store<StickerPack[]>([]);
let packsFor = '';
export async function loadPacks(uid: string) {
  if (packsFor !== uid) {
    const raw = await sealedLoad<string[]>(uid, 'stickers', []);
    packsStore.set(raw.map(decodePack).filter((p): p is StickerPack => !!p));
    packsFor = uid;
  }
  return packsStore.get();
}
export function usePacks(uid: string | null | undefined) { useEffect(() => { if (uid) loadPacks(uid); }, [uid]); return packsStore.use(); }
export async function savePack(uid: string, p: StickerPack, replaceId?: string) {
  const cur = await loadPacks(uid);
  const next = [p, ...cur.filter((x) => x.id !== p.id && x.id !== replaceId)].slice(0, 50);
  packsStore.set(next);
  await sealedSave(uid, 'stickers', next.map(encodePack));
}
export async function removePack(uid: string, id: string) {
  const next = (await loadPacks(uid)).filter((x) => x.id !== id);
  packsStore.set(next);
  await sealedSave(uid, 'stickers', next.map(encodePack));
}

// ---------------------------------------------------------------------------
// Mensagens agendadas e para depois (cifradas no telefone até serem enviadas)
// ---------------------------------------------------------------------------

const schedStore = store<Scheduled[]>([]);
let schedFor = '';
export async function loadScheduled(uid: string) {
  if (schedFor !== uid) { schedStore.set(cleanScheduled(await sealedLoad(uid, 'agenda', []))); schedFor = uid; }
  return schedStore.get();
}
export function useScheduled(uid: string | null | undefined) { useEffect(() => { if (uid) loadScheduled(uid); }, [uid]); return schedStore.use(); }
export async function saveScheduled(uid: string, fn: (cur: Scheduled[]) => Scheduled[]) {
  const next = cleanScheduled(fn(await loadScheduled(uid)));
  schedStore.set(next);
  await sealedSave(uid, 'agenda', next);
}

// ---------------------------------------------------------------------------
// Estados: vistos, silenciados e público escolhido
// ---------------------------------------------------------------------------

export async function statusPrefs(uid: string): Promise<{ seen: string[]; muted: string[]; audience: AudiencePrefs }> {
  const v = await sealedLoad<any>(uid, 'estados', null);
  return { seen: Array.isArray(v?.seen) ? v.seen.slice(-500) : [], muted: Array.isArray(v?.muted) ? v.muted : [], audience: v ? cleanAudience(v.audience) : DEFAULT_AUDIENCE };
}
export async function saveStatusPrefs(uid: string, p: { seen: string[]; muted: string[]; audience: AudiencePrefs }) {
  await sealedSave(uid, 'estados', { seen: p.seen.slice(-500), muted: p.muted, audience: p.audience });
}

/** Esquece o estado local (ao sair da conta). */
export function resetLocalStores() {
  prefsFor = ''; packsFor = ''; schedFor = '';
  prefsStore.set({}); packsStore.set([]); schedStore.set([]); vaultStore.set(null);
}
