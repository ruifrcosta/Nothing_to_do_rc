import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { Ponto, type SysNotification } from '@nothing/native';
import { PontoMail, mailErrorMessage, type MailFolder } from '@nothing/native/mail';
import { registerModule } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, IconButton, Loading, Row, Screen, SearchField, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { NotificationAccessCard, NotificationList, usePoll } from '@nothing/services/central';
import { actionOptions, folderLabel, runAction, type MailAction } from './actions';
import {
  accountById, deleteDraft, loadMoreInbox, refreshInboxes, ROLE_ORDER, shortDate, syncAccounts, toItems, useAccounts, useDrafts, useInboxes, type Item,
} from './store';
import { providerById } from './providers';
import { ActionsSheet, MailRow, PlusGlyph, confirmForever } from './ui';
import { MessageScreen } from './message';
import { ComposeScreen } from './compose';
import { SetupScreen } from './setup';
import './tools';
import { SoNaApp } from '@nothing/services/ui-apps/estados';
import { FILTROS, contagens, corresponde, filtrar, porDia, vazio, type Filtro } from './caixa';

// ---------- notificações das apps de email (comportamento anterior, mantido) ----------

// Apps de email conhecidas; qualquer notificação marcada como email também entra.
const EMAIL_APPS = new Set([
  'com.google.android.gm', 'com.microsoft.office.outlook', 'com.samsung.android.email.provider', 'com.huawei.email',
  'com.android.email', 'com.yahoo.mobile.client.android.mail', 'ch.protonmail.android', 'me.bluemail.mail',
  'com.readdle.spark', 'com.fsck.k9', 'de.tutao.tutanota', 'com.google.android.apps.inbox',
]);

const readMail = () => {
  try {
    const all = Ponto?.notifications();
    return all ? all.filter((n) => EMAIL_APPS.has(n.package) || n.category === 'email') : null;
  } catch {
    return null;
  }
};

/** Agrupa as mensagens por app, pela ordem da mais recente. */
function porApp(items: SysNotification[]) {
  const groups = new Map<string, { app: string; items: SysNotification[] }>();
  [...items].sort((a, b) => b.time - a.time).forEach((n) => {
    const g = groups.get(n.package) ?? { app: n.app || n.package, items: [] };
    g.items.push(n);
    groups.set(n.package, g);
  });
  return [...groups.entries()].map(([pkg, g]) => ({ pkg, ...g }));
}

const abrirEmail = () => {
  try {
    if (!Ponto?.openEmail()) throw new Error('sem app');
  } catch {
    alerta('Não foi possível abrir', 'Não encontrei uma app de email neste aparelho.');
  }
};

