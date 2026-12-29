import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { registerModule } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { load } from '@nothing/core/storage';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Screen, SearchField, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { Group, Labeled, fmtDateTime } from '@nothing/services/productivity/shared';
import { GlyphButton } from '@nothing/services/productivity/taskUi';
import { useNotes } from '@nothing/services/productivity/notesStore';
import {
  PDF_MISSING, SOURCE_LABEL, cachedThumb, createPdf, listPdfs, onPdfsChanged, pdfAvailable, sharePdf, storeThumb, textToHtml, type PdfFile,
} from '@nothing/services/pdf/native';
import { usePdfViewerLink } from '@nothing/services/pdf/useViewer';
import { cmdJs, parseMsg, viewerHtml, type ViewerCmd } from './viewer';
import { downloadPdf, importFromPhone, listLocal, prepareFeed, type Download, type Feed } from './files';
import { MAX_THUMB_BYTES, cleanPdfUrl, fmtBytes } from './logic';
import { PdfViewer, BASE_URL, allowLoad, lastKey } from './viewerScreen';
import { PdfError, PdfThumb, Progress, RenameSheet, SkeletonRows, confirmDelete, docLabel, localToFile, type Doc } from './ui';
import './tools';

/*
 * PDF: ver, criar e partilhar documentos sem sair do NOTHING. Os PDF abrem no visualizador interno
 * (pdf.js numa WebView, ficheiro enviado aos pedaços). Também abre PDF a partir de um endereço da
 * Internet, que fica guardado no telefone. Nenhum documento abre noutra app.
 */

const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { injectJavaScript(js: string): void };
type LastRead = Record<string, { page: number; total: number; at: number }>;

function useDocs() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const refresh = useCallback(() => {
    setRefreshing(true);
    Promise.all([listPdfs(), listLocal().catch(() => [])]).then(([files, local]) => {
      if (!alive.current) return;
      const all: Doc[] = [...files.map((file) => ({ file, local: null })), ...local.map((l) => ({ file: localToFile(l), local: l }))]
        .sort((a, b) => b.file.createdAt - a.file.createdAt);
      setDocs(all);
      setError(false);
    }).catch(() => { if (alive.current) { setDocs((x) => x ?? []); setError(true); } })
      .finally(() => { if (alive.current) setRefreshing(false); });
  }, []);
  useEffect(() => { refresh(); return onPdfsChanged(refresh); }, [refresh]);
  return { docs, refresh, error, refreshing };
}

type Thumb = { uri: string; pages: number } | null;

/**
 * Gera as miniaturas da primeira página numa WebView escondida, um ficheiro de cada vez, enviado aos
 * pedaços, e guarda-as na cache do telefone. Ficheiros grandes ficam com o símbolo em vez da imagem.
 * Se a WebView fechar por falta de memória, volta a abrir (no máximo duas vezes) e salta esse ficheiro.
 */
