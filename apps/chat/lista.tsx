// Conversas: lista de conversas e pesquisa local.
// Filtros (Todas, Por ler, Grupos, Cofre), estados no topo, deslizar para fixar, silenciar, arquivar ou esconder
// no Cofre, e pesquisa no que está decifrado neste telefone (nunca no servidor).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Glyph } from '@nothing/services/productivity/taskUi';
import { Attribution, Card, Chip, Chips, Dot, EmptyState, ErrorState, IconButton, Loading, Row, Screen, SearchField, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import {
  POLL_INBOX_MS, blockUser, cachedInbox, cachedMe, hiddenConversations, hideConversation, inbox, leaveConversation, loadSession, watch, type InboxItem,
} from './backend';
import { AVISO_SEM_CIFRA_DETALHE, avisoSemCifra, prepareE2E, useE2E } from './e2e';
import { AuthForm, ProfileForm } from './entrar';
import { Avatar, CifraNote, Plus, getSession, isActive, isAuth, isOffline, msgOf, OfflineNote, quando, setSession, useSessionValue } from './ui';
import { SwipeRow } from './pecas';
import { effectivePrefs, filterList, isMuted, LIST_FILTERS, type ListFilter } from './definicoes';
import { openVault, setChatPrefs, touchVault, useChatPrefs, useSettings, useVault } from './loja';
import { allPlain, ensurePrekeys, plainFor, type Plain } from './sessoes';
import { parseContent, fallbackText } from './conteudo';
import { search, snippet, type Doc } from './pesquisa';
import { StatusStrip } from './estadosUi';
import { pump } from './envio';
import { startNotifications } from './notificacoes';
import { tChat } from './i18n';

function titleOf(i: InboxItem) {
  return i.is_group ? (i.title || 'Grupo') : (i.other_name || 'Conta eliminada');
}

/** Pré-visualização: a última mensagem decifrada neste telefone; o servidor só tem texto cifrado. */
function preview(i: InboxItem, myId: string, last: Plain | undefined, nameOf: (id: string) => string) {
  if (i.last_body === null && !i.last_deleted && !last) return i.is_group ? `${i.member_count} pessoas` : 'Sem mensagens ainda';
  const who = (from: string | null) => (from === myId ? 'Você: ' : i.is_group && from ? `${nameOf(from)}: ` : '');
  if (i.last_deleted) return `${who(i.last_sender_id)}Mensagem apagada`;
  if (last && (!i.last_at || last.ts >= Date.parse(i.last_at) - 120_000)) {
    const c = parseContent(last.x) ?? { k: 'texto' as const, t: last.t };
    return `${who(last.from)}${fallbackText(c).replace(/\s+/g, ' ')}`;
  }
  if (!i.last_body) return `${who(i.last_sender_id)}Mensagem cifrada`;
  return `${who(i.last_sender_id)}${i.last_body.replace(/\s+/g, ' ')}`;
}

export function ChatHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useSessionValue();
  const e2e = useE2E();
  const settings = useSettings();
  const [phase, setPhase] = useState<'loading' | 'signedOut' | 'profile' | 'ready' | 'error'>(getSession() ? (getSession()?.profile ? 'ready' : 'profile') : 'loading');
  const [error, setError] = useState('');
  const [items, setItems] = useState<InboxItem[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState<InboxItem | null>(null);
  const [filter, setFilter] = useState<ListFilter>('todas');
  const [lastPlain, setLastPlain] = useState<Record<string, Plain>>({});
  const myId = s?.user.id ?? '';
  const prefs = useChatPrefs(myId);
  const vaultOpen = useVault();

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
        const me = await cachedMe();
        if (me) { setItems(await cachedInbox()); setOffline(true); setPhase('ready'); return; }
      }
      if (isAuth(e)) return setPhase('signedOut');
      setError(msgOf(e, 'Não foi possível abrir as Conversas. Tente de novo.'));
      setPhase('error');
    }
  }, []);

  useEffect(() => { if (!getSession()) boot(); else hiddenConversations().then(setHidden); }, [boot]);

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      setItems(await inbox());
      if (offline) pump(true);
      setOffline(false);
      if (!getSession()) await boot();
    } catch (e) {
      if (isOffline(e)) setOffline(true);
      else if (isAuth(e)) { setSession(null); setPhase('signedOut'); }
      else if (manual) alerta(tChat('lista.conversas'), msgOf(e, 'Não foi possível actualizar.'));
    } finally { if (manual) setRefreshing(false); }
  }, [boot, offline]);

  useEffect(() => {
    if (phase !== 'ready') return;
    let live = true;
    (async () => { const c = await cachedInbox(); if (live && c.length) setItems((cur) => (cur.length ? cur : c)); })();
    refresh();
    const stop = watch(POLL_INBOX_MS, () => refresh(), isActive);
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') refresh(); });
    return () => { live = false; stop(); sub.remove(); };
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== 'ready' || !myId || offline) return;
    prepareE2E(myId).then((st) => { if (st.identity) ensurePrekeys(st.identity).catch(() => {}); }).catch(() => {});
    startNotifications(myId).catch(() => {});
  }, [phase, myId, offline]);

  // Pré-visualizações a partir da cópia local decifrada (as do Cofre só com o Cofre aberto).
  useEffect(() => {
    if (!myId || !items.length) return;
    let live = true;
    (async () => {
      const out: Record<string, Plain> = {};
      for (const i of items.slice(0, 60)) {
        const c = await plainFor(myId, i.conversation_id);
        let best: Plain | undefined;
        for (const p of Object.values(c)) {
          const ct = parseContent(p.x);
          if (ct && ['reacao', 'voto', 'visto', 'widget', 'fixar'].includes(ct.k)) continue;
          if (!best || p.ts > best.ts) best = p;
        }
        if (best) out[i.conversation_id] = best;
      }
      if (live) setLastPlain(out);
    })().catch(() => {});
    return () => { live = false; };
  }, [items, myId]);

  const visible = useMemo(() => filterList(items, filter, prefs, vaultOpen, hidden), [items, filter, prefs, vaultOpen, hidden]);
  const unread = useMemo(() => filterList(items, 'todas', prefs, false, hidden).filter((i) => i.unread > 0).length, [items, prefs, hidden]);
  const nameOf = (id: string) => items.find((i) => i.other_id === id)?.other_name ?? 'Alguém';

  const chooseFilter = async (f: ListFilter) => {
    if (f === 'cofre' && !vaultOpen) {
      const r = await openVault();
      if (!r.ok) { if (r.message) alerta(tChat('lista.cofre'), r.message); return; }
    }
    tap('select');
    setFilter(f);
  };

  const leave = (i: InboxItem) => {
    alerta(i.is_group ? tChat('lista.sair_grupo') : tChat('lista.sair_conversa'), i.is_group ? tChat('lista.deixa_receber_mensagens_deste') : tChat('lista.conversa_desaparece_sua_lista'), [
      { text: tChat('lista.cancelar'), style: 'cancel' },
      { text: tChat('lista.sair'), style: 'destructive', onPress: async () => {
        try { await leaveConversation(i.conversation_id); setItems((cur) => cur.filter((x) => x.conversation_id !== i.conversation_id)); }
        catch (e) { alerta(tChat('lista.conversas'), msgOf(e, 'Não foi possível sair da conversa. Tente de novo.')); }
      } },
    ]);
  };
  const block = (i: InboxItem) => {
    const otherId = i.other_id;
    if (!otherId) return;
    const who = i.other_name || 'esta pessoa';
    alerta(tChat('lista.bloquear', { who }), tChat('lista.deixa_receber_mensagens_desta'), [
      { text: tChat('lista.cancelar'), style: 'cancel' },
      { text: tChat('lista.bloquear_2'), style: 'destructive', onPress: async () => {
        try { await blockUser(otherId, who); setHidden(await hideConversation(i.conversation_id)); }
        catch (e) { alerta(tChat('lista.conversas'), msgOf(e, 'Não foi possível bloquear. Tente de novo.')); }
      } },
    ]);
  };

  if (phase === 'loading') return <Screen title={tChat('lista.conversas')}><Loading label={tChat('lista.ligar')} /></Screen>;
  if (phase === 'error') return <Screen title={tChat('lista.conversas')}><ErrorState message={error} onRetry={boot} /></Screen>;
  if (phase === 'signedOut') {
    return (
      <Screen title={tChat('lista.conversas')}>
        <AuthForm onDone={boot} />
        <Card><Row title={tChat('lista.perto_mim')} subtitle={tChat('lista.mensagens_cifradas_telefones_proximos')} onPress={() => go('chat', 'nearby')} /></Card>
      </Screen>
    );
  }
  if (phase === 'profile' && s) {
    return (
      <Screen title={tChat('lista.conversas')}>
        <Card>
          <Dot size={24}>{tChat('lista.como_quer_aparecer')}</Dot>
          <T muted size={14} style={{ marginTop: 8 }}>{tChat('lista.nome_iniciais_ficam_visiveis')}</T>
        </Card>
        <ProfileForm initialName={s.user.name} initialColour={0} onSaved={(p) => { setSession({ user: s.user, profile: p }); setPhase('ready'); go('chat', 'intro'); }} />
      </Screen>
    );
  }

  const me = s?.profile;
  return (
    <Screen
      title={tChat('lista.conversas')}
      subtitle={unread ? `${unread} ${unread === 1 ? 'conversa por ler' : 'conversas por ler'}` : e2e.status === 'ready' ? tChat('lista.cifradas_ponta_ponta') : undefined}
      onRefresh={() => refresh(true)}
      refreshing={refreshing}
      right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconButton label={tChat('lista.nova_conversa')} onPress={() => go('chat', 'new')}><Plus color={theme.ink} /></IconButton>
          <Pressable onPress={() => { tap('light'); go('chat', 'account'); }} accessibilityRole="button" accessibilityLabel={tChat('lista.sua_conta')} hitSlop={6}>
            <Avatar name={me?.display_name ?? ''} colour={me?.colour ?? 0} size={44} />
          </Pressable>
        </View>
      }
    >
      <OfflineNote show={offline} />
      <CifraNote texto={avisoSemCifra(e2e.status)} detalhe={AVISO_SEM_CIFRA_DETALHE()} onPress={() => go('chat', 'security')} />
      {!settings.introVista && (
        <Card onPress={() => go('chat', 'intro')} accessibilityLabel={tChat('lista.como_suas_conversas_sao')}>
          <T size={14} weight="700">{tChat('lista.como_suas_conversas_sao')}</T>
          <T size={13} muted style={{ marginTop: 4 }}>{tChat('lista.minuto_leitura_num_so')}</T>
        </Card>
      )}
      <Pressable onPress={() => go('chat', 'search')} accessibilityRole="search" accessibilityLabel={tChat('lista.pesquisar_nas_mensagens_deste')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, height: 46, borderRadius: 23, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        <Glyph name="search" size={18} color={theme.muted} />
        <T muted>{tChat('lista.pesquisar_mensagens')}</T>
      </Pressable>
      <StatusStrip myId={myId} myName={me?.display_name ?? ''} myColour={me?.colour ?? 0} items={items} />
      <Chips>
        {LIST_FILTERS.map((f) => <Chip key={f.id} label={f.id === 'porLer' && unread ? `${f.nome} ${unread}` : f.nome} active={filter === f.id} onPress={() => chooseFilter(f.id)} />)}
      </Chips>
      {filter === 'cofre' && <T size={12} muted>{tChat('lista.cofre_fecha_quando_sai')}</T>}
      {visible.length === 0 ? (
        filter === 'todas'
          ? <EmptyState title={tChat('lista.ainda_nao_tem_conversas')} hint={tChat('lista.comece_conversa_email_codigo')} action={{ get label() { return tChat('lista.nova_conversa'); }, onPress: () => go('chat', 'new') }} />
          : <EmptyState title={filter === 'cofre' ? tChat('lista.cofre_esta_vazio') : filter === 'porLer' ? tChat('lista.esta_tudo_lido') : tChat('lista.sem_grupos')} hint={filter === 'cofre' ? tChat('lista.abra_conversa_toque_nas') : undefined} />
      ) : (
        <View>
          {visible.map((i) => {
            const p = effectivePrefs(prefs[i.conversation_id]);
            const muted = isMuted(p);
            return (
              <SwipeRow key={i.conversation_id}
                left={[{ label: p.fixada ? 'Desafixar' : 'Fixar', onPress: () => setChatPrefs(myId, i.conversation_id, { fixada: !p.fixada }) }]}
                right={[
                  { label: muted ? 'Activar som' : 'Silenciar', onPress: () => setChatPrefs(myId, i.conversation_id, { silenciadaAte: muted ? null : Date.now() + 8 * 3600_000 }) },
                  { label: p.cofre ? 'Tirar do Cofre' : 'Cofre', tone: 'accent', onPress: () => setChatPrefs(myId, i.conversation_id, { cofre: !p.cofre }) },
                ]}>
                <Row
                  left={<Avatar name={titleOf(i)} colour={i.is_group ? 1 : i.other_colour} group={i.is_group} />}
                  title={titleOf(i)}
                  subtitle={preview(i, myId, lastPlain[i.conversation_id], nameOf)}
                  onPress={() => { touchVault(); go('chat', 'conversation', { id: i.conversation_id, title: titleOf(i) }); }}
                  onLongPress={() => setMenu(i)}
                  right={
                    <View style={{ alignItems: 'flex-end', gap: 8, minWidth: 44 }}>
                      <T size={12} muted={!i.unread} style={i.unread ? { color: theme.accent } : undefined}>{quando(i.last_at)}</T>
                      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                        {p.fixada && <View accessibilityLabel={tChat('lista.fixada')}><Glyph name="pin" size={12} color={theme.accent} /></View>}
                        {muted && <T size={11} muted accessibilityLabel={tChat('lista.silenciada')}>{tChat('lista.sem_som')}</T>}
                        {i.unread > 0 && (
                          <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 8, backgroundColor: muted ? theme.muted : theme.accent, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tChat('lista.ler', { unread: i.unread })}>
                            <T size={12} weight="700" style={{ color: theme.accentInk }}>{i.unread > 99 ? '99+' : String(i.unread)}</T>
                          </View>
                        )}
                      </View>
                    </View>
                  }
                />
              </SwipeRow>
            );
          })}
        </View>
      )}
      {visible.length > 0 && <T size={12} muted>{tChat('lista.deslize_conversa_fixar_silenciar')}</T>}
      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        {menu && (
          <View style={{ gap: 4 }}>
            <T weight="700" size={18}>{titleOf(menu)}</T>
            <Row title={effectivePrefs(prefs[menu.conversation_id]).arquivada ? tChat('lista.tirar_arquivo') : tChat('lista.arquivar')} subtitle={tChat('lista.sai_lista_continua_receber')} onPress={() => { const m = menu; setMenu(null); setChatPrefs(myId, m.conversation_id, { arquivada: !prefs[m.conversation_id]?.arquivada }); }} />
            <Row title={tChat('lista.esconder_neste_telefone')} subtitle={tChat('lista.pode_voltar_mostra_la')} onPress={async () => { const m = menu; setMenu(null); setHidden(await hideConversation(m.conversation_id)); }} />
            {!menu.is_group && !!menu.other_id && <Row title={tChat('lista.bloquear_3', { v: menu.other_name ?? 'pessoa' })} onPress={() => { const m = menu; setMenu(null); block(m); }} />}
            <Row title={menu.is_group ? tChat('lista.sair_grupo_2') : tChat('lista.sair_conversa_2')} onPress={() => { const m = menu; setMenu(null); leave(m); }} />
          </View>
        )}
      </Sheet>
      <Attribution>{tChat('lista.mensagens_reaccoes_sondagens_autocolantes')}</Attribution>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Pesquisa local
