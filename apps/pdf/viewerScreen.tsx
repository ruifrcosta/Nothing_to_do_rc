// Visualizador de PDF do NOTHING. Por omissão, o leitor nativo (PdfRenderer do Android, sem WebView:
// @nothing/services/pdf/nativeViewer). O modo compatível (pdf.js numa WebView, ficheiro enviado aos pedaços)
// fica para o que o Android antigo não faz no nativo: texto para o FDAIE e pesquisa antes do Android 15,
// documentos protegidos antes do Android 15, ou um ficheiro que o leitor nativo não abriu.
// Se o processo da WebView fechar (falta de memória), a app mostra um aviso e volta a abrir; nunca fecha.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import type { ScreenProps } from '@nothing/core/registry';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { useReduceMotion } from '@nothing/ui/motion';
import { HairIcon } from '@nothing/ui/hairline';
import { Button, Card, Dot, Field, Loading, Screen, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { GlyphButton } from '@nothing/services/productivity/taskUi';
import { uid } from '@nothing/services/productivity/shared';
import { hashKey, listPdfs, pathOf, sharePdf } from '@nothing/services/pdf/native';
import { NativePdfViewer, nativePdfAvailable, type NativePdfHandle } from '@nothing/services/pdf/nativeViewer';
import { cmdJs, parseMsg, viewerHtml, type ViewerCmd, type ViewerError } from './viewer';
import { prepareFeed, listLocal, type Feed } from './files';
import { TEXT_MAX_CHARS, TEXT_MAX_PAGES, cleanNotes, fmtBytes, notesOnPage, removeNote, upsertNote, type PageNote } from './logic';
import { AiSheet, type DocText } from './ai';
import { PdfError, Progress, RenameSheet, confirmDelete, localToFile, type Doc } from './ui';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';

const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { injectJavaScript(js: string): void };

/** Origem da página do visualizador: a mesma do pdf.js, para o leitor correr num worker próprio. */
export const BASE_URL = 'https://cdn.jsdelivr.net/';
/** A página só carrega o pdf.js; nenhuma ligação do documento abre a partir daqui, nem fora do NOTHING. */
export const allowLoad = (r: { url: string }) => r.url.startsWith('https://cdn.jsdelivr.net/') || r.url.startsWith('about:') || r.url.startsWith('data:');

type LastRead = Record<string, { page: number; total: number; at: number }>;
export const lastKey = (uri: string) => hashKey(pathOf(uri));
const notesKey = (uri: string) => `pdf:notas:${lastKey(uri)}`;

const LIB_ERROR = 'O leitor de PDF não carregou. Na primeira vez precisa de Internet para o descarregar; depois fica guardado no telefone.';
const CRASH_ERROR = 'O leitor fechou, provavelmente por falta de memória. Ao tentar de novo, as páginas são desenhadas com menos detalhe.';
const ERRORS: Record<ViewerError, string> = {
  lib: LIB_ERROR,
  open: 'Este ficheiro não parece um PDF válido ou está danificado.',
  password: '',
  'password-wrong': '',
  render: 'Houve um erro a desenhar o documento. Tente de novo.',
};

/** Botão com ícone de traço fino (para os ícones que o GlyphButton não tem). */
function HairButton({ id, label, onPress, active, disabled }: { id: string; label: string; onPress: () => void; active?: boolean; disabled?: boolean }) {
  const { theme } = useTheme();
  const [n, setN] = useState(0);
  return (
    <Pressable onPress={() => { tap('select'); setN((x) => x + 1); onPress(); }} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active, disabled: !!disabled }} hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1, backgroundColor: active ? theme.card : 'transparent', transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <HairIcon id={id} size={22} color={active ? theme.accent : theme.ink} accent={theme.accent} play={n} autoPlay={false} />
    </Pressable>
  );
}

