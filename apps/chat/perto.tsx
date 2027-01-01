// Conversas, Perto de mim: mensagens cifradas entre telefones próximos, sem internet e sem custo.
// Transporte: Nearby Connections (NearbyModule.kt) ou, sem serviços Google (Huawei), Bluetooth do Android
// (NearbyFallback.kt), com os mesmos acontecimentos. Protocolo e cifra: nearbyProto.ts e crypto.ts.
// As mensagens ficam só em memória: desaparecem ao sair deste ecrã.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { openInside } from '@nothing/core/openInside';
import { PontoNearby, nearbyErrorMessage, nearbyTransport, type NearbyTransport } from '@nothing/native/nearby';
import { featureSupport, useCapabilities } from '@nothing/core/capabilities';
import { Attribution, Bubble, Button, Card, Dot, EmptyState, Field, IconButton, Row, Screen, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { checkKey, formatSafetyNumber, safetyNumber, toBase64, type KeyPair, type Pins } from './crypto';
import { ensureIdentity, initRandom, loadIdentity, loadPins } from './keys';
import {
  NEARBY_TEXT_MAX, decodeFrame, encodeFrame, helloFrame, messageFrame, nearbyPermissions, readMessageFrame, reducePeers,
  type NearbyEvent, type Peer,
} from './nearbyProto';
import { smsUri } from './phone';
import { Arrow, Avatar, hora, useSessionValue } from './ui';
import { setNearbyKeys } from './presenca';
import { tChat } from './i18n';

type Line = { id: string; mine: boolean; text: string; at: number; state: 'sending' | 'sent' | 'received' | 'failed' };

async function askPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android' || !PontoNearby) return false;
  const list = nearbyPermissions(PontoNearby.sdk(), nearbyTransport() === 'bluetooth');
  const res = await PermissionsAndroid.requestMultiple(list as any);
  return list.every((p) => (res as Record<string, string>)[p] === PermissionsAndroid.RESULTS.GRANTED);
}

