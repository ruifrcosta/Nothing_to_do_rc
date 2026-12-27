import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Bubble, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, IconButton, Loading, Row, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { ChatError, OFFLINE_TEXT, sendEmailCode, signIn, signInWithCode, signOut, signUp } from '@nothing/services/neon';
import {
  BODY_MAX, POLL_CONVERSATION_MS, POLL_INBOX_MS, blockUser, blockedList, cachedHistory, cachedInbox, cachedMe, clearLocal,
  conversation, createGroup, deleteMessage, findUser, hiddenConversations, hideConversation, history, inbox, leaveConversation,
  loadSession, markRead, members as loadMembers, older, outbox, requestDeletion, saveOutbox, saveProfile, send, startDirect,
  unblockUser, watch,
  type Blocked, type Conversation, type Found, type InboxItem, type Member, type Message, type Outgoing, type Profile, type Session,
} from './backend';

// ---------------------------------------------------------------------------
// Estado partilhado entre ecrãs: sessão e se a app está à frente.
// ---------------------------------------------------------------------------

let session: Session | null = null;
const listeners = new Set<() => void>();
function setSession(s: Session | null) { session = s; listeners.forEach((l) => l()); }
function useSessionValue() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return session;
}

let appActive = AppState.currentState !== 'background';
AppState.addEventListener('change', (s) => { appActive = s === 'active'; });
const isActive = () => appActive;

const msgOf = (e: unknown, fallback: string) => (e instanceof ChatError ? e.message : fallback);
const isOffline = (e: unknown) => e instanceof ChatError && e.kind === 'offline';
const isAuth = (e: unknown) => e instanceof ChatError && e.kind === 'auth';

function daysAgo(d: Date) {
  const now = new Date();
  return Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
}
function hora(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}
function quando(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const days = daysAgo(d);
  if (days <= 0) return hora(iso);
  if (days === 1) return 'Ontem';
  if (days < 7) return d.toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '');
  return d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' });
}
function dia(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const days = daysAgo(d);
  if (days <= 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  return d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

// ---------------------------------------------------------------------------
// Peças visuais
// ---------------------------------------------------------------------------

const TONES = [0.12, 0.2, 0.28, 0.36, 0.44, 0.52];

function Avatar({ name, colour = 0, size = 44, group = false }: { name: string; colour?: number | null; size?: number; group?: boolean }) {
  const { theme } = useTheme();
  const c = Math.max(0, Math.min(7, colour ?? 0));
  const initials = (name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  const bg = c === 0 ? theme.accent : c === 1 ? theme.invert : theme.ink;
  const fg = c === 0 ? '#FFFFFF' : c === 1 ? theme.onInvert : theme.ink;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: bg, opacity: c >= 2 ? TONES[c - 2] : 1 }]} />
      {!!initials && <T size={Math.round(size * 0.36)} weight="700" style={{ color: fg }}>{initials}</T>}
      {group && <View style={{ position: 'absolute', right: 2, bottom: 2, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: theme.bg, borderWidth: 2, borderColor: theme.ink }} />}
    </View>
  );
}

function ColourPicker({ value, onChange }: { value: number; onChange: (c: number) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel="Cor das iniciais">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
        <Pressable key={c} onPress={() => { tap('select'); onChange(c); }} accessibilityRole="radio" accessibilityState={{ selected: value === c }} accessibilityLabel={`Cor ${c + 1}`} hitSlop={4}
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: value === c ? 2 : 0, borderColor: theme.accent }}>
          <Avatar name="" colour={c} size={34} />
        </Pressable>
      ))}
    </View>
  );
}

