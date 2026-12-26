import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { load, save } from '../../core/storage';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Attribution, Button, Card, Dot, ErrorState, Field, Loading, Row, Screen, T } from '../../ui/kit';
import { getBackend, type ChatBackend, type Message, type Room } from './backend';

let backend: ChatBackend | null = null;

function ChatHome() {
  const { go } = useNav();
  const [state, setState] = useState<'loading' | 'unconfigured' | 'name' | 'ready' | 'error'>('loading');
  const [name, setName] = useState('');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      backend = await getBackend();
      if (!backend) return setState('unconfigured');
      const saved = await load<string>('chat:name', '');
      if (saved) { setName(saved); await enter(saved); } else setState('name');
    })();
  }, []);

  const enter = async (n: string) => {
    try {
      setState('loading');
      await backend!.signIn(n);
      await save('chat:name', n);
      setRooms(await backend!.rooms());
      setState('ready');
    } catch (e: any) {
      setError(e.message);
      setState('error');
    }
  };

  return (
    <Screen title="Chat">
      {state === 'loading' && <Loading label="A ligar" />}
      {state === 'unconfigured' && (
        <Card>
          <Dot size={20}>Chat por configurar</Dot>
          <T muted size={14} style={{ marginTop: 6 }}>O chat entre utilizadores usa Supabase (contas, salas e mensagens em tempo real). Aplique as migrações em supabase/migrations e defina EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY.</T>
        </Card>
      )}
      {state === 'name' && (
        <Card>
          <Dot size={20}>Como quer aparecer?</Dot>
          <T muted size={14} style={{ marginTop: 6 }}>O nome fica visível para quem estiver nas mesmas salas.</T>
          <Field placeholder="O seu nome" value={name} onChangeText={setName} maxLength={40} style={{ marginTop: 12 }} />
          <Button label="Entrar" disabled={!name.trim()} onPress={() => enter(name.trim())} style={{ marginTop: 10 }} />
        </Card>
      )}
      {state === 'error' && <ErrorState message={error} onRetry={() => enter(name || 'Visitante')} />}
      {state === 'ready' && (
        <>
          {backend?.kind === 'preview' && <T size={13} muted>Pré-visualização: conversa em tempo real com quem tem esta página aberta. Não fica histórico.</T>}
          {rooms.map((r) => <Row key={r.id} title={r.name} subtitle="Sala pública" onPress={() => go('chat', 'room', { room: r })} />)}
        </>
      )}
      <Attribution>Seja respeitoso. Mensagens limitadas a 2000 caracteres e a um ritmo máximo por utilizador.</Attribution>
    </Screen>
  );
}

function RoomScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const room: Room = params.room;
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const scroll = useRef<any>(null);

  useEffect(() => {
    if (!backend) return;
    backend.history(room.id).then(setMsgs).catch((e) => setErr(e.message));
    return backend.subscribe(room.id, (m) => setMsgs((s) => (s.some((x) => x.id === m.id) ? s : [...s, m])));
  }, [room.id]);

  const send = async () => {
    const body = text.trim();
    if (!body || !backend) return;
    setText('');
    try { await backend.send(room.id, body); } catch (e: any) { setErr(e.message); setText(body); }
  };

  return (
    <Screen title={room.name} scroll={false}>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 20, gap: 8 }}>
        {msgs.length === 0 && <T muted>Ainda não há mensagens nesta sala.</T>}
        {msgs.map((m) => (
          <View key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: m.mine ? theme.invert : theme.card, borderRadius: 18, padding: 12, borderWidth: m.mine ? 0 : 1, borderColor: theme.line }}>
            {!m.mine && <T size={12} style={{ color: theme.accent }} weight="600">{m.author}</T>}
            <T style={{ color: m.mine ? theme.onInvert : theme.ink }}>{m.body}</T>
          </View>
        ))}
        {!!err && <T style={{ color: theme.accent }}>{err}</T>}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderColor: theme.line }}>
        <Field value={text} onChangeText={setText} placeholder="Escrever mensagem" onSubmitEditing={send} returnKeyType="send" style={{ flex: 1 }} maxLength={2000} />
        <Button label="Enviar" onPress={send} disabled={!text.trim()} />
      </View>
    </Screen>
  );
}

registerModule({
  id: 'chat',
  title: 'Chat',
  glyph: 'C',
  tagline: 'Conversas em salas públicas',
  order: 9,
  screens: { index: ChatHome, room: RoomScreen },
  sources: [{ name: 'Supabase (o seu projecto)', url: 'https://supabase.com/docs', licence: 'Auth anónima, Postgres com RLS e Realtime' }],
});
