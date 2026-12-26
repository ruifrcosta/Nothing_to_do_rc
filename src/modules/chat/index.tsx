import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { load, save } from '../../core/storage';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Attribution, Bubble, Button, Card, Dot, EmptyState, ErrorState, Field, Loading, Row, Screen, T } from '../../ui/kit';
import { getBackend, type ChatBackend, type Message, type Room } from './backend';

let backend: ChatBackend | null = null;
let signedAs: string | null = null;

/** Liga ao chat com o nome dado. Serve tanto à lista de salas como a uma sala aberta directamente. */
async function connect(name: string): Promise<ChatBackend | null> {
  if (!backend) backend = await getBackend();
  if (!backend) return null;
  if (signedAs !== name) {
    await backend.signIn(name);
    signedAs = name;
  }
  return backend;
}

const hora = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
};

function ChatHome() {
  const { go } = useNav();
  const [state, setState] = useState<'loading' | 'unconfigured' | 'name' | 'ready' | 'error'>('loading');
  const [name, setName] = useState('');
  const [saved, setSaved] = useState('');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const enter = useCallback(async (n: string) => {
    try {
      setState('loading');
      const b = await connect(n);
      if (!b) return setState('unconfigured');
      await save('chat:name', n);
      setSaved(n);
      setRooms(await b.rooms());
      setState('ready');
    } catch (e: any) {
      setError(e?.message || 'Não foi possível ligar ao chat. Verifique a internet e tente de novo.');
      setState('error');
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        backend = backend ?? await getBackend();
      } catch {
        backend = null;
      }
      if (!backend) return setState('unconfigured');
      const n = await load<string>('chat:name', '');
      if (n) { setName(n); await enter(n); } else setState('name');
    })();
  }, [enter]);

  const refresh = async () => {
    if (!backend || state !== 'ready') return;
    setRefreshing(true);
    try { setRooms(await backend.rooms()); } catch (e: any) { setError(e?.message || 'Não foi possível actualizar as salas.'); setState('error'); }
    setRefreshing(false);
  };

  return (
    <Screen title="Chat" onRefresh={state === 'ready' ? refresh : undefined} refreshing={refreshing}>
      {state === 'loading' && <Loading label="A ligar" />}
      {state === 'unconfigured' && (
        <Card>
          <Dot size={20}>Chat por configurar</Dot>
          <T muted size={14} style={{ marginTop: 6 }}>O chat entre utilizadores usa Supabase (contas, salas e mensagens em tempo real). Aplique as migrações em supabase/migrations e defina EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY.</T>
        </Card>
      )}
      {state === 'name' && (
        <Card>
          <Dot size={20}>{saved ? 'Mudar o nome' : 'Como quer aparecer?'}</Dot>
          <T muted size={14} style={{ marginTop: 6 }}>O nome fica visível para quem estiver nas mesmas salas.</T>
          <Field placeholder="O seu nome" value={name} onChangeText={setName} maxLength={40} style={{ marginTop: 12 }} accessibilityLabel="O seu nome" onSubmitEditing={() => name.trim() && enter(name.trim())} returnKeyType="done" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <Button label={saved ? 'Guardar nome' : 'Entrar'} disabled={!name.trim()} onPress={() => enter(name.trim())} />
            {!!saved && <Button kind="ghost" label="Cancelar" onPress={() => { setName(saved); setState('ready'); }} />}
          </View>
        </Card>
      )}
      {state === 'error' && <ErrorState message={error} onRetry={() => enter(name.trim() || saved || 'Visitante')} />}
      {state === 'ready' && (
        <>
          {backend?.kind === 'preview' && <T size={13} muted>Pré-visualização: conversa em tempo real com quem tem esta página aberta. Não fica histórico.</T>}
          <Row title={saved} subtitle="O seu nome no chat. Toque para mudar." onPress={() => { setName(saved); setState('name'); }} />
          {rooms.length === 0
            ? <EmptyState title="Ainda não há salas" hint="As salas são criadas no projecto Supabase. Puxe para actualizar depois de as criar." />
            : rooms.map((r) => <Row key={r.id} title={r.name} subtitle="Sala pública" onPress={() => go('chat', 'room', { room: r })} />)}
        </>
      )}
      <Attribution>Seja respeitoso. Mensagens limitadas a 2000 caracteres e a um ritmo máximo por utilizador.</Attribution>
    </Screen>
  );
}

type Local = Message & { pending?: boolean; failed?: boolean };
let localSeq = 0;

function RoomScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { replace } = useNav();
  const room = params.room as Room | undefined;
  const [phase, setPhase] = useState<'loading' | 'ready' | 'noname' | 'unconfigured' | 'error'>('loading');
  const [loadErr, setLoadErr] = useState('');
  const [msgs, setMsgs] = useState<Local[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);
  const scroll = useRef<any>(null);

  // Quando a sala abre directamente (por exemplo, a partir da pesquisa), liga primeiro ao chat.
  useEffect(() => {
    if (!room) return;
    let alive = true;
    let off: (() => void) | undefined;
    (async () => {
      setPhase('loading');
      try {
        const n = await load<string>('chat:name', '');
        if (!n) { if (alive) setPhase('noname'); return; }
        const b = await connect(n);
        if (!b) { if (alive) setPhase('unconfigured'); return; }
        const hist = await b.history(room.id);
        if (!alive) return;
        setMsgs((cur) => [...hist, ...cur.filter((m) => m.pending || m.failed)]);
        off = b.subscribe(room.id, (m) => setMsgs((s) => (s.some((x) => x.id === m.id) ? s : [...s, m])));
        setPhase('ready');
      } catch (e: any) {
        if (!alive) return;
        setLoadErr(e?.message || 'Não foi possível abrir a sala. Verifique a internet e tente de novo.');
        setPhase('error');
      }
    })();
    return () => { alive = false; off?.(); };
  }, [room?.id, attempt]);

  const deliver = async (localId: string, body: string) => {
    if (!backend || !room) return;
    try {
      const real = await backend.send(room.id, body);
      setMsgs((s) => {
        if (!real) return s.map((m) => (m.id === localId ? { ...m, pending: false } : m));
        const rest = s.filter((m) => m.id !== localId);
        return rest.some((m) => m.id === real.id) ? rest : [...rest, { ...real, mine: true }];
      });
    } catch (e: any) {
      setErr(e?.message || 'A mensagem não foi enviada.');
      setMsgs((s) => s.map((m) => (m.id === localId ? { ...m, pending: false, failed: true } : m)));
    }
  };

  const send = () => {
    const body = text.trim();
    if (!body || !backend || !room) return;
    setErr('');
    setText('');
    const id = `local-${++localSeq}`;
    setMsgs((s) => [...s, { id, roomId: room.id, author: signedAs ?? '', body, at: new Date().toISOString(), mine: true, pending: true }]);
    deliver(id, body);
  };

  const retry = (m: Local) => {
    setErr('');
    setMsgs((s) => s.map((x) => (x.id === m.id ? { ...x, failed: false, pending: true, at: new Date().toISOString() } : x)));
    deliver(m.id, m.body);
  };

  if (!room) return <Screen title="Chat"><EmptyState title="Sala indisponível" hint="Volte à lista de salas e escolha outra vez." action={{ label: 'Ver salas', onPress: () => replace('chat', 'index') }} /></Screen>;
  if (phase === 'loading') return <Screen title={room.name}><Loading label="A abrir a sala" /></Screen>;
  if (phase === 'noname') return <Screen title={room.name}><EmptyState title="Escolha um nome primeiro" hint="O nome fica visível para quem estiver na sala." action={{ label: 'Escolher nome', onPress: () => replace('chat', 'index') }} /></Screen>;
  if (phase === 'unconfigured') return <Screen title={room.name}><EmptyState title="Chat por configurar" hint="O chat precisa de um projecto Supabase configurado." /></Screen>;
  if (phase === 'error') return <Screen title={room.name}><ErrorState message={loadErr} onRetry={() => setAttempt((a) => a + 1)} /></Screen>;

  return (
    <Screen title={room.name} scroll={false}>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 20, gap: 8 }} keyboardShouldPersistTaps="handled">
        {msgs.length === 0 && <EmptyState title="Ainda não há mensagens nesta sala" hint="Escreva a primeira em baixo." />}
        {msgs.map((m) => (
          <View key={m.id} style={{ gap: 2 }}>
            {!m.mine && <T size={12} style={{ color: theme.accent, marginLeft: 6 }} weight="600">{m.author}</T>}
            <Bubble mine={m.mine} text={m.body} meta={m.pending ? 'A enviar' : m.failed ? 'Não enviada' : hora(m.at)} />
            {m.failed && (
              <View style={{ alignSelf: 'flex-end' }}>
                <Button kind="ghost" label="Tentar de novo" onPress={() => retry(m)} />
              </View>
            )}
          </View>
        ))}
        {!!err && <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{err}</T>}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderColor: theme.line }}>
        <Field value={text} onChangeText={setText} placeholder="Escrever mensagem" onSubmitEditing={send} returnKeyType="send" style={{ flex: 1 }} maxLength={2000} accessibilityLabel="Mensagem" />
        <Button label="Enviar" onPress={send} disabled={!text.trim()} />
      </View>
    </Screen>
  );
}

registerModule({
  id: 'chat',
  title: 'Conversas',
  glyph: 'C',
  tagline: 'Conversas em salas públicas',
  order: 9,
  screens: { index: ChatHome, room: RoomScreen },
  sources: [{ name: 'Supabase (o seu projecto)', url: 'https://supabase.com/docs', licence: 'Auth anónima, Postgres com RLS e Realtime' }],
});