export function NearbyScreen() {
  const { theme } = useTheme();
  const { back } = useNav();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const native = PontoNearby;
  const available = useMemo(() => { try { return !!native && native.available(); } catch { return false; } }, [native]);
  const caps = useCapabilities();
  const [transport, setTransportState] = useState<NearbyTransport>(() => nearbyTransport(native));
  /** Telefone com serviços Google: pode passar ao modo Bluetooth para falar com telefones Huawei. */
  const canSwitch = caps.hasGms && typeof native?.setTransport === 'function';
  const [name, setName] = useState(s?.profile?.display_name ?? '');
  const [me, setMe] = useState<KeyPair | null>(null);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [peers, setPeers] = useState<Peer[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  // Voltar (no cabeçalho ou do telefone) fecha primeiro a conversa aberta e regressa à lista de pessoas perto.
  useBackIntercept(() => { if (open) { setOpen(null); return true; } return false; });
  const [lines, setLines] = useState<Record<string, Line[]>>({});
  const [text, setText] = useState('');
  const [pins, setPins] = useState<Pins>({});
  const peersRef = useRef<Peer[]>([]);
  peersRef.current = peers;
  const meRef = useRef<KeyPair | null>(null);
  meRef.current = me;
  const seen = useRef(new Map<string, Set<string>>());
  const nameRef = useRef(name);
  nameRef.current = name;

  // Chave: a da conta (para o número de segurança coincidir com o das Conversas) ou uma só deste telefone.
  useEffect(() => {
    let live = true;
    (async () => {
      const account = myId ? await loadIdentity(myId) : null;
      const id = account ?? (initRandom() ? await ensureIdentity('perto') : null);
      if (live) setMe(id?.keys ?? null);
      if (myId) setPins(await loadPins(myId));
    })().catch(() => {});
    return () => { live = false; };
  }, [myId]);

  const dispatch = useCallback((e: NearbyEvent) => setPeers((cur) => reducePeers(cur, e)), []);
  // Partilha com as conversas quem está ligado (para "Mensagem para depois: quando estiverem perto" e Conversa Perto).
  useEffect(() => { setNearbyKeys(peers.filter((p) => p.phase === 'connected' && !!p.key).map((p) => p.key as string)); }, [peers]);
  useEffect(() => () => setNearbyKeys([]), []);
  const addLine = useCallback((endpointId: string, l: Line) => setLines((cur) => ({ ...cur, [endpointId]: [...(cur[endpointId] ?? []), l].slice(-200) })), []);
  const markLine = useCallback((endpointId: string, id: string, state: Line['state']) => {
    setLines((cur) => ({ ...cur, [endpointId]: (cur[endpointId] ?? []).map((l) => (l.id === id ? { ...l, state } : l)) }));
  }, []);

  const sendFrame = useCallback(async (endpointId: string, b64: string) => {
    if (!native) throw new Error('sem módulo');
    await native.send(endpointId, b64);
  }, [native]);

  // Acontecimentos do módulo nativo.
  useEffect(() => {
    if (!native || !available) return;
    const subs = [
      native.addListener('onFound', (e) => dispatch({ type: 'found', endpointId: e.endpointId, name: e.name }),),
      native.addListener('onLost', (e) => dispatch({ type: 'lost', endpointId: e.endpointId })),
      native.addListener('onConnectionRequest', (e) => dispatch({ type: 'request', endpointId: e.endpointId, name: e.name, digits: e.digits, incoming: e.incoming })),
      native.addListener('onConnectionResult', (e) => {
        if (!e.ok) { dispatch({ type: 'rejected', endpointId: e.endpointId }); return; }
        dispatch({ type: 'connected', endpointId: e.endpointId });
        const k = meRef.current;
        if (k) sendFrame(e.endpointId, encodeFrame(helloFrame(k, nameRef.current, myId || null))).catch(() => {});
      }),
      native.addListener('onDisconnected', (e) => dispatch({ type: 'disconnected', endpointId: e.endpointId })),
      native.addListener('onMessage', (e) => {
        const f = decodeFrame(e.data);
        const k = meRef.current;
        if (!f || !k) return;
        if (f.t === 'ola') { dispatch({ type: 'hello', endpointId: e.endpointId, key: f.k, name: f.n, userId: f.u }); return; }
        if (f.t === 'adeus') { dispatch({ type: 'disconnected', endpointId: e.endpointId }); return; }
        if (f.t === 'rec') { markLine(e.endpointId, f.i, 'sent'); return; }
        const peer = peersRef.current.find((p) => p.endpointId === e.endpointId);
        if (!peer?.key) return;
        let set = seen.current.get(e.endpointId);
        if (!set) { set = new Set(); seen.current.set(e.endpointId, set); }
        const msg = readMessageFrame(f, peer.key, k, set);
        if (!msg) return;
        addLine(e.endpointId, { id: msg.id, mine: false, text: msg.text, at: Date.now(), state: 'received' });
        sendFrame(e.endpointId, encodeFrame({ v: 1, t: 'rec', i: msg.id })).catch(() => {});
      }),
    ];
    return () => subs.forEach((x) => x.remove());
  }, [native, available, dispatch, sendFrame, addLine, markLine, myId]);

  // Ao sair do ecrã: avisa quem está ligado e pára tudo.
  useEffect(() => () => {
    if (!native) return;
    const bye = encodeFrame({ v: 1, t: 'adeus' });
    for (const p of peersRef.current) if (p.phase === 'connected') native.send(p.endpointId, bye).catch(() => {});
    setTimeout(() => { try { native.stopAll(); } catch {} }, 300);
  }, [native]);

  const start = async () => {
    if (!native) return;
    if (!me) return setError(tChat('perto.este_telefone_nao_consegue'));
    setBusy(true); setError('');
    try {
      if (!(await askPermissions())) {
        setError(tChat('perto.sem_autorizacao_bluetooth_dispositivos'));
        return;
      }
      await native.startAdvertising(name.trim() || 'Pessoa NOTHING');
      await native.startDiscovery();
      setRunning(true);
    } catch (e) {
      setError(nearbyErrorMessage(e));
    } finally { setBusy(false); }
  };
  const stop = () => {
    try { native?.stopAll(); } catch {}
    setRunning(false);
    setPeers([]);
    setOpen(null);
  };

  const connect = async (p: Peer) => {
    if (!native) return;
    setError('');
    try { await native.requestConnection(name.trim() || 'Pessoa NOTHING', p.endpointId); }
    catch (e) { setError(nearbyErrorMessage(e)); }
  };
  const answer = async (p: Peer, ok: boolean) => {
    if (!native) return;
    try { if (ok) await native.acceptConnection(p.endpointId); else { await native.rejectConnection(p.endpointId); dispatch({ type: 'rejected', endpointId: p.endpointId }); } }
    catch (e) { setError(nearbyErrorMessage(e)); }
  };

  const current = peers.find((p) => p.endpointId === open) ?? null;
  const submit = async () => {
    const body = text.trim();
    if (!body || !current?.key || !me) return;
    let frame;
    try { frame = messageFrame(body, current.key, me); } catch { return; }
    setText('');
    addLine(current.endpointId, { id: frame.i, mine: true, text: body, at: Date.now(), state: 'sending' });
    try { await sendFrame(current.endpointId, encodeFrame(frame)); }
    catch (e) { markLine(current.endpointId, frame.i, 'failed'); setError(nearbyErrorMessage(e)); }
  };

  if (Platform.OS !== 'android' || !native) {
    return (
      <Screen title={tChat('perto.perto_mim')}>
        <EmptyState title={tChat('perto.so_telefone_android')} hint={tChat('perto.perto_mim_precisa_fdaie')} />
      </Screen>
    );
  }
  if (!available) {
    return (
      <Screen title={tChat('perto.perto_mim')}>
        <EmptyState title={tChat('perto.indisponivel_neste_telefone')} hint={featureSupport(caps, 'nearby').reason ?? tChat('perto.este_telefone_nao_tem')} />
      </Screen>
    );
  }
  const switchTransport = () => {
    if (!native?.setTransport) return;
    stop();
    try { setTransportState(native.setTransport(transport === 'bluetooth' ? 'auto' : 'bluetooth')); } catch {}
  };

  // Conversa aberta com uma pessoa ligada.
  if (current && current.phase === 'connected') {
    const myKey = me ? toBase64(me.publicKey) : '';
    const number = current.key && myKey ? formatSafetyNumber(safetyNumber({ userId: myId, publicKey: myKey }, { userId: current.userId ?? '', publicKey: current.key })) : [];
    const known = current.userId && current.key ? checkKey(pins[current.userId], current.key) : null;
    const list = lines[current.endpointId] ?? [];
    return (
      <Screen title={current.name} subtitle={tChat('perto.perto_mim_cifrada_ponta')} scroll={false}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 8 }} keyboardShouldPersistTaps="handled">
          {!current.key && <T size={13} muted>{tChat('perto.trocar_chaves_outro_telefone')}</T>}
          {known === 'verified' || known === 'same' ? <T size={13} muted>{tChat('perto.mesma_chave_conhece_desta')}</T> : null}
          {known === 'changed' || known === 'old' ? <T size={13} style={{ color: theme.accent }}>{tChat('perto.atencao_esta_chave_diferente')}</T> : null}
          {number.length > 0 && (
            <Card>
              <T size={13} muted>{tChat('perto.numero_seguranca_comparem_nos')}</T>
              {number.map((l, i) => <T key={i} size={16} weight="600" selectable style={{ letterSpacing: 2, textAlign: 'center', marginTop: i ? 2 : 6 }}>{l}</T>)}
            </Card>
          )}
          {list.length === 0 && <T size={13} muted style={{ alignSelf: 'center', marginTop: 12 }}>{tChat('perto.mensagens_daqui_nao_ficam')}</T>}
          {list.map((l) => (
            <Bubble key={l.id} mine={l.mine} text={l.text} meta={`${hora(new Date(l.at).toISOString())}${l.mine ? (l.state === 'sending' ? ', a enviar' : l.state === 'failed' ? ', não enviada' : ', entregue') : ''}`} />
          ))}
        </ScrollView>
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          {!!error && <T size={13} accessibilityLiveRegion="polite">{error}</T>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Field value={text} onChangeText={setText} placeholder={tChat('perto.mensagem_cifrada')} multiline maxHeight={140} maxLength={NEARBY_TEXT_MAX} accessibilityLabel={tChat('perto.mensagem')}
              style={{ flex: 1, minHeight: 48, borderRadius: 24, paddingTop: 12, paddingBottom: 12 }} />
            <IconButton label={tChat('perto.enviar_mensagem')} onPress={submit} active={!!text.trim() && !!current.key} size={48}>
              <Arrow color={text.trim() && current.key ? theme.accentInk : theme.muted} />
            </IconButton>
          </View>
        </View>
      </Screen>
    );
  }

  const incoming = peers.filter((p) => p.phase === 'incoming' || p.phase === 'asking');
  const connected = peers.filter((p) => p.phase === 'connected');
  const found = peers.filter((p) => p.phase === 'found');
  return (
    <Screen title={tChat('perto.perto_mim')}>
      <Card>
        <Dot size={22}>{tChat('perto.sem_internet_sem_custo')}</Dot>
        <T size={14} style={{ marginTop: 8, lineHeight: 21 }}>{tChat('perto.mensagens_vao_directamente_telefone')}</T>
        <T size={13} muted style={{ marginTop: 8, lineHeight: 20 }}>{tChat('perto.longe_sem_internet_so')}</T>
      </Card>
      {!running ? (
        <>
          <Field label={tChat('perto.nome_outros_veem')} placeholder={tChat('perto.pessoa_nothing')} value={name} onChangeText={setName} maxLength={40} helper={tChat('perto.qualquer_telefone_proximo_fdaie')} />
          {transport === 'bluetooth' && <T size={13} muted style={{ lineHeight: 20 }}>{tChat('perto.modo_bluetooth_encontra_so')}</T>}
          {canSwitch && <Button kind="ghost" label={transport === 'bluetooth' ? tChat('perto.voltar_ao_modo_normal') : tChat('perto.falar_telefones_huawei_modo')} onPress={switchTransport} />}
          <T size={13} muted style={{ lineHeight: 20 }}>{tChat('perto.ao_comecar_android_pede')}</T>
          {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label={busy ? tChat('perto.comecar') : tChat('perto.comecar_procurar')} onPress={start} disabled={busy} />
            <Button kind="ghost" label={tChat('perto.voltar')} onPress={back} />
          </View>
        </>
      ) : (
        <>
          {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
          {incoming.map((p) => (
            <Card key={p.endpointId}>
              <T weight="700">{p.phase === 'incoming' ? tChat('perto.quer_ligar', { pName: p.name }) : tChat('perto.ligar', { pName: p.name })}</T>
              <T size={13} muted style={{ marginTop: 4 }}>{tChat('perto.confirme_outro_telefone_mostra')}</T>
              <T size={28} weight="700" style={{ letterSpacing: 6, textAlign: 'center', marginVertical: 8, color: theme.accent }}>{p.digits ?? ''}</T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label={tChat('perto.sao_iguais_aceitar')} onPress={() => answer(p, true)} />
                <Button kind="ghost" label={tChat('perto.recusar')} onPress={() => answer(p, false)} />
              </View>
            </Card>
          ))}
          {connected.length > 0 && (
            <>
              <SectionTitle>{tChat('perto.ligados')}</SectionTitle>
              <Card>
                {connected.map((p) => (
                  <Row key={p.endpointId} left={<Avatar name={p.name} colour={2} size={40} />} title={p.name} subtitle={`${(lines[p.endpointId] ?? []).length} mensagens`} onPress={() => setOpen(p.endpointId)} />
                ))}
              </Card>
            </>
          )}
          <SectionTitle>{tChat('perto.perto')}</SectionTitle>
          {found.length === 0 ? (
            <T size={14} muted>{tChat('perto.procura_telefones_perto_mim')}</T>
          ) : (
            <Card>
              {found.map((p) => <Row key={p.endpointId} left={<Avatar name={p.name} colour={3} size={40} />} title={p.name} right={<Button kind="ghost" label={tChat('perto.ligar_2')} onPress={() => connect(p)} />} />)}
            </Card>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}><Button kind="ghost" label={tChat('perto.parar')} onPress={stop} /></View>
        </>
      )}
      <Card>
        <Row title={tChat('perto.enviar_sms')} subtitle={tChat('perto.abre_mensagens_telefone_sms')} onPress={() => {
          alerta(tChat('perto.enviar_sms_2'), tChat('perto.sms_passa_pelo_operador'), [
            { text: tChat('perto.cancelar'), style: 'cancel' },
            { text: tChat('perto.abrir_mensagens'), onPress: () => openInside(smsUri('')) },
          ]);
        }} />
      </Card>
      <Attribution>{transport === 'bluetooth' ? tChat('perto.usa_bluetooth_proprio_android') : tChat('perto.usa_nearby_connections_servicos')}</Attribution>
    </Screen>
  );
}
