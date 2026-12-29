// Conversas: cifrar e enviar conteúdo para uma conversa, fora do ecrã da conversa.
// Usado ao reencaminhar, pelas mensagens agendadas, pelas respostas a estados e quando um anexo acaba de subir.
// As mesmas regras do ecrã da conversa: chaves fixadas conferidas, nunca envia sem cifra sozinho.
import { useEffect, useState } from 'react';
import { ChatError } from '@nothing/services/neon';
import { conversation, members as loadMembers, send, serverCaps, type Message } from './backend';
import { acceptKey, planSend, randomId, type Pins } from './crypto';
import { fallbackText, type Content } from './conteudo';
import { cachedKeys, fetchKeys, loadPins, savePins } from './keys';
import { prepareE2E } from './e2e';
import { rememberSent, sealOutgoing } from './sessoes';
import { uploadAttachment, loadJobs, saveJobs } from './media';
import { step, runnable, type Job } from './anexos';
import { getSession, newClientId } from './ui';

export type SendResult = { message: Message | null; clientId: string; inner: string };

/**
 * Cifra e envia. Lança ChatError com o código "key-changed" ou "needs-plain" quando é preciso a pessoa decidir
 * (nesse caso não envia nada).
 */
export async function sendContentTo(conversationId: string, content: Content, opts: { clientId?: string; inner?: string; sentAt?: number; acceptNewKeys?: boolean } = {}): Promise<SendResult> {
  const me = getSession()?.user.id;
  if (!me) throw new ChatError('Entre nas Conversas primeiro.', 'auth');
  const st = await prepareE2E(me);
  if (st.status !== 'ready' || !st.identity) throw new ChatError('A cifra ainda não está pronta neste telefone.', 'input', 'no-e2e');
  const [{ conv }, mems] = await Promise.all([conversation(conversationId), loadMembers(conversationId)]);
  if (!conv) throw new ChatError('Esta conversa já não existe.', 'input');
  const ids = mems.map((m) => m.user_id).filter((u) => u !== me);
  let keys: Record<string, string>;
  try { keys = await fetchKeys(ids); } catch { keys = await cachedKeys(ids); }
  let pins: Pins = await loadPins(me);
  let changedPins = false;
  for (const uid of ids) if (keys[uid] && !pins[uid]) { pins = { ...pins, [uid]: acceptKey(undefined, keys[uid]) }; changedPins = true; }
  if (opts.acceptNewKeys) for (const uid of ids) if (keys[uid] && pins[uid]?.key !== keys[uid]) { pins = { ...pins, [uid]: acceptKey(pins[uid], keys[uid]) }; changedPins = true; }
  if (changedPins) await savePins(me, pins);
  const plan = planSend(ids, keys, pins);
  if (plan.kind === 'key-changed') throw new ChatError('A chave de segurança de alguém desta conversa mudou. Abra a conversa para confirmar.', 'input', 'key-changed');
  if (plan.kind === 'needs-plain') throw new ChatError('Alguém desta conversa ainda não tem a versão com cifra.', 'input', 'needs-plain');
  const clientId = opts.clientId ?? newClientId();
  const inner = opts.inner ?? randomId();
  const sentAt = opts.sentAt ?? Date.now();
  const text = fallbackText(content);
  const sealed = await sealOutgoing({ id: st.identity, conversationId, isGroup: conv.is_group, recipients: plan.recipients, text, content, innerId: inner, sentAt });
  // Primeiro a cópia local (quem envia não consegue decifrar o que enviou com a catraca), depois o envio.
  await rememberSent(me, conversationId, clientId, { i: inner, t: text, x: content, ts: sentAt, from: me, k: st.identity.publicKey, s: sealed.scheme });
  const message = await send(conversationId, '', clientId, sealed.envelope);
  return { message, clientId, inner };
}

// ---------------------------------------------------------------------------
// Fila de anexos (corre mesmo com o ecrã da conversa fechado, enquanto a app está aberta)
// ---------------------------------------------------------------------------

