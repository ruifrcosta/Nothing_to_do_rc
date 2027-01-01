// Conversas: estados de 24 horas (fila no topo da lista, visualizador e criação).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { VideoView, useVideoPlayer } from 'expo-video';
import { type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { inkOn } from '@nothing/core/temas/cor';
import { FONTE_PONTOS } from '@nothing/core/temas';
import { Button, Card, Chip, Chips, EmptyState, Field, Loading, Row, Screen, SectionTitle, Sheet, T, tap, alerta, MEDIA } from '@nothing/ui/componentes';
import { useReduceMotion } from '@nothing/ui/motion';
import { cachedInbox, deleteStatus, markStatusViewed, postStatus, startDirect, statusFeed, statusViewers, type InboxItem } from './backend';
import { MAX_RECIPIENTS, openMessage, sealMessage } from './crypto';
import { prepareE2E, useE2E } from './e2e';
import { fetchKeys } from './keys';
import {
  AUDIENCE_LABEL, STATUS_TEXT_MAX, expiresIn, resolveAudience, rings, startIndex, statusDuration, validStatusBody,
  type Audience, type AudiencePrefs, type StatusBody, type StatusPost, type StatusRing,
} from './estados';
import { saveStatusPrefs, statusPrefs, useSettings } from './loja';
import { richCaps, sendContentTo } from './envio';
import { downloadAttachment, uploadAttachment } from './media';
import { Avatar, msgOf, useSessionValue } from './ui';
import { Progress, StatusRing as Ring, useSwatch } from './pecas';
import { tChat } from './i18n';

// ---------------------------------------------------------------------------
// Estados decifrados (em memória)
// ---------------------------------------------------------------------------

type Loaded = { posts: StatusPost[]; names: Record<string, { name: string; colour: number }>; at: number };
let cache: Loaded = { posts: [], names: {}, at: 0 };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export async function loadStatuses(myId: string, items: InboxItem[], force = false): Promise<Loaded> {
  if (!force && Date.now() - cache.at < 60_000) return cache;
  const caps = await richCaps();
  if (!caps.estados) return cache;
  const st = await prepareE2E(myId);
  if (!st.identity) return cache;
  const rows = await statusFeed();
  const posts: StatusPost[] = [];
  for (const r of rows) {
    const o = openMessage(r.envelope, { myUserId: myId, me: st.identity.keys, conversationId: `estados:${r.author_id}`, senderId: r.author_id });
    if (!o.ok) continue;
    const x = o.content as { body?: unknown; views?: boolean } | undefined;
    const body = validStatusBody(x?.body);
    if (!body) continue;
    posts.push({ id: r.id, author: r.author_id, at: Date.parse(r.created_at), body, views: x?.views === true });
  }
  const names: Loaded['names'] = { ...cache.names };
  for (const i of items) if (i.other_id) names[i.other_id] = { name: i.other_name ?? 'Contacto', colour: i.other_colour ?? 2 };
  cache = { posts, names, at: Date.now() };
  emit();
  return cache;
}

function useStatuses() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return cache;
}

// ---------------------------------------------------------------------------
// Fila no topo da lista
// ---------------------------------------------------------------------------

