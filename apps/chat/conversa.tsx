// Conversas: ecrã de uma conversa.
// Linha do tempo com reacções, respostas, edições, apagar para todos, fixar, sondagens, autocolantes, anexos,
// widgets partilhados e mensagens para depois. Tudo o que não é texto viaja dentro da mensagem cifrada.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, View, PanResponder, Animated } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { ThemePreview, useTheme } from '@nothing/core/theme';
import { TEMAS, temaPorId } from '@nothing/core/temas';
import { VideoView, useVideoPlayer } from 'expo-video';
import { setSecure } from '@nothing/core/security';
import { openInside } from '@nothing/core/openInside';
import { chat as llmChat, useLlm } from '@nothing/core/llm';
import { Button, Card, Chip, Chips, EmptyState, ErrorState, Field, IconButton, Loading, Row, Screen, SectionTitle, Sheet, T, tap, alerta, MEDIA, SwitchRow } from '@nothing/ui/componentes';
import { ChatError, OFFLINE_TEXT } from '@nothing/services/neon';
import { takePhoto, PHOTO_ERROR } from '@nothing/services/camara';
import {
  BODY_MAX, DISAPPEAR_OPTIONS, POLL_CONVERSATION_MS, alive, blockUser, cachedHistory, cachedInbox, conversation, deleteMessage, disappearLabel,
  hideConversation, history, leaveConversation, loadSession, markReadAs, members as loadMembers, older, outbox, saveOutbox, send, setDisappearing,
  setTyping, typingNow, watch, type Conversation, type InboxItem, type Member, type Message, type Outgoing,
} from './backend';
import { acceptKey, planSend, randomId, type Pins } from './crypto';
import { avisoSemCifra, prepareE2E, useE2E } from './e2e';
import { cachedKeys, fetchKeys, loadPins, savePins } from './keys';
import { smsUri } from './phone';
import {
  EFFECTS, QUICK_REACTIONS, FORWARD_LIMIT_CHATS, buildTimeline, canDeleteForAll, canEdit, fallbackText, findMentions, forwardContent, forwardedLabel,
  parseContent, summary, validReaction, type Content, type Effect, type Entry, type Item,
} from './conteudo';
import { failReadable, forgetPlain, openIncoming, plainFor, readCached, syncPlainWith, rememberSent, resetPeer, sealOutgoing, KeyMismatch, type Plain, type Readable } from './sessoes';
import { Arrow, Avatar, CifraNote, Dots, OfflineNote, dia, getSession, hora, isActive, isAuth, isOffline, msgOf, newClientId, setSession, useSessionValue } from './ui';
import { setReportEvidence } from './seguranca';
import { DotsEffect, Progress, StickerView, Waveform } from './pecas';
import { effectivePrefs, isMuted, MUTE_OPTIONS } from './definicoes';
import { setChatPrefs, useChatPrefs, usePacks, useScheduled, saveScheduled, useSettings, savePack } from './loja';
import { decodePack, makePack, validSticker, type Sticker } from './stickers';
import { listView, nextClock, parseOp, reduceWidgets, timerView, newWidgetId, type Op, type ListState, type TimerState } from './partilhados';
import { conditionText, evaluate, makeScheduled, quickTimes, type Condition } from './agenda';
import { SUMMARY_MIN_MESSAGES, summarise } from './resumo';
import { enqueue, cancelJob, retryJob, sendContentTo, useQueue, pump, richCaps } from './envio';
import { kindFromMime, validateJob, duration, nextLink, type Job, type LinkState } from './anexos';
import { downloadAttachment, localCopy, forgetLocalCopy } from './media';
import { useNearbyKeys } from './presenca';
import { VoiceRecorder, VoicePlayer } from './voz';
import { setOpenConversation } from './notificacoes';
import { tChat } from './i18n';
import { formatDate } from '@nothing/core/i18n';

type Shown = { item: Item; msg?: Message; local?: Outgoing; fail?: boolean };