function useThumbs(files: PdfFile[] | null) {
  const { theme } = useTheme();
  const [thumbs, setThumbs] = useState<Record<string, Thumb>>({});
  const queue = useRef<PdfFile[]>([]);
  const current = useRef<PdfFile | null>(null);
  const feed = useRef<{ token: number; f: Feed | null }>({ token: 0, f: null });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const web = useRef<WebViewRef | null>(null);
  const alive = useRef(true);
  const [ready, setReady] = useState(false);
  const [libFailed, setLibFailed] = useState(false);
  const [restarts, setRestarts] = useState(0);
  const html = useMemo(() => viewerHtml('miniatura', { bg: '#ffffff', ink: '#111111', muted: '#777777', line: '#dddddd', accent: theme.accent }), [theme.accent]);
  const send = (cmd: ViewerCmd) => { try { web.current?.injectJavaScript(cmdJs(cmd)); } catch {} };

  const finish = useCallback((f: PdfFile, v: Thumb) => {
    clearTimeout(timer.current);
    feed.current.token++;
    feed.current.f = null;
    current.current = null;
    if (alive.current) setThumbs((t) => ({ ...t, [f.id]: v }));
  }, []);

  const next = useCallback(async () => {
    if (current.current || !ready || !web.current) return;
    const f = queue.current.shift();
    if (!f) return;
    current.current = f;
    if ((f.bytes ?? 0) > MAX_THUMB_BYTES) { finish(f, null); return; }
    const token = ++feed.current.token;
    timer.current = setTimeout(() => finish(f, null), 25000);
    send({ c: 'begin' });
    const r = await prepareFeed(f.uri, MAX_THUMB_BYTES);
    if (feed.current.token !== token) return;
    if (r.kind === 'error') { finish(f, null); return; }
    if (r.kind === 'whole') { r.parts.forEach((part, i) => send({ c: 'chunk', part, last: i === r.parts.length - 1 })); return; }
    feed.current.f = r;
    r.read(0).then((part) => { if (feed.current.token === token) send({ c: 'part', i: 0, part }); }).catch(() => finish(f, null));
  }, [ready, finish]);

  useEffect(() => {
    if (!files) return;
    let live = true;
    (async () => {
      const found: Record<string, Thumb> = {};
      const missing: PdfFile[] = [];
      for (const f of files) {
        const c = await cachedThumb(f).catch(() => null);
        if (c) found[f.id] = c; else missing.push(f);
      }
      if (!live) return;
      setThumbs((t) => ({ ...t, ...found }));
      queue.current = missing.slice(0, 40);
      next();
    })();
    return () => { live = false; };
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (ready) next(); }, [ready, thumbs, next]);
  useEffect(() => () => { alive.current = false; clearTimeout(timer.current); feed.current.token++; }, []);

  const onMessage = async (e: { nativeEvent: { data: string } }) => {
    const m = parseMsg(e.nativeEvent.data);
    if (!m) return;
    const f = current.current;
    if (m.type === 'ready') setReady(true);
    else if (m.type === 'got') {
      const r = feed.current.f;
      if (!r || r.kind !== 'parts' || !f) return;
      const token = feed.current.token;
      if (m.i + 1 < r.total) r.read(m.i + 1).then((part) => { if (feed.current.token === token) send({ c: 'part', i: m.i + 1, part }); }).catch(() => finish(f, null));
      else { feed.current.f = null; send({ c: 'end' }); }
    } else if (m.type === 'error' && m.code === 'lib') { setLibFailed(true); queue.current = []; if (f) finish(f, null); }
    else if (m.type === 'error') { if (f) finish(f, null); }
    else if (m.type === 'thumb' && f) {
      const path = await storeThumb(f, m.url, m.pages).catch(() => null);
      finish(f, { uri: path ?? m.url, pages: m.pages });
    }
  };

  const onCrash = () => {
    setReady(false);
    const f = current.current;
    if (f) finish(f, null);
    if (restarts < 2) setRestarts((n) => n + 1); else queue.current = [];
  };

  const worker = files && files.length > 0 && !libFailed && (restarts < 3) ? (
    <View style={{ position: 'absolute', width: 2, height: 2, opacity: 0, overflow: 'hidden' }} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <WebView key={restarts} ref={web} source={{ html, baseUrl: BASE_URL }} originWhitelist={['*']} javaScriptEnabled domStorageEnabled cacheEnabled cacheMode="LOAD_CACHE_ELSE_NETWORK"
        setSupportMultipleWindows={false} onRenderProcessGone={onCrash} onContentProcessDidTerminate={onCrash}
        onMessage={onMessage} onShouldStartLoadWithRequest={allowLoad} style={{ width: 300, height: 400 }} />
    </View>
  ) : null;
  return { thumbs, worker };
}