/** Notificações das apps de email: o que o Correio fazia antes de ligar contas, e o recurso numa instalação antiga. */
function Avisos({ params }: { params: Record<string, any> }) {
  const [items, refresh] = usePoll(readMail);
  const [app, setApp] = useRouteState<string | null>('app', null);
  const groups = useMemo(() => (items ? porApp(items) : []), [items]);
  const old = !!params.semModulo;
  if (Platform.OS !== 'android' || !Ponto) return <Screen title="Correio"><SoNaApp hint="O correio liga-se às suas contas a partir da app instalada no Android." /></Screen>;

  const shown = app && groups.some((g) => g.pkg === app) ? groups.filter((g) => g.pkg === app) : groups;
  const clearable = shown.flatMap((g) => g.items).filter((n) => n.clearable);
  const limparTudo = () => alerta('Limpar mensagens', `Retirar ${clearable.length === 1 ? 'a notificação' : `as ${clearable.length} notificações`} de email da barra? As mensagens continuam na app de email.`, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Limpar', style: 'destructive', onPress: () => {
        // Limpa só as notificações de email; o "limpar tudo" da central apagaria as de todas as apps.
        clearable.forEach((n) => { try { Ponto?.dismissNotification(n.key); } catch {} });
        refresh();
      },
    },
  ]);

  return (
    <Screen title={old ? 'Correio' : 'Notificações de email'} onRefresh={refresh}>
      {old && (
        <Card>
          <Dot size={20}>Actualize a app</Dot>
          <T size={14} muted style={{ marginTop: 8 }}>Esta instalação ainda não tem o motor de correio para ligar as suas contas. Instale a versão mais recente. Até lá, o Correio mostra as notificações das apps de email deste telefone.</T>
        </Card>
      )}
      {items === null ? (
        <>
          <EmptyState title="Sem acesso às notificações" hint="Para ver o correio aqui, toque em Abrir definição, procure NOTHING na lista de Acesso às notificações e active-o. Depois volte a esta app." />
          <NotificationAccessCard why="O Correio mostra as mensagens que chegam às apps de email do aparelho, como o Gmail e o Outlook." />
        </>
      ) : items.length === 0 ? (
        <EmptyState title="Sem mensagens novas" hint="Quando chegar um email ao Gmail, ao Outlook ou a outra app de email, aparece aqui." />
      ) : (
        <>
          {groups.length > 1 && (
            <Chips>
              <Chip label="Todas" active={!app} onPress={() => setApp(null)} />
              {groups.map((g) => <Chip key={g.pkg} label={`${g.app}, ${g.items.length}`} active={app === g.pkg} onPress={() => setApp(g.pkg)} />)}
            </Chips>
          )}
          {clearable.length > 0 && <Button kind="ghost" label="Limpar tudo" onPress={limparTudo} />}
          {shown.map((g) => (
            <React.Fragment key={g.pkg}>
              <SectionTitle>{`${g.app}, ${g.items.length} por ler`}</SectionTitle>
              <NotificationList items={g.items} refresh={refresh} empty="Sem mensagens novas nesta app." />
            </React.Fragment>
          ))}
        </>
      )}
      <Button kind="ghost" label="Abrir a app de email" onPress={abrirEmail} />
      <T size={12} muted>Aqui aparecem o remetente e o início das mensagens novas, tal como na notificação. Para ler a mensagem completa, toque nela e abre a app de email.</T>
    </Screen>
  );
}

// ---------- caixa unificada ----------

const accountLabel = (id: string) => { const a = accountById(id); return a ? a.name || a.email : ''; };
const matches = corresponde;

