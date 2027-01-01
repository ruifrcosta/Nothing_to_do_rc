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
import { tChat } from './i18n';
import { formatDate } from '@nothing/core/i18n';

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
    if (!v) return setError(tChat('index.escreva_email_codigo_ou'));
    setBusy(true); setError(''); setFound(null); setPhoneFound([]);
    try {
      if (looksLikePhone(v)) {
        // Só o resumo do número vai ao servidor.
        const e164 = normalisePhone(v);
        if (!e164) { setError(tChat('index.esse_numero_nao_parece')); return; }
        const list = await findByPhone(phoneHash(e164));
        setPhoneFound(list);
        setFound(list.length === 1 ? list[0] : null);
      } else setFound(await findUser(v));
      setSearched(true);
    } catch (e) {
      if (e instanceof ChatError && e.code === 'rate_limited') setError(tChat('index.fez_muitas_procuras_numero'));
      else if (e instanceof ChatError && e.code && ['42883', 'PGRST202'].includes(e.code)) setError(tChat('index.procura_numero_indisponivel'));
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
      <T size={13} muted>{tChat('index.ha_mais_conta_este')}</T>
      {list.map((f) => <Row key={f.id} left={<Avatar name={f.display_name} colour={f.colour} size={36} />} title={f.display_name} subtitle={tChat('index.codigo_numero_nao_verificado', { code: f.code })} onPress={() => onPick(f)} />)}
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
  if (!me) return <Screen title={tChat('index.nova_conversa')}><EmptyState title={tChat('index.entre_sua_conta')} hint={tChat('index.precisa_entrar_nas_conversas')} action={{ get label() { return tChat('index.entrar'); }, onPress: () => replace('chat', 'index') }} /></Screen>;
  const found = p.found;
  return (
    <Screen title={tChat('index.nova_conversa')}>
      <Field label={tChat('index.correio_electronico_codigo_ou')} placeholder={tChat('index.nome_exemplo_abc123_ou')} value={p.q} onChangeText={p.setQ} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" returnKeyType="search" onSubmitEditing={p.search} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label={p.busy ? tChat('index.procurar') : tChat('index.procurar_2')} onPress={p.search} disabled={p.busy} />
      </View>
      {!!p.error && <T size={14}>{p.error}</T>}
      <PhoneMatches list={p.phoneFound} onPick={p.setFound} />
      {found && (
        <Card>
          <Row left={<Avatar name={found.display_name} colour={found.colour} />} title={found.display_name} subtitle={tChat('index.codigo', { code: found.code, v: p.phoneFound.length ? tChat('index.numero_nao_verificado') : '' })} />
          <View style={{ marginTop: 12 }}><Button label={opening ? tChat('index.abrir') : tChat('index.escrever_mensagem')} onPress={() => open(found)} disabled={opening} /></View>
          {!!error && <T size={14} style={{ marginTop: 8 }}>{error}</T>}
        </Card>
      )}
      {p.searched && !found && !p.phoneFound.length && !p.busy && <EmptyState title={tChat('index.nao_encontramos_ninguem')} hint={tChat('index.confirme_email_completo_numero')} />}
      <SectionTitle>{tChat('index.mais')}</SectionTitle>
      <Card>
        <Row title={tChat('index.criar_grupo')} subtitle={tChat('index.conversa_varias_pessoas')} onPress={() => go('chat', 'group')} />
        <Row title={tChat('index.perto_mim')} subtitle={tChat('index.sem_internet_sem_custo')} onPress={() => go('chat', 'nearby')} />
        <Row title={tChat('index.seu_codigo', { code: me.code })} subtitle={tChat('index.partilhe_encontrem')} onPress={() => { Share.share({ message: `Fale comigo nas Conversas do FDAIE. O meu código é ${me.code}.` }).catch(() => {}); }} />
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
    if (!title.trim()) return setError(tChat('index.nome_ao_grupo'));
    if (!people.length) return setError(tChat('index.junte_pelo_menos_pessoa'));
    setBusy(true); setError('');
    try { const id = await createGroup(title, people.map((x) => x.id)); replace('chat', 'conversation', { id, title: title.trim() }); }
    catch (e) { setError(msgOf(e, 'Não foi possível criar o grupo. Tente de novo.')); }
    finally { setBusy(false); }
  };
  if (!s?.profile) return <Screen title={tChat('index.novo_grupo')}><EmptyState title={tChat('index.entre_sua_conta')} hint={tChat('index.precisa_entrar_nas_conversas')} action={{ get label() { return tChat('index.entrar'); }, onPress: () => replace('chat', 'index') }} /></Screen>;
  const found = p.found;
  return (
    <Screen title={tChat('index.novo_grupo')}>
      <Field label={tChat('index.nome_grupo')} placeholder={tChat('index.exemplo_treino_sabado')} value={title} onChangeText={setTitle} maxLength={60} counter />
      <SectionTitle>{tChat('index.juntar_pessoas')}</SectionTitle>
      <Field label={tChat('index.correio_electronico_codigo_ou')} placeholder={tChat('index.nome_exemplo_abc123_ou')} value={p.q} onChangeText={p.setQ} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" returnKeyType="search" onSubmitEditing={p.search} />
      <View style={{ flexDirection: 'row', gap: 8 }}><Button kind="ghost" label={p.busy ? tChat('index.procurar') : tChat('index.procurar_2')} onPress={p.search} disabled={p.busy} /></View>
      {!!p.error && <T size={14}>{p.error}</T>}
      <PhoneMatches list={p.phoneFound} onPick={p.setFound} />
      {found && <Card><Row left={<Avatar name={found.display_name} colour={found.colour} />} title={found.display_name} subtitle={tChat('index.codigo_2', { code: found.code })} right={<Button kind="ghost" label={tChat('index.juntar')} onPress={() => add(found)} />} /></Card>}
      {p.searched && !found && !p.phoneFound.length && !p.busy && <T size={14} muted>{tChat('index.nao_encontramos_ninguem_esse')}</T>}
      {people.length > 0 && (
        <>
          <SectionTitle>{tChat('index.grupo', { v: people.length + 1 })}</SectionTitle>
          <Card>
            {people.map((f) => <Row key={f.id} left={<Avatar name={f.display_name} colour={f.colour} size={36} />} title={f.display_name} right={<Button kind="ghost" label={tChat('index.retirar')} onPress={() => setPeople((cur) => cur.filter((x) => x.id !== f.id))} />} />)}
          </Card>
        </>
      )}
      {!!error && <T size={14}>{error}</T>}
      <Button label={busy ? tChat('index.criar') : tChat('index.criar_grupo')} onPress={create} disabled={busy} />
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
    alerta(tChat('index.sair_conta'), tChat('index.conversas_guardadas_neste_telefone'), [
      { text: tChat('index.cancelar'), style: 'cancel' },
      { text: tChat('index.sair'), style: 'destructive', onPress: async () => { await signOut(); await clearLocal(); forgetOpened(); resetE2E(); clearPlainMemory(); resetLocalStores(); stopNotifications(); setSession(null); back(); } },
    ]);
  };

  const me = s?.profile;
  if (!s || !me) return <Screen title={tChat('index.sua_conta')}><EmptyState title={tChat('index.nao_entrou')} hint={tChat('index.entre_nas_conversas_ver')} action={{ get label() { return tChat('index.entrar'); }, onPress: () => replace('chat', 'index') }} /></Screen>;
  return (
    <Screen title={tChat('index.sua_conta')}>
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
              <T size={14} muted>{tChat('index.seu_codigo_2')}</T>
              <T size={18} weight="700" style={{ letterSpacing: 2, color: theme.accent }} selectable>{me.code}</T>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button kind="ghost" label={tChat('index.editar_perfil')} onPress={() => setEditing(true)} />
              <Button kind="ghost" label={tChat('index.partilhar_codigo')} onPress={() => { Share.share({ message: `Fale comigo nas Conversas do FDAIE. O meu código é ${me.code}.` }).catch(() => {}); }} />
            </View>
          </View>
        )}
      </Card>

      <SectionTitle>{tChat('index.privacidade')}</SectionTitle>
      <Card>
        <Row title={tChat('index.definicoes_conversas')} subtitle={tChat('index.privacidade_notificacoes_armazenamento_copias')} onPress={() => go('chat', 'settings')} />
        <Row title={tChat('index.privacidade_seguranca')} subtitle={e2e.status === 'ready' ? tChat('index.cifra_ponta_ponta_activa') : tChat('index.cifra_bloqueio_app_notificacoes')} onPress={() => go('chat', 'security')} />
        <Row title={tChat('index.estudio_autocolantes')} subtitle={tChat('index.pontos_animados_texto_fotografias')} onPress={() => go('chat', 'stickers')} />
        <Row title={tChat('index.numero_telefone')} subtitle={tChat('index.opcional_encontrem_pelo_numero')} onPress={() => go('chat', 'phone')} />
        <Row title={tChat('index.perto_mim')} subtitle={tChat('index.mensagens_sem_internet_telefones')} onPress={() => go('chat', 'nearby')} />
      </Card>

      <SectionTitle>{tChat('index.pessoas_bloqueadas')}</SectionTitle>
      {blockedErr ? <ErrorState message={blockedErr} onRetry={loadBlocked} /> : blocked === null ? <Loading /> : blocked.length === 0 ? (
        <T size={14} muted>{tChat('index.nao_bloqueou_ninguem')}</T>
      ) : (
        <Card>
          {blocked.map((b) => (
            <Row key={b.blocked_id} title={b.name ?? tChat('index.pessoa_bloqueada')} subtitle={tChat('index.desde', { v: formatDate(new Date(b.created_at), { day: 'numeric', month: 'long', year: 'numeric' }) })}
              right={<Button kind="ghost" label={tChat('index.desbloquear')} onPress={async () => {
                try { await unblockUser(b.blocked_id); setBlocked((cur) => (cur ?? []).filter((x) => x.blocked_id !== b.blocked_id)); }
                catch (e) { alerta(tChat('index.conversas'), msgOf(e, 'Não foi possível desbloquear. Tente de novo.')); }
              }} />} />
          ))}
        </Card>
      )}

      <SectionTitle>{tChat('index.neste_telefone')}</SectionTitle>
      <Card>
        <Row title={tChat('index.mostrar_conversas_escondidas')} subtitle={hiddenCount ? `${hiddenCount} escondidas` : tChat('index.nenhuma_escondida')} onPress={hiddenCount ? async () => {
          const h = await hiddenConversations();
          for (const hid of h) await hideConversation(hid, false);
          setHiddenCount(0);
        } : undefined} />
        <Row title={tChat('index.sair_conta_2')} destructive onPress={out} />
      </Card>

      <SectionTitle>{tChat('index.conta')}</SectionTitle>
      <Card>
        <Row title={tChat('index.pedir_eliminacao_conta')} subtitle={me.deletion_requested_at ? tChat('index.pedido_feito', { v: formatDate(new Date(me.deletion_requested_at), { day: 'numeric', month: 'long', year: 'numeric' }) }) : tChat('index.apaga_perfil_mensagens')} onPress={() => go('chat', 'delete')} />
      </Card>
      <Attribution>{tChat('index.conta_gerida_pelo_neon')}</Attribution>
    </Screen>
  );
}

