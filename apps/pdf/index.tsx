import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useBackIntercept, useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, Loading, Screen, SearchField, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { Group, Labeled, fmtDateTime } from '@nothing/services/productivity/shared';
import { GlyphButton } from '@nothing/services/productivity/taskUi';
import { useNotes } from '@nothing/services/productivity/notesStore';
import {
  PDF_MISSING, SOURCE_LABEL, cachedThumb, createPdf, deletePdf, hashKey, listPdfs, onPdfsChanged, openPdfOutside, pathOf, pdfAvailable,
  readPdfBase64, renamePdf, sharePdf, storeThumb, textToHtml, type PdfFile, type PdfSource,
} from '@nothing/services/pdf/native';
import { chunks, cmdJs, parseMsg, viewerHtml, type ViewerCmd } from './viewer';
import { usePdfViewerLink } from '@nothing/services/pdf/useViewer';

const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { injectJavaScript(js: string): void; reload(): void };
/** Origem da página do visualizador: a mesma do pdf.js, para o leitor correr num worker próprio. */
const BASE_URL = 'https://cdn.jsdelivr.net/';
/** A página só carrega a si própria (nenhuma ligação do PDF abre a partir daqui). */
const allowLoad = (r: { url: string }) => r.url.startsWith('https://cdn.jsdelivr.net') || r.url.startsWith('about:') || r.url.startsWith('data:');

const fmtBytes = (b?: number) => (!b ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

type LastRead = Record<string, { page: number; total: number; at: number }>;
const lastKey = (uri: string) => hashKey(pathOf(uri));

function usePdfs() {
  const [files, setFiles] = useState<PdfFile[] | null>(null);
  const [error, setError] = useState(false);
  const refresh = useCallback(() => {
    listPdfs().then((f) => { setFiles(f); setError(false); }).catch(() => { setFiles((x) => x ?? []); setError(true); });
  }, []);
  useEffect(() => { refresh(); return onPdfsChanged(refresh); }, [refresh]);
  return { files, refresh, error };
}

type Thumb = { uri: string; pages: number } | null;

/**
 * Gera as miniaturas da primeira página numa WebView escondida, um ficheiro de cada vez,
 * e guarda-as na cache do telefone. Ficheiros grandes ficam com o símbolo em vez da imagem.
 */
function useThumbs(files: PdfFile[] | null) {
  const { theme } = useTheme();
  const [thumbs, setThumbs] = useState<Record<string, Thumb>>({});
  const queue = useRef<PdfFile[]>([]);
  const current = useRef<PdfFile | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const web = useRef<WebViewRef | null>(null);
  const [ready, setReady] = useState(false);
  const [libFailed, setLibFailed] = useState(false);
  const html = useMemo(() => viewerHtml('miniatura', { bg: '#ffffff', ink: '#111111', muted: '#777777', line: '#dddddd', accent: theme.accent }), [theme.accent]);

  const finish = useCallback((f: PdfFile, v: Thumb) => {
    clearTimeout(timer.current);
    current.current = null;
    setThumbs((t) => ({ ...t, [f.id]: v }));
  }, []);

  const next = useCallback(async () => {
    if (current.current || !ready || !web.current) return;
    const f = queue.current.shift();
    if (!f) return;
    current.current = f;
    if ((f.bytes ?? 0) > 15 * 1024 * 1024) { finish(f, null); return; }
    const r = await readPdfBase64(f.uri);
    if ('error' in r) { finish(f, null); return; }
    timer.current = setTimeout(() => finish(f, null), 20000);
    const parts = chunks(r.data);
    parts.forEach((p, i) => web.current?.injectJavaScript(cmdJs({ c: 'chunk', part: p, last: i === parts.length - 1 })));
  }, [ready, finish]);

  useEffect(() => {
    if (!files) return;
    let alive = true;
    (async () => {
      const found: Record<string, Thumb> = {};
      const missing: PdfFile[] = [];
      for (const f of files) {
        const c = await cachedThumb(f);
        if (c) found[f.id] = c; else missing.push(f);
      }
      if (!alive) return;
      setThumbs((t) => ({ ...t, ...found }));
      queue.current = missing.slice(0, 40);
      next();
    })();
    return () => { alive = false; };
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (ready) next(); }, [ready, thumbs, next]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onMessage = async (e: { nativeEvent: { data: string } }) => {
    const m = parseMsg(e.nativeEvent.data);
    if (!m) return;
    const f = current.current;
    if (m.type === 'ready') setReady(true);
    else if (m.type === 'error' && m.code === 'lib') { setLibFailed(true); queue.current = []; if (f) finish(f, null); }
    else if (m.type === 'error') { if (f) finish(f, null); }
    else if (m.type === 'thumb' && f) {
      const path = await storeThumb(f, m.url, m.pages);
      finish(f, { uri: path ?? m.url, pages: m.pages });
    }
  };

  const worker = files && files.length > 0 && !libFailed ? (
    <View style={{ position: 'absolute', width: 2, height: 2, opacity: 0, overflow: 'hidden' }} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <WebView ref={web} source={{ html, baseUrl: BASE_URL }} originWhitelist={['*']} javaScriptEnabled domStorageEnabled cacheEnabled cacheMode="LOAD_CACHE_ELSE_NETWORK"
        onRenderProcessGone={() => setReady(false)}
        onMessage={onMessage} onShouldStartLoadWithRequest={allowLoad} style={{ width: 300, height: 400 }} />
    </View>
  ) : null;
  return { thumbs, worker };
}

function PdfThumb({ uri, size = 44 }: { uri?: string | null; size?: number }) {
  const { theme } = useTheme();
  const h = Math.round(size * 1.3);
  return (
    <View style={{ width: size, height: h, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: uri ? '#FFFFFF' : theme.bg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: h }} resizeMode="cover" /> : <T size={10} weight="700" style={{ color: theme.accent }}>PDF</T>}
    </View>
  );
}

function SkeletonRows() {
  const { theme } = useTheme();
  return (
    <Group>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 14, borderBottomWidth: i < 2 ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
          <View style={{ width: 44, height: 57, borderRadius: 8, backgroundColor: theme.line, opacity: 0.6 }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ height: 12, width: '60%', borderRadius: 6, backgroundColor: theme.line }} />
            <View style={{ height: 10, width: '40%', borderRadius: 5, backgroundColor: theme.line, opacity: 0.6 }} />
          </View>
        </View>
      ))}
    </Group>
  );
}