function Correio() {
  const { go } = useNav();
  const { theme } = useTheme();
  const accounts = useAccounts();
  const { items, unread, errors } = useInboxes();
  const drafts = useDrafts();
  const [only, setOnly] = useRouteState<string | null>('conta', null);
  const [q, setQ] = useRouteState('q', '');
  const [filtro, setFiltro] = useRouteState<Filtro>('filtro', 'todas');
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(true);
  const [limit, setLimit] = useState(60);
  const [sheet, setSheet] = useState<Item | null>(null);
  const native = Platform.OS === 'android' && !!PontoMail;

  const refresh = useCallback(async (manual = false) => {
    if (!native) return;
    if (manual) setRefreshing(true);
    try {
      await syncAccounts();
      await refreshInboxes();
    } finally {
      setRefreshing(false);
      setBusy(false);
    }
  }, [native]);

  // Actualiza ao abrir e sempre que a app volta ao primeiro plano.
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && native) refreshInboxes({ maxAge: 60_000 }); });
    return () => sub.remove();
  }, [refresh, native]);

  if (Platform.OS !== 'android') return <Screen title="Correio"><SoNaApp hint="O correio liga-se às suas contas a partir da app instalada no Android." /></Screen>;
  if (!PontoMail) return <Avisos params={{ semModulo: true }} />;

  const mine = only && accounts.some((a) => a.id === only) ? items.filter((i) => i.accountId === only) : items;
  const filtered = filtrar(mine, filtro, q);
  const shown = filtered.slice(0, limit);
  const n = contagens(mine);
  const grupos = porDia(shown, Date.now());
  const semNada = vazio(filtro, q);
  const single = only ?? (accounts.length === 1 ? accounts[0].id : null);

  const act = (item: Item, kind: string) => { runAction(item, kind as MailAction); };
  const more = async () => {
    if (filtered.length > limit) { setLimit((l) => l + 60); return; }
    const ids = only ? [only] : accounts.map((a) => a.id);
    try {
      await Promise.all(ids.map((id) => loadMoreInbox(id)));
      setLimit((l) => l + 60);
    } catch (e) {
      alerta('Não foi possível carregar', mailErrorMessage(e));
    }
  };

  return (
    <Screen title="Correio" subtitle={accounts.length ? (unread ? `${unread} por ler` : 'Tudo lido') : undefined} onRefresh={() => refresh(true)} refreshing={refreshing}
      right={accounts.length > 0 ? (
        <IconButton label="Escrever mensagem" onPress={() => go('mail', 'compose', { accountId: single })}>
          <PlusGlyph color={theme.ink} />
        </IconButton>
      ) : undefined}>
      {accounts.length === 0 ? (
        <>
          <Card>
            <Dot size={28}>Ligue o seu correio</Dot>
            <T size={15} muted style={{ marginTop: 8 }}>Leia, responda e organize o correio do Gmail, Outlook, Yahoo, iCloud ou do servidor da sua empresa, aqui no FDAIE. A palavra-passe fica cifrada neste telefone.</T>
            <Button label="Juntar conta" onPress={() => go('mail', 'setup')} style={{ marginTop: 16 }} />
          </Card>
          <Card style={{ paddingVertical: 4 }}>
            <Row title="Notificações das apps de email" subtitle="Ver as mensagens novas que chegam às outras apps" onPress={() => go('mail', 'avisos')} />
          </Card>
        </>
      ) : (
        <>
          {accounts.length > 1 && (
            <Chips>
              <Chip label="Todas as contas" active={!only} onPress={() => setOnly(null)} />
              {accounts.map((a) => <Chip key={a.id} label={a.name || a.email.split('@')[0]} active={only === a.id} onPress={() => setOnly(a.id)} />)}
            </Chips>
          )}
          <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar nas mensagens carregadas" />
          <Chips>
            {FILTROS.map((f) => <Chip key={f.id} label={f.nome} count={f.id === 'todas' ? undefined : n[f.id] || undefined} active={filtro === f.id} onPress={() => setFiltro(f.id)} />)}
          </Chips>

          {errors.filter((e) => !only || e.accountId === only).map((e) => {
            const msg = mailErrorMessage(new Error(e.message));
            const auth = /palavra-passe/i.test(msg);
            return (
              <ErrorState key={e.accountId} message={`${accountLabel(e.accountId)}: ${msg}`} onRetry={() => refresh(true)}>
                {auth && <Button kind="ghost" label="Corrigir a conta" onPress={() => go('mail', 'setup', { id: e.accountId })} />}
              </ErrorState>
            );
          })}

          <Card style={{ paddingVertical: 4 }}>
            {single ? (
              <Row title="Pastas" subtitle="Enviados, arquivo, lixo e as suas pastas" onPress={() => go('mail', 'folders', { accountId: single })} />
            ) : (
              accounts.map((a) => <Row key={a.id} title={`Pastas de ${a.name || a.email}`} onPress={() => go('mail', 'folders', { accountId: a.id })} />)
            )}
            {drafts.length > 0 && <Row title="Rascunhos" subtitle={drafts.length === 1 ? '1 por enviar' : `${drafts.length} por enviar`} onPress={() => go('mail', 'drafts')} />}
          </Card>

          <SectionTitle>{only || accounts.length === 1 ? 'Caixa de entrada' : 'Caixa de entrada unificada'}</SectionTitle>
          {busy && items.length === 0 ? <Loading label="A receber o correio" /> : shown.length === 0 ? (
            <EmptyState title={semNada.titulo} hint={semNada.dica} action={filtro !== 'todas' || q ? { label: 'Ver todas', onPress: () => { setFiltro('todas'); setQ(''); } } : undefined} />
          ) : grupos.map((g) => (
            <View key={g.titulo} style={{ gap: 4 }}>
              <T size={12} weight="700" muted accessibilityRole="header">{g.titulo}</T>
              <View style={{ marginHorizontal: -20 }}>
                {g.itens.map((i) => (
                  <MailRow key={i.key} item={i} account={accounts.length > 1 && !only ? accountLabel(i.accountId) : undefined}
                    onOpen={() => go('mail', 'message', { accountId: i.accountId, path: i.folder, uid: i.uid, item: i, role: 'inbox' })}
                    onArchive={() => act(i, 'archive')} onDelete={() => act(i, 'delete')} onMore={() => setSheet(i)} />
                ))}
              </View>
            </View>
          ))}
          {shown.length > 0 && !q && filtro === 'todas' && <Button kind="ghost" label="Carregar mais antigas" onPress={more} />}

          <Card style={{ paddingVertical: 4, marginTop: 8 }}>
            <Row title="Contas" subtitle={accounts.length === 1 ? '1 conta ligada' : `${accounts.length} contas ligadas`} onPress={() => go('mail', 'accounts')} />
            <Row title="Notificações das apps de email" onPress={() => go('mail', 'avisos')} />
          </Card>
          <T size={12} muted>Deslize uma mensagem para a direita para arquivar e para a esquerda para apagar. Toque longo para mais acções.</T>
        </>
      )}
      <ActionsSheet title={sheet ? sheet.subject || 'Sem assunto' : null} options={sheet ? actionOptions(sheet) : []} onClose={() => setSheet(null)}
        onPick={(k) => { if (sheet) act(sheet, k); }} />
    </Screen>
  );
}