let jobs: Job[] = [];
let loaded = false;
const running = new Map<string, () => void>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

async function persist() { await saveJobs(jobs); }
function update(id: string, fn: (j: Job) => Job) {
  jobs = jobs.map((j) => (j.id === id ? fn(j) : j));
  emit();
  persist().catch(() => {});
}

export async function loadQueue() {
  if (loaded) return jobs;
  loaded = true;
  // Trabalhos que estavam a meio quando a app fechou voltam para a espera.
  jobs = (await loadJobs()).map((j) => (j.estado === 'a-cifrar' || j.estado === 'a-enviar' ? { ...j, estado: 'espera' as const, progresso: 0 } : j));
  emit();
  return jobs;
}

export function useQueue(conversationId?: string): Job[] {
  const [, force] = useState(0);
  useEffect(() => { loadQueue().then(() => force((n) => n + 1)); const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return conversationId ? jobs.filter((j) => j.conversationId === conversationId && j.estado !== 'enviado' && j.estado !== 'cancelado') : jobs;
}

export async function enqueue(job: Job) {
  await loadQueue();
  jobs = [...jobs, job];
  emit();
  await persist();
  pump(true);
}

export function cancelJob(id: string) {
  running.get(id)?.();
  running.delete(id);
  update(id, (j) => step(j, { t: 'cancelar' }));
}

export function retryJob(id: string) {
  update(id, (j) => step(j, { t: 'repetir' }));
  pump(true);
}

let online = true;
/** Corre os trabalhos que podem correr. Chamado ao juntar um anexo, ao voltar a rede e de tempos a tempos. */
export function pump(isOnline = online) {
  online = isOnline;
  for (const j of runnable(jobs, online, Date.now(), new Set(running.keys()))) run(j);
}

function run(j: Job) {
  update(j.id, (x) => step(x, { t: 'cifrar' }));
  update(j.id, (x) => step(x, { t: 'enviar' }));
  const h = uploadAttachment({ uri: j.uri, size: j.tam, conversationId: j.conversationId, mime: j.mime }, (p) => update(j.id, (x) => step(x, { t: 'progresso', p })));
  running.set(j.id, h.cancel);
  h.promise.then(async ({ objeto, chave }) => {
    running.delete(j.id);
    const cur = jobs.find((x) => x.id === j.id);
    if (!cur || cur.estado === 'cancelado') return;
    update(j.id, (x) => step(x, { t: 'enviado', objeto, chave }));
    const content: Content = {
      k: 'anexo',
      a: { tipo: j.kind, id: objeto, k: chave, tam: j.tam, mime: j.mime, ...(j.nome ? { nome: j.nome } : {}), ...(j.w ? { w: j.w } : {}), ...(j.h ? { h: j.h } : {}), ...(j.dur ? { dur: j.dur } : {}), ...(j.onda ? { onda: j.onda } : {}) },
      ...(j.legenda ? { t: j.legenda } : {}),
      ...(j.verUmaVez ? { vo: true } : {}),
    };
    try { await sendContentTo(j.conversationId, content, { clientId: `media-${j.id}` }); }
    catch (e) { update(j.id, (x) => ({ ...x, estado: 'falhou', erro: e instanceof ChatError ? e.message : 'A mensagem com o anexo não foi enviada.' })); }
    pump();
  }).catch((e) => {
    running.delete(j.id);
    if (e instanceof ChatError && e.code === 'cancelled') return;
    const offline = e instanceof ChatError && e.kind === 'offline';
    update(j.id, (x) => step(x, { t: 'falha', erro: e instanceof ChatError ? e.message : 'O envio do anexo falhou.', offline, now: Date.now() }));
    if (offline) online = false;
    setTimeout(() => pump(), 5000);
  });
}

/** Há o necessário no servidor para anexos e estados? */
export async function richCaps() {
  const c = await serverCaps();
  return { e2e: c.e2e, prekeys: !!c.prekeys, media: !!c.media, estados: !!c.estados };
}
