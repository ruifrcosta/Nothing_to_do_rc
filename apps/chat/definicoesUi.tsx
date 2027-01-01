// Conversas: definições, galeria de cada conversa, perfil de um contacto e introdução à cifra.
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { TEMAS, temaPorId } from '@nothing/core/temas';
import { openInside } from '@nothing/core/openInside';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SectionTitle, Sheet, T, alerta } from '@nothing/ui/componentes';
import { cachedInbox, serverCaps } from './backend';
import { AVISO_SEM_CIFRA_DETALHE, avisoSemCifra, useE2E } from './e2e';
import { Interruptor } from './pecas';
import { useChatPrefs, useSettings, updateSettings, setChatPrefs, loadPacks, savePack, loadChatPrefs, loadScheduled, saveScheduled, useVault, openVault, closeVault } from './loja';
import { BACKUP_ITERATIONS, formatBytes, isMuted, MUTE_OPTIONS, openBackup, passphraseProblem, sealBackup, type AutoDownload } from './definicoes';
import { allPlain, plainFor, protocolStatus, type Plain } from './sessoes';
import { localProtected, sealedSave } from './armazem';
import { parseContent, type Attachment } from './conteudo';
import { cacheUsage, clearCache, downloadAttachment, localCopy } from './media';
import { decodePack, encodePack } from './stickers';
import { cleanScheduled } from './agenda';
import { Avatar, CifraNote, msgOf, quando, useSessionValue } from './ui';
import { askNotificationPermission } from './notificacoes';
import { tChat } from './i18n';
import { formatDate, formatDateTime } from '@nothing/core/i18n';

const AUTO: { id: AutoDownload; nome: string }[] = [{ id: 'sempre', nome: 'Sempre' }, { id: 'wifi', nome: 'Só no Wi-Fi' }, { id: 'nunca', nome: 'Nunca' }];