// ---------- rascunhos ----------

function Rascunhos() {
  const { go } = useNav();
  const drafts = useDrafts();
  const remove = (id: string) => alerta('Apagar rascunho', 'Apagar este rascunho deste telefone?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => deleteDraft(id) },
  ]);
  return (
    <Screen title="Rascunhos">
      {drafts.length === 0 ? <EmptyState title="Sem rascunhos" hint="O que escrever e não enviar fica guardado aqui, neste telefone." /> : (
        <Card style={{ paddingVertical: 4 }}>
          {drafts.map((d) => (
            <Row key={d.id} title={d.subject || 'Sem assunto'} subtitle={`${d.to || 'Sem destinatário'}, ${shortDate(d.updated)}`}
              onPress={() => go('mail', 'compose', { draftId: d.id })} onLongPress={() => remove(d.id)} />
          ))}
        </Card>
      )}
      {drafts.length > 0 && <T size={12} muted>Toque longo num rascunho para o apagar.</T>}
    </Screen>
  );
}

// ---------- pastas ----------

function Pastas({ params }: { params: Record<string, any> }) {
  const { go } = useNav();
  const id = String(params.accountId ?? '');
  const account = accountById(id);
  const [folders, setFolders] = useState<MailFolder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!PontoMail) return;
    setError(null);
    PontoMail.listFolders(id).then(setFolders).catch((e) => setError(mailErrorMessage(e)));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (!account || !PontoMail) return <Screen title="Pastas"><EmptyState title="Conta não encontrada" hint="Esta conta já não está ligada neste telefone." action={{ label: 'Voltar ao correio', onPress: () => go('mail') }} /></Screen>;

  const main = (folders ?? []).filter((f) => f.role).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  const rest = (folders ?? []).filter((f) => !f.role).sort((a, b) => a.path.localeCompare(b.path));
  const open = (f: MailFolder) => go('mail', 'list', { accountId: id, path: f.path, role: f.role, name: folderLabel(f.role, f.name) });
  const sub = (f: MailFolder) => (f.unread > 0 ? `${f.unread} por ler` : undefined);

  return (
    <Screen title="Pastas" subtitle={account.email} onRefresh={load}>
      {error ? <ErrorState message={error} onRetry={load} /> : folders === null ? <Loading label="A ler as pastas" /> : (
        <>
          <Card style={{ paddingVertical: 4 }}>
            {main.map((f) => <Row key={f.path} title={folderLabel(f.role, f.name)} subtitle={sub(f)} onPress={() => open(f)} />)}
          </Card>
          {rest.length > 0 && (
            <>
              <SectionTitle>As suas pastas</SectionTitle>
              <Card style={{ paddingVertical: 4 }}>
                {rest.map((f) => <Row key={f.path} title={f.path.split(f.separator || '/').join(' / ')} subtitle={sub(f)} onPress={() => open(f)} />)}
              </Card>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

// ---------- uma pasta ----------

const PAGE = 40;

function Pasta({ params }: { params: Record<string, any> }) {
  const { go } = useNav();
  const id = String(params.accountId ?? '');
  const path = String(params.path ?? 'INBOX');
  const role = String(params.role ?? '');
  const account = accountById(id);
  const [items, setItems] = useState<Item[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<Item | null>(null);
  const loadingMore = useRef(false);

  const load = useCallback(async (manual = false) => {
    if (!PontoMail) return;
    if (manual) setRefreshing(true);
    setError(null);
    try {
      const res = await PontoMail.listMessages(id, path, 0, PAGE);
      setItems(toItems(id, path, res.items));
      setTotal(res.total);
    } catch (e) {
      setError(mailErrorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }, [id, path]);
  useEffect(() => { load(); }, [load]);

  if (!account || !PontoMail) return <Screen title="Pasta"><EmptyState title="Conta não encontrada" action={{ label: 'Voltar ao correio', onPress: () => go('mail') }} /></Screen>;

  const inTrash = role === 'trash';
  const canArchive = !['archive', 'all', 'trash'].includes(role);
  const local = (key: string) => (patch: Partial<Item> | null) => setItems((list) => {
    if (!list) return list;
    if (patch === null) return list.filter((x) => x.key !== key);
    if ('uid' in patch && 'key' in patch) return list.some((x) => x.key === key) ? list.map((x) => (x.key === key ? { ...x, ...patch } : x)) : [...list, patch as Item].sort((a, b) => b.date - a.date);
    return list.map((x) => (x.key === key ? { ...x, ...patch } : x));
  });
  const act = (item: Item, kind: string) => {
    if (kind === 'delete' && inTrash) { confirmForever(() => { runAction(item, 'delete', local(item.key)); }); return; }
    runAction(item, kind as MailAction, local(item.key));
  };
  const more = async () => {
    if (!PontoMail || !items || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const res = await PontoMail.listMessages(id, path, Math.floor(items.length / PAGE), PAGE);
      const seen = new Set(items.map((i) => i.key));
      setItems([...items, ...toItems(id, path, res.items).filter((i) => !seen.has(i.key))]);
      setTotal(res.total);
    } catch (e) {
      alerta('Não foi possível carregar', mailErrorMessage(e));
    } finally {
      loadingMore.current = false;
    }
  };
  const shown = (items ?? []).filter((i) => matches(i, q));

  return (
    <Screen title={String(params.name ?? 'Pasta')} subtitle={account.email} onRefresh={() => load(true)} refreshing={refreshing}>
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar nas mensagens carregadas" />
      {error ? <ErrorState message={error} onRetry={() => load(true)} /> : items === null ? <Loading label="A ler as mensagens" /> : shown.length === 0 ? (
        <EmptyState title={q ? 'Nada encontrado' : 'Pasta vazia'} />
      ) : (
        <View style={{ marginHorizontal: -20 }}>
          {shown.map((i) => (
            <MailRow key={i.key} item={i} deleteLabel={inTrash ? 'Apagar de vez' : 'Apagar'}
              onOpen={() => go('mail', 'message', { accountId: id, path, uid: i.uid, item: i, role })}
              onArchive={canArchive ? () => act(i, 'archive') : undefined} onDelete={() => act(i, 'delete')} onMore={() => setSheet(i)} />
          ))}
        </View>
      )}
      {!!items && items.length < total && !q && <Button kind="ghost" label={`Carregar mais, faltam ${total - items.length}`} onPress={more} />}
      <ActionsSheet title={sheet ? sheet.subject || 'Sem assunto' : null} options={sheet ? actionOptions(sheet, { canArchive, trashLabel: inTrash ? 'Apagar de vez' : 'Apagar' }) : []}
        onClose={() => setSheet(null)} onPick={(k) => { if (sheet) act(sheet, k); }} />
    </Screen>
  );
}

// ---------- contas ----------

function Contas() {
  const { go } = useNav();
  const accounts = useAccounts();
  useEffect(() => { syncAccounts(); }, []);
  return (
    <Screen title="Contas">
      {accounts.length === 0 ? <EmptyState title="Sem contas ligadas" /> : (
        <Card style={{ paddingVertical: 4 }}>
          {accounts.map((a) => <Row key={a.id} title={a.name || a.email} subtitle={`${a.email}, ${providerById(a.provider).label}`} onPress={() => go('mail', 'setup', { id: a.id })} />)}
        </Card>
      )}
      <Button label="Juntar conta" onPress={() => go('mail', 'setup')} />
      <T size={12} muted>As palavras-passe ficam cifradas com uma chave do Android Keystore e nunca saem do telefone. O FDAIE liga-se directamente aos servidores do seu correio, sem intermediários.</T>
    </Screen>
  );
}

// ---------- cartão do início ----------

function CorreioCard() {
  const { go } = useNav();
  const accounts = useAccounts();
  const { items, unread } = useInboxes();
  const [notes] = usePoll(readMail, 5000);
  useEffect(() => {
    if (PontoMail) syncAccounts().then(() => refreshInboxes({ maxAge: 5 * 60_000 })).catch(() => {});
  }, []);
  if (Platform.OS !== 'android' || !Ponto) return null;
  const linked = !!PontoMail && accounts.length > 0;
  const first = linked ? items.find((i) => !i.seen) ?? items[0] : undefined;
  return (
    <Card onPress={() => go('mail')} accessibilityLabel="Abrir o correio">
      <SectionTitle>Correio</SectionTitle>
      {linked ? (
        <>
          <T size={16} weight="600" style={{ marginTop: 4 }}>{unread ? `${unread} por ler` : 'Tudo lido'}</T>
          {!!first && <T size={14} muted numberOfLines={1}>{`${first.from?.name || first.from?.address || ''}: ${first.subject || 'Sem assunto'}`}</T>}
        </>
      ) : (
        <>
          <T size={16} weight="600" style={{ marginTop: 4 }}>{notes === null ? 'Ligar ao correio' : notes.length ? `${notes.length} por ler` : 'Sem mensagens novas'}</T>
          {!!notes?.[0] && <T size={14} muted numberOfLines={1}>{`${notes[0].title}: ${notes[0].text}`}</T>}
        </>
      )}
    </Card>
  );
}

registerModule({
  id: 'mail',
  en: { title: "Mail", tagline: "Your mail, with your own accounts" },
  title: 'Correio',
  glyph: '@',
  tagline: 'O seu correio, com as suas contas',
  order: 14,
  screens: { index: Correio, message: MessageScreen, compose: ComposeScreen, setup: SetupScreen, folders: Pastas, list: Pasta, drafts: Rascunhos, accounts: Contas, avisos: Avisos },
  HomeCard: CorreioCard,
  sources: [
    { name: 'Servidores IMAP e SMTP das suas contas', url: 'https://www.rfc-editor.org/rfc/rfc9051', licence: 'Ligação directa do telefone ao seu fornecedor de correio' },
    { name: 'JavaMail para Android (Eclipse Foundation)', url: 'https://github.com/javaee/javamail', licence: 'EPL 2.0 ou GPL 2.0 com excepção de classpath' },
    { name: 'Notificações das apps de email', url: 'https://developer.android.com/reference/android/service/notification/NotificationListenerService', licence: 'Dados locais, não saem do telefone' },
  ],
});