export function StatusStrip({ myId, myName, myColour, items }: { myId: string; myName: string; myColour: number; items: InboxItem[] }) {
  const { go } = useNav();
  const data = useStatuses();
  const [enabled, setEnabled] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [muted, setMuted] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!myId) return;
    richCaps().then((c) => { setEnabled(c.estados); if (c.estados) loadStatuses(myId, items).catch(() => {}); }).catch(() => {});
    statusPrefs(myId).then((p) => { setSeen(new Set(p.seen)); setMuted(new Set(p.muted)); }).catch(() => {});
  }, [myId, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!enabled) return null;
  const r = rings(data.posts, seen, muted, myId);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingVertical: 4 }} accessibilityLabel={tChat('estadosui.estados')}>
      <Pressable onPress={() => go('chat', r.mine ? 'statusView' : 'statusNew', r.mine ? { author: myId } : {})} onLongPress={() => go('chat', 'statusNew')} accessibilityRole="button" accessibilityLabel={r.mine ? tChat('estadosui.ver_seu_estado') : tChat('estadosui.publicar_estado')} style={{ alignItems: 'center', width: 64, gap: 4 }}>
        <Ring unseen={0} total={r.mine?.posts.length ?? 1}><Avatar name={myName} colour={myColour} size={50} /></Ring>
        <T size={11} numberOfLines={1}>{r.mine ? tChat('estadosui.meu_estado') : tChat('estadosui.publicar')}</T>
      </Pressable>
      {r.others.map((ring) => (
        <Pressable key={ring.author} onPress={() => go('chat', 'statusView', { author: ring.author })} accessibilityRole="button" accessibilityLabel={tChat('estadosui.estado', { v: data.names[ring.author]?.name ?? 'contacto', v2: ring.unseen ? tChat('estadosui.ver') : '' })} style={{ alignItems: 'center', width: 64, gap: 4, opacity: ring.muted ? 0.5 : 1 }}>
          <Ring unseen={ring.unseen} total={ring.posts.length}><Avatar name={data.names[ring.author]?.name ?? ''} colour={data.names[ring.author]?.colour ?? 2} size={50} /></Ring>
          <T size={11} numberOfLines={1}>{data.names[ring.author]?.name ?? tChat('estadosui.contacto')}</T>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function StatusList() {
  const { go } = useNav();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const data = useStatuses();
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [muted, setMuted] = useState<Set<string>>(new Set());
  useEffect(() => { if (myId) statusPrefs(myId).then((p) => { setSeen(new Set(p.seen)); setMuted(new Set(p.muted)); }); }, [myId]);
  const r = rings(data.posts, seen, muted, myId);
  return (
    <Screen title={tChat('estadosui.estados')}>
      <Button label={tChat('estadosui.publicar_estado')} onPress={() => go('chat', 'statusNew')} />
      {r.others.length === 0 ? <EmptyState title={tChat('estadosui.sem_estados')} hint={tChat('estadosui.estados_seus_contactos_aparecem')} /> : (
        <Card>{r.others.map((x) => <Row key={x.author} title={data.names[x.author]?.name ?? tChat('estadosui.contacto')} subtitle={[tChat('estadosui.n_estados', { count: x.posts.length }), x.unseen ? tChat('estadosui.n_por_ver', { n: x.unseen }) : '', x.muted ? tChat('estadosui.silenciado') : ''].filter(Boolean).join(', ')} onPress={() => go('chat', 'statusView', { author: x.author })} />)}</Card>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Visualizador
// ---------------------------------------------------------------------------

export function StatusViewer({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, go, replace } = useNav();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const settings = useSettings();
  const reduce = useReduceMotion();
  const swatch = useSwatch();
  const data = useStatuses();
  const author = typeof params.author === 'string' ? params.author : '';
  const [prefs, setPrefs] = useState<{ seen: string[]; muted: string[]; audience: AudiencePrefs } | null>(null);
  const ring: StatusRing | undefined = useMemo(() => {
    const r = rings(data.posts, new Set(prefs?.seen ?? []), new Set(prefs?.muted ?? []), myId);
    return author === myId ? r.mine ?? undefined : r.others.find((x) => x.author === author);
  }, [data.posts, prefs, author, myId]);
  const [i, setI] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState('');
  const [viewers, setViewers] = useState<{ viewer_id: string; viewed_at: string }[] | null>(null);
  const [mediaUri, setMediaUri] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => { if (myId) statusPrefs(myId).then(setPrefs); }, [myId]);
  useEffect(() => { if (ring && i === null && prefs) setI(startIndex(ring, new Set(prefs.seen))); }, [ring, prefs]); // eslint-disable-line react-hooks/exhaustive-deps
  const post = ring && i !== null ? ring.posts[i] : undefined;

  // Marca como visto (e avisa quem publicou, se os dois o permitirem).
  useEffect(() => {
    if (!post || !prefs || !myId) return;
    setElapsed(0); setMediaUri(null); setViewers(null); setErr('');
    if (!prefs.seen.includes(post.id)) {
      const next = { ...prefs, seen: [...prefs.seen, post.id] };
      setPrefs(next); saveStatusPrefs(myId, next).catch(() => {});
      if (post.author !== myId && post.views && settings.privacidade.vistosEstados) markStatusViewed(post.id);
    }
    if (post.body.tipo !== 'texto') downloadAttachment({ tipo: post.body.tipo, ...post.body.anexo }, '').then(setMediaUri).catch((e) => setErr(msgOf(e, 'Não foi possível abrir.')));
  }, [post?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = useCallback(() => {
    if (!ring || i === null) return;
    if (i < ring.posts.length - 1) setI(i + 1); else back();
  }, [ring, i, back]);
  useEffect(() => {
    if (!post || paused) return;
    const total = statusDuration(post);
    const t = setInterval(() => setElapsed((e) => { if (e + 100 >= total) { next(); return 0; } return e + 100; }), 100);
    return () => clearInterval(t);
  }, [post?.id, paused, next]); // eslint-disable-line react-hooks/exhaustive-deps

  const player = useVideoPlayer(post?.body.tipo === 'video' && mediaUri ? mediaUri : null, (p) => { p.play(); });

  if (!ring || !post) return <Screen title={tChat('estadosui.estado_2')}><EmptyState title={tChat('estadosui.sem_estados')} hint={tChat('estadosui.este_estado_ja_expirou')} action={{ get label() { return tChat('estadosui.voltar'); }, onPress: back }} /></Screen>;
  const name = author === myId ? 'O meu estado' : data.names[author]?.name ?? 'Contacto';
  const mutedNow = prefs?.muted.includes(author) ?? false;

  const sendReply = async () => {
    const t = reply.trim();
    if (!t) return;
    setReply('');
    try {
      const conv = await startDirect(author);
      await sendContentTo(conv, { k: 'estado', estado: post.id, t });
      alerta(tChat('estadosui.conversas'), tChat('estadosui.resposta_enviada_privado'), [{ text: tChat('estadosui.ver_conversa'), onPress: () => replace('chat', 'conversation', { id: conv }) }, { text: tChat('estadosui.continuar') }]);
    } catch (e) { setErr(msgOf(e, 'Não foi possível responder.')); }
  };

  return (
    <Screen title={name} subtitle={tChat('estadosui.ha_h_expira_h', { Math: Math.max(1, Math.round((Date.now() - post.at) / 3600_000)), Math2: Math.ceil(expiresIn(post) / 3600_000) })} scroll={false}>
      <View style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 16, paddingTop: 8 }}>
        {ring.posts.map((p, k) => <View key={p.id} style={{ flex: 1 }}><Progress value={k < (i ?? 0) ? 1 : k === i ? elapsed / statusDuration(post) : 0} /></View>)}
      </View>
      <Pressable style={{ flex: 1, margin: 16, borderRadius: 24, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: post.body.tipo === 'texto' ? swatch(post.body.fundo) : MEDIA.fundo }}
        onPress={(e) => { const x = e.nativeEvent.locationX; if (x < 80 && i! > 0) setI(i! - 1); else next(); }}
        onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)}
        accessibilityRole="button" accessibilityHint={tChat('estadosui.toque_direita_seguinte_esquerda')}>
        {post.body.tipo === 'texto' && <T size={post.body.t.length > 120 ? 22 : 32} weight="700" style={{ color: inkOn(swatch(post.body.fundo)), textAlign: 'center', padding: 24, fontFamily: post.body.letra === 'pontos' ? FONTE_PONTOS : undefined }}>{post.body.t}</T>}
        {post.body.tipo === 'foto' && (mediaUri ? <Image source={{ uri: mediaUri }} style={StyleSheet.absoluteFill} resizeMode="contain" accessibilityLabel={post.body.legenda || tChat('estadosui.fotografia')} /> : <Loading label={tChat('estadosui.decifrar')} />)}
        {post.body.tipo === 'video' && (mediaUri ? <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} /> : <Loading label={tChat('estadosui.decifrar')} />)}
        {post.body.tipo !== 'texto' && !!post.body.legenda && <View style={{ position: 'absolute', bottom: 16, left: 16, right: 16 }}><T style={{ color: MEDIA.texto, textAlign: 'center' }}>{post.body.legenda}</T></View>}
        {reduce && <View />}
      </Pressable>
      {!!err && <T size={13} style={{ paddingHorizontal: 16 }}>{err}</T>}
      <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
        {author === myId ? (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {post.views && <Button kind="ghost" label={viewers ? `${viewers.length} viram` : tChat('estadosui.quem_viu')} onPress={async () => { try { setViewers(await statusViewers(post.id)); } catch { setViewers([]); } }} />}
            <Button kind="ghost" label={tChat('estadosui.apagar')} onPress={() => alerta(tChat('estadosui.apagar_este_estado'), '', [{ text: tChat('estadosui.cancelar'), style: 'cancel' }, { text: tChat('estadosui.apagar'), style: 'destructive', onPress: async () => { await deleteStatus(post.id).catch(() => {}); cache = { ...cache, posts: cache.posts.filter((p) => p.id !== post.id) }; emit(); back(); } }])} />
            <Button kind="ghost" label={tChat('estadosui.publicar_outro')} onPress={() => go('chat', 'statusNew')} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <Field value={reply} onChangeText={setReply} placeholder={tChat('estadosui.responder_privado')} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} returnKeyType="send" onSubmitEditing={sendReply} containerStyle={{ flex: 1 }} />
            <Button kind="ghost" label={mutedNow ? tChat('estadosui.ouvir') : tChat('estadosui.silenciar')} onPress={() => { if (!prefs) return; const n = { ...prefs, muted: mutedNow ? prefs.muted.filter((x) => x !== author) : [...prefs.muted, author] }; setPrefs(n); saveStatusPrefs(myId, n); tap('select'); }} />
          </View>
        )}
        {viewers && viewers.length > 0 && <T size={12} muted>{viewers.map((v) => data.names[v.viewer_id]?.name ?? 'Contacto').join(', ')}</T>}
      </View>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Publicar
// ---------------------------------------------------------------------------

export function StatusComposer() {
  const { theme } = useTheme();
  const { back } = useNav();
  const s = useSessionValue();
  const e2e = useE2E();
  const myId = s?.user.id ?? '';
  const swatch = useSwatch();
  const [mode, setMode] = useState<'texto' | 'media'>('texto');
  const [t, setT] = useState('');
  const [fundo, setFundo] = useState(0);
  const [letra, setLetra] = useState<'normal' | 'pontos'>('normal');
  const [media, setMedia] = useState<{ uri: string; mime: string; size: number; w?: number; h?: number; dur?: number; tipo: 'foto' | 'video' } | null>(null);
  const [legenda, setLegenda] = useState('');
  const [prefs, setPrefs] = useState<{ seen: string[]; muted: string[]; audience: AudiencePrefs } | null>(null);
  const [views, setViews] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [contacts, setContacts] = useState<{ id: string; name: string }[]>([]);
  const [pick, setPick] = useState<'none' | 'proximos' | 'escolher' | 'excluir'>('none');

  useEffect(() => { richCaps().then((c) => setEnabled(c.estados)).catch(() => setEnabled(false)); }, []);
  useEffect(() => { if (myId) statusPrefs(myId).then(setPrefs); }, [myId]);
  useEffect(() => {
    (async () => {
      const list = await cachedInbox();
      setContacts(list.filter((i) => !i.is_group && i.other_id && !i.blocked).map((i) => ({ id: i.other_id!, name: i.other_name ?? 'Contacto' })));
    })().catch(() => {});
  }, []);

  if (enabled === null) return <Screen title={tChat('estadosui.novo_estado')}><Loading /></Screen>;
  if (!enabled) return <Screen title={tChat('estadosui.novo_estado')}><EmptyState title={tChat('estadosui.estados_indisponiveis')} hint={tChat('estadosui.estados_ficam_disponiveis_quando')} action={{ get label() { return tChat('estadosui.voltar'); }, onPress: back }} /></Screen>;
  if (e2e.status !== 'ready' || !e2e.identity) return <Screen title={tChat('estadosui.novo_estado')}><EmptyState title={tChat('estadosui.cifra_ainda_nao_esta')} hint={tChat('estadosui.estados_sao_cifrados_publico')} /></Screen>;

  const audience = prefs?.audience ?? { audience: 'contactos' as Audience, close: [], chosen: [], excluded: [] };
  const ids = resolveAudience(audience, contacts.map((c) => c.id), myId).slice(0, MAX_RECIPIENTS - 1);
  const setAudience = (a: Partial<AudiencePrefs>) => { if (!prefs) return; const n = { ...prefs, audience: { ...prefs.audience, ...a } }; setPrefs(n); saveStatusPrefs(myId, n); };

  const chooseMedia = async (kind: 'images' | 'videos') => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [kind], quality: 0.7, videoMaxDuration: 30, exif: false });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    setMedia({ uri: a.uri, mime: a.mimeType ?? (kind === 'videos' ? 'video/mp4' : 'image/jpeg'), size: a.fileSize ?? 0, w: a.width, h: a.height, dur: a.duration ? Math.round(a.duration / 1000) : undefined, tipo: kind === 'videos' ? 'video' : 'foto' });
    setMode('media');
  };

  const publish = async () => {
    if (!ids.length) return setError(tChat('estadosui.escolha_pelo_menos_pessoa'));
    setBusy(true); setError('');
    try {
      let body: StatusBody;
      const mediaKeys: string[] = [];
      if (mode === 'texto') {
        if (!t.trim()) { setBusy(false); return setError(tChat('estadosui.escreva_texto_estado')); }
        body = { tipo: 'texto', t: t.trim(), fundo, letra };
      } else {
        if (!media) { setBusy(false); return setError(tChat('estadosui.escolha_fotografia_ou_video')); }
        const up = await uploadAttachment({ uri: media.uri, size: media.size, conversationId: '', mime: media.mime }, setProgress).promise;
        mediaKeys.push(up.objeto);
        body = { tipo: media.tipo, anexo: { id: up.objeto, k: up.chave, tam: media.size, mime: media.mime, ...(media.w ? { w: media.w } : {}), ...(media.h ? { h: media.h } : {}), ...(media.dur ? { dur: media.dur } : {}) }, ...(legenda.trim() ? { legenda: legenda.trim() } : {}) };
      }
      const keys = await fetchKeys(ids);
      const recipients = ids.filter((u) => keys[u]).map((u) => ({ userId: u, publicKey: keys[u] }));
      if (!recipients.length) throw new Error('Nenhuma das pessoas escolhidas tem a versão com cifra.');
      const envelope = sealMessage({ text: 'Estado', conversationId: `estados:${myId}`, senderId: myId, sender: e2e.identity!.keys, recipients, content: { body, views } });
      await postStatus(envelope, recipients.map((r) => r.userId), mediaKeys);
      await loadStatuses(myId, [], true).catch(() => {});
      back();
    } catch (e) { setError(e instanceof Error && !('kind' in e) ? e.message : msgOf(e, 'Não foi possível publicar.')); }
    finally { setBusy(false); }
  };

  const listFor = pick === 'proximos' ? audience.close : pick === 'escolher' ? audience.chosen : audience.excluded;
  const toggle = (uid: string) => {
    const key = pick === 'proximos' ? 'close' : pick === 'escolher' ? 'chosen' : 'excluded';
    const cur = audience[key];
    setAudience({ [key]: cur.includes(uid) ? cur.filter((x) => x !== uid) : [...cur, uid] } as Partial<AudiencePrefs>);
  };

  return (
    <Screen title={tChat('estadosui.novo_estado')}>
      <Chips>
        <Chip label={tChat('estadosui.texto')} active={mode === 'texto'} onPress={() => setMode('texto')} />
        <Chip label={tChat('estadosui.fotografia')} active={mode === 'media' && media?.tipo === 'foto'} onPress={() => chooseMedia('images')} />
        <Chip label={tChat('estadosui.video')} active={mode === 'media' && media?.tipo === 'video'} onPress={() => chooseMedia('videos')} />
      </Chips>
      {mode === 'texto' ? (
        <>
          <View style={{ minHeight: 220, borderRadius: 24, backgroundColor: swatch(fundo), alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <T size={t.length > 120 ? 20 : 28} weight="700" style={{ color: inkOn(swatch(fundo)), textAlign: 'center', fontFamily: letra === 'pontos' ? FONTE_PONTOS : undefined }}>{t || tChat('estadosui.quer_partilhar')}</T>
          </View>
          <Field value={t} onChangeText={setT} placeholder={tChat('estadosui.texto_estado')} multiline maxLength={STATUS_TEXT_MAX} counter />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {Array.from({ length: 12 }, (_, k) => <Pressable key={k} onPress={() => setFundo(k)} accessibilityRole="radio" accessibilityState={{ selected: fundo === k }} accessibilityLabel={tChat('estadosui.fundo', { v: k + 1 })} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: swatch(k), borderWidth: fundo === k ? 3 : 0, borderColor: theme.ink }} />)}
          </ScrollView>
          <Chips><Chip label={tChat('estadosui.letra_normal')} active={letra === 'normal'} onPress={() => setLetra('normal')} /><Chip label={tChat('estadosui.letra_pontos')} active={letra === 'pontos'} onPress={() => setLetra('pontos')} /></Chips>
        </>
      ) : media && (
        <>
          {media.tipo === 'foto' ? <Image source={{ uri: media.uri }} style={{ width: '100%', aspectRatio: media.w && media.h ? media.w / media.h : 1, borderRadius: 20 }} /> : <T>{tChat('estadosui.video_s', { v: media.dur ?? '?' })}</T>}
          <Field value={legenda} onChangeText={setLegenda} placeholder={tChat('estadosui.legenda_opcional')} maxLength={300} />
        </>
      )}
      <SectionTitle>{tChat('estadosui.quem_pode_ver')}</SectionTitle>
      <Chips>{(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => <Chip key={a} label={AUDIENCE_LABEL[a]} active={audience.audience === a} onPress={() => { setAudience({ audience: a }); if (a !== 'contactos') setPick(a); }} />)}</Chips>
      <Row title={tChat('estadosui.vao_ver', { count: ids.length })} subtitle={audience.excluded.length ? tChat('estadosui.excluidas', { excludedLength: audience.excluded.length }) : tChat('estadosui.toque_excluir_pessoas')} onPress={() => setPick('excluir')} />
      <Row title={tChat('estadosui.mostrar_quem_viu', { v: views ? 'sim' : tChat('estadosui.nao') })} subtitle={tChat('estadosui.quem_ve_tambem_pode')} onPress={() => setViews(!views)} />
      <T size={12} muted>{tChat('estadosui.estado_cifrado_telefone_estas')}</T>
      {busy && mode === 'media' && <Progress value={progress} />}
      {!!error && <T size={14}>{error}</T>}
      <Button label={busy ? tChat('estadosui.publicar_2') : tChat('estadosui.publicar')} onPress={publish} disabled={busy} />
      <Sheet visible={pick !== 'none'} onClose={() => setPick('none')}>
        <View style={{ gap: 8 }}>
          <T weight="700" size={18}>{pick === 'proximos' ? tChat('estadosui.proximos') : pick === 'escolher' ? tChat('estadosui.so_estas_pessoas') : tChat('estadosui.excluir')}</T>
          <ScrollView style={{ maxHeight: 420 }}>
            {contacts.length === 0 ? <T muted>{tChat('estadosui.ainda_nao_tem_conversas')}</T> : contacts.map((c) => <Row key={c.id} title={c.name} right={<T weight="700">{listFor.includes(c.id) ? '●' : '○'}</T>} onPress={() => toggle(c.id)} />)}
          </ScrollView>
          <Button label={tChat('estadosui.feito')} onPress={() => setPick('none')} />
        </View>
      </Sheet>
    </Screen>
  );
}