export function SettingsScreen() {
  const { go } = useNav();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const settings = useSettings();
  const e2e = useE2E();
  const vaultOpen = useVault();
  const prefs = useChatPrefs(myId);
  const [caps, setCaps] = useState<{ prekeys?: boolean; media?: boolean; estados?: boolean; e2e: boolean } | null>(null);
  const [usage, setUsage] = useState<{ files: number; bytes: number } | null>(null);
  const [proto, setProto] = useState<{ prekeys: boolean; sessions: number; groups: number } | null>(null);
  const [protectedLocal, setProtectedLocal] = useState<boolean | null>(null);
  const [backup, setBackup] = useState<'none' | 'create' | 'restore'>('none');
  const [devices, setDevices] = useState(false);

  useEffect(() => {
    serverCaps().then(setCaps).catch(() => {});
    cacheUsage().then(setUsage).catch(() => {});
    if (myId) { protocolStatus(myId).then(setProto).catch(() => {}); localProtected(myId).then(setProtectedLocal).catch(() => {}); }
  }, [myId]);

  const set = (fn: Parameters<typeof updateSettings>[0]) => updateSettings(fn);
  const vaultCount = Object.values(prefs).filter((p) => p.cofre).length;

  return (
    <Screen title={tChat('definicoesui.definicoes_conversas')}>
      <SectionTitle>{tChat('definicoesui.proteccao')}</SectionTitle>
      <Card>
        <Row title={tChat('definicoesui.cifra_ponta_ponta')} subtitle={e2e.status === 'ready' ? (proto?.prekeys ? tChat('definicoesui.activa_sigilo_futuro_sessoes', { sessions: proto.sessions, groups: proto.groups }) : tChat('definicoesui.activa_sigilo_futuro_liga')) : tChat('definicoesui.ainda_nao_activa_neste')} onPress={() => go('chat', 'security')} />
        <Row title={tChat('definicoesui.dados_guardados_neste_telefone')} subtitle={protectedLocal === null ? tChat('definicoesui.verificar') : protectedLocal ? tChat('definicoesui.cifrados_chave_android_keystore') : tChat('definicoesui.sem_cofre_nesta_versao')} />
        <Row title={tChat('definicoesui.como_funciona')} subtitle={tChat('definicoesui.ecra_essencial')} onPress={() => go('chat', 'intro')} />
      </Card>

      <SectionTitle>{tChat('definicoesui.privacidade')}</SectionTitle>
      <Card>
        <Interruptor title={tChat('definicoesui.confirmacoes_leitura')} subtitle={caps?.estados ? tChat('definicoesui.desligadas_outros_nao_veem') : tChat('definicoesui.desligadas_outros_nao_veem_2')} value={settings.privacidade.leitura} onChange={(v) => set((x) => ({ ...x, privacidade: { ...x.privacidade, leitura: v } }))} />
        <Interruptor title={tChat('definicoesui.mostrar_estou_escrever')} subtitle={caps?.estados ? undefined : tChat('definicoesui.disponivel_quando_servidor_for')} value={settings.privacidade.escrever} disabled={!caps?.estados} onChange={(v) => set((x) => ({ ...x, privacidade: { ...x.privacidade, escrever: v } }))} />
        <Interruptor title={tChat('definicoesui.registar_vi_estados')} subtitle={tChat('definicoesui.desligado_quem_publicou_nao')} value={settings.privacidade.vistosEstados} onChange={(v) => set((x) => ({ ...x, privacidade: { ...x.privacidade, vistosEstados: v } }))} />
      </Card>

      <SectionTitle>{tChat('definicoesui.cofre')}</SectionTitle>
      <Card>
        <Row title={vaultOpen ? tChat('definicoesui.fechar_cofre') : tChat('definicoesui.abrir_cofre')} subtitle={tChat('definicoesui.abre_impressao_digital_ou', { vaultCount, v: vaultCount === 1 ? tChat('definicoesui.conversa_escondida') : tChat('definicoesui.conversas_escondidas') })}
          onPress={async () => { if (vaultOpen) closeVault(); else { const r = await openVault(); if (!r.ok && r.message) alerta(tChat('definicoesui.cofre'), r.message); } }} />
        <T size={12} muted style={{ paddingVertical: 8 }}>{tChat('definicoesui.conversas_cofre_saem_lista')}</T>
      </Card>

      <SectionTitle>{tChat('definicoesui.notificacoes')}</SectionTitle>
      <Card>
        <Interruptor title={tChat('definicoesui.notificacoes')} subtitle={tChat('definicoesui.avisos_locais_feitos_telefone')} value={settings.notificacoes.activas} onChange={async (v) => { if (v && !(await askNotificationPermission())) alerta(tChat('definicoesui.notificacoes'), tChat('definicoesui.autorize_notificacoes_nothing_nas')); set((x) => ({ ...x, notificacoes: { ...x.notificacoes, activas: v } })); }} />
        <Interruptor title={tChat('definicoesui.mostrar_nome_quem_escreve')} subtitle={tChat('definicoesui.texto_mensagens_nunca_aparece')} value={settings.notificacoes.mostrarNome} onChange={(v) => set((x) => ({ ...x, notificacoes: { ...x.notificacoes, mostrarNome: v } }))} />
        <Interruptor title={tChat('definicoesui.vibrar')} value={settings.notificacoes.vibrar} onChange={(v) => set((x) => ({ ...x, notificacoes: { ...x.notificacoes, vibrar: v } }))} />
        <Interruptor title={tChat('definicoesui.receber_segundo_plano')} subtitle={tChat('definicoesui.sem_servicos_google_app')} value={settings.notificacoes.segundoPlano} onChange={(v) => set((x) => ({ ...x, notificacoes: { ...x.notificacoes, segundoPlano: v } }))} />
      </Card>

      <SectionTitle>{tChat('definicoesui.armazenamento_dados')}</SectionTitle>
      <Card>
        {(['foto', 'video', 'voz', 'ficheiro'] as const).map((k) => (
          <View key={k} style={{ paddingVertical: 8, gap: 8 }}>
            <T size={14} weight="600">{tChat('definicoesui.transferir_sozinho', { v: k === 'foto' ? 'fotografias' : k === 'video' ? tChat('definicoesui.videos') : k === 'voz' ? tChat('definicoesui.notas_voz') : 'ficheiros' })}</T>
            <Chips>{AUTO.map((a) => <Chip key={a.id} label={a.nome} active={settings.armazenamento[k] === a.id} onPress={() => set((x) => ({ ...x, armazenamento: { ...x.armazenamento, [k]: a.id } }))} />)}</Chips>
          </View>
        ))}
        <View style={{ paddingVertical: 8, gap: 8 }}>
          <T size={14} weight="600">{tChat('definicoesui.qualidade_ao_enviar_fotografias')}</T>
          <Chips>
            <Chip label={tChat('definicoesui.optimizada')} active={settings.armazenamento.qualidade === 'optimizada'} onPress={() => set((x) => ({ ...x, armazenamento: { ...x.armazenamento, qualidade: 'optimizada' } }))} />
            <Chip label={tChat('definicoesui.original')} active={settings.armazenamento.qualidade === 'original'} onPress={() => set((x) => ({ ...x, armazenamento: { ...x.armazenamento, qualidade: 'original' } }))} />
          </Chips>
        </View>
        <Row title={tChat('definicoesui.anexos_decifrados_neste_telefone')} subtitle={usage ? `${usage.files} ficheiros, ${formatBytes(usage.bytes)}` : tChat('definicoesui.calcular')} right={<Button kind="ghost" label={tChat('definicoesui.limpar')} onPress={() => alerta(tChat('definicoesui.limpar_anexos'), tChat('definicoesui.anexos_voltam_ser_descarregados'), [{ text: tChat('definicoesui.cancelar'), style: 'cancel' }, { text: tChat('definicoesui.limpar'), style: 'destructive', onPress: async () => { await clearCache(); setUsage(await cacheUsage()); } }])} />} />
        {caps && !caps.media && <T size={12} muted style={{ paddingVertical: 8 }}>{tChat('definicoesui.anexos_ficam_disponiveis_quando')}</T>}
      </Card>

      <SectionTitle>{tChat('definicoesui.copia_seguranca')}</SectionTitle>
      <Card>
        <Row title={tChat('definicoesui.criar_copia_cifrada')} subtitle={tChat('definicoesui.mensagens_decifradas_autocolantes_definicoes')} onPress={() => setBackup('create')} />
        <Row title={tChat('definicoesui.repor_copia')} onPress={() => setBackup('restore')} />
        <T size={12} muted style={{ paddingVertical: 8 }}>{tChat('definicoesui.copia_nao_inclui_chaves')}</T>
      </Card>

      <SectionTitle>{tChat('definicoesui.aparencia')}</SectionTitle>
      <Card>
        <View style={{ paddingVertical: 8, gap: 8 }}>
          <T size={14} weight="600">{tChat('definicoesui.tema_conversas')}</T>
          <T size={12} muted>{tChat('definicoesui.cada_conversa_tambem_pode')}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Chips>
              <Chip label={tChat('definicoesui.fdaie')} active={!settings.aparencia.tema} onPress={() => set((x) => ({ ...x, aparencia: { ...x.aparencia, tema: null } }))} />
              {TEMAS.map((t) => <Chip key={t.id} label={t.nome} active={settings.aparencia.tema === t.id} onPress={() => set((x) => ({ ...x, aparencia: { ...x.aparencia, tema: t.id } }))} />)}
            </Chips>
          </ScrollView>
        </View>
      </Card>

      <SectionTitle>{tChat('definicoesui.dispositivos_ligados')}</SectionTitle>
      <Card>
        <Row title={tChat('definicoesui.usar_noutro_aparelho')} subtitle={tChat('definicoesui.planeado_veja_como_vai')} onPress={() => setDevices(true)} />
      </Card>
      <Attribution>{tChat('definicoesui.definicoes_privacidade_conversas_cofre')}</Attribution>

      <BackupSheet mode={backup} onClose={() => setBackup('none')} myId={myId} />
      <Sheet visible={devices} onClose={() => setDevices(false)}>
        <ScrollView style={{ maxHeight: 520 }}>
          <View style={{ gap: 12 }}>
            <T weight="700" size={18}>{tChat('definicoesui.dispositivos_ligados_plano')}</T>
            <T size={14} style={{ lineHeight: 22 }}>{tChat('definicoesui.cada_aparelho_tera_sua')}</T>
            <T size={14} style={{ lineHeight: 22 }}>{tChat('definicoesui.ligar_aparelho_novo_telefone')}</T>
            <T size={14} style={{ lineHeight: 22 }}>{tChat('definicoesui.quem_lhe_escreve_cifra')}</T>
            <T size={14} style={{ lineHeight: 22 }}>{tChat('definicoesui.numero_seguranca_passa_cobrir')}</T>
            <T size={12} muted>{tChat('definicoesui.precisa_tabela_aparelhos_servidor')}</T>
          </View>
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

function BackupSheet({ mode, onClose, myId }: { mode: 'none' | 'create' | 'restore'; onClose: () => void; myId: string }) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { setP1(''); setP2(''); setMsg(''); }, [mode]);
  const problem = mode === 'create' ? passphraseProblem(p1) ?? (p2 && p1 !== p2 ? 'As frases-passe não coincidem.' : null) : null;

  const create = async () => {
    if (problem || p1 !== p2) return setMsg(problem ?? 'Repita a frase-passe.');
    setBusy(true); setMsg('A cifrar a cópia. Pode demorar alguns segundos.');
    try {
      const inbox = await cachedInbox();
      const rows = await allPlain(myId, inbox.map((i) => i.conversation_id));
      const plain: Record<string, Record<string, Plain>> = {};
      for (const r of rows) (plain[r.cid] ??= {})[r.id] = r.p;
      const data = { v: 1, plain, packs: (await loadPacks(myId)).map(encodePack), prefs: await loadChatPrefs(myId), agenda: await loadScheduled(myId) };
      await new Promise((r) => setTimeout(r, 50));
      const file = sealBackup(data, p1, BACKUP_ITERATIONS);
      const perm = await FS.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!perm.granted) { setMsg('Escolha uma pasta para guardar a cópia.'); return; }
      const name = `conversas-copia-${new Date().toISOString().slice(0, 10)}`;
      const uri = await FS.StorageAccessFramework.createFileAsync(perm.directoryUri, name, 'application/octet-stream');
      await FS.writeAsStringAsync(uri, file);
      setMsg(`Cópia guardada (${Math.round(file.length / 1024)} KB). Guarde a frase-passe: sem ela, a cópia não pode ser aberta.`);
    } catch (e) { setMsg(msgOf(e, 'Não foi possível criar a cópia.')); }
    finally { setBusy(false); }
  };

  const restore = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (r.canceled) return;
      const raw = await FS.readAsStringAsync(r.assets[0].uri);
      setMsg('A abrir a cópia.');
      await new Promise((res) => setTimeout(res, 50));
      const o = openBackup(raw, p1);
      if (!o.ok) { setMsg(o.reason === 'frase' ? 'Frase-passe errada.' : 'O ficheiro não é uma cópia das Conversas.'); return; }
      const d = o.data as any;
      for (const [cid, entries] of Object.entries((d?.plain ?? {}) as Record<string, Record<string, Plain>>)) {
        const cur = await plainFor(myId, cid);
        await sealedSave(myId, `plain:${cid}`, { ...entries, ...cur });
      }
      for (const raw2 of (d?.packs ?? []) as string[]) { const p = decodePack(raw2); if (p) await savePack(myId, p); }
      for (const [cid, p] of Object.entries((d?.prefs ?? {}) as Record<string, any>)) await setChatPrefs(myId, cid, p);
      const ag = cleanScheduled(d?.agenda);
      if (ag.length) await saveScheduled(myId, (cur) => [...cur, ...ag.filter((x) => !cur.some((y) => y.id === x.id))]);
      setMsg(`Cópia de ${formatDate(new Date(o.criado), { day: 'numeric', month: 'long', year: 'numeric' })} reposta. Reabra as conversas para ver o histórico.`);
    } catch (e) { setMsg(msgOf(e, 'Não foi possível repor.')); }
    finally { setBusy(false); }
  };

  return (
    <Sheet visible={mode !== 'none'} onClose={onClose}>
      <View style={{ gap: 12 }}>
        <T weight="700" size={18}>{mode === 'create' ? tChat('definicoesui.criar_copia_cifrada') : tChat('definicoesui.repor_copia')}</T>
        <Field label={tChat('definicoesui.frase_passe')} value={p1} onChangeText={setP1} secureTextEntry autoCapitalize="none" autoCorrect={false} helper={mode === 'create' ? tChat('definicoesui.pelo_menos_12_caracteres') : undefined} />
        {mode === 'create' && <Field label={tChat('definicoesui.repetir')} value={p2} onChangeText={setP2} secureTextEntry autoCapitalize="none" autoCorrect={false} error={problem && p1.length > 0 ? problem : null} />}
        {!!msg && <T size={13} accessibilityLiveRegion="polite">{msg}</T>}
        {busy ? <Loading label={tChat('definicoesui.aguarde')} /> : <Button label={mode === 'create' ? tChat('definicoesui.criar_guardar') : tChat('definicoesui.escolher_ficheiro_repor')} onPress={mode === 'create' ? create : restore} disabled={mode === 'create' ? !!problem || !p2 : p1.length < 1} />}
      </View>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Galeria de uma conversa
// ---------------------------------------------------------------------------

export function GalleryScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const id = typeof params.id === 'string' ? params.id : '';
  const [tab, setTab] = useState<'media' | 'ficheiros' | 'ligacoes'>('media');
  const [rows, setRows] = useState<{ key: string; at: number; a?: Attachment; link?: string; text?: string }[] | null>(null);
  const [open, setOpen] = useState<{ a: Attachment; uri: string } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!myId || !id) return;
    plainFor(myId, id).then((c) => {
      const out: { key: string; at: number; a?: Attachment; link?: string; text?: string }[] = [];
      for (const [k, p] of Object.entries(c)) {
        const ct = parseContent(p.x);
        if (ct?.k === 'anexo' && !ct.vo) out.push({ key: k, at: p.ts, a: ct.a, text: ct.t });
        for (const m of p.t.match(/https?:\/\/\S+/g) ?? []) out.push({ key: `${k}:${m}`, at: p.ts, link: m, text: p.t });
      }
      setRows(out.sort((a, b) => b.at - a.at));
    }).catch(() => setRows([]));
  }, [myId, id]);
  const list = (rows ?? []).filter((r) => (tab === 'media' ? r.a && (r.a.tipo === 'foto' || r.a.tipo === 'video') : tab === 'ficheiros' ? r.a && (r.a.tipo === 'ficheiro' || r.a.tipo === 'voz') : !!r.link));
  return (
    <Screen title={tChat('definicoesui.fotografias_ficheiros')} subtitle={typeof params.title === 'string' ? params.title : undefined}>
      <Chips>
        <Chip label={tChat('definicoesui.fotografias_videos')} active={tab === 'media'} onPress={() => setTab('media')} />
        <Chip label={tChat('definicoesui.ficheiros_voz')} active={tab === 'ficheiros'} onPress={() => setTab('ficheiros')} />
        <Chip label={tChat('definicoesui.ligacoes')} active={tab === 'ligacoes'} onPress={() => setTab('ligacoes')} />
      </Chips>
      {!!err && <T size={13}>{err}</T>}
      {rows === null ? <Loading /> : list.length === 0 ? <EmptyState title={tChat('definicoesui.nada_aqui')} hint={tChat('definicoesui.aparece_foi_decifrado_neste')} /> : tab === 'media' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {list.map((r) => <GalleryTile key={r.key} a={r.a!} conversationId={id} onOpen={(uri) => setOpen({ a: r.a!, uri })} onError={setErr} />)}
        </View>
      ) : (
        <Card>
          {list.map((r) => r.link
            ? <Row key={r.key} title={r.link} subtitle={quando(new Date(r.at).toISOString())} onPress={() => openInside(r.link!)} />
            : <Row key={r.key} title={r.a!.nome ?? (r.a!.tipo === 'voz' ? tChat('definicoesui.nota_voz') : tChat('definicoesui.ficheiro'))} subtitle={`${formatBytes(r.a!.tam)}, ${quando(new Date(r.at).toISOString())}`} onPress={async () => { try { openInside(await downloadAttachment(r.a!, id)); } catch (e) { setErr(msgOf(e, 'Não foi possível abrir.')); } }} />)}
        </Card>
      )}
      <Sheet visible={!!open} onClose={() => setOpen(null)} maxWidth={900}>
        {open && open.a.tipo === 'foto' && <Image source={{ uri: open.uri }} style={{ width: '100%', aspectRatio: open.a.w && open.a.h ? open.a.w / open.a.h : 1, borderRadius: 12 }} resizeMode="contain" />}
        {open && open.a.tipo === 'video' && <Button label={tChat('definicoesui.abrir_video')} onPress={() => openInside(open.uri)} />}
      </Sheet>
      <View style={{ height: 1, backgroundColor: theme.line, opacity: 0 }} />
    </Screen>
  );
}