/** Notas por página deste documento (ficam no telefone). */
function NotesSheet({ visible, onClose, notes, page, total, onSave, onRemove, onGo }: {
  visible: boolean; onClose: () => void; notes: PageNote[]; page: number; total: number;
  onSave: (n: PageNote) => void; onRemove: (id: string) => void; onGo: (page: number) => void;
}) {
  const { theme } = useTheme();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<PageNote | null>(null);
  useEffect(() => { if (!visible) { setText(''); setEditing(null); } }, [visible]);
  const commit = () => {
    const t = text.trim();
    if (!t) return;
    onSave(editing ? { ...editing, text: t, at: Date.now() } : { id: uid(), page, text: t, at: Date.now() });
    tap('success');
    setText('');
    setEditing(null);
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Dot size={22}>Notas</Dot>
      <T size={13} muted>{editing ? `A editar a nota da página ${editing.page}.` : `Nova nota na página ${page}${total ? ` de ${total}` : ''}.`}</T>
      <Field value={text} onChangeText={setText} placeholder="Escreva a nota" multiline maxHeight={140} accessibilityLabel="Texto da nota" maxLength={1000} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {editing && <Button kind="ghost" label="Cancelar" onPress={() => { setEditing(null); setText(''); }} style={{ flex: 1 }} />}
        <Button kind="accent" label={editing ? 'Guardar nota' : 'Acrescentar nota'} disabled={!text.trim()} onPress={commit} style={{ flex: 2 }} />
      </View>
      {notes.length === 0 ? <T size={14} muted>Ainda sem notas neste documento.</T> : (
        <View style={{ maxHeight: 300 }}>
          {notes.slice(0, 100).map((n, i) => (
            <Pressable key={n.id} onPress={() => { tap('select'); onGo(n.page); onClose(); }} onLongPress={() => { tap('warn'); setEditing(n); setText(n.text); }}
              accessibilityRole="button" accessibilityHint="Toque para ir para a página. Mantenha premido para editar."
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
              <View style={{ minWidth: 40, height: 28, borderRadius: 14, backgroundColor: n.page === page ? theme.accent : theme.card, borderWidth: n.page === page ? 0 : 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
                <T size={12} weight="700" style={{ color: n.page === page ? theme.accentInk : theme.ink, fontVariant: ['tabular-nums'] }}>{String(n.page)}</T>
              </View>
              <T size={14} style={{ flex: 1 }} numberOfLines={3}>{n.text}</T>
              <GlyphButton name="close" label="Apagar a nota" color={theme.muted} onPress={() => onRemove(n.id)} />
            </Pressable>
          ))}
        </View>
      )}
    </Sheet>
  );
}

/** Modo compatível: pdf.js numa WebView. */
export function PdfWebViewer({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, setParams } = useNav();
  const reduced = useReduceMotion();
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const fallbackTitle = typeof params.title === 'string' && params.title ? params.title : 'Documento';
  const [doc, setDoc] = useState<Doc | null>(null);
  const web = useRef<WebViewRef | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'password'>('loading');
  const [err, setErr] = useState<{ title: string; message: string }>({ title: '', message: '' });
  const [loadPct, setLoadPct] = useState<number | null>(null);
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
  const [aiOpen, setAiOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notes, setNotes] = useState<PageNote[]>([]);
  const [goTo, setGoTo] = useState('');
  const [renaming, setRenaming] = useState<Doc | null>(null);
  const [pw, setPw] = useState('');
  const [pwWrong, setPwWrong] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [lowMemory, setLowMemory] = useState(false);
  const html = useMemo(
    () => viewerHtml('ver', { bg: theme.bg, ink: theme.ink, muted: theme.muted, line: theme.line, accent: theme.accent }, { reduced, lowMemory }),
    [theme.bg, theme.ink, theme.muted, theme.line, theme.accent, reduced, lowMemory],
  );
  const alive = useRef(true);
  const uriRef = useRef(uri);
  uriRef.current = uri;

  // ---------- documento e notas
  useEffect(() => {
    let live = true;
    Promise.all([listPdfs().catch(() => []), listLocal().catch(() => [])]).then(([all, local]) => {
      if (!live) return;
      const p = pathOf(uri);
      const l = local.find((x) => pathOf(x.uri) === p);
      const f = all.find((x) => pathOf(x.uri) === p);
      setDoc(l ? { file: localToFile(l), local: l } : { file: f ?? { id: String(params.id ?? uri), title: fallbackTitle, uri, createdAt: Date.now(), source: 'ficheiro' }, local: null });
    });
    load<unknown>(notesKey(uri), []).then((v) => { if (live) setNotes(cleanNotes(v)); }).catch(() => {});
    return () => { live = false; };
  }, [uri]); // eslint-disable-line react-hooks/exhaustive-deps
  const storeNotes = (next: PageNote[]) => { setNotes(next); save(notesKey(uri), next); };

  // ---------- envio do ficheiro aos pedaços
  const send = useCallback((cmd: ViewerCmd) => { try { web.current?.injectJavaScript(cmdJs(cmd)); } catch {} }, []);
  const feed = useRef<{ token: number; f: Feed | null; password?: string }>({ token: 0, f: null });
  const fail = useCallback((title: string, message: string) => { if (!alive.current) return; setErr({ title, message }); setStatus('error'); setLoadPct(null); }, []);
  const sendPart = useCallback((token: number, i: number) => {
    const f = feed.current.f;
    if (!f || f.kind !== 'parts') return;
    f.read(i).then((part) => { if (feed.current.token === token) send({ c: 'part', i, part }); })
      .catch(() => { if (feed.current.token === token) fail('Não foi possível abrir', 'Não foi possível ler o ficheiro. Tente de novo.'); });
  }, [send, fail]);
  const start = useCallback(async (password?: string) => {
    const token = ++feed.current.token;
    feed.current.f = null;
    feed.current.password = password;
    send({ c: 'begin' });
    const f = await prepareFeed(uri);
    if (feed.current.token !== token || !alive.current) return;
    if (f.kind === 'error') { fail('Não foi possível abrir', f.message); return; }
    if (f.kind === 'whole') { f.parts.forEach((part, i) => send({ c: 'chunk', part, last: i === f.parts.length - 1, password })); return; }
    feed.current.f = f;
    setLoadPct(f.total > 6 ? 0 : null);
    sendPart(token, 0);
  }, [uri, send, fail, sendPart]);
  const onGot = (i: number) => {
    const f = feed.current.f;
    if (!f || f.kind !== 'parts') return;
    if (i + 1 < f.total) { if (f.total > 6) setLoadPct((i + 1) / f.total); sendPart(feed.current.token, i + 1); }
    else { feed.current.f = null; setLoadPct(null); send({ c: 'end', password: feed.current.password }); }
  };

  // ---------- página onde ficou (gravada com atraso e ao sair)
  const pending = useRef<{ n: number; t: number } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const key = lastKey(uriRef.current);
    load<LastRead>('pdf:last', {}).then((m) => {
      const map: LastRead = m && typeof m === 'object' ? m : {};
      map[key] = { page: p.n, total: p.t, at: Date.now() };
      const keys = Object.keys(map).sort((a, b) => (map[b]?.at ?? 0) - (map[a]?.at ?? 0));
      for (const k of keys.slice(100)) delete map[k];
      save('pdf:last', map);
    }).catch(() => {});
  }, []);
  const remember = (n: number, t: number) => { pending.current = { n, t }; clearTimeout(saveTimer.current); saveTimer.current = setTimeout(flush, 700); };
  useEffect(() => () => {
    alive.current = false;
    feed.current.token++;
    clearTimeout(saveTimer.current);
    clearTimeout(resumeTimer.current);
    flush();
  }, [flush]);

  // ---------- texto para o FDAIE
  const text = useRef<{ pages: string[]; read: number; promise: Promise<DocText | null> | null; resolve?: (d: DocText | null) => void; progress?: (r: number, t: number) => void; timer?: ReturnType<typeof setTimeout> }>({ pages: [], read: 0, promise: null });
  const pageWait = useRef(new Map<number, (s: string) => void>());
  const resetText = () => {
    const t = text.current;
    clearTimeout(t.timer);
    t.resolve?.(null);
    text.current = { pages: [], read: 0, promise: null };
    pageWait.current.forEach((r) => r(''));
    pageWait.current.clear();
  };
  useEffect(() => () => resetText(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const loadText = useCallback((progress: (read: number, total: number) => void) => {
    const t = text.current;
    t.progress = progress;
    if (t.promise) return t.promise;
    t.promise = new Promise<DocText | null>((resolve) => {
      t.resolve = resolve;
      t.timer = setTimeout(() => { if (text.current === t) { t.promise = null; resolve(null); } }, 180_000);
      send({ c: 'text', maxPages: TEXT_MAX_PAGES, maxChars: TEXT_MAX_CHARS });
    });
    return t.promise;
  }, [send]);
  const loadPage = useCallback((n: number) => {
    const known = text.current.pages[n - 1];
    if (known !== undefined) return Promise.resolve(known);
    return new Promise<string>((resolve) => {
      const timer = setTimeout(() => { pageWait.current.delete(n); resolve(''); }, 15_000);
      pageWait.current.set(n, (s) => { clearTimeout(timer); resolve(s); });
      send({ c: 'pageText', n });
    });
  }, [send]);

  // ---------- mensagens da página
  const onMessage = (e: { nativeEvent: { data: string } }) => {
    const m = parseMsg(e.nativeEvent.data);
    if (!m) return;
    switch (m.type) {
      case 'ready': start(); break;
      case 'got': onGot(m.i); break;
      case 'loaded': {
        setTotal(m.pages);
        setStatus('ready');
        setPwWrong(false);
        setPw('');
        load<LastRead>('pdf:last', {}).then((map) => {
          const l = map?.[lastKey(uri)];
          if (alive.current && l && l.page > 1 && l.page <= m.pages) resumeTimer.current = setTimeout(() => send({ c: 'go', n: l.page }), 300);
        }).catch(() => {});
        break;
      }
      case 'page': setPage(m.n); setTotal(m.total); remember(m.n, m.total); break;
      case 'zoom': setZoom(m.z); break;
      case 'searching': setSearching(true); break;
      case 'search': setSearching(false); setHits({ count: m.count, index: m.index }); break;
      case 'tap': if (!searchOn) setChrome((c) => !c); break;
      case 'text': {
        const t = text.current;
        if (typeof m.s === 'string' && m.n >= 1) { t.pages[m.n - 1] = m.s; t.read++; t.progress?.(t.read, Math.min(total || t.read, TEXT_MAX_PAGES)); }
        break;
      }
      case 'textDone': {
        const t = text.current;
        clearTimeout(t.timer);
        const pages = Array.from({ length: Math.min(m.pages, TEXT_MAX_PAGES) }, (_, i) => t.pages[i] ?? '');
        t.resolve?.({ pages, read: m.read, total: m.pages, truncated: m.truncated });
        t.resolve = undefined;
        break;
      }
      case 'pageText': { const r = pageWait.current.get(m.n); pageWait.current.delete(m.n); r?.(m.s); break; }
      case 'error':
        if (m.code === 'password' || m.code === 'password-wrong') { setPwWrong(m.code === 'password-wrong'); setStatus('password'); setLoadPct(null); }
        else fail(m.code === 'lib' ? 'Leitor por descarregar' : 'Não foi possível abrir', ERRORS[m.code] ?? ERRORS.render);
        break;
      default: break;
    }
  };

  const closeSearch = () => { setSearchOn(false); setQ(''); setHits(null); send({ c: 'search', q: '' }); };
  useBackIntercept(() => {
    if (searchOn) { closeSearch(); return true; }
    if (thumbs) { setThumbs(false); send({ c: 'thumbs', on: false }); return true; }
    return false;
  });

  const reopen = () => {
    feed.current.token++;
    resetText();
    setErr({ title: '', message: '' }); setStatus('loading'); setTotal(0); setPage(1); setThumbs(false); setSearchOn(false); setHits(null); setLoadPct(null);
    setNonce((n) => n + 1);
  };
  const onCrash = () => {
    // O processo da WebView terminou: mostra o aviso e deixa voltar a abrir com menos memória.
    feed.current.token++;
    resetText();
    setLowMemory(true);
    fail('O leitor fechou', CRASH_ERROR);
  };
  const submitPassword = () => {
    if (!pw) return;
    setStatus('loading');
    start(pw);
  };
  const toggleThumbs = () => { const on = !thumbs; setThumbs(on); send({ c: 'thumbs', on }); };
  const runSearch = (s: string) => { setQ(s); send({ c: 'search', q: s }); };
  const jump = () => {
    const n = parseInt(goTo, 10);
    if (!Number.isFinite(n) || n < 1 || (total && n > total)) { alerta('Página inválida', total ? `Escreva um número entre 1 e ${total}.` : 'Escreva o número da página.'); return; }
    send({ c: 'go', n });
    setGoTo('');
    setMenu(false);
  };
  const title = doc?.file.title ?? fallbackTitle;
  const pageHasNotes = notesOnPage(notes, page).length > 0;

  return (
    <Screen title={title} subtitle={typeof params.nota === 'string' ? params.nota : undefined} scroll={false} right={<AccaoTopo icon="more" label="Mais opções do documento" onPress={() => setMenu(true)} />}>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: theme.bg }}>
          <WebView key={nonce} ref={web} source={{ html, baseUrl: BASE_URL }} originWhitelist={['*']} javaScriptEnabled domStorageEnabled cacheEnabled cacheMode="LOAD_CACHE_ELSE_NETWORK"
            onMessage={onMessage} setSupportMultipleWindows={false} overScrollMode="never" onShouldStartLoadWithRequest={allowLoad}
            allowFileAccess={false} allowsLinkPreview={false} mediaPlaybackRequiresUserAction
            onError={() => fail('Leitor por descarregar', LIB_ERROR)}
            onHttpError={(ev: { nativeEvent: { url?: string } }) => { if (ev?.nativeEvent?.url?.includes('pdf.min.js')) fail('Leitor por descarregar', LIB_ERROR); }}
            onRenderProcessGone={onCrash}
            onContentProcessDidTerminate={onCrash}
            style={{ flex: 1, backgroundColor: theme.bg }} />
          {status === 'loading' && (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, justifyContent: 'center', paddingHorizontal: 40, gap: 8 }]}>
              <Loading label={loadPct !== null ? `A abrir o documento, ${Math.round(loadPct * 100)}%` : 'A abrir o documento'} />
              {loadPct !== null && <Progress value={loadPct} />}
            </View>
          )}
          {status === 'password' && (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, justifyContent: 'center', padding: 20 }]}>
              <Card>
                <Dot size={20}>Documento protegido</Dot>
                <T size={14} muted style={{ marginTop: 8, lineHeight: 21 }}>{pwWrong ? 'A palavra-passe não está certa. Tente de novo.' : 'Este PDF pede uma palavra-passe. Escreva-a para o abrir aqui. Não fica guardada.'}</T>
                <Field value={pw} onChangeText={setPw} secureTextEntry autoFocus autoCapitalize="none" autoCorrect={false} placeholder="Palavra-passe do documento" returnKeyType="go" onSubmitEditing={submitPassword}
                  accessibilityLabel="Palavra-passe do documento" containerStyle={{ marginTop: 16 }} />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                  <Button kind="ghost" label="Voltar" onPress={back} style={{ flex: 1 }} />
                  <Button kind="accent" label="Abrir" disabled={!pw} onPress={submitPassword} style={{ flex: 2 }} />
                </View>
              </Card>
            </View>
          )}
          {status === 'error' && (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, justifyContent: 'center', padding: 20 }]}>
              <PdfError title={err.title || 'Não foi possível abrir'} message={err.message || ERRORS.render} onRetry={reopen}>
                <Button kind="ghost" label="Voltar à lista" onPress={back} />
              </PdfError>
            </View>
          )}
          {status === 'ready' && chrome && total > 0 && !searchOn && (
            <View pointerEvents="none" style={{ position: 'absolute', top: 10, alignSelf: 'center', paddingHorizontal: 16, minHeight: 30, borderRadius: 15, backgroundColor: theme.invert, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T size={13} weight="600" style={{ color: theme.onInvert, fontVariant: ['tabular-nums'] }}>{`${page} de ${total}`}</T>
              {pageHasNotes && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} accessibilityLabel="Esta página tem notas" />}
            </View>
          )}
        </View>
        {status === 'ready' && searchOn && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
            <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => runSearch(q)} autoFocus returnKeyType="search" placeholder="Procurar no documento" placeholderTextColor={theme.muted}
              selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Procurar no documento" maxLength={120}
              style={{ flex: 1, minHeight: 44, fontSize: 16, color: theme.ink, paddingHorizontal: 16, borderRadius: 22, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
            <T size={13} muted style={{ minWidth: 60, textAlign: 'center', fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="polite">
              {searching ? 'A procurar' : hits ? (hits.count ? `${hits.index + 1} de ${hits.count}` : 'Sem resultados') : ''}
            </T>
            <GlyphButton name="up" label="Resultado anterior" disabled={!hits?.count} onPress={() => send({ c: 'step', d: -1 })} />
            <GlyphButton name="down" label="Resultado seguinte" disabled={!hits?.count} onPress={() => send({ c: 'step', d: 1 })} />
            <GlyphButton name="close" label="Fechar a pesquisa" onPress={closeSearch} />
          </View>
        )}
        {status === 'ready' && chrome && !searchOn && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
            <GlyphButton name="pages" label={thumbs ? 'Esconder as miniaturas' : 'Mostrar as miniaturas das páginas'} active={thumbs} onPress={toggleThumbs} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <GlyphButton name="minus" label="Reduzir" disabled={zoom <= 0.5} onPress={() => send({ c: 'zoom', by: 1 / 1.25 })} />
              <Pressable onPress={() => { tap('select'); send({ c: 'zoomTo', z: 1 }); }} accessibilityRole="button" accessibilityLabel={`Ampliação de ${Math.round(zoom * 100)} por cento. Toque para voltar a 100`} style={{ minWidth: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <T size={14} weight="600" style={{ fontVariant: ['tabular-nums'] }}>{`${Math.round(zoom * 100)}%`}</T>
              </Pressable>
              <GlyphButton name="plus" label="Ampliar" disabled={zoom >= 4} onPress={() => send({ c: 'zoom', by: 1.25 })} />
            </View>
            <View style={{ flexDirection: 'row' }}>
              <GlyphButton name="search" label="Procurar no documento" onPress={() => { setSearchOn(true); setChrome(true); }} />
              <HairButton id="notes" label="Notas do documento" active={pageHasNotes} onPress={() => setNotesOpen(true)} />
              <HairButton id="assistant" label="FDAIE: resumir, perguntar e explicar" onPress={() => setAiOpen(true)} />
            </View>
          </View>
        )}
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <Dot size={22} numberOfLines={2}>{title}</Dot>
        {total > 0 && <T size={13} muted>{`${total} ${total === 1 ? 'página' : 'páginas'}${doc?.file.bytes ? `, ${fmtBytes(doc.file.bytes)}` : ''}${notes.length ? `, ${notes.length} ${notes.length === 1 ? 'nota' : 'notas'}` : ''}`}</T>}
        {total > 1 && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Field value={goTo} onChangeText={(v) => setGoTo(v.replace(/[^0-9]/g, '').slice(0, 6))} placeholder={`Ir para a página (1 a ${total})`} keyboardType="number-pad" returnKeyType="go" onSubmitEditing={jump} containerStyle={{ flex: 1 }} accessibilityLabel="Número da página" />
            <Button label="Ir" disabled={!goTo} onPress={jump} />
          </View>
        )}
        {status === 'ready' && <Button kind="ghost" label="Resumir, perguntar ou explicar" onPress={() => { setMenu(false); setAiOpen(true); }} />}
        {status === 'ready' && <Button kind="ghost" label="Notas" onPress={() => { setMenu(false); setNotesOpen(true); }} />}
        <Button kind="ghost" label="Partilhar" disabled={!doc} onPress={() => { setMenu(false); if (doc) sharePdf(doc.file); }} />
        <Button kind="ghost" label="Mudar o nome" disabled={!doc} onPress={() => { setMenu(false); if (doc) setRenaming(doc); }} />
        <Button kind="ghost" label="Apagar" disabled={!doc} onPress={() => { setMenu(false); if (doc) confirmDelete(doc, back); }} />
      </Sheet>
      <NotesSheet visible={notesOpen} onClose={() => setNotesOpen(false)} notes={notes} page={page} total={total}
        onSave={(n) => storeNotes(upsertNote(notes, n))} onRemove={(id) => storeNotes(removeNote(notes, id))} onGo={(n) => send({ c: 'go', n })} />
      {status === 'ready' && (
        <AiSheet visible={aiOpen} onClose={() => setAiOpen(false)} title={title} page={page} loadText={loadText} loadPage={loadPage} />
      )}
      <RenameSheet doc={renaming} onClose={() => setRenaming(null)} onDone={(d) => { if (d.file.uri !== uri && notes.length) save(notesKey(d.file.uri), notes); setDoc(d); setParams({ uri: d.file.uri, title: d.file.title, id: d.file.id }); }} />
    </Screen>
  );
}

const FALLBACK_NOTE: Record<'abrir' | 'palavra-passe' | 'pesquisa', string> = {
  abrir: 'O leitor nativo não abriu este ficheiro. Aberto no modo compatível.',
  'palavra-passe': 'Documento protegido: esta versão do Android só o abre no modo compatível.',
  pesquisa: 'A pesquisa no texto precisa do Android 15 no leitor nativo. Aberto no modo compatível.',
};

/** Escolhe o leitor: nativo quando o módulo existe e o pedido não é o modo compatível; senão pdf.js. */
export function PdfViewer(props: ScreenProps) {
  const { setParams } = useNav();
  const compat = props.params.modo === 'compativel' || !nativePdfAvailable();
  if (compat) return <PdfWebViewer {...props} />;
  return <PdfNativeScreen {...props} onFallback={(why) => setParams({ ...props.params, modo: 'compativel', nota: FALLBACK_NOTE[why] })} />;
}

/** Leitor nativo com as notas por página, o FDAIE e o menu do documento. */
function PdfNativeScreen({ params, onFallback }: ScreenProps & { onFallback: (why: 'abrir' | 'palavra-passe' | 'pesquisa') => void }) {
  const { back, setParams } = useNav();
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const fallbackTitle = typeof params.title === 'string' && params.title ? params.title : 'Documento';
  const viewer = useRef<NativePdfHandle | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [textOk, setTextOk] = useState(false);
  const [initial, setInitial] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notes, setNotes] = useState<PageNote[]>([]);
  const [goTo, setGoTo] = useState('');
  const [renaming, setRenaming] = useState<Doc | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let live = true;
    Promise.all([listPdfs().catch(() => []), listLocal().catch(() => [])]).then(([all, local]) => {
      if (!live) return;
      const p = pathOf(uri);
      const l = local.find((x) => pathOf(x.uri) === p);
      const f = all.find((x) => pathOf(x.uri) === p);
      setDoc(l ? { file: localToFile(l), local: l } : { file: f ?? { id: String(params.id ?? uri), title: fallbackTitle, uri, createdAt: Date.now(), source: 'ficheiro' }, local: null });
    });
    load<unknown>(notesKey(uri), []).then((v) => { if (live) setNotes(cleanNotes(v)); }).catch(() => {});
    load<LastRead>('pdf:last', {}).then((m) => { if (live) setInitial(m?.[lastKey(uri)]?.page ?? 1); }).catch(() => { if (live) setInitial(1); });
    return () => { live = false; clearTimeout(saveTimer.current); };
  }, [uri]); // eslint-disable-line react-hooks/exhaustive-deps
  const storeNotes = (next: PageNote[]) => { setNotes(next); save(notesKey(uri), next); };
  const onPage = (n: number, t: number) => {
    setPage(n);
    setTotal(t);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      load<LastRead>('pdf:last', {}).then((m) => {
        const map: LastRead = m && typeof m === 'object' ? m : {};
        map[lastKey(uri)] = { page: n, total: t, at: Date.now() };
        const keys = Object.keys(map).sort((a, b) => (map[b]?.at ?? 0) - (map[a]?.at ?? 0));
        for (const k of keys.slice(100)) delete map[k];
        save('pdf:last', map);
      }).catch(() => {});
    }, 700);
  };
  const loadText = useCallback(async (progress: (read: number, total: number) => void): Promise<DocText | null> => {
    const v = viewer.current;
    if (!v || !v.textSupported) return null;
    return v.allText(TEXT_MAX_PAGES, TEXT_MAX_CHARS, progress);
  }, []);
  const loadPage = useCallback(async (n: number) => (viewer.current ? viewer.current.pageText(n) : ''), []);
  const jump = () => {
    const n = parseInt(goTo, 10);
    if (!Number.isFinite(n) || n < 1 || (total && n > total)) { alerta('Página inválida', total ? `Escreva um número entre 1 e ${total}.` : 'Escreva o número da página.'); return; }
    viewer.current?.goTo(n);
    setGoTo('');
    setMenu(false);
  };
  const title = doc?.file.title ?? fallbackTitle;
  const openAi = () => { if (textOk) setAiOpen(true); else onFallback('pesquisa'); };

  return (
    <Screen title={title} scroll={false} right={<AccaoTopo icon="more" label="Mais opções do documento" onPress={() => setMenu(true)} />}>
      {initial === null ? <Loading label="A abrir o documento" /> : (
        <NativePdfViewer ref={viewer} uri={uri} initialPage={initial} onFallback={onFallback} onPage={onPage}
          onReady={(i) => { setTotal(i.pages); setTextOk(i.text); }}
          marked={(n) => notesOnPage(notes, n).length > 0}
          extra={<>
            <HairButton id="notes" label="Notas do documento" active={notesOnPage(notes, page).length > 0} onPress={() => setNotesOpen(true)} />
            <HairButton id="assistant" label="FDAIE: resumir, perguntar e explicar" onPress={openAi} />
          </>} />
      )}
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <Dot size={22} numberOfLines={2}>{title}</Dot>
        {total > 0 && <T size={13} muted>{`${total} ${total === 1 ? 'página' : 'páginas'}${doc?.file.bytes ? `, ${fmtBytes(doc.file.bytes)}` : ''}${notes.length ? `, ${notes.length} ${notes.length === 1 ? 'nota' : 'notas'}` : ''}. Leitor nativo do Android.`}</T>}
        {total > 1 && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Field value={goTo} onChangeText={(v) => setGoTo(v.replace(/[^0-9]/g, '').slice(0, 6))} placeholder={`Ir para a página (1 a ${total})`} keyboardType="number-pad" returnKeyType="go" onSubmitEditing={jump} containerStyle={{ flex: 1 }} accessibilityLabel="Número da página" />
            <Button label="Ir" disabled={!goTo} onPress={jump} />
          </View>
        )}
        <Button kind="ghost" label="Resumir, perguntar ou explicar" onPress={() => { setMenu(false); openAi(); }} />
        <Button kind="ghost" label="Notas" onPress={() => { setMenu(false); setNotesOpen(true); }} />
        {!textOk && <Button kind="ghost" label="Abrir no modo compatível" onPress={() => { setMenu(false); setParams({ ...params, modo: 'compativel' }); }} />}
        <Button kind="ghost" label="Partilhar" disabled={!doc} onPress={() => { setMenu(false); if (doc) sharePdf(doc.file); }} />
        <Button kind="ghost" label="Mudar o nome" disabled={!doc} onPress={() => { setMenu(false); if (doc) setRenaming(doc); }} />
        <Button kind="ghost" label="Apagar" disabled={!doc} onPress={() => { setMenu(false); if (doc) confirmDelete(doc, back); }} />
      </Sheet>
      <NotesSheet visible={notesOpen} onClose={() => setNotesOpen(false)} notes={notes} page={page} total={total}
        onSave={(n) => storeNotes(upsertNote(notes, n))} onRemove={(id) => storeNotes(removeNote(notes, id))} onGo={(n) => viewer.current?.goTo(n)} />
      {textOk && <AiSheet visible={aiOpen} onClose={() => setAiOpen(false)} title={title} page={page} loadText={loadText} loadPage={loadPage} />}
      <RenameSheet doc={renaming} onClose={() => setRenaming(null)} onDone={(d) => { if (d.file.uri !== uri && notes.length) save(notesKey(d.file.uri), notes); setDoc(d); setParams({ uri: d.file.uri, title: d.file.title, id: d.file.id }); }} />
    </Screen>
  );
}