/** Abrir um PDF a partir de um endereço da Internet: descarrega para o telefone e abre aqui. */
function OpenUrlSheet({ visible, onClose, onOpened }: { visible: boolean; onClose: () => void; onOpened: (d: Doc) => void }) {
  const [url, setUrl] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const task = useRef<Download | null>(null);
  useEffect(() => () => task.current?.cancel(), []);
  const clean = cleanPdfUrl(url);
  const close = () => { task.current?.cancel(); task.current = null; setBusy(false); setProgress(null); setError(''); onClose(); };
  const go = async () => {
    if (!clean || busy) return;
    setBusy(true);
    setError('');
    setProgress(null);
    const t = downloadPdf(clean, setProgress);
    task.current = t;
    try {
      const f = await t.promise;
      if (task.current !== t) return;
      task.current = null;
      setBusy(false);
      setUrl('');
      tap('success');
      onOpened({ file: localToFile(f), local: f });
    } catch (e) {
      if (task.current !== t) return;
      task.current = null;
      setBusy(false);
      setError(e instanceof Error && e.message && e.message !== 'Cancelado.' ? e.message : 'Não foi possível descarregar o documento.');
    }
  };
  return (
    <Sheet visible={visible} onClose={close}>
      <Dot size={22}>Abrir de um endereço</Dot>
      <T size={13} muted style={{ lineHeight: 19 }}>O PDF é descarregado para o telefone e abre aqui no NOTHING. Só endereços https.</T>
      <Field value={url} onChangeText={(v) => { setUrl(v); setError(''); }} placeholder="https://exemplo.ao/documento.pdf" autoCapitalize="none" autoCorrect={false} keyboardType="url"
        returnKeyType="go" onSubmitEditing={go} editable={!busy} accessibilityLabel="Endereço do PDF" error={url && !clean ? 'Endereço inválido. Use um endereço https completo.' : undefined} />
      {busy && (
        <View style={{ gap: 6 }}>
          <T size={13} muted>{progress !== null ? `A descarregar, ${Math.round(progress * 100)}%` : 'A descarregar'}</T>
          <Progress value={progress} />
        </View>
      )}
      {!!error && <T size={13} style={{ lineHeight: 19 }}>{error}</T>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label={busy ? 'Cancelar' : 'Fechar'} onPress={close} style={{ flex: 1 }} />
        <Button kind="accent" label={error ? 'Tentar de novo' : 'Abrir'} disabled={!clean || busy} onPress={go} style={{ flex: 2 }} />
      </View>
    </Sheet>
  );
}

const sourceOf = (d: Doc) => (d.local ? 'internet' : d.file.source);

function PdfHome() {
  usePdfViewerLink();
  const { theme } = useTheme();
  const { go } = useNav();
  const { docs, refresh, error } = useDocs();
  const files = useMemo(() => (docs ? docs.map((d) => d.file) : null), [docs]);
  const { thumbs, worker } = useThumbs(files);
  const [q, setQ] = useRouteState('q', '');
  const [src, setSrc] = useRouteState<string>('src', '');
  const [sel, setSel] = useState<Doc | null>(null);
  const [renaming, setRenaming] = useState<Doc | null>(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [last, setLast] = useState<LastRead>({});
  const [limit, setLimit] = useState(60);
  useEffect(() => {
    let live = true;
    load<LastRead>('pdf:last', {}).then((v) => { if (live) setLast(v && typeof v === 'object' ? v : {}); }).catch(() => {});
    return () => { live = false; };
  }, [docs]);
  const ok = pdfAvailable();
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (docs ?? []).filter((d) => (!src || sourceOf(d) === src) && (!n || d.file.title.toLowerCase().includes(n)));
  }, [docs, q, src]);
  const sources = useMemo(() => [...new Set((docs ?? []).map(sourceOf))], [docs]);
  const reading = useMemo(() => {
    let best: { d: Doc; page: number; total: number; at: number } | null = null;
    for (const d of docs ?? []) {
      const l = last[lastKey(d.file.uri)];
      if (l && l.total > 1 && l.page >= 1 && (!best || l.at > best.at)) best = { d, page: Math.min(l.page, l.total), total: l.total, at: l.at };
    }
    return best;
  }, [docs, last]);
  const open = (d: Doc) => go('pdf', 'ver', { uri: d.file.uri, title: d.file.title, id: d.file.id });
  const pickFromPhone = async () => {
    tap('select');
    setPicking(true);
    try {
      const f = await importFromPhone();
      if (f) { refresh(); go('pdf', 'ver', { uri: f.uri, title: f.title, id: f.id }); }
    } catch (e) {
      Alert.alert('Não foi possível abrir', e instanceof Error ? e.message : 'Tente de novo.');
    } finally { setPicking(false); }
  };
  const subtitle = (d: Doc) => {
    const pages = thumbs[d.file.id]?.pages ?? d.file.pages;
    return [docLabel(d), pages ? `${pages} ${pages === 1 ? 'página' : 'páginas'}` : '', fmtBytes(d.file.bytes), fmtDateTime(d.file.createdAt)].filter(Boolean).join(', ');
  };
  const count = docs?.length ?? 0;
  const label = (s: string) => (s === 'internet' ? 'Internet' : SOURCE_LABEL[s as PdfFile['source']] ?? s);

  return (
    <Screen title="PDF" subtitle="Ver, criar e partilhar documentos sem sair do NOTHING" onRefresh={refresh}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <View>
          <Dot size={44}>{docs === null ? '...' : String(count)}</Dot>
          <T size={13} muted>{count === 1 ? 'documento no telefone' : 'documentos no telefone'}</T>
        </View>
        <Button kind="accent" label="Novo PDF" onPress={() => go('pdf', 'novo')} />
      </View>
      <Pressable onPress={() => { tap('select'); setUrlOpen(true); }} accessibilityRole="button" accessibilityLabel="Abrir um PDF a partir de um endereço da Internet"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
        <T size={15} weight="600" style={{ flex: 1 }}>Abrir de um endereço</T>
        <T size={13} muted>https</T>
      </Pressable>
      <Pressable disabled={picking} onPress={pickFromPhone} accessibilityRole="button" accessibilityLabel="Abrir um PDF guardado no telefone"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: theme.line, opacity: pressed || picking ? 0.7 : 1 })}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.ink }} />
        <T size={15} weight="600" style={{ flex: 1 }}>{picking ? 'A abrir...' : 'Abrir do telefone'}</T>
        <T size={13} muted>PDF</T>
      </Pressable>
      {reading && (
        <Card onPress={() => open(reading.d)} accessibilityLabel={`Continuar a ler ${reading.d.file.title}, página ${reading.page} de ${reading.total}`}>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
            <PdfThumb uri={thumbs[reading.d.file.id]?.uri} size={56} />
            <View style={{ flex: 1, gap: 4 }}>
              <T size={12} muted weight="600">Continuar a ler</T>
              <T size={17} weight="600" numberOfLines={2}>{reading.d.file.title}</T>
              <T size={13} muted>{`Página ${reading.page} de ${reading.total}`}</T>
              <View style={{ marginTop: 4 }}><Progress value={reading.page / reading.total} /></View>
            </View>
          </View>
        </Card>
      )}
      {!ok && <T size={13} muted>{PDF_MISSING}</T>}
      {count > 3 && <SearchField placeholder="Procurar documento" value={q} onChangeText={setQ} onSubmit={setQ} />}
      {sources.length > 1 && (
        <Chips>
          <Chip label="Todos" active={!src} onPress={() => setSrc('')} />
          {sources.map((s) => <Chip key={s} label={label(s)} active={src === s} onPress={() => setSrc(src === s ? '' : s)} />)}
        </Chips>
      )}
      {docs === null && <SkeletonRows />}
      {error && <PdfError title="Lista indisponível" message="Não foi possível ler a lista de documentos do telefone." onRetry={refresh} />}
      {docs && !docs.length && !error && (
        <EmptyState title="Ainda sem documentos" hint="Crie um PDF a partir de texto ou de uma nota, ou abra um a partir de um endereço. Os PDF exportados das Notas, Tarefas, Carteira e Treino também aparecem aqui." action={{ label: 'Criar PDF', onPress: () => go('pdf', 'novo') }} />
      )}
      {docs && !!docs.length && !list.length && <EmptyState title="Nenhum documento encontrado" hint="Experimente outro nome ou retire o filtro." action={{ label: 'Limpar', onPress: () => { setQ(''); setSrc(''); } }} />}
      {!!list.length && (
        <>
          <SectionTitle>Documentos</SectionTitle>
          <Group>
            {list.slice(0, limit).map((d, i, arr) => (
              <Pressable key={d.file.id} onPress={() => { tap(); open(d); }} onLongPress={() => { tap('warn'); setSel(d); }} accessibilityRole="button" accessibilityLabel={`${d.file.title}, ${subtitle(d)}`} accessibilityHint="Mantenha premido para mais opções"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: i === arr.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
                <PdfThumb uri={thumbs[d.file.id]?.uri} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={16} weight="600" numberOfLines={2}>{d.file.title}</T>
                  <T size={13} muted numberOfLines={2}>{subtitle(d)}</T>
                </View>
                <GlyphButton name="more" label={`Opções de ${d.file.title}`} color={theme.muted} onPress={() => setSel(d)} />
              </Pressable>
            ))}
          </Group>
          {list.length > limit && <Button kind="ghost" label={`Mostrar mais ${Math.min(60, list.length - limit)}`} onPress={() => setLimit((n) => n + 60)} />}
        </>
      )}
      {worker}
      <Sheet visible={!!sel} onClose={() => setSel(null)}>
        {sel && (
          <>
            <Dot size={22} numberOfLines={2}>{sel.file.title}</Dot>
            <T size={13} muted>{subtitle(sel)}</T>
            <Button kind="accent" label="Abrir" onPress={() => { const d = sel; setSel(null); open(d); }} />
            <Button kind="ghost" label="Partilhar" onPress={() => { const d = sel; setSel(null); sharePdf(d.file); }} />
            <Button kind="ghost" label="Mudar o nome" onPress={() => { setRenaming(sel); setSel(null); }} />
            <Button kind="ghost" label="Apagar" onPress={() => { const d = sel; setSel(null); confirmDelete(d, refresh); }} />
          </>
        )}
      </Sheet>
      <RenameSheet doc={renaming} onClose={() => setRenaming(null)} onDone={refresh} />
      <OpenUrlSheet visible={urlOpen} onClose={() => setUrlOpen(false)} onOpened={(d) => { setUrlOpen(false); refresh(); open(d); }} />
    </Screen>
  );
}