function RenameSheet({ file, onClose, onDone }: { file: PdfFile | null; onClose: () => void; onDone?: (f: PdfFile) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (file) setName(file.title); }, [file]);
  const ok = async () => {
    if (!file || !name.trim()) return;
    setBusy(true);
    const f = await renamePdf(file, name);
    setBusy(false);
    onDone?.(f);
    onClose();
  };
  return (
    <Sheet visible={!!file} onClose={onClose}>
      <Dot size={22}>Mudar o nome</Dot>
      <Field value={name} onChangeText={setName} autoFocus selectTextOnFocus placeholder="Nome do documento" onSubmitEditing={ok} returnKeyType="done" accessibilityLabel="Nome do documento" />
      <Button kind="accent" label={busy ? 'A guardar' : 'Guardar'} disabled={busy || !name.trim()} onPress={ok} />
    </Sheet>
  );
}

function confirmDelete(f: PdfFile, after: () => void) {
  Alert.alert('Apagar este PDF?', `${f.title} sai do telefone. Esta acção não se pode desfazer.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { await deletePdf(f); after(); } },
  ]);
}

function PdfHome() {
  usePdfViewerLink();
  const { theme } = useTheme();
  const { go } = useNav();
  const { files, refresh, error } = usePdfs();
  const { thumbs, worker } = useThumbs(files);
  const [q, setQ] = useRouteState('q', '');
  const [src, setSrc] = useRouteState<PdfSource | ''>('src', '');
  const [sel, setSel] = useState<PdfFile | null>(null);
  const [renaming, setRenaming] = useState<PdfFile | null>(null);
  const [last, setLast] = useState<LastRead>({});
  useEffect(() => { load<LastRead>('pdf:last', {}).then((v) => setLast(v && typeof v === 'object' ? v : {})); }, [files]);
  const ok = pdfAvailable();
  const list = useMemo(() => (files ?? []).filter((f) => (!src || f.source === src) && (!q || f.title.toLowerCase().includes(q.toLowerCase()))), [files, q, src]);
  const sources = useMemo(() => [...new Set((files ?? []).map((f) => f.source))], [files]);
  const reading = useMemo(() => {
    let best: { f: PdfFile; page: number; total: number; at: number } | null = null;
    for (const f of files ?? []) { const l = last[lastKey(f.uri)]; if (l && l.total > 1 && (!best || l.at > best.at)) best = { f, ...l }; }
    return best;
  }, [files, last]);
  const open = (f: PdfFile) => go('pdf', 'ver', { uri: f.uri, title: f.title, id: f.id });
  const subtitle = (f: PdfFile) => {
    const pages = thumbs[f.id]?.pages ?? f.pages;
    return [SOURCE_LABEL[f.source], pages ? `${pages} ${pages === 1 ? 'página' : 'páginas'}` : '', fmtBytes(f.bytes), fmtDateTime(f.createdAt)].filter(Boolean).join(', ');
  };

  return (
    <Screen title="PDF" subtitle="Ver, criar e partilhar documentos sem sair do NOTHING" onRefresh={refresh}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <View>
          <Dot size={40}>{String(files?.length ?? 0)}</Dot>
          <T size={13} muted>{files?.length === 1 ? 'documento no telefone' : 'documentos no telefone'}</T>
        </View>
        <Button kind="accent" label="Novo PDF" onPress={() => go('pdf', 'novo')} />
      </View>
      {reading && (
        <Card onPress={() => open(reading.f)} accessibilityLabel={`Continuar a ler ${reading.f.title}, página ${reading.page} de ${reading.total}`}>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
            <PdfThumb uri={thumbs[reading.f.id]?.uri} size={56} />
            <View style={{ flex: 1, gap: 4 }}>
              <T size={12} muted weight="600">Continuar a ler</T>
              <T size={17} weight="600" numberOfLines={2}>{reading.f.title}</T>
              <T size={13} muted>{`Página ${reading.page} de ${reading.total}`}</T>
              <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.line, marginTop: 4 }}>
                <View style={{ height: 3, borderRadius: 2, width: `${Math.round((reading.page / reading.total) * 100)}%`, backgroundColor: theme.accent }} />
              </View>
            </View>
          </View>
        </Card>
      )}
      {!ok && <T size={13} muted>{PDF_MISSING}</T>}
      {!!files && files.length > 3 && <SearchField placeholder="Procurar documento" value={q} onChangeText={setQ} onSubmit={setQ} />}
      {sources.length > 1 && (
        <Chips>
          <Chip label="Todos" active={!src} onPress={() => setSrc('')} />
          {sources.map((s) => <Chip key={s} label={SOURCE_LABEL[s]} active={src === s} onPress={() => setSrc(src === s ? '' : s)} />)}
        </Chips>
      )}
      {files === null && <SkeletonRows />}
      {error && <ErrorState message="Não foi possível ler a lista de documentos." onRetry={refresh} />}
      {files && !files.length && !error && (
        <EmptyState title="Ainda sem documentos" hint="Crie um PDF a partir de texto ou de uma nota. Os PDF exportados das Notas, Tarefas, Carteira e Treino também aparecem aqui." action={{ label: 'Criar PDF', onPress: () => go('pdf', 'novo') }} />
      )}
      {files && !!files.length && !list.length && <EmptyState title="Nenhum documento encontrado" hint="Experimente outro nome ou retire o filtro." action={{ label: 'Limpar', onPress: () => { setQ(''); setSrc(''); } }} />}
      {!!list.length && (
        <>
          <SectionTitle>Documentos</SectionTitle>
          <Group>
            {list.map((f, i) => (
              <Pressable key={f.id} onPress={() => { tap(); open(f); }} onLongPress={() => { tap('warn'); setSel(f); }} accessibilityRole="button" accessibilityLabel={`${f.title}, ${subtitle(f)}`} accessibilityHint="Mantenha premido para mais opções"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: i === list.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
                <PdfThumb uri={thumbs[f.id]?.uri} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={16} weight="600" numberOfLines={2}>{f.title}</T>
                  <T size={13} muted numberOfLines={2}>{subtitle(f)}</T>
                </View>
                <GlyphButton name="more" label={`Opções de ${f.title}`} color={theme.muted} onPress={() => setSel(f)} />
              </Pressable>
            ))}
          </Group>
        </>
      )}
      {worker}
      <Sheet visible={!!sel} onClose={() => setSel(null)}>
        {sel && (
          <>
            <Dot size={22} numberOfLines={2}>{sel.title}</Dot>
            <T size={13} muted>{subtitle(sel)}</T>
            <Button kind="accent" label="Abrir" onPress={() => { const f = sel; setSel(null); open(f); }} />
            <Button kind="ghost" label="Partilhar" onPress={() => { sharePdf(sel); setSel(null); }} />
            <Button kind="ghost" label="Mudar o nome" onPress={() => { setRenaming(sel); setSel(null); }} />
            <Button kind="ghost" label="Abrir noutra app" onPress={() => { openPdfOutside(sel.uri); setSel(null); }} />
            <Button kind="ghost" label="Apagar" onPress={() => { const f = sel; setSel(null); confirmDelete(f, refresh); }} />
          </>
        )}
      </Sheet>
      <RenameSheet file={renaming} onClose={() => setRenaming(null)} />
    </Screen>
  );
}

const LIB_ERROR = 'O leitor de PDF não carregou. Na primeira vez precisa de Internet para o descarregar; depois fica guardado no telefone.';
const ERRORS: Record<string, string> = {
  open: 'Este ficheiro não parece um PDF válido ou está danificado.',
  password: 'Este PDF está protegido com palavra-passe. Abra-o noutra app para escrever a palavra-passe.',
  render: 'Houve um erro a desenhar o documento. Tente de novo.',
};

function PdfViewer({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, setParams } = useNav();
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const [file, setFile] = useState<PdfFile | null>(null);
  const web = useRef<WebViewRef | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [err, setErr] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [chrome, setChrome] = useState(true);
  const [thumbs, setThumbs] = useState(false);
  const [searchOn, setSearchOn] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ count: number; index: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState(false);
  const [goTo, setGoTo] = useState('');
  const [renaming, setRenaming] = useState<PdfFile | null>(null);
  const [nonce, setNonce] = useState(0);
  const lastSaved = useRef(0);
  const html = useMemo(() => viewerHtml('ver', { bg: theme.bg, ink: theme.ink, muted: theme.muted, line: theme.line, accent: theme.accent }), [theme.bg, theme.ink, theme.muted, theme.line, theme.accent]);

  useEffect(() => {
    let alive = true;
    listPdfs().then((all) => {
      if (!alive) return;
      const f = all.find((x) => pathOf(x.uri) === pathOf(uri));
      setFile(f ?? { id: String(params.id ?? uri), title: typeof params.title === 'string' && params.title ? params.title : 'Documento', uri, createdAt: Date.now(), source: 'ficheiro' });
    }).catch(() => {});
    return () => { alive = false; };
  }, [uri]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = (cmd: ViewerCmd) => web.current?.injectJavaScript(cmdJs(cmd));
  const loadFile = async () => {
    if (!uri) { setErr('Falta o endereço do documento. Volte à lista e abra-o de novo.'); setStatus('error'); return; }
    const r = await readPdfBase64(uri);
    if ('error' in r) { setErr(r.error); setStatus('error'); return; }
    const parts = chunks(r.data);
    parts.forEach((p, i) => send({ c: 'chunk', part: p, last: i === parts.length - 1 }));
  };
  const remember = (n: number, t: number) => {
    const now = Date.now();
    if (now - lastSaved.current < 800 && n !== t) return;
    lastSaved.current = now;
    load<LastRead>('pdf:last', {}).then((m) => {
      const map = m && typeof m === 'object' ? m : {};
      map[lastKey(uri)] = { page: n, total: t, at: now };
      const keys = Object.keys(map).sort((a, b) => map[b].at - map[a].at);
      for (const k of keys.slice(100)) delete map[k];
      save('pdf:last', map);
    });
  };

  const onMessage = (e: { nativeEvent: { data: string } }) => {
    const m = parseMsg(e.nativeEvent.data);
    if (!m) return;
    switch (m.type) {
      case 'ready': loadFile(); break;
      case 'loaded':
        setTotal(m.pages);
        setStatus('ready');
        load<LastRead>('pdf:last', {}).then((map) => {
          const l = map?.[lastKey(uri)];
          if (l && l.page > 1 && l.page <= m.pages) setTimeout(() => send({ c: 'go', n: l.page }), 300);
        });
        break;
      case 'page': setPage(m.n); setTotal(m.total); remember(m.n, m.total); break;
      case 'zoom': setZoom(m.z); break;
      case 'searching': setSearching(true); break;
      case 'search': setSearching(false); setHits({ count: m.count, index: m.index }); break;
      case 'tap': if (!searchOn) setChrome((c) => !c); break;
      case 'error': setErr(m.code === 'lib' ? LIB_ERROR : ERRORS[m.code] ?? ERRORS.render); setStatus('error'); break;
      default: break;
    }
  };

  const closeSearch = () => { setSearchOn(false); setQ(''); setHits(null); send({ c: 'search', q: '' }); };
  useBackIntercept(() => {
    if (searchOn) { closeSearch(); return true; }
    if (thumbs) { setThumbs(false); send({ c: 'thumbs', on: false }); return true; }
    return false;
  });

  const retry = () => { setErr(''); setStatus('loading'); setTotal(0); setPage(1); setThumbs(false); setNonce((n) => n + 1); };
  const toggleThumbs = () => { const on = !thumbs; setThumbs(on); send({ c: 'thumbs', on }); };
  const runSearch = (text: string) => { setQ(text); send({ c: 'search', q: text }); };
  const jump = () => {
    const n = parseInt(goTo, 10);
    if (!Number.isFinite(n) || n < 1 || (total && n > total)) { Alert.alert('Página inválida', total ? `Escreva um número entre 1 e ${total}.` : 'Escreva o número da página.'); return; }
    send({ c: 'go', n });
    setGoTo('');
    setMenu(false);
  };
  const title = file?.title ?? (typeof params.title === 'string' && params.title ? params.title : 'PDF');

  return (
    <Screen title={title} scroll={false} right={<GlyphButton name="more" label="Mais opções do documento" onPress={() => setMenu(true)} />}>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: theme.bg }}>
          <WebView key={nonce} ref={web} source={{ html, baseUrl: BASE_URL }} originWhitelist={['*']} javaScriptEnabled domStorageEnabled cacheEnabled cacheMode="LOAD_CACHE_ELSE_NETWORK"
            onMessage={onMessage} setSupportMultipleWindows={false} overScrollMode="never" onShouldStartLoadWithRequest={allowLoad}
            onError={() => { setErr(LIB_ERROR); setStatus('error'); }}
            onRenderProcessGone={() => { setErr(LIB_ERROR); setStatus('error'); }}
            style={{ flex: 1, backgroundColor: theme.bg }} />
          {status === 'loading' && (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, justifyContent: 'center' }]}><Loading label="A abrir o documento" /></View>
          )}
          {status === 'error' && (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, justifyContent: 'center', padding: 20, gap: 12 }]}>
              <ErrorState message={err || ERRORS.render} onRetry={retry} />
              <Button kind="ghost" label="Abrir noutra app" onPress={() => openPdfOutside(uri)} />
            </View>
          )}
          {status === 'ready' && chrome && total > 0 && !searchOn && (
            <View pointerEvents="none" style={{ position: 'absolute', top: 10, alignSelf: 'center', paddingHorizontal: 14, minHeight: 30, borderRadius: 15, backgroundColor: theme.invert, justifyContent: 'center' }}>
              <T size={13} weight="600" style={{ color: theme.onInvert, fontVariant: ['tabular-nums'] }}>{`${page} de ${total}`}</T>
            </View>
          )}
        </View>
        {status === 'ready' && searchOn && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
            <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => runSearch(q)} autoFocus returnKeyType="search" placeholder="Procurar no documento" placeholderTextColor={theme.muted}
              selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Procurar no documento"
              style={{ flex: 1, minHeight: 44, fontSize: 16, color: theme.ink, paddingHorizontal: 14, borderRadius: 22, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
            <T size={13} muted style={{ minWidth: 60, textAlign: 'center', fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="polite">
              {searching ? 'A procurar' : hits ? (hits.count ? `${hits.index + 1} de ${hits.count}` : 'Sem resultados') : ''}
            </T>
            <GlyphButton name="up" label="Resultado anterior" disabled={!hits?.count} onPress={() => send({ c: 'step', d: -1 })} />
            <GlyphButton name="down" label="Resultado seguinte" disabled={!hits?.count} onPress={() => send({ c: 'step', d: 1 })} />
            <GlyphButton name="close" label="Fechar a pesquisa" onPress={closeSearch} />
          </View>
        )}
        {status === 'ready' && chrome && !searchOn && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
            <GlyphButton name="pages" label={thumbs ? 'Esconder as miniaturas' : 'Mostrar as miniaturas das páginas'} active={thumbs} onPress={toggleThumbs} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <GlyphButton name="minus" label="Reduzir" disabled={zoom <= 0.5} onPress={() => send({ c: 'zoom', by: 1 / 1.25 })} />
              <Pressable onPress={() => { tap('select'); send({ c: 'zoomTo', z: 1 }); }} accessibilityRole="button" accessibilityLabel={`Ampliação de ${Math.round(zoom * 100)} por cento. Toque para voltar a 100`} style={{ minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <T size={14} weight="600" style={{ fontVariant: ['tabular-nums'] }}>{`${Math.round(zoom * 100)}%`}</T>
              </Pressable>
              <GlyphButton name="plus" label="Ampliar" disabled={zoom >= 4} onPress={() => send({ c: 'zoom', by: 1.25 })} />
            </View>
            <View style={{ flexDirection: 'row' }}>
              <GlyphButton name="search" label="Procurar no documento" onPress={() => { setSearchOn(true); setChrome(true); }} />
              <GlyphButton name="share" label="Partilhar" onPress={() => { if (file) sharePdf(file); }} />
            </View>
          </View>
        )}
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <Dot size={22} numberOfLines={2}>{title}</Dot>
        {total > 0 && <T size={13} muted>{`${total} ${total === 1 ? 'página' : 'páginas'}${file?.bytes ? `, ${fmtBytes(file.bytes)}` : ''}`}</T>}
        {total > 1 && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Field value={goTo} onChangeText={(v) => setGoTo(v.replace(/[^0-9]/g, ''))} placeholder={`Ir para a página (1 a ${total})`} keyboardType="number-pad" returnKeyType="go" onSubmitEditing={jump} style={{ flex: 1 }} accessibilityLabel="Número da página" />
            <Button label="Ir" disabled={!goTo} onPress={jump} />
          </View>
        )}
        <Button kind="ghost" label="Partilhar" onPress={() => { setMenu(false); if (file) sharePdf(file); }} />
        <Button kind="ghost" label="Mudar o nome" onPress={() => { setMenu(false); if (file) setRenaming(file); }} />
        <Button kind="ghost" label="Abrir noutra app" onPress={() => { setMenu(false); openPdfOutside(uri); }} />
        <Button kind="ghost" label="Apagar" onPress={() => { setMenu(false); if (file) confirmDelete(file, back); }} />
      </Sheet>
      <RenameSheet file={renaming} onClose={() => setRenaming(null)} onDone={(f) => { setFile(f); setParams({ uri: f.uri, title: f.title, id: f.id }); }} />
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
  const recent = useMemo(() => [...notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10), [notes]);
  const make = async () => {
    setBusy(true);
    const name = title.trim() || 'Documento';
    const f = await createPdf(name, textToHtml(name, body), 'texto');
    setBusy(false);
    if (f) replace('pdf', 'ver', { uri: f.uri, title: f.title, id: f.id });
  };
  return (
    <Screen title="Novo PDF" scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 24 }}>
        {!ok && <Card><Dot size={18}>Precisa da versão actualizada</Dot><T size={14} muted style={{ marginTop: 6 }}>{PDF_MISSING}</T></Card>}
        {recent.length > 0 && (
          <Labeled label="A partir de uma nota">
            <Chips>
              {recent.map((n) => (
                <Chip key={n.id} label={n.title || n.body.split('\n')[0]?.slice(0, 28) || 'Nota sem título'} onPress={() => { setTitle(n.title); setBody(n.body); }} />
              ))}
            </Chips>
          </Labeled>
        )}
        <Field label="Título" value={title} onChangeText={setTitle} placeholder="Título do documento" returnKeyType="next" />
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
    return (await listPdfs()).filter((f) => f.title.toLowerCase().includes(n)).slice(0, 8)
      .map((f) => ({ id: f.id, moduleId: 'pdf', title: f.title, subtitle: `PDF, ${SOURCE_LABEL[f.source]}`, screen: 'ver', params: { uri: f.uri, title: f.title, id: f.id } }));
  },
  sources: [{ name: 'pdf.js (Mozilla), carregado do jsDelivr', url: 'https://github.com/mozilla/pdf.js', licence: 'Apache-2.0' }],
});