const fmtWhen = (ms: number) => formatDate(new Date(ms), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function ConversationScreen({ params }: ScreenProps) {
  const prefsAll = useChatPrefs(getSession()?.user.id);
  const settings = useSettings();
  const id = typeof params.id === 'string' ? params.id : '';
  const tema = temaPorId(effectivePrefs(prefsAll[id]).tema ?? settings.aparencia.tema);
  const { theme } = useTheme();
  const inner = <ConversationInner params={params} />;
  return tema ? <ThemePreview tema={tema} mode={theme.mode}>{inner}</ThemePreview> : inner;
}

function ConversationInner({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { replace, back, go } = useNav();
  const id = typeof params.id === 'string' ? params.id : '';
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const e2e = useE2E();
  const identity = e2e.identity;
  const settings = useSettings();
  const prefsAll = useChatPrefs(myId);
  const prefs = effectivePrefs(prefsAll[id]);
  const packs = usePacks(myId);
  const scheduledAll = useScheduled(myId);
  const queue = useQueue(id);
  const llm = useLlm();
  const nearby = useNearbyKeys();

  const [phase, setPhase] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [error, setError] = useState('');
  const [conv, setConv] = useState<Conversation | null>(null);
  const [mems, setMems] = useState<Member[]>([]);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [out, setOut] = useState<Outgoing[]>([]);
  const [text, setText] = useState('');
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState('');
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sheet, setSheet] = useState<'none' | 'main' | 'timer' | 'attach' | 'stickers' | 'poll' | 'schedule' | 'effects' | 'summary' | 'forward' | 'widget' | 'react' | 'mute' | 'theme'>('none');
  const [attempt, setAttempt] = useState(0);
  const [pins, setPins] = useState<Pins>({});
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [decoded, setDecoded] = useState<Map<string, Readable>>(new Map());
  const [cache, setCache] = useState<Record<string, Plain>>({});
  const [replyTo, setReplyTo] = useState<Item | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [selected, setSelected] = useState<Item | null>(null);
  const [effect, setEffect] = useState<Effect | null>(null);
  const [playFx, setPlayFx] = useState<string | null>(null);
  const [typing, setTypingList] = useState<string[]>([]);
  const [caps, setCaps] = useState({ e2e: false, prekeys: false, media: false, estados: false });
  const [summaryText, setSummaryText] = useState('');
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [openWidget, setOpenWidget] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ item: Item; uri: string } | null>(null);
  const [hiddenMsgs, setHiddenMsgs] = useState<string[]>([]);
  const [link, setLink] = useState<LinkState>({ online: true, since: Date.now(), via: 'internet' });

  const scroll = useRef<any>(null);
  const atBottom = useRef(true);
  const lastMarked = useRef('');
  const outRef = useRef<Outgoing[]>([]); outRef.current = out;
  const offlineRef = useRef(false); offlineRef.current = offline;
  const pinsRef = useRef<Pins>({}); pinsRef.current = pins;
  const memsRef = useRef<Member[]>([]); memsRef.current = mems;
  const decodedRef = useRef(decoded); decodedRef.current = decoded;
  const lastTypingSent = useRef(0);
  const forgotten = useRef(new Set<string>());

  const setOutbox = useCallback((fn: (cur: Outgoing[]) => Outgoing[]) => {
    setOut((cur) => { const next = fn(cur); saveOutbox(id, next); return next; });
  }, [id]);

  useEffect(() => { richCaps().then(setCaps).catch(() => {}); }, []);
  useEffect(() => { setOpenConversation(id); return () => setOpenConversation(null); }, [id]);
  useEffect(() => { if (myId && id) plainFor(myId, id).then((c) => setCache({ ...c })).catch(() => {}); }, [myId, id]);
  useEffect(() => { if (!myId) return; loadPins(myId).then(setPins).catch(() => {}); prepareE2E(myId).catch(() => {}); }, [myId]);

  // Ecrã protegido (sem capturas, conteúdo escondido nas recentes) enquanto esta conversa está aberta.
  useEffect(() => {
    if (!prefs.ecraProtegido) return;
    setSecure(true);
    return () => setSecure(false);
  }, [prefs.ecraProtegido]);

  const updatePins = useCallback((fn: (cur: Pins) => Pins) => {
    const next = fn(pinsRef.current);
    if (next === pinsRef.current) return;
    pinsRef.current = next;
    setPins(next);
    if (myId) savePins(myId, next);
  }, [myId]);

  const otherIds = useMemo(() => mems.map((m) => m.user_id).filter((u) => u !== myId).sort(), [mems, myId]);
  const otherKey = otherIds.join(',');

  const loadKeys = useCallback(async (ids: string[]): Promise<Record<string, string>> => {
    let k: Record<string, string>;
    try { k = await fetchKeys(ids); } catch (e) { if (!isOffline(e)) throw e; k = await cachedKeys(ids); }
    setKeys(k);
    setKeysLoaded(true);
    updatePins((cur) => {
      let next = cur;
      for (const uid of ids) if (k[uid] && !cur[uid]) next = { ...next, [uid]: acceptKey(undefined, k[uid]) };
      return next;
    });
    return k;
  }, [updatePins]);

  useEffect(() => {
    if (e2e.status !== 'ready' || !otherKey) return;
    loadKeys(otherKey.split(',')).catch(() => {});
  }, [e2e.status, otherKey, loadKeys]);

  const merge = useCallback((fresh: Message[]) => {
    setMsgs((cur) => {
      const map = new Map(cur.map((m) => [m.id, m]));
      for (const m of fresh) map.set(m.id, m);
      return alive([...map.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)));
    });
    const done = new Set(fresh.filter((m) => m.client_id).map((m) => m.client_id));
    if (done.size && outRef.current.some((o) => done.has(o.client_id))) setOutbox((cur) => cur.filter((o) => !done.has(o.client_id)));
  }, [setOutbox]);

  // ---------------------------------------------------------------------------
  // Decifrar o que chega (uma vez por mensagem; fica na cópia local cifrada)
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!identity || !myId) return;
    let live = true;
    (async () => {
      await syncPlainWith(myId, id, msgs).catch(() => {});
      const c = await plainFor(myId, id);
      const batch = new Map<string, Readable>();
      const flush = () => { if (!live || !batch.size) return; const copy = new Map(batch); batch.clear(); setDecoded((cur) => { const n = new Map(cur); copy.forEach((v, k) => n.set(k, v)); return n; }); };
      for (const m of msgs) {
        if (m.deleted_at || decodedRef.current.has(m.id)) continue;
        const quick = readCached(m, c, myId, pinsRef.current, identity.publicKey);
        if (quick) { batch.set(m.id, quick); continue; }
        try { batch.set(m.id, await openIncoming(m, identity, pinsRef.current)); } catch { batch.set(m.id, failReadable('decrypt')); }
        if (batch.size >= 10) flush();
        if (!live) return;
      }
      flush();
    })();
    return () => { live = false; };
  }, [msgs, identity, myId, id]);

  // ---------------------------------------------------------------------------
  // Enviar
  // ---------------------------------------------------------------------------

  const deliver = useCallback(async (o: Outgoing, acceptKeys = false) => {
    setOutbox((cur) => cur.map((x) => (x.client_id === o.client_id ? { ...x, state: 'sending', error: undefined, offline: false } : x)));
    try {
      let envelope = o.e2e;
      const content = parseContent(o.x) ?? { k: 'texto' as const, t: o.body };
      if (!envelope && !o.plain && myId) {
        const st = await prepareE2E(myId);
        if (st.status === 'ready' && st.identity) {
          if (!memsRef.current.length) throw new ChatError('Ainda não foi possível carregar as pessoas desta conversa. Tente de novo.', 'offline');
          const ids = memsRef.current.map((m) => m.user_id).filter((u) => u !== myId);
          const k = await loadKeys(ids);
          if (acceptKeys) updatePins((cur) => { let n = cur; for (const uid of ids) if (k[uid]) n = { ...n, [uid]: acceptKey(cur[uid], k[uid]) }; return n; });
          const plan = planSend(ids, k, pinsRef.current);
          if (plan.kind === 'key-changed') throw new ChatError('A chave de segurança de alguém desta conversa mudou. Toque em Tentar de novo para confirmar.', 'input', 'key-changed');
          if (plan.kind === 'needs-plain') throw new ChatError('Alguém desta conversa ainda não tem a versão com cifra. Toque em Tentar de novo para decidir.', 'input', 'needs-plain');
          const innerId = o.inner ?? randomId();
          const sentAt = Date.parse(o.at) || Date.now();
          const sealed = await sealOutgoing({ id: st.identity, conversationId: id, isGroup: !!conv?.is_group, recipients: plan.recipients, text: fallbackText(content), content, innerId, sentAt });
          await rememberSent(myId, id, o.client_id, { i: innerId, t: fallbackText(content), x: content, ts: sentAt, from: myId, k: st.identity.publicKey, s: sealed.scheme });
          envelope = sealed.envelope;
          setOutbox((cur) => cur.map((x) => (x.client_id === o.client_id ? { ...x, e2e: sealed.envelope, inner: innerId } : x)));
        }
      }
      if (!envelope && content.k !== 'texto') throw new ChatError('Este tipo de mensagem precisa da cifra ponta a ponta.', 'input');
      const m = await send(id, o.body, o.client_id, envelope);
      if (m) merge([m]);
      else setOutbox((cur) => cur.filter((x) => x.client_id !== o.client_id));
      if (myId) plainFor(myId, id).then((c) => setCache({ ...c })).catch(() => {});
      setOffline(false);
    } catch (e) {
      const code = e instanceof KeyMismatch ? 'key-changed' : undefined;
      setOutbox((cur) => cur.map((x) => (x.client_id === o.client_id ? { ...x, state: 'failed', error: code ? 'A chave de segurança mudou. Confirme antes de enviar.' : msgOf(e, 'A mensagem não foi enviada.'), offline: isOffline(e) } : x)));
      if (isOffline(e)) setOffline(true);
    }
  }, [id, myId, merge, setOutbox, loadKeys, conv?.is_group, updatePins]);

  const tick = useCallback(async () => {
    if (!id) return;
    try {
      const [fresh, m] = await Promise.all([history(id, 60), loadMembers(id)]);
      merge(fresh);
      setMems(m);
      if (offlineRef.current) { setOffline(false); pump(true); }
      for (const o of outRef.current) if (o.state === 'failed' && o.offline) deliver(o);
      const lastOther = [...fresh].reverse().find((x) => x.sender_id !== myId);
      if (lastOther && lastOther.created_at > lastMarked.current) {
        lastMarked.current = lastOther.created_at;
        markReadAs(id, settings.privacidade.leitura).catch(() => {});
      }
      if (caps.estados) typingNow(id).then((t) => setTypingList(t.filter((u) => u !== myId))).catch(() => {});
    } catch (e) {
      if (isOffline(e)) setOffline(true);
      else if (isAuth(e)) setPhase('signedOut');
    }
  }, [id, merge, deliver, myId, settings.privacidade.leitura, caps.estados]);

  useEffect(() => {
    if (!id) return;
    let live = true;
    (async () => {
      setPhase('loading');
      const [cached, pending] = await Promise.all([cachedHistory(id), outbox(id)]);
      if (!live) return;
      setOut(pending.map((o) => (o.state === 'sending' ? { ...o, state: 'failed', offline: true, error: OFFLINE_TEXT() } : o)));
      if (cached.length) setMsgs(cached);
      try {
        if (!getSession()) {
          const sess = await loadSession();
          setSession(sess);
          if (!sess) { if (live) setPhase('signedOut'); return; }
        }
        const [{ conv: c, members: m }, h] = await Promise.all([conversation(id), history(id, 60)]);
        if (!live) return;
        if (!c) { setError(tChat('conversa.esta_conversa_ja_nao')); setPhase('error'); return; }
        setConv(c); setMems(m); setMsgs(h);
        setHasOlder(h.length >= 60);
        setPhase('ready');
        markReadAs(id, settings.privacidade.leitura).catch(() => {});
        if (h.length) lastMarked.current = h[h.length - 1].created_at;
      } catch (e) {
        if (!live) return;
        if (isOffline(e) && cached.length) { setOffline(true); setPhase('ready'); return; }
        if (isAuth(e)) { setPhase('signedOut'); return; }
        setError(msgOf(e, 'Não foi possível abrir a conversa. Verifique a internet e tente de novo.'));
        setPhase('error');
      }
    })();
    return () => { live = false; };
  }, [id, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== 'ready') return;
    const stop = watch(POLL_CONVERSATION_MS, async () => {
      await tick();
      try { const r = await conversation(id); if (r.conv) setConv(r.conv); } catch {}
    }, isActive, id);
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') tick(); });
    return () => { stop(); sub.remove(); };
  }, [phase, tick, id]);

  // Relógio da conversa: temporárias, "a escrever", agendadas e Conversa Perto.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 10_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (msgs.some((m) => m.expires_at && Date.parse(m.expires_at) <= now)) setMsgs((cur) => alive(cur, now));
  }, [now, msgs]);

  const others = mems.filter((m) => m.user_id !== myId);
  const nameOf = useCallback((uid: string) => (uid === myId ? 'Você' : mems.find((m) => m.user_id === uid)?.profiles?.display_name ?? 'Antigo membro'), [mems, myId]);
  const colourOf = (uid: string) => mems.find((m) => m.user_id === uid)?.profiles?.colour ?? 2;
  const title = conv?.is_group ? (conv.title || 'Grupo') : others[0]?.profiles?.display_name ?? (typeof params.title === 'string' ? params.title : 'Conversa');
  const secure = e2e.status === 'ready';
  const peer = !conv?.is_group ? others[0] : undefined;
  const peerKey = peer ? pins[peer.user_id]?.key ?? keys[peer.user_id] : undefined;

  // Conversa Perto: sem internet e com a outra pessoa ligada em Perto de mim, sugere continuar por lá.
  useEffect(() => { setLink((l) => nextLink(l, !offline, !!peerKey && nearby.includes(peerKey), now)); }, [offline, nearby, peerKey, now]);

  // Mensagens para depois desta conversa: verifica as condições.
  const scheduled = scheduledAll.filter((x) => x.conversationId === id && x.estado === 'espera');
  useEffect(() => {
    if (!myId || !scheduled.length || phase !== 'ready') return;
    const next = evaluate(scheduled, () => ({ now, online: !offline, peerActiveAt: peer ? Date.parse(peer.last_read_at) : null, nearbyKeys: nearby, peerKey: peerKey ?? null }));
    const ready = next.filter((x) => x.estado === 'enviar' || x.estado === 'expirada');
    if (!ready.length) return;
    saveScheduled(myId, (cur) => cur.map((x) => ready.find((r) => r.id === x.id) ?? x)).then(() => {
      for (const r of ready) if (r.estado === 'enviar') sendText(r.text, { scheduledId: r.id });
    }).catch(() => {});
  }, [now, offline, nearby, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Linha do tempo
  // ---------------------------------------------------------------------------

  const { timeline, shownById } = useMemo(() => {
    const entries: Entry[] = [];
    const byId = new Map<string, { msg?: Message; local?: Outgoing; fail?: boolean }>();
    for (const m of msgs) {
      if (hiddenMsgs.includes(m.id)) continue;
      const at = Date.parse(m.created_at);
      if (m.deleted_at) {
        entries.push({ id: m.id, inner: `s:${m.id}`, from: m.sender_id, at, c: { k: 'texto', t: '' } });
        byId.set(m.id, { msg: m });
        continue;
      }
      const r = decoded.get(m.id) ?? (!m.e2e ? { kind: 'plain' as const, text: m.body, content: { k: 'texto' as const, t: m.body } } : { kind: 'pending' as const });
      if (r.kind === 'e2e') entries.push({ id: m.id, inner: r.innerId, from: m.sender_id, at: Math.min(r.sentAt, at + 60_000), c: r.content });
      else if (r.kind === 'plain') entries.push({ id: m.id, inner: `s:${m.id}`, from: m.sender_id, at, c: r.content });
      else entries.push({ id: m.id, inner: `s:${m.id}`, from: m.sender_id, at, c: { k: 'texto', t: r.kind === 'fail' ? r.text : 'A decifrar' } });
      byId.set(m.id, { msg: m, fail: r.kind !== 'e2e' && r.kind !== 'plain' });
    }
    for (const o of out) {
      if (msgs.some((m) => m.client_id === o.client_id)) continue;
      const lid = `local-${o.client_id}`;
      const c = (o.x ? parseContent(o.x) : null) ?? cache[`client:${o.client_id}`]?.x ?? { k: 'texto', t: o.body };
      entries.push({ id: lid, inner: o.inner ?? lid, from: myId, at: Date.parse(o.at), c: parseContent(c) ?? { k: 'texto', t: o.body } });
      byId.set(lid, { local: o });
    }
    return { timeline: buildTimeline(entries), shownById: byId };
  }, [msgs, decoded, out, myId, cache, hiddenMsgs]);

  // Apagadas para todos (por mensagem de controlo): saem também da cópia local, mantendo só o aviso.
  useEffect(() => {
    if (!myId) return;
    const ids: string[] = [];
    for (const it of timeline.items) {
      if (!it.apagada || forgotten.current.has(it.id)) continue;
      forgotten.current.add(it.id);
      const sh = shownById.get(it.id);
      ids.push(it.id);
      if (sh?.msg?.client_id) ids.push(`client:${sh.msg.client_id}`);
    }
    if (ids.length) forgetPlain(myId, id, ids).catch(() => {});
  }, [timeline.items, shownById, myId, id]);

  const widgets = useMemo(() => {
    const ops = timeline.widgets.map((w) => parseOp(w.w)).filter((o): o is Op => !!o);
    return { ops, state: reduceWidgets(ops) };
  }, [timeline.widgets]);

  // ---------------------------------------------------------------------------
  // Acções
  // ---------------------------------------------------------------------------

  const enqueueContent = (content: Content) => {
    atBottom.current = true;
    const o: Outgoing = { client_id: newClientId(), conversation_id: id, body: fallbackText(content), at: new Date().toISOString(), state: 'sending', x: content, inner: randomId() };
    setOutbox((cur) => [...cur, o]);
    confirmAndDeliver(o);
    if (content.k === 'texto' && content.fx) setPlayFx(o.client_id);
  };

  function sendText(body: string, opts: { scheduledId?: string } = {}) {
    const t = body.trim();
    if (!t) return;
    if (!secure) {
      const o: Outgoing = { client_id: newClientId(), conversation_id: id, body: t, at: new Date().toISOString(), state: 'sending' };
      setOutbox((cur) => [...cur, o]);
      confirmAndDeliver(o);
      return;
    }
    const mentions = conv?.is_group ? findMentions(t, mems.filter((m) => m.user_id !== myId).map((m) => ({ id: m.user_id, name: m.profiles?.display_name ?? '' }))) : [];
    const extras = !opts.scheduledId;
    const content: Content = { k: 'texto', t, ...(extras && replyTo ? { q: { alvo: replyTo.inner, de: replyTo.from, resumo: summary(replyTo.c) } } : {}), ...(mentions.length ? { m: mentions } : {}), ...(extras && effect ? { fx: effect } : {}) };
    enqueueContent(content);
  }

  const sendControl = (content: Content) => {
    if (!secure) { setNotice('Esta acção precisa da cifra ponta a ponta activa.'); return; }
    enqueueContent(content);
  };

  const confirmAndDeliver = (o: Outgoing) => {
    if (secure && keysLoaded && !o.e2e && !o.plain) {
      const plan = planSend(otherIds, keys, pins);
      if (plan.kind === 'key-changed') {
        const names = plan.changed.map(nameOf).join(', ');
        alerta(tChat('conversa.chave_seguranca_mudou'), tChat('conversa.chave_ja_nao_mesma', { names }), [
          { text: tChat('conversa.cancelar'), style: 'cancel' },
          { text: tChat('conversa.ver_numero'), onPress: () => openSafety(plan.changed[0]) },
          { text: tChat('conversa.aceitar_enviar'), onPress: () => { acceptChanged(plan.changed); setTimeout(() => deliver(o, true), 0); } },
        ]);
        return;
      }
      if (plan.kind === 'needs-plain') {
        const c = parseContent(o.x);
        if (c && c.k !== 'texto') { setOutbox((cur) => cur.map((x) => (x.client_id === o.client_id ? { ...x, state: 'failed', error: 'Esta pessoa ainda não tem a versão com cifra: só pode receber texto.' } : x))); return; }
        const names = plan.missing.map(nameOf).join(', ');
        alerta(tChat('conversa.enviar_sem_cifra'), tChat('conversa.ainda_nao_tem_versao', { names }), [
          { text: tChat('conversa.cancelar'), style: 'cancel' },
          { text: tChat('conversa.enviar_sem_cifra_2'), style: 'destructive', onPress: () => { const p = { ...o, plain: true, x: undefined }; setOutbox((cur) => cur.map((x) => (x.client_id === o.client_id ? p : x))); deliver(p); } },
        ]);
        return;
      }
    }
    deliver(o);
  };

  const acceptChanged = (uids: string[]) => {
    updatePins((cur) => {
      let next = cur;
      for (const uid of uids) if (keys[uid]) next = { ...next, [uid]: acceptKey(cur[uid], keys[uid]) };
      return next;
    });
    for (const uid of uids) resetPeer(myId, uid).catch(() => {});
  };
  const openSafety = (uid: string) => go('chat', 'safety', { userId: uid, name: nameOf(uid) });

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    if (body.length > BODY_MAX) { setNotice(`A mensagem tem ${body.length} caracteres. O limite é ${BODY_MAX}.`); return; }
    setNotice('');
    setText('');
    if (editing) {
      if (body !== (editing.texto ?? '')) sendControl({ k: 'edicao', alvo: editing.inner, t: body });
      setEditing(null);
      return;
    }
    sendText(body);
    setReplyTo(null);
    setEffect(null);
  };

  const onType = (v: string) => {
    setText(v);
    if (caps.estados && settings.privacidade.escrever && v && Date.now() - lastTypingSent.current > 4000) {
      lastTypingSent.current = Date.now();
      setTyping(id).catch(() => {});
    }
  };

  const removeLocal = (o: Outgoing) => setOutbox((cur) => cur.filter((x) => x.client_id !== o.client_id));

  const react = (it: Item, emoji: string) => {
    const mine = Object.entries(it.reacoes).find(([, who]) => who.includes(myId))?.[0];
    sendControl({ k: 'reacao', alvo: it.inner, e: mine === emoji ? '' : emoji });
    tap('select');
  };

  const deleteForAll = (it: Item) => {
    const sh = shownById.get(it.id);
    alerta(tChat('conversa.apagar_todos'), tChat('conversa.mensagem_apagada_todas_pessoas'), [
      { text: tChat('conversa.cancelar'), style: 'cancel' },
      { text: tChat('conversa.apagar'), style: 'destructive', onPress: async () => {
        if (secure && !it.inner.startsWith('s:')) sendControl({ k: 'apagar', alvo: it.inner });
        if (sh?.msg) {
          try { await deleteMessage(sh.msg.id); setMsgs((cur) => cur.map((x) => (x.id === sh.msg!.id ? { ...x, body: '', e2e: null, deleted_at: new Date().toISOString() } : x))); }
          catch (e) { alerta(tChat('conversa.conversas'), msgOf(e, 'Não foi possível apagar. Tente de novo.')); }
        }
      } },
    ]);
  };

  const deleteForMe = (it: Item) => setHiddenMsgs((cur) => [...cur, it.id]);

  const loadOlder = async () => {
    if (!msgs.length) return;
    setLoadingOlder(true);
    try {
      const rows = await older(id, msgs[0].created_at, 60);
      atBottom.current = false;
      merge(rows);
      setHasOlder(rows.length >= 60);
    } catch (e) { setNotice(msgOf(e, 'Não foi possível carregar mensagens anteriores.')); }
    finally { setLoadingOlder(false); }
  };

  const leave = () => {
    setSheet('none');
    alerta(conv?.is_group ? tChat('conversa.sair_grupo') : tChat('conversa.sair_conversa'), tChat('conversa.deixa_receber_mensagens_daqui'), [
      { text: tChat('conversa.cancelar'), style: 'cancel' },
      { text: tChat('conversa.sair'), style: 'destructive', onPress: async () => { try { await leaveConversation(id); back(); } catch (e) { alerta(tChat('conversa.conversas'), msgOf(e, 'Não foi possível sair. Tente de novo.')); } } },
    ]);
  };
  const block = () => {
    setSheet('none');
    const other = others[0];
    if (!other) return;
    const who = other.profiles?.display_name ?? 'esta pessoa';
    alerta(tChat('conversa.bloquear', { who }), tChat('conversa.deixa_receber_mensagens_desta'), [
      { text: tChat('conversa.cancelar'), style: 'cancel' },
      { text: tChat('conversa.bloquear_2'), style: 'destructive', onPress: async () => { try { await blockUser(other.user_id, who); await hideConversation(id); back(); } catch (e) { alerta(tChat('conversa.conversas'), msgOf(e, 'Não foi possível bloquear. Tente de novo.')); } } },
    ]);
  };
  const chooseTimer = async (seconds: number | null) => {
    setSheet('none');
    try { const v = await setDisappearing(id, seconds); setConv((c) => (c ? { ...c, disappear_seconds: v ?? null } : c)); }
    catch (e) { alerta(tChat('conversa.conversas'), msgOf(e, 'Não foi possível mudar as mensagens temporárias. Tente de novo.')); }
  };
  const openReport = () => {
    setSheet('none');
    const other = others[0];
    if (!other) return;
    const evidence = timeline.items.filter((it) => it.from === other.user_id && !it.apagada && (it.c.k === 'texto')).slice(-5)
      .map((it) => ({ at: new Date(it.at).toISOString(), text: it.texto ?? '' }));
    setReportEvidence(evidence);
    go('chat', 'report', { userId: other.user_id, name: other.profiles?.display_name ?? 'Pessoa', conversationId: id });
  };

  // Anexos ------------------------------------------------------------------

  const addJob = async (j: Omit<Job, 'id' | 'conversationId' | 'estado' | 'progresso' | 'tentativas' | 'criado' | 'qualidade'>) => {
    const problem = validateJob(j);
    if (problem) { setNotice(problem); return; }
    if (!caps.media) { setNotice('Os anexos ficam disponíveis quando o servidor for actualizado (migração 009 e função chatmedia).'); return; }
    if (!secure) { setNotice('Os anexos precisam da cifra ponta a ponta activa.'); return; }
    await enqueue({ ...j, id: newClientId(), conversationId: id, estado: 'espera', progresso: 0, tentativas: 0, criado: Date.now(), qualidade: settings.armazenamento.qualidade });
  };

  const pickMedia = async (kind: 'images' | 'videos', viewOnce = false) => {
    setSheet('none');
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [kind], quality: settings.armazenamento.qualidade === 'original' ? 1 : 0.6, allowsMultipleSelection: !viewOnce, selectionLimit: 10, exif: false });
      if (r.canceled) return;
      for (const a of r.assets ?? []) {
        const mime = a.mimeType ?? (kind === 'videos' ? 'video/mp4' : 'image/jpeg');
        await addJob({ kind: kindFromMime(mime, a.fileName ?? ''), uri: a.uri, mime, nome: a.fileName ?? undefined, tam: a.fileSize ?? 0, w: a.width, h: a.height, dur: a.duration ? Math.round(a.duration / 1000) : undefined, verUmaVez: viewOnce || undefined });
      }
    } catch { setNotice('Não foi possível abrir a galeria.'); }
  };
  const camera = async () => {
    setSheet('none');
    const r = await takePhoto({ maxSide: settings.armazenamento.qualidade === 'original' ? 4096 : 1920, quality: settings.armazenamento.qualidade === 'original' ? 95 : 75 });
    if (!r.ok) { if (r.reason !== 'cancelada') setNotice(PHOTO_ERROR[r.reason]); return; }
    await addJob({ kind: 'foto', uri: r.photo.uri, mime: 'image/jpeg', tam: 0, w: r.photo.width, h: r.photo.height }).catch(() => {});
  };
  const pickFile = async () => {
    setSheet('none');
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (r.canceled) return;
      const a = r.assets[0];
      const mime = a.mimeType ?? 'application/octet-stream';
      await addJob({ kind: 'ficheiro', uri: a.uri, mime, nome: a.name, tam: a.size ?? 0 });
    } catch { setNotice('Não foi possível abrir os ficheiros.'); }
  };
  const voiceDone = async (v: { uri: string; size: number; seconds: number; bars: number[] }) => {
    await addJob({ kind: 'voz', uri: v.uri, mime: 'audio/mp4', tam: v.size, dur: Math.round(v.seconds), onda: v.bars });
  };

  const openAttachment = async (it: Item) => {
    if (it.c.k !== 'anexo') return;
    const a = it.c.a;
    try {
      setNotice('A descarregar');
      const uri = await downloadAttachment(a, id);
      setNotice('');
      if (a.tipo === 'ficheiro') { openInside(uri); return; }
      setViewer({ item: it, uri });
    } catch (e) { setNotice(msgOf(e, 'Não foi possível abrir o anexo.')); }
  };
  const closeViewer = async () => {
    const v = viewer;
    setViewer(null);
    if (v && v.item.c.k === 'anexo' && v.item.c.vo && v.item.from !== myId) {
      sendControl({ k: 'visto', alvo: v.item.inner });
      await forgetLocalCopy(v.item.c.a);
    }
  };

  // Resumo do FDAIE -----------------------------------------------------------

  const unreadCount = useMemo(() => {
    const me = mems.find((m) => m.user_id === myId);
    if (!me) return 0;
    return timeline.items.filter((it) => it.from !== myId && it.at > Date.parse(me.last_read_at)).length;
  }, [mems, myId, timeline.items]);

  const runSummary = async () => {
    setSheet('summary');
    setSummaryText(''); setSummaryBusy(true);
    try {
      if (llm.status !== 'ready') { setSummaryText('Para resumir no telefone, instale e active um modelo no FDAIE (Definições, Modelo local). Nada é enviado para servidores.'); return; }
      const lines = timeline.items.filter((it) => !it.apagada && it.texto).slice(-200).map((it) => ({ from: it.from, at: it.at, text: it.texto ?? '' }));
      const r = await summarise(lines, nameOf, (m, o) => llmChat(m, undefined, o), title);
      setSummaryText(r || 'Não há mensagens de texto para resumir.');
    } catch (e) { setSummaryText(msgOf(e, 'O modelo local não conseguiu resumir agora.')); }
    finally { setSummaryBusy(false); }
  };

  // Widgets partilhados -------------------------------------------------------

  const widgetOp = (op: Omit<Op, 'clk'> & { clk?: Op['clk'] }) => {
    sendControl({ k: 'widget', w: { ...op, clk: nextClock(widgets.ops, myId) } });
  };
  const newList = () => { const wid = newWidgetId(); widgetOp({ wid, tipo: 'lista', op: 'criar', titulo: 'Lista partilhada' } as Op); setOpenWidget(wid); setSheet('widget'); };
  const newTimer = () => { const wid = newWidgetId(); widgetOp({ wid, tipo: 'temporizador', op: 'criar', titulo: 'Jejum partilhado', horas: 16 } as Op); setOpenWidget(wid); setSheet('widget'); };

  // ---------------------------------------------------------------------------

  const fallbackTitle = typeof params.title === 'string' ? params.title : 'Conversa';
  if (!id) return <Screen title={tChat('conversa.conversa')}><EmptyState title={tChat('conversa.conversa_indisponivel')} hint={tChat('conversa.volte_lista_escolha_outra')} action={{ get label() { return tChat('conversa.ver_conversas'); }, onPress: () => replace('chat', 'index') }} /></Screen>;
  if (phase === 'loading' && !msgs.length) return <Screen title={fallbackTitle}><Loading label={tChat('conversa.abrir_conversa')} /></Screen>;
  if (phase === 'signedOut') return <Screen title={fallbackTitle}><EmptyState title={tChat('conversa.entre_sua_conta')} hint={tChat('conversa.sessao_terminou_neste_telefone')} action={{ get label() { return tChat('conversa.entrar'); }, onPress: () => replace('chat', 'index') }} /></Screen>;
  if (phase === 'error') return <Screen title={fallbackTitle}><ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)}><Button kind="ghost" label={tChat('conversa.voltar')} onPress={back} /></ErrorState></Screen>;

  const changed = secure ? others.filter((o) => keys[o.user_id] && planSend([o.user_id], keys, pins).kind === 'key-changed') : [];
  const missing = secure && keysLoaded ? others.filter((o) => !keys[o.user_id]) : [];
  const receipt = (it: Item) => {
    if (!settings.privacidade.leitura || !others.length) return 'Enviada';
    const read = others.filter((o) => Date.parse(o.last_read_at) >= it.at).length;
    if (!conv?.is_group) return read ? 'Lida' : 'Enviada';
    if (read === others.length) return 'Lida por todos';
    return read ? `Lida por ${read}` : 'Enviada';
  };

  let lastDay = '';
  let lastSender = '';
  const typingNames = typing.map(nameOf);
  const subtitle = typingNames.length ? `${typingNames.join(', ')} a escrever` : [conv?.is_group ? `${mems.length} pessoas` : '', secure ? 'Cifrada ponta a ponta' : ''].filter(Boolean).join(', ') || undefined;
  const pinned = timeline.pinned[timeline.pinned.length - 1];
  const widgetList = Object.values(widgets.state);
  const myReaction = selected ? Object.entries(selected.reacoes).find(([, w]) => w.includes(myId))?.[0] : undefined;

  return (
    <Screen title={title} subtitle={subtitle} scroll={false}
      right={<IconButton label={tChat('conversa.opcoes_conversa')} onPress={() => setSheet('main')}><Dots color={theme.ink} /></IconButton>}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!!pinned && (
          <Pressable onPress={() => setSelected(pinned)} accessibilityRole="button" accessibilityLabel={tChat('conversa.mensagem_fixada', { v: summary(pinned.c) })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: theme.accent }} />
            <View style={{ flex: 1 }}>
              <T size={11} weight="700" style={{ color: theme.accent }}>{timeline.pinned.length > 1 ? tChat('conversa.fixadas', { pinnedLength: timeline.pinned.length }) : tChat('conversa.fixada')}</T>
              <T size={13} numberOfLines={1}>{summary(pinned.c)}</T>
            </View>
          </Pressable>
        )}
        {widgetList.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
            {widgetList.map((w) => {
              const label = w.tipo === 'lista' ? (() => { const v = listView(w as ListState); return `${v.titulo}: ${v.feitos}/${v.itens.length}`; })()
                : (() => { const v = timerView(w as TimerState, now); return v.inicio ? `${v.titulo}: ${Math.floor(v.decorrido / 3600_000)}h de ${v.horas}h` : `${v.titulo}: parado`; })();
              return <Chip key={w.wid} label={label} onPress={() => { setOpenWidget(w.wid); setSheet('widget'); }} />;
            })}
          </ScrollView>
        )}
        <ScrollView
          ref={scroll}
          onScroll={(e) => { const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent; atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80; }}
          scrollEventThrottle={64}
          onContentSizeChange={() => { if (atBottom.current) scroll.current?.scrollToEnd({ animated: false }); }}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 4 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <OfflineNote show={offline} />
          <CifraNote texto={avisoSemCifra(e2e.status)} />
          {link.via === 'perto' && !conv?.is_group && (
            <Card>
              <T size={14} weight="700">{tChat('conversa.sem_internet_mas_esta', { title })}</T>
              <T size={13} muted style={{ marginTop: 4 }}>{tChat('conversa.pode_continuar_conversar_perto')}</T>
              <View style={{ marginTop: 8 }}><Button kind="ghost" label={tChat('conversa.continuar_perto_mim')} onPress={() => go('chat', 'nearby')} /></View>
            </Card>
          )}
          {changed.map((o) => (
            <Card key={`k-${o.user_id}`}>
              <T size={14} weight="700">{tChat('conversa.chave_seguranca_mudou_2', { v: o.profiles?.display_name ?? tChat('conversa.pessoa') })}</T>
              <T size={13} muted style={{ marginTop: 4 }}>{tChat('conversa.pode_ter_mudado_telefone')}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                <Button kind="ghost" label={tChat('conversa.ver_numero')} onPress={() => openSafety(o.user_id)} />
                <Button kind="ghost" label={tChat('conversa.aceitar_chave_nova')} onPress={() => acceptChanged([o.user_id])} />
              </View>
            </Card>
          ))}
          {missing.length > 0 && <T size={13} muted>{tChat('conversa.ainda_nao_tem_versao_2', { v: missing.map((o) => o.profiles?.display_name ?? tChat('conversa.alguem')).join(', ') })}</T>}
          {e2e.status === 'no-random' && <T size={13} muted>{tChat('conversa.este_telefone_ainda_nao')}</T>}
          {!!conv?.disappear_seconds && <T size={13} muted style={{ alignSelf: 'center' }}>{tChat('conversa.mensagens_temporarias_ligadas', { v: disappearLabel(conv.disappear_seconds) })}</T>}
          {conv?.is_group && unreadCount >= SUMMARY_MIN_MESSAGES && (
            <Pressable onPress={runSummary} accessibilityRole="button" style={{ alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.accent, marginVertical: 8 }}>
              <T size={13} weight="700" style={{ color: theme.accent }}>{tChat('conversa.ler_resumo_fdaie_feito', { unreadCount })}</T>
            </Pressable>
          )}
          {hasOlder && <View style={{ alignItems: 'center', marginBottom: 8 }}><Button kind="ghost" label={loadingOlder ? tChat('conversa.carregar') : tChat('conversa.mostrar_mensagens_anteriores')} onPress={loadOlder} disabled={loadingOlder} /></View>}
          {timeline.items.length === 0 && <EmptyState title={tChat('conversa.ainda_nao_ha_mensagens')} hint={secure ? tChat('conversa.mensagens_sao_cifradas_telefone') : tChat('conversa.escreva_primeira_baixo')} />}
          {timeline.items.map((it) => {
            const sh = shownById.get(it.id);
            const mine = it.from === myId;
            const d = dia(new Date(it.at).toISOString());
            const showDay = d !== lastDay;
            const showName = !!conv?.is_group && !mine && (showDay || lastSender !== it.from);
            lastDay = d; lastSender = it.from;
            const deleted = !!sh?.msg?.deleted_at || it.apagada;
            const local = sh?.local;
            const meta = local ? (local.state === 'sending' ? 'A enviar' : 'Não enviada')
              : `${hora(new Date(it.at).toISOString())}${it.edicoes.length ? ', editada' : ''}${sh?.msg?.expires_at ? ', temporária' : ''}${mine && !deleted ? `, ${receipt(it)}` : ''}`;
            return (
              <View key={it.id} style={{ gap: 2, marginTop: showName ? 8 : 2 }}>
                {showDay && <T size={12} muted style={{ alignSelf: 'center', marginVertical: 12 }}>{d}</T>}
                {showName && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 4 }}>
                    <Avatar name={nameOf(it.from)} colour={colourOf(it.from)} size={18} />
                    <T size={12} weight="600" muted>{nameOf(it.from)}</T>
                  </View>
                )}
                {deleted || sh?.fail ? (
                  <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, paddingVertical: 8, paddingHorizontal: 16 }}>
                    <T size={14} muted style={{ fontStyle: 'italic' }}>{deleted ? tChat('conversa.mensagem_apagada') : (it.c.k === 'texto' ? it.c.t : '')}</T>
                  </View>
                ) : (
                  <SwipeToReply enabled={secure && !local} onReply={() => { setReplyTo(it); setEditing(null); }} mine={mine}>
                    <Pressable onLongPress={() => { tap('warn'); setSelected(it); }} delayLongPress={280} accessibilityHint={tChat('conversa.toque_sem_soltar_reagir')}
                      onPress={it.c.k === 'anexo' ? () => openAttachment(it) : undefined}
                      style={{ opacity: local?.state === 'sending' ? 0.6 : 1 }}>
                      <MessageBody it={it} mine={mine} meta={meta} nameOf={nameOf} myId={myId} conversationId={id}
                        onVote={(o) => sendControl({ k: 'voto', alvo: it.inner, o })}
                        onSavePack={async (raw) => { const p = decodePack(raw); if (!p) return setNotice('Pacote inválido.'); await savePack(myId, p); setNotice(`Pacote "${p.nome}" guardado.`); }} />
                      <DotsEffect play={playFx === local?.client_id || (it.c.k === 'texto' && !!it.c.fx && Date.now() - it.at < 8000 && !mine && playFx !== `seen-${it.id}`)} onDone={() => setPlayFx(`seen-${it.id}`)} />
                    </Pressable>
                  </SwipeToReply>
                )}
                {Object.keys(it.reacoes).length > 0 && !deleted && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignSelf: mine ? 'flex-end' : 'flex-start', marginTop: -2 }}>
                    {Object.entries(it.reacoes).map(([emo, who]) => (
                      <Pressable key={emo} onPress={() => react(it, emo)} accessibilityLabel={`${emo}, ${who.map(nameOf).join(', ')}`}
                        style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, backgroundColor: who.includes(myId) ? theme.accent : theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
                        <T size={13}>{emo}</T>
                        {who.length > 1 && <T size={12} style={{ color: who.includes(myId) ? theme.accentInk : theme.muted }}>{who.length}</T>}
                      </Pressable>
                    ))}
                  </View>
                )}
                {local?.state === 'failed' && (
                  <View style={{ alignSelf: 'flex-end', alignItems: 'flex-end', gap: 4 }}>
                    {!!local.error && <T size={12} muted style={{ maxWidth: 280, textAlign: 'right' }}>{local.error}</T>}
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Button kind="ghost" label={tChat('conversa.apagar')} onPress={() => removeLocal(local)} />
                      <Button kind="ghost" label={tChat('conversa.tentar_novo')} onPress={() => confirmAndDeliver(local)} />
                    </View>
                  </View>
                )}
              </View>
            );
          })}
          {queue.map((j) => (
            <View key={j.id} style={{ alignSelf: 'flex-end', width: 240, gap: 8, padding: 12, borderRadius: 18, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <T size={13} weight="600">{j.kind === 'foto' ? tChat('conversa.fotografia') : j.kind === 'video' ? tChat('conversa.video') : j.kind === 'voz' ? tChat('conversa.nota_voz') : j.nome ?? tChat('conversa.ficheiro')}</T>
              <T size={12} muted>{j.estado === 'espera' ? (j.erro ? tChat('conversa.espera', { erro: j.erro }) : tChat('conversa.espera_2')) : j.estado === 'a-cifrar' ? tChat('conversa.cifrar_telefone') : j.estado === 'a-enviar' ? tChat('conversa.enviar_cifrado') : j.estado === 'falhou' ? j.erro ?? tChat('conversa.falhou') : ''}</T>
              <Progress value={j.progresso} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {j.estado === 'falhou' ? <Button kind="ghost" label={tChat('conversa.tentar_novo')} onPress={() => retryJob(j.id)} /> : null}
                <Button kind="ghost" label={tChat('conversa.cancelar')} onPress={() => cancelJob(j.id)} />
              </View>
            </View>
          ))}
          {scheduled.map((x) => (
            <View key={x.id} style={{ alignSelf: 'flex-end', maxWidth: '86%', borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.muted, paddingVertical: 8, paddingHorizontal: 16 }}>
              <T size={14}>{x.text}</T>
              <T size={11} muted>{conditionText(x.cond, fmtWhen)}</T>
              <Pressable onPress={() => saveScheduled(myId, (cur) => cur.map((y) => (y.id === x.id ? { ...y, estado: 'cancelada' } : y)))} accessibilityRole="button"><T size={12} style={{ color: theme.accent }}>{tChat('conversa.cancelar')}</T></Pressable>
            </View>
          ))}
        </ScrollView>

        {/* Compositor */}
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          {!!notice && <Pressable onPress={() => setNotice('')}><T size={13} accessibilityLiveRegion="polite">{notice}</T></Pressable>}
          {(replyTo || editing) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: theme.accent }} />
              <View style={{ flex: 1 }}>
                <T size={12} weight="700" style={{ color: theme.accent }}>{editing ? tChat('conversa.editar') : tChat('conversa.responder', { v: nameOf(replyTo!.from) })}</T>
                <T size={13} muted numberOfLines={1}>{summary((editing ?? replyTo)!.c)}</T>
              </View>
              <Pressable onPress={() => { setReplyTo(null); if (editing) { setEditing(null); setText(''); } }} accessibilityRole="button" accessibilityLabel={tChat('conversa.cancelar')} hitSlop={10}><T size={18} muted>×</T></Pressable>
            </View>
          )}
          {!!effect && <T size={12} style={{ color: theme.accent }}>{tChat('conversa.efeito_toque_mais_mudar', { nome: EFFECTS.find((e) => e.id === effect)?.nome })}</T>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <IconButton label={tChat('conversa.mais_anexos_autocolantes_sondagem')} onPress={() => setSheet('attach')} size={48}><T size={24} weight="300">+</T></IconButton>
            <Field
              value={text}
              onChangeText={onType}
              placeholder={secure ? tChat('conversa.mensagem_cifrada') : tChat('conversa.escrever_mensagem')}
              multiline
              maxHeight={140}
              maxLength={BODY_MAX}
              counter={text.length > BODY_MAX - 500}
              accessibilityLabel={tChat('conversa.mensagem')}
              // Teclado incógnito: sem sugestões nem aprendizagem de palavras (o teclado NOTHING respeita).
              autoCorrect={!prefs.tecladoIncognito}
              spellCheck={!prefs.tecladoIncognito}
              autoComplete={prefs.tecladoIncognito ? 'off' : undefined}
              importantForAutofill={prefs.tecladoIncognito ? 'no' : undefined}
              style={{ flex: 1, minHeight: 48, borderRadius: 24, paddingTop: 12, paddingBottom: 12 }}
            />
            {text.trim() || editing ? (
              <IconButton label={editing ? tChat('conversa.guardar_edicao') : tChat('conversa.enviar_mensagem')} onPress={submit} active size={48}><Arrow color={theme.accentInk} /></IconButton>
            ) : secure && caps.media ? (
              <VoiceRecorder onDone={voiceDone} onError={setNotice} />
            ) : (
              <IconButton label={tChat('conversa.enviar_mensagem')} onPress={submit} size={48}><Arrow color={theme.muted} /></IconButton>
            )}
          </View>
          {prefs.tecladoIncognito && <T size={11} muted>{tChat('conversa.teclado_incognito_teclado_nao')}</T>}
        </View>
      </KeyboardAvoidingView>

      {/* Acções de uma mensagem */}
      <Sheet visible={!!selected} onClose={() => setSelected(null)}>
        {selected && (
          <View style={{ gap: 8 }}>
            <T size={13} muted numberOfLines={2}>{summary(selected.c)}</T>
            {secure && !selected.id.startsWith('local-') && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }} accessibilityRole="radiogroup" accessibilityLabel={tChat('conversa.reagir')}>
                {QUICK_REACTIONS.map((e) => (
                  <Pressable key={e} onPress={() => { react(selected, e); setSelected(null); }} accessibilityRole="radio" accessibilityState={{ selected: myReaction === e }} accessibilityLabel={tChat('conversa.reagir_2', { e })}
                    style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: myReaction === e ? theme.accent : theme.card }}>
                    <T size={24}>{e}</T>
                  </Pressable>
                ))}
                <Pressable onPress={() => setSheet('react')} accessibilityRole="button" accessibilityLabel={tChat('conversa.outro_emoji')} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.card }}><T size={20}>+</T></Pressable>
              </View>
            )}
            {secure && !selected.id.startsWith('local-') && <Row title={tChat('conversa.responder_2')} onPress={() => { setReplyTo(selected); setEditing(null); setSelected(null); }} />}
            {!!selected.texto && <Row title={tChat('conversa.partilhar_texto')} subtitle={tChat('conversa.abre_folha_partilha_android')} onPress={() => { Share.share({ message: selected.texto! }).catch(() => {}); setSelected(null); }} />}
            {canEdit(selected, myId) && secure && <Row title={tChat('conversa.editar_2')} subtitle={tChat('conversa.ate_15_minutos_depois')} onPress={() => { setEditing(selected); setReplyTo(null); setText(selected.texto ?? ''); setSelected(null); }} />}
            {secure && !selected.id.startsWith('local-') && <Row title={selected.fixada ? tChat('conversa.desafixar') : tChat('conversa.fixar')} onPress={() => { sendControl({ k: 'fixar', alvo: selected.inner, on: !selected.fixada }); setSelected(null); }} />}
            {secure && forwardContent(selected.c) && <Row title={tChat('conversa.reencaminhar')} subtitle={tChat('conversa.ate_conversas_cada_vez', { FORWARD_LIMIT_CHATS })} onPress={() => setSheet('forward')} />}
            {selected.c.k === 'autocolante' && <Row title={tChat('conversa.guardar_autocolante')} onPress={async () => {
              const st = validSticker(JSON.parse((selected.c as { s: { dados: string } }).s.dados || 'null'));
              if (st) { const base = packs[0]; await savePack(myId, makePack(base?.nome ?? 'Guardados', base?.autor ?? '', [...(base?.itens ?? []), st]), base?.id); setNotice('Autocolante guardado.'); }
              setSelected(null);
            }} />}
            {selected.edicoes.length > 0 && <Row title={tChat('conversa.ver_edicoes')} subtitle={selected.edicoes.map((e) => e.t).join(' | ')} />}
            {canDeleteForAll(selected, myId) && <Row title={tChat('conversa.apagar_todos_2')} destructive onPress={() => { const it = selected; setSelected(null); alerta(tChat('conversa.apagar_todos'), tChat('conversa.mensagem_sai_desta_conversa'), [{ text: tChat('conversa.cancelar'), style: 'cancel' }, { text: tChat('conversa.apagar'), style: 'destructive', onPress: () => deleteForAll(it) }]); }} />}
            <Row title={tChat('conversa.apagar_mim')} destructive subtitle={tChat('conversa.so_neste_telefone')} onPress={() => { deleteForMe(selected); setSelected(null); }} />
            <T size={12} muted>{tChat('conversa.enviada', { v: fmtWhen(selected.at), v2: (() => { const r = decoded.get(selected.id); return r?.kind === 'e2e' ? (r.scheme === 'e2e2' ? tChat('conversa.cifra_sigilo_futuro_catraca') : r.scheme === 'e2g1' ? tChat('conversa.cifra_grupo_chaves_remetente') : tChat('conversa.cifra_ponta_ponta')) : r?.kind === 'plain' ? tChat('conversa.sem_cifra') : ''; })() })}</T>
          </View>
        )}
      </Sheet>

      <ReactSheet visible={sheet === 'react' && !!selected} onClose={() => setSheet('none')} onPick={(e) => { if (selected) react(selected, e); setSheet('none'); setSelected(null); }} />

      <ForwardSheet visible={sheet === 'forward' && !!selected} onClose={() => { setSheet('none'); setSelected(null); }} myConversation={id}
        onSend={async (targets) => {
          const c = selected ? forwardContent(selected.c) : null;
          setSheet('none'); setSelected(null);
          if (!c) return;
          let okN = 0;
          for (const t of targets) { try { await sendContentTo(t, c); okN++; } catch (e) { setNotice(msgOf(e, 'Não foi possível reencaminhar.')); } }
          if (okN) setNotice(okN === 1 ? 'Reencaminhada.' : `Reencaminhada para ${okN} conversas.`);
        }} />

      {/* Mais (anexos e expressão) */}
      <Sheet visible={sheet === 'attach'} onClose={() => setSheet('none')}>
        <View style={{ gap: 2 }}>
          <T weight="700" size={18}>{tChat('conversa.juntar')}</T>
          {!caps.media && <T size={12} muted>{tChat('conversa.fotografias_videos_ficheiros_notas')}</T>}
          {caps.media && secure && (
            <>
              <Row title={tChat('conversa.fotografias')} subtitle={tChat('conversa.galeria_cifradas_telefone_antes')} onPress={() => pickMedia('images')} />
              <Row title={tChat('conversa.camara')} onPress={camera} />
              <Row title={tChat('conversa.video')} onPress={() => pickMedia('videos')} />
              <Row title={tChat('conversa.ficheiro')} subtitle={tChat('conversa.ate_100_mb')} onPress={pickFile} />
              <Row title={tChat('conversa.ver_vez')} subtitle={tChat('conversa.fotografia_desaparece_depois_aberta')} onPress={() => pickMedia('images', true)} />
            </>
          )}
          {secure && (
            <>
              <Row title={tChat('conversa.autocolante')} subtitle={packs.length ? `${packs.reduce((n, p) => n + p.itens.length, 0)} guardados` : tChat('conversa.crie_seus_estudio')} onPress={() => setSheet('stickers')} />
              <Row title={tChat('conversa.sondagem')} onPress={() => setSheet('poll')} />
              <Row title={tChat('conversa.lista_partilhada')} subtitle={tChat('conversa.compras_ou_tarefas_cifrada')} onPress={newList} />
              <Row title={tChat('conversa.temporizador_partilhado')} subtitle={tChat('conversa.exemplo_jejum_feito_dois')} onPress={newTimer} />
              <Row title={tChat('conversa.agendar_ou_depois')} subtitle={tChat('conversa.hora_certa_quando_pessoa')} onPress={() => setSheet('schedule')} />
              <Row title={tChat('conversa.efeito_proxima_mensagem')} subtitle={effect ? EFFECTS.find((e) => e.id === effect)?.nome : tChat('conversa.nenhum')} onPress={() => setSheet('effects')} />
            </>
          )}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'stickers'} onClose={() => setSheet('none')}>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T weight="700" size={18}>{tChat('conversa.autocolantes')}</T>
            <Button kind="ghost" label={tChat('conversa.estudio')} onPress={() => { setSheet('none'); go('chat', 'stickers'); }} />
          </View>
          {packs.length === 0 ? <T size={14} muted>{tChat('conversa.ainda_nao_tem_autocolantes')}</T> : (
            <ScrollView style={{ maxHeight: 420 }}>
              {packs.map((p) => (
                <View key={p.id} style={{ gap: 8, marginBottom: 12 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T size={13} weight="700" muted>{p.nome}</T>
                    <Pressable onPress={() => { setSheet('none'); sendControl({ k: 'pacote', nome: p.nome, id: p.id, dados: JSON.stringify(p) }); }} accessibilityRole="button"><T size={13} style={{ color: theme.accent }}>{tChat('conversa.partilhar_pacote')}</T></Pressable>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {p.itens.map((st, i) => (
                      <Pressable key={i} onPress={() => { setSheet('none'); sendControl({ k: 'autocolante', s: { pack: p.id, i, dados: JSON.stringify(st) } }); }} accessibilityRole="button" accessibilityLabel={tChat('conversa.enviar_autocolante', { v: i + 1, nome: p.nome })} style={{ borderRadius: 12, padding: 4, backgroundColor: theme.card }}>
                        <StickerView s={st} size={84} />
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </Sheet>

      <PollSheet visible={sheet === 'poll'} onClose={() => setSheet('none')} onCreate={(q, opts, multi) => { setSheet('none'); sendControl({ k: 'sondagem', pergunta: q, opcoes: opts, multipla: multi }); }} />

      <ScheduleSheet visible={sheet === 'schedule'} onClose={() => setSheet('none')} isGroup={!!conv?.is_group} initialText={text}
        onCreate={async (t, cond) => {
          setSheet('none');
          try {
            const sc = makeScheduled({ id: newClientId(), conversationId: id, peerId: peer?.user_id, text: t, cond });
            await saveScheduled(myId, (cur) => [...cur, sc]);
            setText('');
            setNotice('Fica guardada neste telefone, cifrada, e só é enviada quando a condição se cumprir.');
          } catch (e) { setNotice(e instanceof Error && e.message === 'a hora já passou' ? 'Escolha uma hora no futuro.' : 'Não foi possível agendar.'); }
        }} />

      <Sheet visible={sheet === 'effects'} onClose={() => setSheet('none')}>
        <View style={{ gap: 12 }}>
          <T weight="700" size={18}>{tChat('conversa.efeito')}</T>
          <T size={13} muted>{tChat('conversa.efeito_discreto_quando_mensagem')}</T>
          <Chips>
            <Chip label={tChat('conversa.nenhum')} active={!effect} onPress={() => { setEffect(null); setSheet('none'); }} />
            {EFFECTS.map((e) => <Chip key={e.id} label={e.nome} active={effect === e.id} onPress={() => { setEffect(e.id); setSheet('none'); }} />)}
          </Chips>
        </View>
      </Sheet>

      <Sheet visible={sheet === 'summary'} onClose={() => setSheet('none')}>
        <View style={{ gap: 12 }}>
          <T weight="700" size={18}>{tChat('conversa.resumo_fdaie')}</T>
          <T size={12} muted>{tChat('conversa.feito_pelo_modelo_local')}</T>
          {summaryBusy ? <Loading label={tChat('conversa.resumir')} /> : <T size={15} style={{ lineHeight: 24 }} selectable>{summaryText}</T>}
        </View>
      </Sheet>

      <WidgetSheet visible={sheet === 'widget' && !!openWidget} onClose={() => { setSheet('none'); setOpenWidget(null); }} w={openWidget ? widgets.state[openWidget] : undefined} now={now}
        onOp={(op) => widgetOp(op)} wid={openWidget ?? ''} />

      {/* Opções da conversa */}
      <Sheet visible={sheet === 'main'} onClose={() => setSheet('none')}>
        <ScrollView style={{ maxHeight: 560 }}>
          <View style={{ gap: 4 }}>
            <T weight="700" size={18}>{title}</T>
            <T size={13} muted>{secure ? tChat('conversa.mensagens_novas_sao_cifradas') : tChat('conversa.cifra_ponta_ponta_ainda')}</T>
            <Row title={tChat('conversa.fotografias_videos_ficheiros')} onPress={() => { setSheet('none'); go('chat', 'gallery', { id, title }); }} />
            {secure && <Row title={tChat('conversa.resumo_fdaie')} subtitle={tChat('conversa.feito_telefone_pelo_modelo')} onPress={runSummary} />}
            {conv?.is_group && (
              <>
                <SectionTitle>{tChat('conversa.pessoas')}</SectionTitle>
                {mems.map((m) => (
                  <Row key={m.user_id} left={<Avatar name={m.profiles?.display_name ?? ''} colour={m.profiles?.colour ?? 2} size={36} />}
                    title={m.user_id === myId ? tChat('conversa.voce_2', { v: m.profiles?.display_name ?? tChat('conversa.voce') }) : m.profiles?.display_name ?? tChat('conversa.antigo_membro')}
                    subtitle={m.role === 'owner' ? tChat('conversa.criou_grupo') : m.user_id !== myId && secure ? tChat('conversa.toque_ver_numero_seguranca') : undefined}
                    onPress={m.user_id !== myId && secure ? () => { setSheet('none'); openSafety(m.user_id); } : undefined} />
                ))}
              </>
            )}
            {!conv?.is_group && !!others[0] && <Row title={tChat('conversa.perfil')} onPress={() => { setSheet('none'); go('chat', 'contact', { userId: others[0].user_id, name: title, conversationId: id }); }} />}
            {!conv?.is_group && !!others[0] && secure && <Row title={tChat('conversa.numero_seguranca')} subtitle={tChat('conversa.confirme_ao_vivo_fala')} onPress={() => { setSheet('none'); openSafety(others[0].user_id); }} />}
            <SectionTitle>{tChat('conversa.privacidade_desta_conversa')}</SectionTitle>
            {secure && <Row title={tChat('conversa.mensagens_temporarias')} subtitle={disappearLabel(conv?.disappear_seconds ?? null)} onPress={() => setSheet('timer')} />}
            <Row title={prefs.cofre ? tChat('conversa.tirar_cofre') : tChat('conversa.mover_cofre')} subtitle={tChat('conversa.conversas_escondidas_abertas_impressao')} onPress={() => { setChatPrefs(myId, id, { cofre: !prefsAll[id]?.cofre }); setSheet('none'); }} />
            <SwitchRow title={tChat('conversa.ecra_protegido')} subtitle={prefsAll[id]?.cofre ? tChat('conversa.sempre_ligado_cofre') : tChat('conversa.bloqueia_capturas_esconde_nas')} value={!!prefs.ecraProtegido || !!prefsAll[id]?.cofre} disabled={!!prefsAll[id]?.cofre} onValueChange={(v) => setChatPrefs(myId, id, { ecraProtegido: v })} />
            <SwitchRow title={tChat('conversa.teclado_incognito')} subtitle={prefsAll[id]?.cofre ? tChat('conversa.sempre_ligado_cofre') : tChat('conversa.teclado_nao_aprende_nem')} value={!!prefs.tecladoIncognito || !!prefsAll[id]?.cofre} disabled={!!prefsAll[id]?.cofre} onValueChange={(v) => setChatPrefs(myId, id, { tecladoIncognito: v })} />
            <Row title={tChat('conversa.silenciar')} subtitle={isMuted(prefs) ? tChat('conversa.ate', { v: fmtWhen(prefs.silenciadaAte!) }) : tChat('conversa.notificacoes_ligadas')} onPress={() => setSheet('mute')} />
            <Row title={tChat('conversa.tema_desta_conversa')} subtitle={temaPorId(prefs.tema)?.nome ?? tChat('conversa.fdaie')} onPress={() => setSheet('theme')} />
            {!!text.trim() && <Row title={tChat('conversa.enviar_sms')} subtitle={tChat('conversa.sms_nao_cifrada_cobrada')} onPress={() => { setSheet('none'); openInside(smsUri(text.trim())); }} />}
            {!conv?.is_group && !!others[0] && secure && <Row title={tChat('conversa.denunciar', { v: others[0].profiles?.display_name ?? 'pessoa' })} subtitle={tChat('conversa.envia_aviso_quem_gere')} onPress={openReport} />}
            {!conv?.is_group && !!others[0] && <Row title={tChat('conversa.bloquear_3', { v: others[0].profiles?.display_name ?? 'pessoa' })} onPress={block} />}
            <Row title={conv?.is_group ? tChat('conversa.sair_grupo_2') : tChat('conversa.sair_conversa_2')} onPress={leave} />
          </View>
        </ScrollView>
      </Sheet>
      <Sheet visible={sheet === 'timer'} onClose={() => setSheet('none')}>
        <View style={{ gap: 12 }}>
          <T weight="700" size={18}>{tChat('conversa.mensagens_temporarias')}</T>
          <T size={13} muted>{tChat('conversa.mensagens_novas_desaparecem_todas')}</T>
          <Chips>{DISAPPEAR_OPTIONS.map((o) => <Chip key={String(o.value)} label={o.label} active={(conv?.disappear_seconds ?? null) === o.value} onPress={() => chooseTimer(o.value)} />)}</Chips>
        </View>
      </Sheet>
      <Sheet visible={sheet === 'mute'} onClose={() => setSheet('none')}>
        <View style={{ gap: 12 }}>
          <T weight="700" size={18}>{tChat('conversa.silenciar')}</T>
          <Chips>{MUTE_OPTIONS.map((o) => <Chip key={o.label} label={o.label} onPress={() => { setChatPrefs(myId, id, { silenciadaAte: o.ms ? Date.now() + o.ms : null }); setSheet('none'); }} />)}</Chips>
        </View>
      </Sheet>
      <ThemeSheet visible={sheet === 'theme'} onClose={() => setSheet('none')} current={prefs.tema} onPick={(t) => { setChatPrefs(myId, id, { tema: t }); setSheet('none'); }} />

      {viewer && <MediaViewer item={viewer.item} uri={viewer.uri} onClose={closeViewer} />}
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Peças da conversa
// ---------------------------------------------------------------------------

function SwipeToReply({ children, onReply, enabled, mine }: { children: React.ReactNode; onReply: () => void; enabled: boolean; mine: boolean }) {
  const x = useRef(new Animated.Value(0)).current;
  const fired = useRef(false);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => enabled && g.dx > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderMove: (_, g) => { const v = Math.max(0, Math.min(80, g.dx)); x.setValue(v); if (v > 60 && !fired.current) { fired.current = true; tap('select'); } },
    onPanResponderRelease: () => { if (fired.current) onReply(); fired.current = false; Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(); },
    onPanResponderTerminate: () => { fired.current = false; Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(); },
  })).current;
  return <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }], alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%' }}>{children}</Animated.View>;
}

function Highlighted({ text, color, accent }: { text: string; color: string; accent: string }) {
  // Menções (@Nome) e ligações em destaque.
  const parts = text.split(/(@[\p{L}][\p{L}\p{N} ]{0,30}?(?=[\s,.!?]|$)|https?:\/\/\S+)/u);
  return (
    <T style={{ color }} selectable>
      {parts.map((p, i) => (p.startsWith('@') || /^https?:\/\//.test(p) ? <T key={i} style={{ color: accent, fontWeight: '600' }} onPress={/^https?:\/\//.test(p) ? () => openInside(p) : undefined}>{p}</T> : p))}
    </T>
  );
}

function MessageBody({ it, mine, meta, nameOf, myId, conversationId, onVote, onSavePack }: {
  it: Item; mine: boolean; meta: string; nameOf: (u: string) => string; myId: string; conversationId: string; onVote: (o: number[]) => void; onSavePack: (raw: string) => void;
}) {
  const { theme } = useTheme();
  const fg = mine ? theme.onInvert : theme.ink;
  const bubble = { backgroundColor: mine ? theme.invert : theme.card, borderRadius: theme.rad(20), borderBottomRightRadius: theme.rad(mine ? 6 : 20), borderBottomLeftRadius: theme.rad(mine ? 20 : 6), paddingVertical: 12, paddingHorizontal: 16, borderWidth: mine ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line } as const;
  const c = it.c;
  const fwd = forwardedLabel(c);
  const quote = 'q' in c && c.q ? c.q : undefined;
  const Meta = () => <T size={11} style={{ color: fg, opacity: 0.6, marginTop: 2, textAlign: 'right' }}>{meta}</T>;
  const Quote = () => quote ? (
    <View style={{ borderLeftWidth: 3, borderColor: theme.accent, paddingLeft: 8, marginBottom: 8, opacity: 0.85 }}>
      <T size={12} weight="700" style={{ color: fg }}>{nameOf(quote.de)}</T>
      <T size={13} numberOfLines={2} style={{ color: fg }}>{quote.resumo}</T>
    </View>
  ) : null;
  if (c.k === 'autocolante') {
    let st: Sticker | null = null;
    try { st = validSticker(JSON.parse(c.s.dados)); } catch { st = null; }
    return <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>{st ? <StickerView s={st} size={150} /> : <T muted>{tChat('conversa.autocolante')}</T>}<T size={11} muted>{meta}</T></View>;
  }
  if (c.k === 'sondagem' && it.sondagem) {
    const sv = it.sondagem;
    const mineVote = sv.votos[myId] ?? [];
    return (
      <View style={[bubble, { minWidth: 240 }]}>
        <T weight="700" style={{ color: fg }}>{sv.pergunta}</T>
        <T size={12} style={{ color: fg, opacity: 0.7, marginBottom: 8 }}>{sv.multipla ? tChat('conversa.pode_escolher_varias') : tChat('conversa.escolha')}, {sv.total} {sv.total === 1 ? 'voto' : 'votos'}</T>
        {sv.opcoes.map((o, i) => {
          const chosen = mineVote.includes(i);
          const pct = sv.total ? sv.contagem[i] / sv.total : 0;
          return (
            <Pressable key={i} onPress={() => onVote(sv.multipla ? (chosen ? mineVote.filter((x) => x !== i) : [...mineVote, i]) : (chosen ? [] : [i]))} accessibilityRole={sv.multipla ? 'checkbox' : 'radio'} accessibilityState={{ checked: chosen }} style={{ paddingVertical: 8, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T size={14} weight={chosen ? '700' : '400'} style={{ color: fg }}>{`${chosen ? '● ' : '○ '}${o}`}</T>
                <T size={12} style={{ color: fg, opacity: 0.7 }}>{sv.contagem[i]}</T>
              </View>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: mine ? 'rgba(255,255,255,0.2)' : theme.line }}><View style={{ height: 4, borderRadius: 2, width: `${Math.round(pct * 100)}%`, backgroundColor: theme.accent }} /></View>
            </Pressable>
          );
        })}
        <Meta />
      </View>
    );
  }
  if (c.k === 'anexo') {
    const a = c.a;
    const opened = it.vista.length > 0;
    if (c.vo) {
      return (
        <View style={bubble}>
          <T weight="700" style={{ color: fg }}>{mine ? (opened ? tChat('conversa.aberta') : tChat('conversa.ver_vez')) : opened ? tChat('conversa.aberta') : tChat('conversa.toque_ver_vez')}</T>
          <T size={12} style={{ color: fg, opacity: 0.7 }}>{tChat('conversa.desaparece_depois_fechada', { v: a.tipo === 'foto' ? tChat('conversa.fotografia') : a.tipo === 'video' ? tChat('conversa.video') : tChat('conversa.nota_voz') })}</T>
          <Meta />
        </View>
      );
    }
    return (
      <View style={[bubble, { padding: a.tipo === 'foto' || a.tipo === 'video' ? 4 : 14 }]}>
        <Quote />
        {(a.tipo === 'foto' || a.tipo === 'video') && <MediaThumb it={it} conversationId={conversationId} />}
        {a.tipo === 'voz' && <VoicePlayer a={a} conversationId={conversationId} color={fg} />}
        {a.tipo === 'ficheiro' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 48, borderRadius: 8, borderWidth: 1.5, borderColor: fg, alignItems: 'center', justifyContent: 'center' }}><T size={10} weight="700" style={{ color: fg }}>{(a.nome?.split('.').pop() ?? 'FIC').slice(0, 4).toUpperCase()}</T></View>
            <View style={{ flex: 1 }}><T numberOfLines={2} style={{ color: fg }}>{a.nome ?? tChat('conversa.ficheiro')}</T><T size={12} style={{ color: fg, opacity: 0.7 }}>{tChat('conversa.mb_toque_abrir', { v: (a.tam / 1024 / 1024).toFixed(1).replace('.', ',') })}</T></View>
          </View>
        )}
        {!!it.texto && <View style={{ paddingHorizontal: a.tipo === 'foto' || a.tipo === 'video' ? 10 : 0, paddingTop: 8 }}><Highlighted text={it.texto} color={fg} accent={theme.accent} /></View>}
        <View style={{ paddingHorizontal: 8 }}><Meta /></View>
      </View>
    );
  }
  if (c.k === 'pacote') {
    return (
      <View style={bubble}>
        <T weight="700" style={{ color: fg }}>{tChat('conversa.pacote_autocolantes', { nome: c.nome })}</T>
        {!mine && <Pressable onPress={() => onSavePack(c.dados)} accessibilityRole="button" style={{ marginTop: 8 }}><T weight="700" style={{ color: theme.accent }}>{tChat('conversa.guardar_pacote')}</T></Pressable>}
        <Meta />
      </View>
    );
  }
  const body = it.texto ?? fallbackText(c);
  return (
    <View style={bubble}>
      {!!fwd && <T size={11} style={{ color: fg, opacity: 0.7, fontStyle: 'italic', marginBottom: 2 }}>{fwd}</T>}
      {c.k === 'estado' && <T size={11} style={{ color: fg, opacity: 0.7, marginBottom: 2 }}>{tChat('conversa.resposta_ao_seu_estado')}</T>}
      <Quote />
      <Highlighted text={c.k === 'estado' ? c.t : body} color={fg} accent={theme.accent} />
      <Meta />
    </View>
  );
}

function MediaThumb({ it, conversationId }: { it: Item; conversationId: string }) {
  const { theme } = useTheme();
  const settings = useSettings();
  const [uri, setUri] = useState<string | null>(null);
  const [p, setP] = useState(0);
  const a = it.c.k === 'anexo' ? it.c.a : null;
  useEffect(() => {
    if (!a) return;
    let live = true;
    localCopy(a).then((u) => { if (live && u) setUri(u); });
    const auto = a.tipo === 'foto' ? settings.armazenamento.foto : settings.armazenamento.video;
    if (auto === 'sempre') downloadAttachment(a, conversationId, (x) => live && setP(x)).then((u) => live && setUri(u)).catch(() => {});
    return () => { live = false; };
  }, [a?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return null;
  const ratio = a.w && a.h ? Math.max(0.6, Math.min(1.6, a.w / a.h)) : 1.33;
  return (
    <View style={{ width: 240, height: 240 / ratio, borderRadius: 16, overflow: 'hidden', backgroundColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
      {uri && a.tipo === 'foto' ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={it.texto || tChat('conversa.fotografia')} />
        : a.mini ? <Image source={{ uri: `data:image/jpeg;base64,${a.mini}` }} style={StyleSheet.absoluteFill} blurRadius={8} resizeMode="cover" /> : null}
      {(!uri || a.tipo === 'video') && (
        <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <T size={12} weight="700" style={{ color: MEDIA.texto }}>{a.tipo === 'video' ? tChat('conversa.video_2', { v: a.dur ? duration(a.dur) : '' }) : p > 0 && p < 1 ? `${Math.round(p * 100)}%` : tChat('conversa.toque_ver_mb', { v: (a.tam / 1024 / 1024).toFixed(1).replace('.', ',') })}</T>
        </View>
      )}
    </View>
  );
}

function MediaViewer({ item, uri, onClose }: { item: Item; uri: string; onClose: () => void }) {
  const a = item.c.k === 'anexo' ? item.c.a : null;
  const player = useVideoPlayer(a?.tipo === 'video' ? uri : null, (p) => { p.play(); });
  return (
    <Sheet visible onClose={onClose} maxWidth={900}>
      <View style={{ gap: 8 }}>
        {a?.tipo === 'foto' && <Image source={{ uri }} style={{ width: '100%', aspectRatio: a.w && a.h ? a.w / a.h : 1, borderRadius: 12 }} resizeMode="contain" accessibilityLabel={item.texto || tChat('conversa.fotografia')} />}
        {a?.tipo === 'video' && <VideoView player={player} style={{ width: '100%', aspectRatio: a.w && a.h ? a.w / a.h : 16 / 9 }} nativeControls />}
        {!!item.texto && <T>{item.texto}</T>}
        {item.c.k === 'anexo' && item.c.vo && <T size={12} muted>{tChat('conversa.ver_vez_ao_fechar')}</T>}
        <Button kind="ghost" label={tChat('conversa.fechar')} onPress={onClose} />
      </View>
    </Sheet>
  );
}

function ReactSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (e: string) => void }) {
  const [v, setV] = useState('');
  const ok = validReaction(v);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: 12 }}>
        <T weight="700" size={18}>{tChat('conversa.reagir_qualquer_emoji')}</T>
        <Field label={tChat('conversa.emoji')} placeholder={tChat('conversa.escreva_ou_escolha_teclado')} value={v} onChangeText={setV} maxLength={16} autoFocus />
        <Button label={tChat('conversa.reagir')} disabled={!ok} onPress={() => { onPick(v.trim()); setV(''); }} />
      </View>
    </Sheet>
  );
}

function ForwardSheet({ visible, onClose, onSend, myConversation }: { visible: boolean; onClose: () => void; onSend: (ids: string[]) => void; myConversation: string }) {
  const [list, setList] = useState<InboxItem[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  useEffect(() => { if (visible) { setChosen([]); cachedInbox().then((l) => setList(l.filter((i) => !i.blocked))); } }, [visible]);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: 8 }}>
        <T weight="700" size={18}>{tChat('conversa.reencaminhar')}</T>
        <T size={12} muted>{tChat('conversa.ate_conversas_mensagem_cifrada', { FORWARD_LIMIT_CHATS })}</T>
        <ScrollView style={{ maxHeight: 380 }}>
          {list.map((i) => {
            const on = chosen.includes(i.conversation_id);
            const name = i.is_group ? i.title || 'Grupo' : i.other_name || 'Conversa';
            return <Row key={i.conversation_id} left={<Avatar name={name} colour={i.is_group ? 1 : i.other_colour} size={36} group={i.is_group} />} title={name} subtitle={i.conversation_id === myConversation ? tChat('conversa.esta_conversa') : undefined}
              right={<T weight="700">{on ? '●' : '○'}</T>}
              onPress={() => setChosen((cur) => (on ? cur.filter((x) => x !== i.conversation_id) : cur.length >= FORWARD_LIMIT_CHATS ? cur : [...cur, i.conversation_id]))} />;
          })}
        </ScrollView>
        <Button label={chosen.length ? tChat('conversa.enviar', { chosenLength: chosen.length }) : tChat('conversa.escolha_conversas')} disabled={!chosen.length} onPress={() => onSend(chosen)} />
      </View>
    </Sheet>
  );
}

function PollSheet({ visible, onClose, onCreate }: { visible: boolean; onClose: () => void; onCreate: (q: string, opts: string[], multi: boolean) => void }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['', '']);
  const [multi, setMulti] = useState(false);
  const clean = opts.map((o) => o.trim()).filter(Boolean);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 12 }}>
          <T weight="700" size={18}>{tChat('conversa.sondagem')}</T>
          <Field label={tChat('conversa.pergunta')} value={q} onChangeText={setQ} maxLength={300} />
          {opts.map((o, i) => <Field key={i} label={tChat('conversa.opcao', { v: i + 1 })} value={o} onChangeText={(v) => setOpts((cur) => { const n = [...cur]; n[i] = v; return i === n.length - 1 && v && n.length < 12 ? [...n, ''] : n; })} maxLength={100} />)}
          <Chips><Chip label={tChat('conversa.escolha_unica')} active={!multi} onPress={() => setMulti(false)} /><Chip label={tChat('conversa.varias_escolhas')} active={multi} onPress={() => setMulti(true)} /></Chips>
          <T size={12} muted>{tChat('conversa.votos_vao_cifrados_como')}</T>
          <Button label={tChat('conversa.criar_sondagem')} disabled={!q.trim() || clean.length < 2} onPress={() => { onCreate(q.trim(), clean, multi); setQ(''); setOpts(['', '']); }} />
        </View>
      </ScrollView>
    </Sheet>
  );
}