function GalleryTile({ a, conversationId, onOpen, onError }: { a: Attachment; conversationId: string; onOpen: (uri: string) => void; onError: (m: string) => void }) {
  const { theme } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => { localCopy(a).then(setUri); }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Pressable onPress={async () => { try { const u = uri ?? (await downloadAttachment(a, conversationId)); setUri(u); onOpen(u); } catch (e) { onError(msgOf(e, 'Não foi possível abrir.')); } }}
      accessibilityRole="imagebutton" accessibilityLabel={a.tipo === 'video' ? tChat('definicoesui.video') : tChat('definicoesui.fotografia')}
      style={{ width: '32%', aspectRatio: 1, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' }}>
      {uri && a.tipo === 'foto' ? <Image source={{ uri }} style={StyleSheet.absoluteFill} /> : a.mini ? <Image source={{ uri: `data:image/jpeg;base64,${a.mini}` }} style={StyleSheet.absoluteFill} blurRadius={6} /> : null}
      {(!uri || a.tipo === 'video') && <T size={11} muted>{a.tipo === 'video' ? tChat('definicoesui.video') : tChat('definicoesui.descarregar')}</T>}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Perfil de um contacto
// ---------------------------------------------------------------------------

export function ContactScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const userId = typeof params.userId === 'string' ? params.userId : '';
  const name = typeof params.name === 'string' ? params.name : 'Contacto';
  const conversationId = typeof params.conversationId === 'string' ? params.conversationId : '';
  const prefs = useChatPrefs(myId);
  const p = prefs[conversationId];
  const [count, setCount] = useState<number | null>(null);
  const [colour, setColour] = useState(2);
  useEffect(() => {
    cachedInbox().then((l) => { const i = l.find((x) => x.other_id === userId); if (i?.other_colour != null) setColour(i.other_colour); });
    if (myId && conversationId) plainFor(myId, conversationId).then((c) => setCount(Object.values(c).filter((x) => parseContent(x.x)?.k === 'anexo').length));
  }, [myId, userId, conversationId]);
  return (
    <Screen title={name}>
      <View style={{ alignItems: 'center', gap: 12, paddingVertical: 12 }}>
        <Avatar name={name} colour={colour} size={96} />
        <Dot size={28}>{name}</Dot>
      </View>
      <Card>
        <Row title={tChat('definicoesui.numero_seguranca')} subtitle={tChat('definicoesui.compare_ao_vivo_confirmar')} onPress={() => go('chat', 'safety', { userId, name })} />
        <Row title={tChat('definicoesui.fotografias_ficheiros')} subtitle={count === null ? undefined : tChat('definicoesui.neste_telefone', { count })} onPress={() => go('chat', 'gallery', { id: conversationId, title: name })} />
        <Row title={tChat('definicoesui.silenciar')} subtitle={isMuted(p) ? tChat('definicoesui.ate', { v: formatDateTime(new Date(p!.silenciadaAte!), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) }) : tChat('definicoesui.notificacoes_ligadas')} onPress={() => setChatPrefs(myId, conversationId, { silenciadaAte: isMuted(p) ? null : Date.now() + (MUTE_OPTIONS[0].ms ?? 0) })} />
        <Row title={p?.cofre ? tChat('definicoesui.tirar_cofre') : tChat('definicoesui.mover_cofre')} onPress={() => setChatPrefs(myId, conversationId, { cofre: !p?.cofre })} />
        <Row title={tChat('definicoesui.tema_conversa')} subtitle={temaPorId(p?.tema)?.nome ?? tChat('definicoesui.fdaie')} onPress={() => go('chat', 'conversation', { id: conversationId })} />
      </Card>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Introdução: a cifra num só ecrã
// ---------------------------------------------------------------------------

export function IntroScreen() {
  const { theme } = useTheme();
  const { back } = useNav();
  const e2e = useE2E();
  const done = async () => { await updateSettings((x) => ({ ...x, introVista: true })); back(); };
  const Item = ({ n, t, d }: { n: string; t: string; d: string }) => (
    <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}><T weight="700" style={{ color: theme.accentInk }}>{n}</T></View>
      <View style={{ flex: 1 }}><T weight="700">{t}</T><T size={14} muted style={{ lineHeight: 21 }}>{d}</T></View>
    </View>
  );
  return (
    <Screen title={tChat('definicoesui.suas_conversas')}>
      <Dot size={30}>{tChat('definicoesui.so_quem_conversa_le')}</Dot>
      <CifraNote texto={avisoSemCifra(e2e.status)} detalhe={AVISO_SEM_CIFRA_DETALHE()} />
      <View style={{ gap: 20, marginTop: 8 }}>
        <Item n="1" t="Cifradas no telefone" d="Cada mensagem, fotografia, nota de voz, reacção ou voto é cifrado no seu telefone antes de sair. O servidor guarda apenas texto cifrado." />
        <Item n="2" t="Chaves que mudam a cada mensagem" d="Com a catraca dupla, cada mensagem usa uma chave nova que é apagada depois de usada. Mesmo que alguém roube o telefone amanhã, não lê o que já passou." />
        <Item n="3" t="Confirme com quem fala" d="O número de segurança compara-se ao vivo. Se a chave de alguém mudar, a app avisa antes de enviar." />
        <Item n="4" t="O que o servidor ainda sabe" d="Quem fala com quem, quando, e o tamanho aproximado. Não sabe o conteúdo nem o tipo de mensagem." />
      </View>
      <Button label={tChat('definicoesui.percebi')} onPress={done} />
    </Screen>
  );
}

