// Conversas: estado da cifra ponta a ponta nesta sessão e leitura das mensagens.
import { useEffect, useState } from 'react';
import { serverCaps, type Message } from './backend';
import { checkKey, isEnvelope, openMessage, type KeyCheck, type OpenFailure, type OpenResult, type Pins } from './crypto';
import { ensureIdentity, initRandom, loadIdentity, syncIdentity, type Identity } from './keys';

/**
 * off-server: o servidor ainda não tem a migração 006; no-random: sem gerador seguro neste telefone
 * (actualizar a app); ready: cifra activa; error: não foi possível publicar a chave (tenta de novo depois).
 */
export type E2EStatus = 'unknown' | 'off-server' | 'no-random' | 'ready' | 'error';
export type E2EState = { status: E2EStatus; identity: Identity | null };

/**
 * Aviso fixo na lista e na conversa enquanto o servidor não confirmar a migração 006: nesse estado o texto segue
 * sem cifra ponta a ponta (auditoria H1). Só desaparece quando o servidor responde que tem as chaves (caps.e2e).
 */
export const AVISO_SEM_CIFRA = 'As mensagens ainda não estão cifradas no servidor';
export const AVISO_SEM_CIFRA_DETALHE = 'Até o servidor das Conversas ser actualizado, o texto segue sem cifra ponta a ponta. Veja Privacidade e segurança na sua conta.';

/** Texto do aviso para o estado da cifra; null quando não há aviso a mostrar. */
export function avisoSemCifra(status: E2EStatus): string | null {
  return status === 'off-server' ? AVISO_SEM_CIFRA : null;
}

let state: E2EState = { status: 'unknown', identity: null };
const subs = new Set<(s: E2EState) => void>();
const set = (s: E2EState) => { state = s; subs.forEach((f) => f(s)); };
let preparing: Promise<E2EState> | null = null;
let preparedFor = '';
let pending = false;
let published = false;
let lastRun = 0;
const RETRY_MS = 60_000;

/**
 * Prepara a cifra para a conta: confirma o servidor, cria ou lê a chave e publica-a.
 * Um resultado definitivo (activa e publicada, ou sem gerador) fica guardado; os outros voltam a ser
 * tentados passado um minuto, por exemplo quando a rede volta.
 */
export function prepareE2E(userId: string, force = false): Promise<E2EState> {
  const settled = (state.status === 'ready' && published) || state.status === 'no-random';
  const recent = Date.now() - lastRun < RETRY_MS;
  if (!force && preparing && preparedFor === userId && (pending || settled || recent)) return preparing;
  preparedFor = userId;
  pending = true;
  lastRun = Date.now();
  preparing = (async () => {
    // Mesmo sem rede, a chave guardada permite ler o que está neste telefone.
    const local = await loadIdentity(userId);
    if (local && state.status !== 'ready') set({ status: 'ready', identity: local });
    let caps;
    try { caps = await serverCaps(force); } catch { caps = { e2e: false }; }
    if (!caps.e2e) { set({ status: 'off-server', identity: local }); return state; }
    if (!local && !initRandom()) { set({ status: 'no-random', identity: null }); return state; }
    const id = local ?? (await ensureIdentity(userId));
    if (!id) { set({ status: 'no-random', identity: null }); return state; }
    try {
      await syncIdentity(id);
      published = true;
      set({ status: 'ready', identity: id });
    } catch {
      // A chave existe e lê as mensagens; a publicação fica para a próxima tentativa.
      set({ status: local ? 'ready' : 'error', identity: id });
    }
    return state;
  })().finally(() => { pending = false; });
  return preparing;
}

export function resetE2E() {
  preparing = null;
  preparedFor = '';
  published = false;
  lastRun = 0;
  set({ status: 'unknown', identity: null });
}

export function useE2E(): E2EState {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    return () => { subs.delete(setS); };
  }, []);
  return s;
}

// ---------------------------------------------------------------------------
// Leitura das mensagens e2e1 (cache em memória). A app usa agora sessoes.ts, que guarda o texto decifrado
// numa cópia local cifrada com a chave do cofre; readMessage fica para compatibilidade.
// ---------------------------------------------------------------------------

export type Readable =
  | { kind: 'plain'; text: string }
  | { kind: 'e2e'; text: string; senderKey: string; innerId: string; check: KeyCheck }
  | { kind: 'fail'; reason: OpenFailure | 'no-key'; text: string };

const opened = new Map<string, OpenResult>();
const shared = new Map<string, Uint8Array>();

const FAIL_TEXT: Record<OpenFailure | 'no-key', string> = {
  format: 'Mensagem cifrada que não foi possível ler.',
  'not-for-me': 'Mensagem cifrada para outro telefone. Se mudou de telefone, as mensagens anteriores não podem ser lidas aqui.',
  tampered: 'Mensagem alterada pelo caminho. Não é mostrada.',
  mismatch: 'Mensagem fora do sítio. Não é mostrada.',
  'no-key': 'Mensagem cifrada. A chave deste telefone ainda não está pronta.',
};

/** Texto a mostrar e estado da cifra de uma mensagem. */
export function readMessage(m: Pick<Message, 'id' | 'body' | 'e2e' | 'conversation_id' | 'sender_id'>, identity: Identity | null, pins: Pins, cacheKey = m.id): Readable {
  if (!isEnvelope(m.e2e)) return { kind: 'plain', text: m.body };
  if (!identity) return { kind: 'fail', reason: 'no-key', text: FAIL_TEXT['no-key'] };
  let r = opened.get(cacheKey);
  if (!r) {
    r = openMessage(m.e2e, { myUserId: identity.userId, me: identity.keys, conversationId: m.conversation_id, senderId: m.sender_id, shared });
    if (opened.size > 2000) opened.clear();
    opened.set(cacheKey, r);
  }
  if (!r.ok) return { kind: 'fail', reason: r.reason, text: FAIL_TEXT[r.reason] };
  const check: KeyCheck = m.sender_id === identity.userId
    ? (r.senderKey === identity.publicKey ? 'verified' : 'old')
    : checkKey(pins[m.sender_id], r.senderKey);
  return { kind: 'e2e', text: r.text, senderKey: r.senderKey, innerId: r.innerId, check };
}

/** Limpa as mensagens decifradas da memória (ao sair da conta ou bloquear). */
export function forgetOpened() {
  opened.clear();
  shared.clear();
}

/**
 * Esconde repetições: o servidor podia reenviar o mesmo envelope como mensagem nova.
 * Devolve os ids de mensagens cujo identificador interno já apareceu antes.
 */
export function duplicateIds(list: { id: string; innerId?: string }[]): Set<string> {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const x of list) {
    if (!x.innerId) continue;
    if (seen.has(x.innerId)) dup.add(x.id);
    else seen.add(x.innerId);
  }
  return dup;
}