function DeleteAccount() {
  const { replace, back } = useNav();
  const s = useSessionValue();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = () => {
    alerta(tChat('index.pedir_eliminacao_conta_2'), tChat('index.depois_conta_ser_apagada'), [
      { text: tChat('index.cancelar'), style: 'cancel' },
      { text: tChat('index.pedir_eliminacao'), style: 'destructive', onPress: async () => {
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
  if (!me) return <Screen title={tChat('index.eliminar_conta')}><EmptyState title={tChat('index.nao_entrou')} hint={tChat('index.entre_nas_conversas_primeiro')} action={{ get label() { return tChat('index.entrar'); }, onPress: () => replace('chat', 'index') }} /></Screen>;
  return (
    <Screen title={tChat('index.eliminar_conta')}>
      <Card>
        <Dot size={24}>{tChat('index.pedir_eliminacao')}</Dot>
        <T size={15} style={{ marginTop: 8, lineHeight: 24 }}>{tChat('index.pedido_fica_registado_servidor')}</T>
        <T size={15} style={{ marginTop: 8, lineHeight: 24 }}>{tChat('index.partir_pedido_seu_perfil')}</T>
      </Card>
      {!!error && <T size={14}>{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={busy ? tChat('index.enviar') : tChat('index.pedir_eliminacao')} onPress={confirm} disabled={busy || !!me.deletion_requested_at} />
        <Button kind="ghost" label={tChat('index.voltar')} onPress={back} />
      </View>
      {!!me.deletion_requested_at && <T size={14} muted>{tChat('index.ja_pediu_eliminacao', { v: formatDate(new Date(me.deletion_requested_at), { day: 'numeric', month: 'long', year: 'numeric' }) })}</T>}
    </Screen>
  );
}

registerModule({
  id: 'chat',
  en: { title: "Chats", tagline: "Messages between people" },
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