function Plus({ color }: { color: string }) {
  return (
    <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 16, height: 1.5, backgroundColor: color }} />
      <View style={{ position: 'absolute', width: 1.5, height: 16, backgroundColor: color }} />
    </View>
  );
}
function Dots({ color }: { color: string }) {
  return <View style={{ flexDirection: 'row', gap: 3 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />)}</View>;
}
function Arrow({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 1.5, height: 14, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 2, width: 9, height: 9, borderLeftWidth: 1.5, borderTopWidth: 1.5, borderColor: color, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

function OfflineNote({ show }: { show: boolean }) {
  const { theme } = useTheme();
  if (!show) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLiveRegion="polite">
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
      <T size={13} muted style={{ flex: 1 }}>Sem ligação. Está a ver o que ficou guardado neste telefone.</T>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Entrar, criar conta, código por email
// ---------------------------------------------------------------------------

type Mode = 'entrar' | 'criar' | 'codigo';

function AuthForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('entrar');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const switchMode = (m: Mode) => { setMode(m); setError(''); setInfo(''); setCodeSent(false); setCode(''); };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(''); setInfo('');
    try { await fn(); } catch (e) { setError(msgOf(e, 'Não foi possível concluir. Tente de novo.')); } finally { setBusy(false); }
  };

  const emailErr = email && !validEmail(email) ? 'Escreva um email completo, por exemplo nome@exemplo.com.' : null;
  const submit = () => {
    if (!validEmail(email)) return setError('Escreva um email válido.');
    if (mode === 'entrar') {
      if (!password) return setError('Escreva a palavra-passe.');
      return run(async () => { await signIn(email, password); onDone(); });
    }
    if (mode === 'criar') {
      if (!name.trim()) return setError('Escreva o nome que quer mostrar.');
      if (password.length < 8) return setError('A palavra-passe precisa de pelo menos 8 caracteres.');
      return run(async () => { await signUp(name.trim(), email, password); onDone(); });
    }
    if (!codeSent) return run(async () => { await sendEmailCode(email); setCodeSent(true); setInfo(`Enviámos um código para ${email.trim().toLowerCase()}. Pode demorar um minuto. Veja também a pasta de spam.`); });
    if (code.trim().length < 4) return setError('Escreva o código que recebeu por email.');
    return run(async () => { await signInWithCode(email, code); onDone(); });
  };

  const label = mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : codeSent ? 'Entrar com o código' : 'Enviar código';
  return (
    <>
      <Card>
        <Dot size={28}>Conversas</Dot>
        <T muted size={14} style={{ marginTop: 6 }}>Mensagens entre pessoas que usam o NOTHING. Precisa de uma conta só para isto.</T>
      </Card>
      <Chips>
        <Chip label="Entrar" active={mode === 'entrar'} onPress={() => switchMode('entrar')} />
        <Chip label="Criar conta" active={mode === 'criar'} onPress={() => switchMode('criar')} />
        <Chip label="Código por email" active={mode === 'codigo'} onPress={() => switchMode('codigo')} />
      </Chips>
      <View style={{ gap: 12 }}>
        {mode === 'criar' && <Field label="Nome" placeholder="Como quer aparecer" value={name} onChangeText={setName} maxLength={40} autoComplete="name" textContentType="name" returnKeyType="next" />}
        <Field label="Email" placeholder="nome@exemplo.com" value={email} onChangeText={(v) => { setEmail(v); setCodeSent(false); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" error={emailErr} returnKeyType={mode === 'codigo' ? 'send' : 'next'} onSubmitEditing={mode === 'codigo' ? submit : undefined} />
        {mode !== 'codigo' && (
          <Field label="Palavra-passe" placeholder={mode === 'criar' ? 'Pelo menos 8 caracteres' : 'A sua palavra-passe'} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false}
            autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} textContentType={mode === 'criar' ? 'newPassword' : 'password'} returnKeyType="go" onSubmitEditing={submit} maxLength={128} />
        )}
        {mode === 'codigo' && codeSent && (
          <Field label="Código" placeholder="Código de 6 algarismos" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" textContentType="oneTimeCode" returnKeyType="go" onSubmitEditing={submit} />
        )}
        {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
        {!!info && <T size={14} muted accessibilityLiveRegion="polite">{info}</T>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={busy ? 'Aguarde' : label} onPress={submit} disabled={busy} />
          {mode === 'codigo' && codeSent && <Button kind="ghost" label="Enviar outro código" disabled={busy} onPress={() => { setCode(''); run(async () => { await sendEmailCode(email); setCodeSent(true); setInfo('Enviámos um código novo.'); }); }} />}
        </View>
      </View>
      <Attribution>O seu email não aparece a outras pessoas. Só o encontra quem o escrever por inteiro ou souber o seu código curto.</Attribution>
    </>
  );
}

function ProfileForm({ initialName, initialColour, onSaved, onCancel }: { initialName: string; initialColour: number; onSaved: (p: Profile) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initialName);
  const [colour, setColour] = useState(initialColour);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!name.trim()) return setError('Escreva um nome.');
    setBusy(true); setError('');
    try { onSaved(await saveProfile(name, colour)); } catch (e) { setError(msgOf(e, 'Não foi possível guardar o perfil. Tente de novo.')); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={name} colour={colour} size={64} />
        <View style={{ flex: 1 }}>
          <T weight="700" numberOfLines={1}>{name.trim() || 'O seu nome'}</T>
          <T size={13} muted>É assim que aparece nas conversas.</T>
        </View>
      </View>
      <Field label="Nome" value={name} onChangeText={setName} maxLength={40} placeholder="Como quer aparecer" returnKeyType="done" onSubmitEditing={submit} counter />
      <T size={13} weight="600" muted>Cor das iniciais</T>
      <ColourPicker value={colour} onChange={setColour} />
      {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label={busy ? 'A guardar' : 'Guardar'} onPress={submit} disabled={busy} />
        {onCancel && <Button kind="ghost" label="Cancelar" onPress={onCancel} />}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Caixa de entrada
// ---------------------------------------------------------------------------

function titleOf(i: InboxItem) {
  return i.is_group ? (i.title || 'Grupo') : (i.other_name || 'Conta eliminada');
}
function preview(i: InboxItem, myId: string) {
  if (i.last_body === null && !i.last_deleted) return i.is_group ? `${i.member_count} pessoas` : 'Sem mensagens ainda';
  const who = i.last_sender_id === myId ? 'Você: ' : '';
  if (i.last_deleted) return `${who}Mensagem apagada`;
  return `${who}${(i.last_body ?? '').replace(/\s+/g, ' ')}`;
}

function ChatHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useSessionValue();
  const [phase, setPhase] = useState<'loading' | 'signedOut' | 'profile' | 'ready' | 'error'>(session ? (session.profile ? 'ready' : 'profile') : 'loading');
  const [error, setError] = useState('');
  const [items, setItems] = useState<InboxItem[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState<InboxItem | null>(null);

  const boot = useCallback(async () => {
    setPhase('loading');
    setHidden(await hiddenConversations());
    try {
      const sess = await loadSession();
      setSession(sess);
      setOffline(false);
      if (!sess) return setPhase('signedOut');
      setPhase(sess.profile ? 'ready' : 'profile');
    } catch (e) {
      if (isOffline(e)) {
        // Sem rede: mostra a caixa guardada se já houve sessão neste telefone.
        const me = await cachedMe();
        if (me) {
          setItems(await cachedInbox());
          setOffline(true);
          setPhase('ready');
          return;
        }
      }
      if (isAuth(e)) return setPhase('signedOut');
      setError(msgOf(e, 'Não foi possível abrir as Conversas. Tente de novo.'));
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    if (!session) boot();
    else hiddenConversations().then(setHidden);
  }, [boot]);

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      setItems(await inbox());
      setOffline(false);
      if (!session) await boot();
    } catch (e) {
      if (isOffline(e)) setOffline(true);
      else if (isAuth(e)) { setSession(null); setPhase('signedOut'); }
      else if (manual) Alert.alert('Conversas', msgOf(e, 'Não foi possível actualizar.'));
    } finally {
      if (manual) setRefreshing(false);
    }
  }, [boot]);

  useEffect(() => {
    if (phase !== 'ready') return;
    let alive = true;
    (async () => { const c = await cachedInbox(); if (alive && c.length) setItems((cur) => (cur.length ? cur : c)); })();
    refresh();
    const stop = watch(POLL_INBOX_MS, () => refresh(), isActive);
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') refresh(); });
    return () => { alive = false; stop(); sub.remove(); };
  }, [phase, refresh]);

  const myId = s?.user.id ?? '';
  const visible = useMemo(() => items.filter((i) => !i.blocked && !hidden.includes(i.conversation_id)), [items, hidden]);
  const unread = visible.reduce((n, i) => n + (i.unread > 0 ? 1 : 0), 0);

  const leave = (i: InboxItem) => {
    Alert.alert(i.is_group ? 'Sair do grupo?' : 'Sair da conversa?', i.is_group ? 'Deixa de receber mensagens deste grupo.' : 'A conversa desaparece da sua lista. A outra pessoa continua a ver o histórico.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => {
        try { await leaveConversation(i.conversation_id); setItems((cur) => cur.filter((x) => x.conversation_id !== i.conversation_id)); }
        catch (e) { Alert.alert('Conversas', msgOf(e, 'Não foi possível sair da conversa. Tente de novo.')); }
      } },
    ]);
  };
  const block = (i: InboxItem) => {
    const otherId = i.other_id;
    if (!otherId) return;
    const who = i.other_name || 'esta pessoa';
    Alert.alert(`Bloquear ${who}?`, 'Deixa de receber mensagens desta pessoa e a conversa sai da sua lista. Pode desbloquear na sua conta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Bloquear', style: 'destructive', onPress: async () => {
        try { await blockUser(otherId, who); setHidden(await hideConversation(i.conversation_id)); }
        catch (e) { Alert.alert('Conversas', msgOf(e, 'Não foi possível bloquear. Tente de novo.')); }
      } },
    ]);
  };

  if (phase === 'loading') return <Screen title="Conversas"><Loading label="A ligar" /></Screen>;
  if (phase === 'error') return <Screen title="Conversas"><ErrorState message={error} onRetry={boot} /></Screen>;
  if (phase === 'signedOut') return <Screen title="Conversas"><AuthForm onDone={boot} /></Screen>;
  if (phase === 'profile' && s) {
    return (
      <Screen title="Conversas">
        <Card>
          <Dot size={24}>Como quer aparecer?</Dot>
          <T muted size={14} style={{ marginTop: 6 }}>O nome e as iniciais ficam visíveis para quem conversar consigo.</T>
        </Card>
        <ProfileForm initialName={s.user.name} initialColour={0} onSaved={(p) => { setSession({ user: s.user, profile: p }); setPhase('ready'); }} />
      </Screen>
    );
  }

  const me = s?.profile;
  return (
    <Screen
      title="Conversas"
      subtitle={unread ? `${unread} ${unread === 1 ? 'conversa por ler' : 'conversas por ler'}` : undefined}
      onRefresh={() => refresh(true)}
      refreshing={refreshing}
      right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconButton label="Nova conversa" onPress={() => go('chat', 'new')}><Plus color={theme.ink} /></IconButton>
          <Pressable onPress={() => { tap('light'); go('chat', 'account'); }} accessibilityRole="button" accessibilityLabel="A sua conta" hitSlop={6}>
            <Avatar name={me?.display_name ?? ''} colour={me?.colour ?? 0} size={44} />
          </Pressable>
        </View>
      }
    >
      <OfflineNote show={offline} />
      {visible.length === 0 ? (
        <EmptyState title="Ainda não tem conversas" hint="Comece uma conversa com o email ou o código curto de outra pessoa." action={{ label: 'Nova conversa', onPress: () => go('chat', 'new') }} />
      ) : (
        <Card>
          {visible.map((i) => (
            <Row
              key={i.conversation_id}
              left={<Avatar name={titleOf(i)} colour={i.is_group ? 1 : i.other_colour} group={i.is_group} />}
              title={titleOf(i)}
              subtitle={preview(i, myId)}
              onPress={() => go('chat', 'conversation', { id: i.conversation_id, title: titleOf(i) })}
              onLongPress={() => setMenu(i)}
              right={
                <View style={{ alignItems: 'flex-end', gap: 6, minWidth: 44 }}>
                  <T size={12} muted={!i.unread} style={i.unread ? { color: theme.accent } : undefined}>{quando(i.last_at)}</T>
                  {i.unread > 0 && (
                    <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`${i.unread} por ler`}>
                      <T size={12} weight="700" style={{ color: '#FFFFFF' }}>{i.unread > 99 ? '99+' : String(i.unread)}</T>
                    </View>
                  )}
                </View>
              }
            />
          ))}
        </Card>
      )}
      {visible.length > 0 && <T size={12} muted>Toque sem soltar numa conversa para ver mais opções.</T>}
      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        {menu && (
          <View style={{ gap: 4 }}>
            <T weight="700" size={18}>{titleOf(menu)}</T>
            <Row title="Esconder neste telefone" subtitle="Pode voltar a mostrá-la na sua conta." onPress={async () => { const m = menu; setMenu(null); setHidden(await hideConversation(m.conversation_id)); }} />
            {!menu.is_group && !!menu.other_id && <Row title={`Bloquear ${menu.other_name ?? 'pessoa'}`} onPress={() => { const m = menu; setMenu(null); block(m); }} />}
            <Row title={menu.is_group ? 'Sair do grupo' : 'Sair da conversa'} onPress={() => { const m = menu; setMenu(null); leave(m); }} />
          </View>
        )}
      </Sheet>
      <Attribution>Seja respeitoso. Mensagens até 4000 caracteres. As novidades chegam de 30 em 30 segundos nesta lista e de 4 em 4 segundos numa conversa aberta.</Attribution>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Conversa
