// Conversas: módulo NOTHING de mensagens cifradas ponta a ponta (registo dos ecrãs, nova conversa, conta).
// Ecrãs: lista.tsx (lista e pesquisa), conversa.tsx (conversa), estadosUi.tsx (estados de 24 horas),
// autocolantesUi.tsx (estúdio de autocolantes), definicoesUi.tsx (definições, galeria, perfil), seguranca.tsx e perto.tsx.
// Desenho e protocolo em docs/CONVERSAS.md.
import React, { useCallback, useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Dot, EmptyState, ErrorState, Field, Loading, Row, Screen, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { ChatError, signOut } from '@nothing/services/neon';
import {
  blockedList, clearLocal, createGroup, findByPhone, findUser, hiddenConversations, hideConversation, requestDeletion, startDirect, unblockUser,
  type Blocked, type Found, type PhoneFound,
} from './backend';
import { forgetOpened, resetE2E, useE2E } from './e2e';
import { forgetIdentity } from './keys';
import { looksLikePhone, normalisePhone, phoneHash } from './phone';
import { Avatar, msgOf, setSession, useSessionValue } from './ui';
import { PhoneScreen, ReportScreen, SafetyScreen, SecurityScreen } from './seguranca';
import { NearbyScreen } from './perto';
import { ProfileForm } from './entrar';
import { ChatHome, SearchScreen } from './lista';
import { ConversationScreen } from './conversa';
import { StatusComposer, StatusList, StatusViewer } from './estadosUi';
import { StickerStudio } from './autocolantesUi';
import { ContactScreen, GalleryScreen, IntroScreen, SettingsScreen } from './definicoesUi';
import { clearPlainMemory } from './sessoes';
import { forgetLocal } from './armazem';
import { resetLocalStores } from './loja';
import { stopNotifications } from './notificacoes';
import './tools';

// ---------------------------------------------------------------------------
// Nova conversa e grupo
// ---------------------------------------------------------------------------

function usePersonSearch() {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [phoneFound, setPhoneFound] = useState<PhoneFound[]>([]);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const search = async () => {
    const v = q.trim();
    if (!v) return setError('Escreva um email, um código ou um número de telefone.');
    setBusy(true); setError(''); setFound(null); setPhoneFound([]);
    try {
      if (looksLikePhone(v)) {
        // Só o resumo do número vai ao servidor.
        const e164 = normalisePhone(v);
        if (!e164) { setError('Esse número não parece válido. Escreva com o indicativo, por exemplo +244 923 000 000.'); return; }
        const list = await findByPhone(phoneHash(e164));
        setPhoneFound(list);
        setFound(list.length === 1 ? list[0] : null);
      } else setFound(await findUser(v));
      setSearched(true);
    } catch (e) {
      if (e instanceof ChatError && e.code === 'rate_limited') setError('Fez muitas procuras por número na última hora. Tente mais tarde.');
      else if (e instanceof ChatError && e.code && ['42883', 'PGRST202'].includes(e.code)) setError('A procura por número ainda não está disponível no servidor.');
      else setError(msgOf(e, 'Não foi possível procurar. Tente de novo.'));
    } finally { setBusy(false); }
  };
  const reset = () => { setQ(''); setFound(null); setPhoneFound([]); setSearched(false); setError(''); };
  const change = (v: string) => { setQ(v); setSearched(false); setFound(null); setPhoneFound([]); };
  return { q, setQ: change, busy, found, setFound, phoneFound, error, searched, search, reset };
}

/** Várias contas com o mesmo número (os números não são verificados): a pessoa escolhe pelo nome e código. */
function PhoneMatches({ list, onPick }: { list: PhoneFound[]; onPick: (f: Found) => void }) {
  if (list.length < 2) return null;
  return (
    <Card>
      <T size={13} muted>Há mais do que uma conta com este número. Os números não são verificados: confirme o nome e o código com a pessoa.</T>
      {list.map((f) => <Row key={f.id} left={<Avatar name={f.display_name} colour={f.colour} size={36} />} title={f.display_name} subtitle={`Código ${f.code}, número não verificado`} onPress={() => onPick(f)} />)}
    </Card>
  );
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
      <Field label="Correio electrónico, código ou telefone" placeholder="nome@exemplo.com, ABC123 ou 923 000 000" value={p.q} onChangeText={p.setQ} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" returnKeyType="search" onSubmitEditing={p.search} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label={p.busy ? 'A procurar' : 'Procurar'} onPress={p.search} disabled={p.busy} />
      </View>
      {!!p.error && <T size={14}>{p.error}</T>}
      <PhoneMatches list={p.phoneFound} onPick={p.setFound} />
      {found && (
        <Card>
          <Row left={<Avatar name={found.display_name} colour={found.colour} />} title={found.display_name} subtitle={`Código ${found.code}${p.phoneFound.length ? ', número não verificado' : ''}`} />
          <View style={{ marginTop: 12 }}><Button label={opening ? 'A abrir' : 'Escrever mensagem'} onPress={() => open(found)} disabled={opening} /></View>
          {!!error && <T size={14} style={{ marginTop: 8 }}>{error}</T>}
        </Card>
      )}
      {p.searched && !found && !p.phoneFound.length && !p.busy && <EmptyState title="Não encontrámos ninguém" hint="Confirme o email completo, o número com indicativo, ou peça à pessoa o código curto que aparece na conta dela. Só aparece por número quem o permitiu." />}
      <SectionTitle>Mais</SectionTitle>
      <Card>
        <Row title="Criar grupo" subtitle="Conversa com várias pessoas" onPress={() => go('chat', 'group')} />
        <Row title="Perto de mim" subtitle="Sem internet e sem custo, com telefones até algumas dezenas de metros" onPress={() => go('chat', 'nearby')} />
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
      <Field label="Correio electrónico, código ou telefone" placeholder="nome@exemplo.com, ABC123 ou 923 000 000" value={p.q} onChangeText={p.setQ} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" returnKeyType="search" onSubmitEditing={p.search} />
      <View style={{ flexDirection: 'row', gap: 8 }}><Button kind="ghost" label={p.busy ? 'A procurar' : 'Procurar'} onPress={p.search} disabled={p.busy} /></View>
      {!!p.error && <T size={14}>{p.error}</T>}
      <PhoneMatches list={p.phoneFound} onPick={p.setFound} />
      {found && <Card><Row left={<Avatar name={found.display_name} colour={found.colour} />} title={found.display_name} subtitle={`Código ${found.code}`} right={<Button kind="ghost" label="Juntar" onPress={() => add(found)} />} /></Card>}
      {p.searched && !found && !p.phoneFound.length && !p.busy && <T size={14} muted>Não encontrámos ninguém com esse email, código ou número.</T>}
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
  const e2e = useE2E();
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
    alerta('Sair da conta?', 'As conversas guardadas neste telefone são apagadas. Continuam disponíveis quando voltar a entrar.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => { await signOut(); await clearLocal(); forgetOpened(); resetE2E(); clearPlainMemory(); resetLocalStores(); stopNotifications(); setSession(null); back(); } },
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

      <SectionTitle>Privacidade</SectionTitle>
      <Card>
        <Row title="Definições das Conversas" subtitle="Privacidade, notificações, armazenamento, cópias e temas" onPress={() => go('chat', 'settings')} />
        <Row title="Privacidade e segurança" subtitle={e2e.status === 'ready' ? 'Cifra ponta a ponta activa' : 'Cifra, bloqueio da app e notificações'} onPress={() => go('chat', 'security')} />
        <Row title="Estúdio de autocolantes" subtitle="Pontos animados, texto e fotografias" onPress={() => go('chat', 'stickers')} />
        <Row title="Número de telefone" subtitle="Opcional, para que o encontrem pelo número" onPress={() => go('chat', 'phone')} />
        <Row title="Perto de mim" subtitle="Mensagens sem internet com telefones próximos" onPress={() => go('chat', 'nearby')} />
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
                catch (e) { alerta('Conversas', msgOf(e, 'Não foi possível desbloquear. Tente de novo.')); }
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
        <Row title="Sair da conta" destructive onPress={out} />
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
    alerta('Pedir eliminação da conta?', 'Depois de a conta ser apagada, não é possível recuperá-la.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Pedir eliminação', style: 'destructive', onPress: async () => {
        setBusy(true); setError('');
        try {
          await requestDeletion();
          const uid = s?.user.id;
          await signOut(); await clearLocal(); forgetOpened(); resetE2E(); clearPlainMemory(); resetLocalStores(); stopNotifications();
          if (uid) { await forgetIdentity(uid); await forgetLocal(uid); }
          setSession(null); back(); back();
        }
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
  screens: {
    index: ChatHome, conversation: ConversationScreen, room: ConversationScreen, new: NewConversation, group: NewGroup, account: Account, delete: DeleteAccount,
    security: SecurityScreen, safety: SafetyScreen, phone: PhoneScreen, report: ReportScreen, nearby: NearbyScreen,
    search: SearchScreen, status: StatusList, statusView: StatusViewer, statusNew: StatusComposer, stickers: StickerStudio,
    settings: SettingsScreen, gallery: GalleryScreen, contact: ContactScreen, intro: IntroScreen,
  },
  sources: [
    { name: 'Neon (projecto FDAIE)', url: 'https://neon.com/docs/auth/overview', licence: 'Neon Auth, Postgres com RLS e Data API' },
    { name: 'TweetNaCl.js', url: 'https://tweetnacl.js.org', licence: 'Domínio público (Unlicense)' },
    { name: 'Nearby Connections', url: 'https://developers.google.com/nearby/connections/overview', licence: 'Serviços Google Play' },
    { name: 'Signal: X3DH e Double Ratchet', url: 'https://signal.org/docs/', licence: 'Especificações públicas (desenho do protocolo)' },
    { name: 'Neon Object Storage', url: 'https://neon.com/docs/storage/overview', licence: 'Anexos guardados já cifrados' },
  ],
});
