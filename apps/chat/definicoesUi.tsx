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
    <Screen title="Definições das Conversas">
      <SectionTitle>Protecção</SectionTitle>
      <Card>
        <Row title="Cifra ponta a ponta" subtitle={e2e.status === 'ready' ? (proto?.prekeys ? `Activa, com sigilo futuro. ${proto.sessions} sessões a dois e ${proto.groups} grupos com chaves próprias.` : 'Activa. O sigilo futuro liga-se quando o servidor for actualizado (migração 008).') : 'Ainda não activa neste telefone'} onPress={() => go('chat', 'security')} />
        <Row title="Dados guardados neste telefone" subtitle={protectedLocal === null ? 'A verificar' : protectedLocal ? 'Cifrados com uma chave do Android Keystore' : 'Sem cofre nesta versão: guardados sem cifra local. Actualize a app.'} />
        <Row title="Como funciona" subtitle="Um ecrã com o essencial" onPress={() => go('chat', 'intro')} />
      </Card>

      <SectionTitle>Privacidade</SectionTitle>
      <Card>
        <Interruptor title="Confirmações de leitura" subtitle={caps?.estados ? 'Desligadas, os outros não vêem quando lê, e também não vê quando eles lêem.' : 'Desligadas, os outros não vêem quando lê. Até o servidor ser actualizado, as conversas ficam marcadas como por ler neste telefone.'} value={settings.privacidade.leitura} onChange={(v) => set((x) => ({ ...x, privacidade: { ...x.privacidade, leitura: v } }))} />
        <Interruptor title="Mostrar que estou a escrever" subtitle={caps?.estados ? undefined : 'Disponível quando o servidor for actualizado.'} value={settings.privacidade.escrever} disabled={!caps?.estados} onChange={(v) => set((x) => ({ ...x, privacidade: { ...x.privacidade, escrever: v } }))} />
        <Interruptor title="Registar que vi os estados" subtitle="Desligado, quem publicou não sabe que viu." value={settings.privacidade.vistosEstados} onChange={(v) => set((x) => ({ ...x, privacidade: { ...x.privacidade, vistosEstados: v } }))} />
      </Card>

      <SectionTitle>Cofre</SectionTitle>
      <Card>
        <Row title={vaultOpen ? 'Fechar o Cofre' : 'Abrir o Cofre'} subtitle={`${vaultCount} ${vaultCount === 1 ? 'conversa escondida' : 'conversas escondidas'}. Abre com a impressão digital ou o PIN do FDAIE.`}
          onPress={async () => { if (vaultOpen) closeVault(); else { const r = await openVault(); if (!r.ok && r.message) alerta('Cofre', r.message); } }} />
        <T size={12} muted style={{ paddingVertical: 8 }}>As conversas do Cofre saem da lista e da pesquisa, têm sempre ecrã protegido e teclado incógnito, e as notificações não dizem de quem são.</T>
      </Card>

      <SectionTitle>Notificações</SectionTitle>
      <Card>
        <Interruptor title="Notificações" subtitle="Avisos locais, feitos no telefone. Sem serviços Google e sem o texto das mensagens." value={settings.notificacoes.activas} onChange={async (v) => { if (v && !(await askNotificationPermission())) alerta('Notificações', 'Autorize as notificações do NOTHING nas definições do Android.'); set((x) => ({ ...x, notificacoes: { ...x.notificacoes, activas: v } })); }} />
        <Interruptor title="Mostrar o nome de quem escreve" subtitle="O texto das mensagens nunca aparece na notificação. Com o telefone bloqueado, nunca mostra o nome." value={settings.notificacoes.mostrarNome} onChange={(v) => set((x) => ({ ...x, notificacoes: { ...x.notificacoes, mostrarNome: v } }))} />
        <Interruptor title="Vibrar" value={settings.notificacoes.vibrar} onChange={(v) => set((x) => ({ ...x, notificacoes: { ...x.notificacoes, vibrar: v } }))} />
        <Interruptor title="Receber em segundo plano" subtitle="Sem os serviços Google, a app tem de ficar ligada para saber de mensagens novas. Mantém uma notificação fixa e gasta mais bateria. Liga-se na próxima versão da app com o serviço em segundo plano." value={settings.notificacoes.segundoPlano} onChange={(v) => set((x) => ({ ...x, notificacoes: { ...x.notificacoes, segundoPlano: v } }))} />
      </Card>

      <SectionTitle>Armazenamento e dados</SectionTitle>
      <Card>
        {(['foto', 'video', 'voz', 'ficheiro'] as const).map((k) => (
          <View key={k} style={{ paddingVertical: 8, gap: 8 }}>
            <T size={14} weight="600">{`Transferir ${k === 'foto' ? 'fotografias' : k === 'video' ? 'vídeos' : k === 'voz' ? 'notas de voz' : 'ficheiros'} sozinho`}</T>
            <Chips>{AUTO.map((a) => <Chip key={a.id} label={a.nome} active={settings.armazenamento[k] === a.id} onPress={() => set((x) => ({ ...x, armazenamento: { ...x.armazenamento, [k]: a.id } }))} />)}</Chips>
          </View>
        ))}
        <View style={{ paddingVertical: 8, gap: 8 }}>
          <T size={14} weight="600">Qualidade ao enviar fotografias e vídeos</T>
          <Chips>
            <Chip label="Optimizada" active={settings.armazenamento.qualidade === 'optimizada'} onPress={() => set((x) => ({ ...x, armazenamento: { ...x.armazenamento, qualidade: 'optimizada' } }))} />
            <Chip label="Original" active={settings.armazenamento.qualidade === 'original'} onPress={() => set((x) => ({ ...x, armazenamento: { ...x.armazenamento, qualidade: 'original' } }))} />
          </Chips>
        </View>
        <Row title="Anexos decifrados neste telefone" subtitle={usage ? `${usage.files} ficheiros, ${formatBytes(usage.bytes)}` : 'A calcular'} right={<Button kind="ghost" label="Limpar" onPress={() => alerta('Limpar anexos?', 'Os anexos voltam a ser descarregados quando os abrir (enquanto estiverem no servidor).', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Limpar', style: 'destructive', onPress: async () => { await clearCache(); setUsage(await cacheUsage()); } }])} />} />
        {caps && !caps.media && <T size={12} muted style={{ paddingVertical: 8 }}>Os anexos ficam disponíveis quando o servidor for actualizado (migração 009 e função chatmedia).</T>}
      </Card>

      <SectionTitle>Cópia de segurança</SectionTitle>
      <Card>
        <Row title="Criar cópia cifrada" subtitle="Mensagens decifradas, autocolantes e definições, cifrados com uma frase-passe que só você sabe" onPress={() => setBackup('create')} />
        <Row title="Repor de uma cópia" onPress={() => setBackup('restore')} />
        <T size={12} muted style={{ paddingVertical: 8 }}>A cópia não inclui as chaves de cifra. Depois de repor noutro telefone, os contactos vêem que a sua chave mudou, como deve ser.</T>
      </Card>

      <SectionTitle>Aparência</SectionTitle>
      <Card>
        <View style={{ paddingVertical: 8, gap: 8 }}>
          <T size={14} weight="600">Tema das conversas</T>
          <T size={12} muted>Cada conversa também pode ter o seu tema, nas opções da conversa.</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Chips>
              <Chip label="O do FDAIE" active={!settings.aparencia.tema} onPress={() => set((x) => ({ ...x, aparencia: { ...x.aparencia, tema: null } }))} />
              {TEMAS.map((t) => <Chip key={t.id} label={t.nome} active={settings.aparencia.tema === t.id} onPress={() => set((x) => ({ ...x, aparencia: { ...x.aparencia, tema: t.id } }))} />)}
            </Chips>
          </ScrollView>
        </View>
      </Card>

      <SectionTitle>Dispositivos ligados</SectionTitle>
      <Card>
        <Row title="Usar noutro aparelho" subtitle="Planeado. Veja como vai funcionar." onPress={() => setDevices(true)} />
      </Card>
      <Attribution>As definições de privacidade e as conversas do Cofre ficam só neste telefone, cifradas.</Attribution>

      <BackupSheet mode={backup} onClose={() => setBackup('none')} myId={myId} />
      <Sheet visible={devices} onClose={() => setDevices(false)}>
        <ScrollView style={{ maxHeight: 520 }}>
          <View style={{ gap: 12 }}>
            <T weight="700" size={18}>Dispositivos ligados (plano)</T>
            <T size={14} style={{ lineHeight: 22 }}>Cada aparelho terá a sua própria chave de identidade, gerada nele e que nunca sai dele, como no WhatsApp e no Signal.</T>
            <T size={14} style={{ lineHeight: 22 }}>Para ligar um aparelho novo, o telefone principal lê um código QR mostrado no aparelho novo. O código leva uma chave temporária; os dois aparelhos combinam um segredo por X25519 e o telefone principal assina a chave do aparelho novo com a sua.</T>
            <T size={14} style={{ lineHeight: 22 }}>Quem lhe escreve cifra cada mensagem para todos os seus aparelhos (uma sessão de catraca dupla por aparelho). O histórico pode ser passado ao aparelho novo, cifrado, pelo telefone principal.</T>
            <T size={14} style={{ lineHeight: 22 }}>O número de segurança passa a cobrir a lista assinada dos seus aparelhos, para que um aparelho acrescentado sem autorização se note.</T>
            <T size={12} muted>Precisa de uma tabela de aparelhos no servidor e de mudanças na cifra. Não está activo nesta versão.</T>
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
      setMsg(`Cópia de ${new Date(o.criado).toLocaleDateString('pt-PT')} reposta. Reabra as conversas para ver o histórico.`);
    } catch (e) { setMsg(msgOf(e, 'Não foi possível repor.')); }
    finally { setBusy(false); }
  };

  return (
    <Sheet visible={mode !== 'none'} onClose={onClose}>
      <View style={{ gap: 12 }}>
        <T weight="700" size={18}>{mode === 'create' ? 'Criar cópia cifrada' : 'Repor de uma cópia'}</T>
        <Field label="Frase-passe" value={p1} onChangeText={setP1} secureTextEntry autoCapitalize="none" autoCorrect={false} helper={mode === 'create' ? 'Pelo menos 12 caracteres. Uma frase com várias palavras é fácil de lembrar.' : undefined} />
        {mode === 'create' && <Field label="Repetir" value={p2} onChangeText={setP2} secureTextEntry autoCapitalize="none" autoCorrect={false} error={problem && p1.length > 0 ? problem : null} />}
        {!!msg && <T size={13} accessibilityLiveRegion="polite">{msg}</T>}
        {busy ? <Loading label="Aguarde" /> : <Button label={mode === 'create' ? 'Criar e guardar' : 'Escolher ficheiro e repor'} onPress={mode === 'create' ? create : restore} disabled={mode === 'create' ? !!problem || !p2 : p1.length < 1} />}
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
    <Screen title="Fotografias e ficheiros" subtitle={typeof params.title === 'string' ? params.title : undefined}>
      <Chips>
        <Chip label="Fotografias e vídeos" active={tab === 'media'} onPress={() => setTab('media')} />
        <Chip label="Ficheiros e voz" active={tab === 'ficheiros'} onPress={() => setTab('ficheiros')} />
        <Chip label="Ligações" active={tab === 'ligacoes'} onPress={() => setTab('ligacoes')} />
      </Chips>
      {!!err && <T size={13}>{err}</T>}
      {rows === null ? <Loading /> : list.length === 0 ? <EmptyState title="Nada aqui" hint="Aparece o que foi decifrado neste telefone." /> : tab === 'media' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {list.map((r) => <GalleryTile key={r.key} a={r.a!} conversationId={id} onOpen={(uri) => setOpen({ a: r.a!, uri })} onError={setErr} />)}
        </View>
      ) : (
        <Card>
          {list.map((r) => r.link
            ? <Row key={r.key} title={r.link} subtitle={quando(new Date(r.at).toISOString())} onPress={() => openInside(r.link!)} />
            : <Row key={r.key} title={r.a!.nome ?? (r.a!.tipo === 'voz' ? 'Nota de voz' : 'Ficheiro')} subtitle={`${formatBytes(r.a!.tam)}, ${quando(new Date(r.at).toISOString())}`} onPress={async () => { try { openInside(await downloadAttachment(r.a!, id)); } catch (e) { setErr(msgOf(e, 'Não foi possível abrir.')); } }} />)}
        </Card>
      )}
      <Sheet visible={!!open} onClose={() => setOpen(null)} maxWidth={900}>
        {open && open.a.tipo === 'foto' && <Image source={{ uri: open.uri }} style={{ width: '100%', aspectRatio: open.a.w && open.a.h ? open.a.w / open.a.h : 1, borderRadius: 12 }} resizeMode="contain" />}
        {open && open.a.tipo === 'video' && <Button label="Abrir vídeo" onPress={() => openInside(open.uri)} />}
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
      accessibilityRole="imagebutton" accessibilityLabel={a.tipo === 'video' ? 'Vídeo' : 'Fotografia'}
      style={{ width: '32%', aspectRatio: 1, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' }}>
      {uri && a.tipo === 'foto' ? <Image source={{ uri }} style={StyleSheet.absoluteFill} /> : a.mini ? <Image source={{ uri: `data:image/jpeg;base64,${a.mini}` }} style={StyleSheet.absoluteFill} blurRadius={6} /> : null}
      {(!uri || a.tipo === 'video') && <T size={11} muted>{a.tipo === 'video' ? 'Vídeo' : 'Descarregar'}</T>}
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
        <Row title="Número de segurança" subtitle="Compare ao vivo para confirmar que fala com a pessoa certa" onPress={() => go('chat', 'safety', { userId, name })} />
        <Row title="Fotografias e ficheiros" subtitle={count === null ? undefined : `${count} neste telefone`} onPress={() => go('chat', 'gallery', { id: conversationId, title: name })} />
        <Row title="Silenciar" subtitle={isMuted(p) ? `Até ${new Date(p!.silenciadaAte!).toLocaleString('pt-PT')}` : 'Notificações ligadas'} onPress={() => setChatPrefs(myId, conversationId, { silenciadaAte: isMuted(p) ? null : Date.now() + (MUTE_OPTIONS[0].ms ?? 0) })} />
        <Row title={p?.cofre ? 'Tirar do Cofre' : 'Mover para o Cofre'} onPress={() => setChatPrefs(myId, conversationId, { cofre: !p?.cofre })} />
        <Row title="Tema da conversa" subtitle={temaPorId(p?.tema)?.nome ?? 'O do FDAIE'} onPress={() => go('chat', 'conversation', { id: conversationId })} />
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
    <Screen title="As suas conversas">
      <Dot size={30}>Só quem conversa lê.</Dot>
      <CifraNote texto={avisoSemCifra(e2e.status)} detalhe={AVISO_SEM_CIFRA_DETALHE} />
      <View style={{ gap: 20, marginTop: 8 }}>
        <Item n="1" t="Cifradas no telefone" d="Cada mensagem, fotografia, nota de voz, reacção ou voto é cifrado no seu telefone antes de sair. O servidor guarda apenas texto cifrado." />
        <Item n="2" t="Chaves que mudam a cada mensagem" d="Com a catraca dupla, cada mensagem usa uma chave nova que é apagada depois de usada. Mesmo que alguém roube o telefone amanhã, não lê o que já passou." />
        <Item n="3" t="Confirme com quem fala" d="O número de segurança compara-se ao vivo. Se a chave de alguém mudar, a app avisa antes de enviar." />
        <Item n="4" t="O que o servidor ainda sabe" d="Quem fala com quem, quando, e o tamanho aproximado. Não sabe o conteúdo nem o tipo de mensagem." />
      </View>
      <Button label="Percebi" onPress={done} />
    </Screen>
  );
}

