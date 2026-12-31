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
    if (!me) return setError('Este telefone não consegue criar a chave de cifra. Actualize o NOTHING.');
    setBusy(true); setError('');
    try {
      if (!(await askPermissions())) {
        setError('Sem autorização para o Bluetooth e os dispositivos próximos. Pode autorizar nas definições do Android, em Apps, NOTHING, Autorizações.');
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
      <Screen title="Perto de mim">
        <EmptyState title="Só no telefone Android" hint="O Perto de mim precisa do NOTHING instalado num telefone Android com os serviços Google Play. Se já o tem, actualize a app." />
      </Screen>
    );
  }
  if (!available) {
    return (
      <Screen title="Perto de mim">
        <EmptyState title="Indisponível neste telefone" hint={featureSupport(caps, 'nearby').reason ?? 'Este telefone não tem Bluetooth nem serviços Google, por isso o Perto de mim não funciona.'} />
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
      <Screen title={current.name} subtitle="Perto de mim, cifrada ponta a ponta" scroll={false}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 8 }} keyboardShouldPersistTaps="handled">
          {!current.key && <T size={13} muted>A trocar chaves com o outro telefone.</T>}
          {known === 'verified' || known === 'same' ? <T size={13} muted>É a mesma chave que conhece desta pessoa nas Conversas.</T> : null}
          {known === 'changed' || known === 'old' ? <T size={13} style={{ color: theme.accent }}>Atenção: esta chave é diferente da que conhece desta pessoa nas Conversas. Confirme o número de segurança.</T> : null}
          {number.length > 0 && (
            <Card>
              <T size={13} muted>Número de segurança. Comparem nos dois telefones antes de escrever algo importante.</T>
              {number.map((l, i) => <T key={i} size={16} weight="600" selectable style={{ letterSpacing: 2, textAlign: 'center', marginTop: i ? 2 : 6 }}>{l}</T>)}
            </Card>
          )}
          {list.length === 0 && <T size={13} muted style={{ alignSelf: 'center', marginTop: 12 }}>As mensagens daqui não ficam guardadas: desaparecem quando sair deste ecrã.</T>}
          {list.map((l) => (
            <Bubble key={l.id} mine={l.mine} text={l.text} meta={`${hora(new Date(l.at).toISOString())}${l.mine ? (l.state === 'sending' ? ', a enviar' : l.state === 'failed' ? ', não enviada' : ', entregue') : ''}`} />
          ))}
        </ScrollView>
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          {!!error && <T size={13} accessibilityLiveRegion="polite">{error}</T>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Field value={text} onChangeText={setText} placeholder="Mensagem cifrada" multiline maxHeight={140} maxLength={NEARBY_TEXT_MAX} accessibilityLabel="Mensagem"
              style={{ flex: 1, minHeight: 48, borderRadius: 24, paddingTop: 12, paddingBottom: 12 }} />
            <IconButton label="Enviar mensagem" onPress={submit} active={!!text.trim() && !!current.key} size={48}>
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
    <Screen title="Perto de mim">
      <Card>
        <Dot size={22}>Sem internet e sem custo</Dot>
        <T size={14} style={{ marginTop: 8, lineHeight: 21 }}>As mensagens vão directamente de telefone para telefone, por Bluetooth e Wi-Fi, até algumas dezenas de metros, e são cifradas ponta a ponta. Os dois telefones precisam do NOTHING e de estar com este ecrã aberto.</T>
        <T size={13} muted style={{ marginTop: 8, lineHeight: 20 }}>Para longe e sem internet, só há a SMS, que passa pelo operador e é cobrada conforme o tarifário.</T>
      </Card>
      {!running ? (
        <>
          <Field label="Nome que os outros vêem" placeholder="Pessoa NOTHING" value={name} onChangeText={setName} maxLength={40} helper="Qualquer telefone próximo com o NOTHING vê este nome enquanto procura." />
          {transport === 'bluetooth' && <T size={13} muted style={{ lineHeight: 20 }}>Modo Bluetooth: encontra só telefones com o Perto de mim também em modo Bluetooth (por exemplo, Huawei sem serviços Google). O Android pede para tornar o telefone visível durante 5 minutos. Mostra o nome Bluetooth do telefone até a ligação ser aceite.</T>}
          {canSwitch && <Button kind="ghost" label={transport === 'bluetooth' ? 'Voltar ao modo normal' : 'Falar com telefones Huawei (modo Bluetooth)'} onPress={switchTransport} />}
          <T size={13} muted style={{ lineHeight: 20 }}>Ao começar, o Android pede autorização para usar o Bluetooth e encontrar dispositivos próximos (em versões antigas, a localização). O NOTHING não guarda a sua localização.</T>
          {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label={busy ? 'A começar' : 'Começar a procurar'} onPress={start} disabled={busy} />
            <Button kind="ghost" label="Voltar" onPress={back} />
          </View>
        </>
      ) : (
        <>
          {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
          {incoming.map((p) => (
            <Card key={p.endpointId}>
              <T weight="700">{p.phase === 'incoming' ? `${p.name} quer ligar-se` : `A ligar a ${p.name}`}</T>
              <T size={13} muted style={{ marginTop: 4 }}>Confirme que o outro telefone mostra os mesmos algarismos:</T>
              <T size={28} weight="700" style={{ letterSpacing: 6, textAlign: 'center', marginVertical: 8, color: theme.accent }}>{p.digits ?? ''}</T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="São iguais, aceitar" onPress={() => answer(p, true)} />
                <Button kind="ghost" label="Recusar" onPress={() => answer(p, false)} />
              </View>
            </Card>
          ))}
          {connected.length > 0 && (
            <>
              <SectionTitle>Ligados</SectionTitle>
              <Card>
                {connected.map((p) => (
                  <Row key={p.endpointId} left={<Avatar name={p.name} colour={2} size={40} />} title={p.name} subtitle={`${(lines[p.endpointId] ?? []).length} mensagens`} onPress={() => setOpen(p.endpointId)} />
                ))}
              </Card>
            </>
          )}
          <SectionTitle>Por perto</SectionTitle>
          {found.length === 0 ? (
            <T size={14} muted>À procura de telefones com o Perto de mim aberto.</T>
          ) : (
            <Card>
              {found.map((p) => <Row key={p.endpointId} left={<Avatar name={p.name} colour={3} size={40} />} title={p.name} right={<Button kind="ghost" label="Ligar" onPress={() => connect(p)} />} />)}
            </Card>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}><Button kind="ghost" label="Parar" onPress={stop} /></View>
        </>
      )}
      <Card>
        <Row title="Enviar uma SMS" subtitle="Abre as mensagens do telefone. A SMS não é cifrada e é cobrada pelo operador." onPress={() => {
          alerta('Enviar uma SMS?', 'A SMS passa pelo operador, não é cifrada e é cobrada conforme o seu tarifário.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Abrir as mensagens', onPress: () => openInside(smsUri('')) },
          ]);
        }} />
      </Card>
      <Attribution>{transport === 'bluetooth' ? 'Usa o Bluetooth do próprio Android, sem serviços Google.' : 'Usa o Nearby Connections dos serviços Google Play.'}</Attribution>
    </Screen>
  );
}