// ---------------------------------------------------------------------------

type Shown = Message & { local?: Outgoing };

function ConversationScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { replace, back } = useNav();
  const id = typeof params.id === 'string' ? params.id : '';
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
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
  const [menu, setMenu] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const scroll = useRef<any>(null);
  const atBottom = useRef(true);
  const lastMarked = useRef('');
  const outRef = useRef<Outgoing[]>([]);
  outRef.current = out;
  const offlineRef = useRef(false);
  offlineRef.current = offline;

  const setOutbox = useCallback((fn: (cur: Outgoing[]) => Outgoing[]) => {
    setOut((cur) => { const next = fn(cur); saveOutbox(id, next); return next; });
  }, [id]);

  const merge = useCallback((fresh: Message[]) => {
    setMsgs((cur) => {
      const map = new Map(cur.map((m) => [m.id, m]));
      for (const m of fresh) map.set(m.id, m);
      return [...map.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
    });
    // Mensagens que já chegaram ao servidor saem da fila local.
    const done = new Set(fresh.filter((m) => m.client_id).map((m) => m.client_id));
    if (done.size && outRef.current.some((o) => done.has(o.client_id))) setOutbox((cur) => cur.filter((o) => !done.has(o.client_id)));
  }, [setOutbox]);

  const deliver = useCallback(async (o: Outgoing) => {
    setOutbox((cur) => cur.map((x) => (x.client_id === o.client_id ? { ...x, state: 'sending', error: undefined, offline: false } : x)));
    try {
      const m = await send(id, o.body, o.client_id);
      if (m) merge([m]);
      else setOutbox((cur) => cur.filter((x) => x.client_id !== o.client_id));
      setOffline(false);
    } catch (e) {
      setOutbox((cur) => cur.map((x) => (x.client_id === o.client_id ? { ...x, state: 'failed', error: msgOf(e, 'A mensagem não foi enviada.'), offline: isOffline(e) } : x)));
      if (isOffline(e)) setOffline(true);
    }
  }, [id, merge, setOutbox]);

  const tick = useCallback(async () => {
    if (!id) return;
    try {
      const [fresh, m] = await Promise.all([history(id, 60), loadMembers(id)]);
      merge(fresh);
      setMems(m);
      if (offlineRef.current) setOffline(false);
      // Ao voltar a rede, reenvia o que falhou por falta de ligação.
      for (const o of outRef.current) if (o.state === 'failed' && o.offline) deliver(o);
      const lastOther = [...fresh].reverse().find((x) => x.sender_id !== myId);
      if (lastOther && lastOther.created_at > lastMarked.current) {
        lastMarked.current = lastOther.created_at;
        markRead(id).catch(() => {});
      }
    } catch (e) {
      if (isOffline(e)) setOffline(true);
      else if (isAuth(e)) setPhase('signedOut');
    }
  }, [id, merge, deliver, myId]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    (async () => {
      setPhase('loading');
      const [cached, pending] = await Promise.all([cachedHistory(id), outbox(id)]);
      if (!alive) return;
      setOut(pending.map((o) => (o.state === 'sending' ? { ...o, state: 'failed', offline: true, error: OFFLINE_TEXT } : o)));
      if (cached.length) setMsgs(cached);
      try {
        if (!session) {
          const sess = await loadSession();
          setSession(sess);
          if (!sess) { if (alive) setPhase('signedOut'); return; }
        }
        const [{ conv: c, members: m }, h] = await Promise.all([conversation(id), history(id, 60)]);
        if (!alive) return;
        if (!c) { setError('Esta conversa já não existe ou saiu dela.'); setPhase('error'); return; }
        setConv(c);
        setMems(m);
        setMsgs(h);
        setHasOlder(h.length >= 60);
        setPhase('ready');
        markRead(id).catch(() => {});
        if (h.length) lastMarked.current = h[h.length - 1].created_at;
      } catch (e) {
        if (!alive) return;
        if (isOffline(e) && cached.length) { setOffline(true); setPhase('ready'); return; }
        if (isAuth(e)) { setPhase('signedOut'); return; }
        setError(msgOf(e, 'Não foi possível abrir a conversa. Verifique a internet e tente de novo.'));
        setPhase('error');
      }
    })();
    return () => { alive = false; };
  }, [id, attempt]);

  useEffect(() => {
    if (phase !== 'ready') return;
    const stop = watch(POLL_CONVERSATION_MS, tick, isActive, id);
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') tick(); });
    return () => { stop(); sub.remove(); };
  }, [phase, tick]);

  const others = mems.filter((m) => m.user_id !== myId);
  const nameOf = (uid: string) => mems.find((m) => m.user_id === uid)?.profiles?.display_name ?? 'Antigo membro';
  const colourOf = (uid: string) => mems.find((m) => m.user_id === uid)?.profiles?.colour ?? 2;
  const title = conv?.is_group ? (conv.title || 'Grupo') : others[0]?.profiles?.display_name ?? (typeof params.title === 'string' ? params.title : 'Conversa');

  const receipt = (m: Message) => {
    if (!others.length) return 'Enviada';
    const read = others.filter((o) => o.last_read_at >= m.created_at).length;
    if (!conv?.is_group) return read ? 'Lida' : 'Enviada';
    if (read === others.length) return 'Lida por todos';
    return read ? `Lida por ${read}` : 'Enviada';
  };

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    if (body.length > BODY_MAX) { setNotice(`A mensagem tem ${body.length} caracteres. O limite é ${BODY_MAX}.`); return; }
    setNotice('');
    setText('');
    atBottom.current = true;
    const o: Outgoing = { client_id: newClientId(), conversation_id: id, body, at: new Date().toISOString(), state: 'sending' };
    setOutbox((cur) => [...cur, o]);
    deliver(o);
  };

  const removeLocal = (o: Outgoing) => setOutbox((cur) => cur.filter((x) => x.client_id !== o.client_id));

  const askDelete = (m: Message) => {
    Alert.alert('Apagar mensagem?', 'A mensagem é apagada para todas as pessoas da conversa.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: async () => {
        try {
          await deleteMessage(m.id);
          setMsgs((cur) => cur.map((x) => (x.id === m.id ? { ...x, body: '', deleted_at: new Date().toISOString() } : x)));
        } catch (e) { Alert.alert('Conversas', msgOf(e, 'Não foi possível apagar. Tente de novo.')); }
      } },
    ]);
  };

  const loadOlder = async () => {
    if (!msgs.length) return;
    setLoadingOlder(true);
    try {
      const rows = await older(id, msgs[0].created_at, 60);
      atBottom.current = false;
      merge(rows);
      setHasOlder(rows.length >= 60);
    } catch (e) {
      setNotice(msgOf(e, 'Não foi possível carregar mensagens anteriores.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const leave = () => {
    setMenu(false);
    Alert.alert(conv?.is_group ? 'Sair do grupo?' : 'Sair da conversa?', 'Deixa de receber mensagens daqui.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => {
        try { await leaveConversation(id); back(); }
        catch (e) { Alert.alert('Conversas', msgOf(e, 'Não foi possível sair. Tente de novo.')); }
      } },
    ]);
  };
  const block = () => {
    setMenu(false);
    const other = others[0];
    if (!other) return;
    const who = other.profiles?.display_name ?? 'esta pessoa';
    Alert.alert(`Bloquear ${who}?`, 'Deixa de receber mensagens desta pessoa e a conversa sai da sua lista. Pode desbloquear na sua conta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Bloquear', style: 'destructive', onPress: async () => {
        try { await blockUser(other.user_id, who); await hideConversation(id); back(); }
        catch (e) { Alert.alert('Conversas', msgOf(e, 'Não foi possível bloquear. Tente de novo.')); }
      } },
    ]);
  };

  const fallbackTitle = typeof params.title === 'string' ? params.title : 'Conversa';
  if (!id) return <Screen title="Conversa"><EmptyState title="Conversa indisponível" hint="Volte à lista e escolha outra vez." action={{ label: 'Ver conversas', onPress: () => replace('chat', 'index') }} /></Screen>;
  if (phase === 'loading' && !msgs.length) return <Screen title={fallbackTitle}><Loading label="A abrir a conversa" /></Screen>;
  if (phase === 'signedOut') return <Screen title={fallbackTitle}><EmptyState title="Entre na sua conta" hint="A sessão terminou neste telefone." action={{ label: 'Entrar', onPress: () => replace('chat', 'index') }} /></Screen>;
  if (phase === 'error') return <Screen title={fallbackTitle}><ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)}><Button kind="ghost" label="Voltar" onPress={back} /></ErrorState></Screen>;

  // Lista com separadores de dia e, no fim, as mensagens ainda por enviar.
  const shown: Shown[] = [
    ...msgs,
    ...out.filter((o) => !msgs.some((m) => m.client_id === o.client_id)).map((o) => ({ id: `local-${o.client_id}`, conversation_id: id, sender_id: myId, body: o.body, client_id: o.client_id, created_at: o.at, edited_at: null, deleted_at: null, local: o })),
  ];
  let lastDay = '';
  let lastSender = '';

  return (
    <Screen title={title} subtitle={conv?.is_group ? `${mems.length} pessoas` : undefined} scroll={false}
      right={<IconButton label="Opções da conversa" onPress={() => setMenu(true)}><Dots color={theme.ink} /></IconButton>}>
      <ScrollView
        ref={scroll}
        onScroll={(e) => { const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent; atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80; }}
        scrollEventThrottle={64}
        onContentSizeChange={() => { if (atBottom.current) scroll.current?.scrollToEnd({ animated: false }); }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 4 }}
        keyboardShouldPersistTaps="handled"
      >
        <OfflineNote show={offline} />
        {hasOlder && <View style={{ alignItems: 'center', marginBottom: 8 }}><Button kind="ghost" label={loadingOlder ? 'A carregar' : 'Mostrar mensagens anteriores'} onPress={loadOlder} disabled={loadingOlder} /></View>}
        {shown.length === 0 && <EmptyState title="Ainda não há mensagens" hint="Escreva a primeira em baixo." />}
        {shown.map((m) => {
          const mine = m.sender_id === myId;
          const d = dia(m.created_at);
          const showDay = d !== lastDay;
          const showName = !!conv?.is_group && !mine && (showDay || lastSender !== m.sender_id);
          lastDay = d;
          lastSender = m.sender_id;
          const local = m.local;
          const meta = local
            ? (local.state === 'sending' ? 'A enviar' : 'Não enviada')
            : `${hora(m.created_at)}${m.edited_at ? ', editada' : ''}${mine && !m.deleted_at ? `, ${receipt(m)}` : ''}`;
          return (
            <View key={m.id} style={{ gap: 2, marginTop: showName ? 8 : 2 }}>
              {showDay && <T size={12} muted style={{ alignSelf: 'center', marginVertical: 10 }}>{d}</T>}
              {showName && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 4 }}>
                  <Avatar name={nameOf(m.sender_id)} colour={colourOf(m.sender_id)} size={18} />
                  <T size={12} weight="600" muted>{nameOf(m.sender_id)}</T>
                </View>
              )}
              {m.deleted_at ? (
                <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, paddingVertical: 8, paddingHorizontal: 14 }}>
                  <T size={14} muted style={{ fontStyle: 'italic' }}>Mensagem apagada</T>
                </View>
              ) : (
                <Pressable
                  onLongPress={mine && !local ? () => { tap('warn'); askDelete(m); } : undefined}
                  disabled={!mine || !!local}
                  accessibilityHint={mine && !local ? 'Toque sem soltar para apagar' : undefined}
                  style={{ opacity: local?.state === 'sending' ? 0.6 : 1 }}
                >
                  <Bubble mine={mine} text={m.body} meta={meta} />
                </Pressable>
              )}
              {local?.state === 'failed' && (
                <View style={{ alignSelf: 'flex-end', alignItems: 'flex-end', gap: 4 }}>
                  {!!local.error && <T size={12} muted style={{ maxWidth: 280, textAlign: 'right' }}>{local.error}</T>}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button kind="ghost" label="Apagar" onPress={() => removeLocal(local)} />
                    <Button kind="ghost" label="Tentar de novo" onPress={() => deliver(local)} />
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        {!!notice && <T size={13} accessibilityLiveRegion="polite">{notice}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <Field
            value={text}
            onChangeText={setText}
            placeholder="Escrever mensagem"
            multiline
            maxHeight={140}
            maxLength={BODY_MAX}
            counter={text.length > BODY_MAX - 500}
            accessibilityLabel="Mensagem"
            style={{ flex: 1, minHeight: 48, borderRadius: 24, paddingTop: 13, paddingBottom: 13 }}
          />
          <IconButton label="Enviar mensagem" onPress={submit} active={!!text.trim()} size={48}>
            <Arrow color={text.trim() ? '#FFFFFF' : theme.muted} />
          </IconButton>
        </View>
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <View style={{ gap: 4 }}>
          <T weight="700" size={18}>{title}</T>
          {conv?.is_group && (
            <>
              <SectionTitle>Pessoas</SectionTitle>
              {mems.map((m) => (
                <Row key={m.user_id} left={<Avatar name={m.profiles?.display_name ?? ''} colour={m.profiles?.colour ?? 2} size={36} />} title={m.user_id === myId ? `${m.profiles?.display_name ?? 'Você'} (você)` : m.profiles?.display_name ?? 'Antigo membro'} subtitle={m.role === 'owner' ? 'Criou o grupo' : undefined} />
              ))}
            </>
          )}
          {!conv?.is_group && !!others[0] && <Row title={`Bloquear ${others[0].profiles?.display_name ?? 'pessoa'}`} subtitle="Deixa de receber mensagens desta pessoa." onPress={block} />}
          <Row title={conv?.is_group ? 'Sair do grupo' : 'Sair da conversa'} onPress={leave} />
        </View>
      </Sheet>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Nova conversa e grupo
// ---------------------------------------------------------------------------

function usePersonSearch() {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const search = async () => {
    const v = q.trim();
    if (!v) return setError('Escreva um email ou um código.');
    setBusy(true); setError(''); setFound(null);
    try { setFound(await findUser(v)); setSearched(true); }
    catch (e) { setError(msgOf(e, 'Não foi possível procurar. Tente de novo.')); }
    finally { setBusy(false); }
  };
  const reset = () => { setQ(''); setFound(null); setSearched(false); setError(''); };
  const change = (v: string) => { setQ(v); setSearched(false); setFound(null); };
  return { q, setQ: change, busy, found, error, searched, search, reset };
}

function NewConversation() {
  const { go, replace } = useNav();
  const s = useSessionValue();
  const p = usePersonSearch();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const open = async (f: Found) => {
    setOpening(true); setError('');
    try { const conv = await startDirect(f.id); replace('chat', 'conversation', { id: conv, title: f.display_name }); }
    catch (e) { setError(msgOf(e, 'Não foi possível abrir a conversa. Tente de novo.')); }
    finally { setOpening(false); }
  };
  const me = s?.profile;
  if (!me) return <Screen title="Nova conversa"><EmptyState title="Entre na sua conta" hint="Precisa de entrar nas Conversas primeiro." action={{ label: 'Entrar', onPress: () => replace('chat', 'index') }} /></Screen>;
  const found = p.found;
  return (
    <Screen title="Nova conversa">
      <Field label="Email ou código" placeholder="nome@exemplo.com ou ABC123" value={p.q} onChangeText={p.setQ} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" returnKeyType="search" onSubmitEditing={p.search} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label={p.busy ? 'A procurar' : 'Procurar'} onPress={p.search} disabled={p.busy} />
      </View>
      {!!p.error && <T size={14}>{p.error}</T>}
      {found && (
        <Card>
          <Row left={<Avatar name={found.display_name} colour={found.colour} />} title={found.display_name} subtitle={`Código ${found.code}`} />
          <View style={{ marginTop: 12 }}><Button label={opening ? 'A abrir' : 'Escrever mensagem'} onPress={() => open(found)} disabled={opening} /></View>
          {!!error && <T size={14} style={{ marginTop: 8 }}>{error}</T>}
        </Card>
      )}
      {p.searched && !found && !p.busy && <EmptyState title="Não encontrámos ninguém" hint="Confirme o email completo, ou peça à pessoa o código curto que aparece na conta dela, nas Conversas." />}
      <SectionTitle>Mais</SectionTitle>
      <Card>
        <Row title="Criar grupo" subtitle="Conversa com várias pessoas" onPress={() => go('chat', 'group')} />
        <Row title={`O seu código: ${me.code}`} subtitle="Partilhe para que o encontrem" onPress={() => { Share.share({ message: `Fale comigo nas Conversas do NOTHING. O meu código é ${me.code}.` }).catch(() => {}); }} />
      </Card>
    </Screen>
  );
}

function NewGroup() {
  const { replace } = useNav();
  const s = useSessionValue();
  const p = usePersonSearch();
  const [title, setTitle] = useState('');
  const [people, setPeople] = useState<Found[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const add = (f: Found) => { setPeople((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f])); p.reset(); };
  const create = async () => {
    if (!title.trim()) return setError('Dê um nome ao grupo.');
    if (!people.length) return setError('Junte pelo menos uma pessoa.');
    setBusy(true); setError('');
    try { const id = await createGroup(title, people.map((x) => x.id)); replace('chat', 'conversation', { id, title: title.trim() }); }
    catch (e) { setError(msgOf(e, 'Não foi possível criar o grupo. Tente de novo.')); }
    finally { setBusy(false); }
  };
  if (!s?.profile) return <Screen title="Novo grupo"><EmptyState title="Entre na sua conta" hint="Precisa de entrar nas Conversas primeiro." action={{ label: 'Entrar', onPress: () => replace('chat', 'index') }} /></Screen>;
  const found = p.found;
  return (
    <Screen title="Novo grupo">
      <Field label="Nome do grupo" placeholder="Por exemplo: Treino de sábado" value={title} onChangeText={setTitle} maxLength={60} counter />
      <SectionTitle>Juntar pessoas</SectionTitle>
      <Field label="Email ou código" placeholder="nome@exemplo.com ou ABC123" value={p.q} onChangeText={p.setQ} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" returnKeyType="search" onSubmitEditing={p.search} />
      <View style={{ flexDirection: 'row', gap: 8 }}><Button kind="ghost" label={p.busy ? 'A procurar' : 'Procurar'} onPress={p.search} disabled={p.busy} /></View>
      {!!p.error && <T size={14}>{p.error}</T>}
      {found && <Card><Row left={<Avatar name={found.display_name} colour={found.colour} />} title={found.display_name} subtitle={`Código ${found.code}`} right={<Button kind="ghost" label="Juntar" onPress={() => add(found)} />} /></Card>}
      {p.searched && !found && !p.busy && <T size={14} muted>Não encontrámos ninguém com esse email ou código.</T>}
      {people.length > 0 && (
        <>
          <SectionTitle>{`No grupo (${people.length + 1})`}</SectionTitle>
          <Card>
            {people.map((f) => <Row key={f.id} left={<Avatar name={f.display_name} colour={f.colour} size={36} />} title={f.display_name} right={<Button kind="ghost" label="Retirar" onPress={() => setPeople((cur) => cur.filter((x) => x.id !== f.id))} />} />)}
          </Card>
        </>
      )}
      {!!error && <T size={14}>{error}</T>}
      <Button label={busy ? 'A criar' : 'Criar grupo'} onPress={create} disabled={busy} />
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Conta
// ---------------------------------------------------------------------------

function Account() {
  const { theme } = useTheme();
  const { go, replace, back } = useNav();
  const s = useSessionValue();
  const [editing, setEditing] = useState(false);
  const [blocked, setBlocked] = useState<Blocked[] | null>(null);
  const [blockedErr, setBlockedErr] = useState('');
  const [hiddenCount, setHiddenCount] = useState(0);

  const loadBlocked = useCallback(async () => {
    setBlockedErr('');
    try { setBlocked(await blockedList()); } catch (e) { setBlockedErr(msgOf(e, 'Não foi possível carregar as pessoas bloqueadas.')); }
  }, []);
  useEffect(() => { loadBlocked(); hiddenConversations().then((h) => setHiddenCount(h.length)); }, [loadBlocked]);

  const out = () => {
    Alert.alert('Sair da conta?', 'As conversas guardadas neste telefone são apagadas. Continuam disponíveis quando voltar a entrar.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => { await signOut(); await clearLocal(); setSession(null); back(); } },
    ]);
  };

  const me = s?.profile;
  if (!s || !me) return <Screen title="A sua conta"><EmptyState title="Não entrou" hint="Entre nas Conversas para ver a sua conta." action={{ label: 'Entrar', onPress: () => replace('chat', 'index') }} /></Screen>;
  return (
    <Screen title="A sua conta">
      <Card>
        {editing ? (
          <ProfileForm initialName={me.display_name} initialColour={me.colour} onSaved={(p) => { setSession({ user: s.user, profile: p }); setEditing(false); }} onCancel={() => setEditing(false)} />
        ) : (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <Avatar name={me.display_name} colour={me.colour} size={72} />
              <View style={{ flex: 1 }}>
                <Dot size={28} numberOfLines={2}>{me.display_name}</Dot>
                <T size={14} muted numberOfLines={1}>{s.user.email}</T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T size={14} muted>O seu código</T>
              <T size={18} weight="700" style={{ letterSpacing: 2, color: theme.accent }} selectable>{me.code}</T>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button kind="ghost" label="Editar perfil" onPress={() => setEditing(true)} />
              <Button kind="ghost" label="Partilhar código" onPress={() => { Share.share({ message: `Fale comigo nas Conversas do NOTHING. O meu código é ${me.code}.` }).catch(() => {}); }} />
            </View>
          </View>
        )}
      </Card>

      <SectionTitle>Pessoas bloqueadas</SectionTitle>
      {blockedErr ? <ErrorState message={blockedErr} onRetry={loadBlocked} /> : blocked === null ? <Loading /> : blocked.length === 0 ? (
        <T size={14} muted>Não bloqueou ninguém.</T>
      ) : (
        <Card>
          {blocked.map((b) => (
            <Row key={b.blocked_id} title={b.name ?? 'Pessoa bloqueada'} subtitle={`Desde ${new Date(b.created_at).toLocaleDateString('pt-PT')}`}
              right={<Button kind="ghost" label="Desbloquear" onPress={async () => {
                try { await unblockUser(b.blocked_id); setBlocked((cur) => (cur ?? []).filter((x) => x.blocked_id !== b.blocked_id)); }
                catch (e) { Alert.alert('Conversas', msgOf(e, 'Não foi possível desbloquear. Tente de novo.')); }
              }} />} />
          ))}
        </Card>
      )}

      <SectionTitle>Neste telefone</SectionTitle>
      <Card>
        <Row title="Mostrar conversas escondidas" subtitle={hiddenCount ? `${hiddenCount} escondidas` : 'Nenhuma escondida'} onPress={hiddenCount ? async () => {
          const h = await hiddenConversations();
          for (const hid of h) await hideConversation(hid, false);
          setHiddenCount(0);
        } : undefined} />
        <Row title="Sair da conta" onPress={out} />
      </Card>

      <SectionTitle>Conta</SectionTitle>
      <Card>
        <Row title="Pedir eliminação da conta" subtitle={me.deletion_requested_at ? `Pedido feito a ${new Date(me.deletion_requested_at).toLocaleDateString('pt-PT')}` : 'Apaga o perfil e as mensagens'} onPress={() => go('chat', 'delete')} />
      </Card>
      <Attribution>Conta gerida pelo Neon Auth. A sessão fica guardada neste telefone até sair.</Attribution>
    </Screen>
  );
}

function DeleteAccount() {
  const { replace, back } = useNav();
  const s = useSessionValue();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = () => {
    Alert.alert('Pedir eliminação da conta?', 'Depois de a conta ser apagada, não é possível recuperá-la.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Pedir eliminação', style: 'destructive', onPress: async () => {
        setBusy(true); setError('');
        try { await requestDeletion(); await signOut(); await clearLocal(); setSession(null); back(); back(); }
        catch (e) { setError(msgOf(e, 'Não foi possível registar o pedido. Tente de novo.')); setBusy(false); }
      } },
    ]);
  };
  const me = s?.profile;
  if (!me) return <Screen title="Eliminar conta"><EmptyState title="Não entrou" hint="Entre nas Conversas primeiro." action={{ label: 'Entrar', onPress: () => replace('chat', 'index') }} /></Screen>;
  return (
    <Screen title="Eliminar conta">
      <Card>
        <Dot size={24}>Pedir eliminação</Dot>
        <T size={15} style={{ marginTop: 8, lineHeight: 24 }}>O pedido fica registado no servidor e a conta é apagada por quem gere o serviço, com o perfil e as mensagens que enviou.</T>
        <T size={15} style={{ marginTop: 8, lineHeight: 24 }}>A partir do pedido, o seu perfil deixa de aparecer quando alguém procura o seu email ou código. Depois sai da conta neste telefone.</T>
      </Card>
      {!!error && <T size={14}>{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={busy ? 'A enviar' : 'Pedir eliminação'} onPress={confirm} disabled={busy || !!me.deletion_requested_at} />
        <Button kind="ghost" label="Voltar" onPress={back} />
      </View>
      {!!me.deletion_requested_at && <T size={14} muted>Já pediu a eliminação a {new Date(me.deletion_requested_at).toLocaleDateString('pt-PT')}.</T>}
    </Screen>
  );
}

registerModule({
  id: 'chat',
  title: 'Conversas',
  glyph: 'C',
  tagline: 'Mensagens entre pessoas',
  order: 9,
  screens: { index: ChatHome, conversation: ConversationScreen, room: ConversationScreen, new: NewConversation, group: NewGroup, account: Account, delete: DeleteAccount },
  sources: [{ name: 'Neon (projecto nothing)', url: 'https://neon.com/docs/auth/overview', licence: 'Neon Auth, Postgres com RLS e Data API' }],
});