// ---------------------------------------------------------------------------

const KINDS: { id: Doc['kind'] | 'todas'; nome: string }[] = [
  { id: 'todas', nome: 'Tudo' }, { id: 'foto', nome: 'Fotografias' }, { id: 'video', nome: 'Vídeos' }, { id: 'ficheiro', nome: 'Ficheiros' }, { id: 'ligacao', nome: 'Ligações' }, { id: 'voz', nome: 'Voz' },
];

export function SearchScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const prefs = useChatPrefs(myId);
  const vaultOpen = useVault();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Doc['kind'] | 'todas'>('todas');
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!myId) return;
    let live = true;
    (async () => {
      const list = await cachedInbox();
      const allowed = list.filter((i) => vaultOpen || !prefs[i.conversation_id]?.cofre);
      setTitles(Object.fromEntries(list.map((i) => [i.conversation_id, titleOf(i)])));
      const rows = await allPlain(myId, allowed.map((i) => i.conversation_id));
      const out: Doc[] = [];
      for (const r of rows) {
        const c = parseContent(r.p.x) ?? { k: 'texto' as const, t: r.p.t };
        if (['reacao', 'voto', 'visto', 'widget', 'fixar', 'apagar', 'edicao'].includes(c.k)) continue;
        out.push({ id: r.id, conversationId: r.cid, from: r.p.from, at: r.p.ts, text: c.k === 'anexo' ? `${c.t ?? ''} ${c.a.nome ?? ''}`.trim() || fallbackText(c) : fallbackText(c), kind: c.k === 'anexo' ? c.a.tipo : 'texto' });
      }
      if (live) setDocs(out);
    })().catch(() => setDocs([]));
    return () => { live = false; };
  }, [myId, vaultOpen, prefs]);

  const hits = useMemo(() => (docs ? search(docs, q, kind === 'todas' ? {} : { kind }, 100) : []), [docs, q, kind]);
  return (
    <Screen title={tChat('lista.pesquisar')}>
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder={tChat('lista.palavras_ou_frase_entre')} />
      <Chips>{KINDS.map((k) => <Chip key={k.nome} label={k.nome} active={kind === k.id} onPress={() => setKind(k.id)} />)}</Chips>
      <T size={12} muted>{vaultOpen ? tChat('lista.inclui_conversas_cofre') : tChat('lista.pesquisa_corre_so_neste')}</T>
      {docs === null ? <Loading label={tChat('lista.preparar_pesquisa')} /> : !q.trim() && kind === 'todas' ? (
        <EmptyState title={tChat('lista.pesquise_nas_suas_conversas')} hint={tChat('lista.mensagens_disponiveis_neste_telefone', { docsLength: docs.length })} />
      ) : hits.length === 0 ? <EmptyState title={tChat('lista.nada_encontrado')} hint={tChat('lista.experimente_outras_palavras_ou')} /> : (
        <Card>
          {hits.map((h) => {
            const sn = snippet(h.doc.text, h.ranges, 90);
            return (
              <Pressable key={`${h.doc.conversationId}:${h.doc.id}`} onPress={() => go('chat', 'conversation', { id: h.doc.conversationId, title: titles[h.doc.conversationId] })} accessibilityRole="button"
                style={{ paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T size={13} weight="700">{titles[h.doc.conversationId] ?? tChat('lista.conversa')}</T>
                  <T size={12} muted>{quando(new Date(h.doc.at).toISOString())}</T>
                </View>
                <T size={14}>
                  {(() => {
                    const parts: React.ReactNode[] = [];
                    let pos = 0;
                    sn.marks.forEach(([a, b], k) => { parts.push(sn.text.slice(pos, a)); parts.push(<T key={k} size={14} weight="700" style={{ color: theme.accent }}>{sn.text.slice(a, b)}</T>); pos = b; });
                    parts.push(sn.text.slice(pos));
                    return parts;
                  })()}
                </T>
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