function ScheduleSheet({ visible, onClose, onCreate, isGroup, initialText }: { visible: boolean; onClose: () => void; onCreate: (t: string, c: Condition) => void; isGroup: boolean; initialText: string }) {
  const [t, setT] = useState('');
  const [kind, setKind] = useState<'hora' | 'activa' | 'perto'>('hora');
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => { if (visible) { setT(initialText); setAt(null); setKind('hora'); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = Date.now();
  const cond: Condition | null = kind === 'hora' ? (at ? { tipo: 'hora', em: at } : null) : { tipo: kind, ...(at ? { depoisDe: at } : {}) };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: 12 }}>
        <T weight="700" size={18}>{tChat('conversa.mensagem_depois')}</T>
        <Field label={tChat('conversa.mensagem')} value={t} onChangeText={setT} multiline maxLength={BODY_MAX} />
        <Chips>
          <Chip label={tChat('conversa.hora')} active={kind === 'hora'} onPress={() => setKind('hora')} />
          {!isGroup && <Chip label={tChat('conversa.quando_estiver_activa')} active={kind === 'activa'} onPress={() => setKind('activa')} />}
          {!isGroup && <Chip label={tChat('conversa.quando_estivermos_perto')} active={kind === 'perto'} onPress={() => setKind('perto')} />}
        </Chips>
        <T size={12} muted>{kind === 'hora' ? tChat('conversa.escolha_quando_enviar') : kind === 'activa' ? tChat('conversa.enviada_quando_pessoa_abrir') : tChat('conversa.enviada_quando_telefone_pessoa')}</T>
        <Chips>{quickTimes(now).map((q) => <Chip key={q.label} label={q.label} active={at === q.at} onPress={() => setAt(at === q.at ? null : q.at)} />)}</Chips>
        <T size={12} muted>{tChat('conversa.fica_guardada_cifrada_neste')}</T>
        <Button label={tChat('conversa.guardar')} disabled={!t.trim() || !cond} onPress={() => cond && onCreate(t, cond)} />
      </View>
    </Sheet>
  );
}