function NewPdf() {
  usePdfViewerLink();
  const { theme } = useTheme();
  const { replace } = useNav();
  const { notes } = useNotes();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = pdfAvailable();
  const recent = useMemo(() => [...(notes ?? [])].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10), [notes]);
  const make = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const name = title.trim() || 'Documento';
      const f = await createPdf(name, textToHtml(name, body), 'texto');
      if (f) replace('pdf', 'ver', { uri: f.uri, title: f.title, id: f.id });
    } finally { setBusy(false); }
  };
  return (
    <Screen title="Novo PDF" scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 24 }}>
        {!ok && <Card><Dot size={18}>Precisa da versão actualizada</Dot><T size={14} muted style={{ marginTop: 6 }}>{PDF_MISSING}</T></Card>}
        {recent.length > 0 && (
          <Labeled label="A partir de uma nota">
            <Chips>
              {recent.map((n) => (
                <Chip key={n.id} label={n.title || (n.body ?? '').split('\n')[0]?.slice(0, 28) || 'Nota sem título'} onPress={() => { setTitle(n.title ?? ''); setBody(n.body ?? ''); }} />
              ))}
            </Chips>
          </Labeled>
        )}
        <Field label="Título" value={title} onChangeText={setTitle} placeholder="Título do documento" returnKeyType="next" maxLength={120} />
        <Field label="Texto" value={body} onChangeText={setBody} multiline maxHeight={420} placeholder={'Escreva aqui.\n# no início da linha para um título\n- para listas\n**texto** para negrito'}
          style={{ minHeight: 240, fontSize: 16, lineHeight: 24 }} />
        <T size={12} muted>O PDF fica em A4, com o título, a data e o número de página, e abre logo aqui no NOTHING.</T>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
        <Button kind="accent" label={busy ? 'A criar o PDF' : 'Criar PDF'} disabled={busy || !ok || (!title.trim() && !body.trim())} onPress={make} />
      </View>
    </Screen>
  );
}

registerModule({
  id: 'pdf',
  title: 'PDF',
  glyph: 'P',
  tagline: 'Ver, criar e partilhar documentos',
  order: 18,
  screens: { index: PdfHome, ver: PdfViewer, novo: NewPdf },
  search: async (q) => {
    const n = q.toLowerCase();
    const [files, local] = await Promise.all([listPdfs().catch(() => []), listLocal().catch(() => [])]);
    const all = [...files.map((f) => ({ f, label: SOURCE_LABEL[f.source] })), ...local.map((l) => ({ f: localToFile(l), label: 'Internet' }))];
    return all.filter(({ f }) => f.title.toLowerCase().includes(n)).slice(0, 8)
      .map(({ f, label }) => ({ id: f.id, moduleId: 'pdf', title: f.title, subtitle: `PDF, ${label}`, screen: 'ver', params: { uri: f.uri, title: f.title, id: f.id } }));
  },
  sources: [{ name: 'pdf.js (Mozilla), carregado do jsDelivr', url: 'https://github.com/mozilla/pdf.js', licence: 'Apache-2.0' }],
});
