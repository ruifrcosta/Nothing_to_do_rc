// Conversas: avisos em tempo real pelo Neon Realtime (projecto FDAIE, Postgres 18).
//
// 1. A app pede à função chatrt (Neon Function) uma consulta selada, com o JWT do Neon Auth.
//    A função verifica o JWT e sela "SELECT conversation_id, seq FROM chat_rt.feed WHERE user_id = $1"
//    com o sub do JWT. A app não escolhe o utilizador e nunca vê o segredo do Realtime.
// 2. A app subscreve essa consulta com @neon/realtime/client e renova-a antes de expirar.
// 3. Quando o contador de uma conversa muda, avisa os ecrãs, que voltam a ler pelo Data API (RLS).
//
// Se a ligação falhar, volta a tentar com espera crescente (2 s até 60 s). Enquanto não houver
// ligação, os ecrãs continuam a consultar o servidor periodicamente (ver watch() em backend.ts).
// Em segundo plano a ligação é fechada e volta a abrir quando a app regressa.
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import { createRealtimeClient, type LiveQuerySnapshot, type RealtimeClient, type SealedLiveQuery } from '@neon/realtime/client';
import { env } from '@nothing/core/env';
import { backoffMs, changedConversations, feedState, type FeedRow, type FeedState } from './feed';
import { ChatError, accessToken } from '@nothing/services/neon';

export type RealtimeEvent =
  | { type: 'state'; connected: boolean }
  | { type: 'all' }
  | { type: 'changed'; ids: string[] };

type Listener = (e: RealtimeEvent) => void;

const SEAL_URL = `${env.neonChatRtUrl.replace(/\/+$/, '')}/seal`;
const SEAL_TIMEOUT = 15_000;
const IDLE_CLOSE_MS = 20_000;

const listeners = new Set<Listener>();
let connected = false;
let client: RealtimeClient | null = null;
let unsubscribe: (() => void) | null = null;
let seqs: FeedState = new Map();
let attempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;
let connecting = false;
let appState: AppStateStatus = (AppState.currentState as AppStateStatus | null | undefined) ?? 'active';
let appSub: NativeEventSubscription | null = null;

function emit(e: RealtimeEvent) {
  for (const l of [...listeners]) {
    try { l(e); } catch { /* um ecrã com erro não pára os outros */ }
  }
}

function setConnected(v: boolean) {
  if (connected === v) return;
  connected = v;
  emit({ type: 'state', connected: v });
}

/** Pede à função chatrt uma consulta selada para a pessoa com sessão iniciada. */
async function fetchSealed(): Promise<SealedLiveQuery<FeedRow>> {
  const token = await accessToken();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SEAL_TIMEOUT);
  let res: Response;
  try {
    res = await fetch(SEAL_URL, { method: 'POST', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: ctrl.signal });
  } catch {
    throw new ChatError('Sem ligação ao serviço de tempo real.', 'offline');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) throw new ChatError('Sessão recusada pelo serviço de tempo real.', 'auth');
  if (!res.ok) throw new ChatError('O serviço de tempo real não respondeu como esperado.', 'server', String(res.status));
  return (await res.json()) as SealedLiveQuery<FeedRow>;
}

function teardown() {
  generation++;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  try { unsubscribe?.(); } catch {}
  unsubscribe = null;
  try { client?.close(); } catch {}
  client = null;
  seqs = new Map();
  setConnected(false);
}

function scheduleRetry() {
  if (retryTimer || listeners.size === 0 || appState !== 'active') return;
  const wait = backoffMs(attempt++);
  retryTimer = setTimeout(() => { retryTimer = null; connect(); }, wait);
}

async function connect() {
  if (client || connecting || retryTimer || listeners.size === 0 || appState !== 'active') return;
  const gen = ++generation;
  let sealed: SealedLiveQuery<FeedRow>;
  connecting = true;
  try {
    sealed = await fetchSealed();
  } catch {
    if (gen === generation) scheduleRetry();
    return;
  } finally {
    connecting = false;
  }
  if (gen !== generation || listeners.size === 0 || appState !== 'active') return;
  try {
    const c = createRealtimeClient({ url: env.neonRealtimeUrl });
    client = c;
    const sub = c.subscribe(sealed, { sealer: { seal: () => fetchSealed() } });
    const stopRenew = sub.autoRenew();
    const offChange = sub.onChange((snap: LiveQuerySnapshot<FeedRow>) => {
      if (gen !== generation) return;
      if (snap.status === 'error') {
        teardown();
        scheduleRetry();
        return;
      }
      if (snap.status !== 'live') { setConnected(false); return; }
      const next = feedState(snap.data);
      if (!connected) {
        // Ligação nova ou recuperada: os ecrãs lêem tudo uma vez.
        seqs = next;
        attempt = 0;
        setConnected(true);
        emit({ type: 'all' });
        return;
      }
      const ids = changedConversations(seqs, next);
      seqs = next;
      if (ids.length) emit({ type: 'changed', ids });
    });
    unsubscribe = () => { offChange(); stopRenew(); sub.unsubscribe(); };
  } catch {
    teardown();
    scheduleRetry();
  }
}

function onAppState(next: AppStateStatus) {
  const was = appState;
  appState = next;
  if (next === 'active' && was !== 'active') { attempt = 0; connect(); }
  else if (next !== 'active' && was === 'active') teardown();
}

/** Ouve os avisos de tempo real. Devolve a função que deixa de ouvir. */
export function onRealtime(listener: Listener): () => void {
  listeners.add(listener);
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  if (!appSub) appSub = AppState.addEventListener('change', onAppState);
  connect();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || idleTimer) return;
    // Mudar de ecrã não fecha a ligação: só fecha se ninguém voltar a ouvir em poucos segundos.
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (listeners.size > 0) return;
      teardown();
      appSub?.remove();
      appSub = null;
    }, IDLE_CLOSE_MS);
  };
}

/** Verdadeiro quando a subscrição está activa e os avisos chegam em tempo real. */
export const realtimeConnected = () => connected;

/** Fecha a ligação (por exemplo, ao sair da conta). */
export function stopRealtime() {
  teardown();
}