function WidgetSheet({ visible, onClose, w, onOp, wid, now }: { visible: boolean; onClose: () => void; w: ReturnType<typeof reduceWidgets>[string] | undefined; onOp: (op: any) => void; wid: string; now: number }) {
  const { theme } = useTheme();
  const [item, setItem] = useState('');
  const [title, setTitle] = useState('');
  if (!w) return <Sheet visible={visible} onClose={onClose}><Loading label={tChat('conversa.criar_widget')} /></Sheet>;
  if (w.tipo === 'lista') {
    const v = listView(w);
    return (
      <Sheet visible={visible} onClose={onClose}>
        <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 8 }}>
            <Field label={tChat('conversa.titulo')} value={title || v.titulo} onChangeText={setTitle} onEndEditing={() => { if (title.trim() && title !== v.titulo) onOp({ wid, tipo: 'lista', op: 'criar', titulo: title.trim() }); }} maxLength={60} />
            {v.itens.map((i) => (
              <Row key={i.id} title={i.texto} subtitle={i.feito ? tChat('conversa.feito') : undefined}
                left={<View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: theme.accent, backgroundColor: i.feito ? theme.accent : 'transparent' }} />}
                onPress={() => onOp({ wid, tipo: 'lista', op: 'item', item: i.id, feito: !i.feito })}
                onLongPress={() => onOp({ wid, tipo: 'lista', op: 'item', item: i.id, apagado: true })} />
            ))}
            <Field label={tChat('conversa.juntar')} value={item} onChangeText={setItem} maxLength={200} returnKeyType="done" onSubmitEditing={() => { if (item.trim()) { onOp({ wid, tipo: 'lista', op: 'item', item: newWidgetId(), texto: item.trim() }); setItem(''); } }} />
            <T size={12} muted>{tChat('conversa.toque_marcar_toque_sem')}</T>
          </View>
        </ScrollView>
      </Sheet>
    );
  }
  const v = timerView(w, now);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: 12 }}>
        <T weight="700" size={18}>{v.titulo}</T>
        <T size={32} weight="700">{v.inicio ? tChat('conversa.h_m', { Math: Math.floor(v.decorrido / 3600_000), v: String(Math.floor((v.decorrido % 3600_000) / 60_000)).padStart(2, '0') }) : tChat('conversa.parado')}</T>
        <Progress value={v.progresso} />
        <T size={13} muted>{v.concluido ? tChat('conversa.meta_atingida') : v.inicio ? tChat('conversa.faltam_h_meta_h', { Math: Math.ceil(v.restante / 3600_000), horas: v.horas }) : tChat('conversa.meta_h', { horas: v.horas })}</T>
        <Chips>{[12, 14, 16, 18, 24].map((h) => <Chip key={h} label={`${h} h`} active={v.horas === h} onPress={() => onOp({ wid, tipo: 'temporizador', op: 'meta', horas: h })} />)}</Chips>
        <Button label={v.inicio ? tChat('conversa.parar') : tChat('conversa.comecar_agora')} onPress={() => onOp({ wid, tipo: 'temporizador', op: v.inicio ? 'parar' : 'iniciar', em: Date.now() })} />
      </View>
    </Sheet>
  );
}

function ThemeSheet({ visible, onClose, current, onPick }: { visible: boolean; onClose: () => void; current: string | null; onPick: (id: string | null) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: 8 }}>
        <T weight="700" size={18}>{tChat('conversa.tema_desta_conversa')}</T>
        <T size={12} muted>{tChat('conversa.so_muda_esta_conversa')}</T>
        <ScrollView style={{ maxHeight: 420 }}>
          <Chips>
            <Chip label={tChat('conversa.fdaie')} active={!current} onPress={() => onPick(null)} />
            {TEMAS.map((t) => <Chip key={t.id} label={t.nome} active={current === t.id} onPress={() => onPick(t.id)} />)}
          </Chips>
        </ScrollView>
      </View>
    </Sheet>
  );
}

