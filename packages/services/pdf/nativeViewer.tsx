// Leitor de PDF nativo do NOTHING: páginas desenhadas pelo PdfRenderer do Android (PdfNativoModule.kt), sem WebView
// nem bibliotecas de fora. Desenha só as páginas à volta das visíveis, numa largura arredondada que a cache do
// Android reaproveita; em ampliações grandes junta o detalhe da zona visível. Pesquisa e texto para o FDAIE no
// Android 15 ou seguinte; antes disso, o leitor oferece o modo compatível (pdf.js). Usado pela app PDF e pelos
// Ficheiros.
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, PixelRatio, Pressable, ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { NothingPdf, type PdfImage, type PdfOpen } from '@nothing/native/pdfNativo';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, Field, Loading, T, tap, MEDIA } from '@nothing/ui/componentes';
import { GlyphButton } from '../productivity/taskUi';
import {
  GAP, ZOOM_MAX, ZOOM_MIN, clampZoom, currentPage, detailRegion, keepAnchor, layoutPages, nativeError, needsDetail, renderWidth, searchPages,
  visibleRange, windowPages, type TextHit,
} from './nativo';

export const nativePdfAvailable = () => !!NothingPdf;

export type NativePdfHandle = {
  goTo: (page: number) => void;
  /** Texto de uma página (vazio se o Android não o dá). */
  pageText: (page: number) => Promise<string>;
  /** Texto das primeiras maxPages páginas, ou null se o Android não dá texto. */
  allText: (maxPages: number, maxChars: number, progress?: (read: number, total: number) => void) => Promise<{ pages: string[]; read: number; total: number; truncated: boolean } | null>;
  textSupported: boolean;
};

type Props = {
  uri: string;
  initialPage?: number;
  /** O leitor nativo não serve (documento protegido num Android antigo, ficheiro que não abriu, pesquisa sem texto). */
  onFallback?: (why: 'abrir' | 'palavra-passe' | 'pesquisa') => void;
  onPage?: (page: number, total: number) => void;
  onReady?: (info: { pages: number; text: boolean; paper: string | null }) => void;
  /** Botões a juntar à direita da barra de baixo (notas, FDAIE). */
  extra?: React.ReactNode;
  /** Marca de notas na página actual (ponto na cor de destaque junto ao número). */
  marked?: (page: number) => boolean;
};

export const NativePdfViewer = forwardRef<NativePdfHandle, Props>(function NativePdfViewer({ uri, initialPage, onFallback, onPage, onReady, extra, marked }, ref) {
  const { theme } = useTheme();
  const ratio = PixelRatio.get();
  const [doc, setDoc] = useState<PdfOpen | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'password'>('loading');
  const [err, setErr] = useState<ReturnType<typeof nativeError> | null>(null);
  const [pw, setPw] = useState('');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState(0);
  const [scrollX, setScrollX] = useState(0);
  const [images, setImages] = useState<Record<number, PdfImage>>({});
  const [detail, setDetail] = useState<{ page: number; img: PdfImage; left: number; top: number; width: number; height: number } | null>(null);
  const [chrome, setChrome] = useState(true);
  const [searchOn, setSearchOn] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<TextHit[] | null>(null);
  const [hit, setHit] = useState(0);
  const [searching, setSearching] = useState(false);
  const vScroll = useRef<{ scrollTo: (o: { x?: number; y?: number; animated?: boolean }) => void } | null>(null);
  const alive = useRef(true);
  const docRef = useRef<PdfOpen | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const want = useRef<Set<string>>(new Set());
  const texts = useRef<Map<number, string>>(new Map());
  const pinch = useRef({ active: false, start: 0, scale: 1 });
  const [pinchScale, setPinchScale] = useState(1);
  const lastTap = useRef(0);
  const detailTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // ---------- abrir e fechar
  const open = useCallback(async (password: string | null) => {
    if (!NothingPdf) { onFallback?.('abrir'); return; }
    setStatus('loading');
    try {
      const d = await NothingPdf.open(uri, password);
      if (!alive.current) { NothingPdf.close(d.id); return; }
      if (docRef.current) NothingPdf.close(docRef.current.id);
      docRef.current = d;
      texts.current.clear();
      setDoc(d);
      setImages({});
      setStatus('ready');
      setPw('');
      onReady?.({ pages: d.pages, text: d.text, paper: d.paper });
    } catch (e: any) {
      if (!alive.current) return;
      const info = nativeError(e?.code);
      if (info.password) { setErr(info); setStatus('password'); return; }
      if (info.compativel && onFallback) { onFallback(e?.code === 'password-unsupported' ? 'palavra-passe' : 'abrir'); return; }
      setErr(info);
      setStatus('error');
    }
  }, [uri]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    alive.current = true;
    open(null);
    return () => {
      alive.current = false;
      clearTimeout(detailTimer.current);
      if (docRef.current) { try { NothingPdf?.close(docRef.current.id); } catch {} docRef.current = null; }
    };
  }, [open]);

  // ---------- disposição
  const layout = useMemo(() => (doc ? layoutPages(doc.sizes, size.w, zoom) : { boxes: [], total: 0 }), [doc, size.w, zoom]);
  const [first, last] = visibleRange(layout.boxes, offset, size.h);
  const page = doc ? Math.min(doc.pages, currentPage(layout.boxes, offset, size.h)) : 1;
  useEffect(() => { if (doc) onPage?.(page, doc.pages); }, [page, doc]); // eslint-disable-line react-hooks/exhaustive-deps

  // Página inicial (onde ficou).
  const placed = useRef(false);
  useEffect(() => {
    if (!doc || placed.current || !size.h || !layout.boxes.length) return;
    placed.current = true;
    const p = Math.min(doc.pages, Math.max(1, initialPage ?? 1));
    if (p > 1) setTimeout(() => vScroll.current?.scrollTo({ y: layout.boxes[p - 1].top - GAP, animated: false }), 50);
  }, [doc, size.h, layout.boxes, initialPage]);

  // ---------- desenhar as páginas da janela, uma de cada vez
  useEffect(() => {
    const d = doc;
    if (!d || !NothingPdf || !layout.boxes.length || size.w <= 0) return;
    const pages = windowPages(first + 1, last + 1, d.pages);
    const keep = new Set(windowPages(first + 1, last + 1, d.pages, 4));
    setImages((m) => {
      const next: Record<number, PdfImage> = {};
      for (const k of Object.keys(m)) if (keep.has(Number(k))) next[Number(k)] = m[Number(k)];
      return Object.keys(next).length === Object.keys(m).length ? m : next;
    });
    for (const p of pages) {
      const w = renderWidth(layout.boxes[p - 1].width, ratio);
      const key = `${d.id}:${p}:${w}`;
      if (want.current.has(key)) continue;
      want.current.add(key);
      queue.current = queue.current.then(async () => {
        if (!alive.current || docRef.current?.id !== d.id) return;
        try {
          const img = await NothingPdf!.renderPage(d.id, p, w);
          if (alive.current && docRef.current?.id === d.id) setImages((m) => ({ ...m, [p]: img }));
        } catch {
          want.current.delete(key);
        }
      });
    }
  }, [doc, first, last, layout.boxes, size.w, ratio]);

  // ---------- detalhe em ampliações grandes (zona visível da página do meio)
  const scheduleDetail = useCallback(() => {
    clearTimeout(detailTimer.current);
    detailTimer.current = setTimeout(async () => {
      const d = docRef.current;
      if (!d || !NothingPdf) return;
      const i = Math.max(0, page - 1);
      const box = layout.boxes[i];
      if (!box) return;
      const [pw, ph] = d.sizes[i];
      if (!needsDetail(pw, ph, box.width, ratio)) { setDetail(null); return; }
      const r = detailRegion(box, pw, offset, size.h, scrollX, size.w, ratio);
      if (!r) return;
      try {
        const img = await NothingPdf.renderRegion(d.id, i + 1, r.scale, r.x, r.y, r.w, r.h);
        if (alive.current && docRef.current?.id === d.id) setDetail({ page: i + 1, img, left: r.left, top: r.top, width: r.width, height: r.height });
      } catch {}
    }, 260);
  }, [page, layout.boxes, offset, scrollX, size, ratio]);
  useEffect(() => { setDetail(null); scheduleDetail(); }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- ampliação
  const setZoomKeep = useCallback((z: number) => {
    const nz = clampZoom(z);
    if (nz === zoom) return;
    const y = keepAnchor(offset, size.h, zoom, nz);
    setZoom(nz);
    setTimeout(() => vScroll.current?.scrollTo({ y, animated: false }), 0);
  }, [zoom, offset, size.h]);

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length === 2,
    onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length === 2,
    onPanResponderGrant: (e) => {
      const [a, b] = e.nativeEvent.touches;
      if (!a || !b) return;
      pinch.current = { active: true, start: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1, scale: 1 };
    },
    onPanResponderMove: (e) => {
      const [a, b] = e.nativeEvent.touches;
      if (!pinch.current.active || !a || !b) return;
      const s = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) / pinch.current.start;
      pinch.current.scale = Math.min(ZOOM_MAX / zoom, Math.max(ZOOM_MIN / zoom, s));
      setPinchScale(pinch.current.scale);
    },
    onPanResponderRelease: () => {
      const s = pinch.current.scale;
      pinch.current.active = false;
      setPinchScale(1);
      if (Math.abs(s - 1) > 0.03) setZoomKeep(zoom * s);
    },
    onPanResponderTerminate: () => { pinch.current.active = false; setPinchScale(1); },
  }), [zoom, setZoomKeep]);

  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) { setZoomKeep(zoom > 1.2 ? 1 : 2); lastTap.current = 0; return; }
    lastTap.current = now;
    setTimeout(() => { if (lastTap.current === now && !searchOn) setChrome((c) => !c); }, 290);
  };

  // ---------- texto e pesquisa
  const pageText = useCallback(async (p: number): Promise<string> => {
    const d = docRef.current;
    if (!d || !d.text || !NothingPdf) return '';
    const known = texts.current.get(p);
    if (known !== undefined) return known;
    let s = '';
    try { s = await NothingPdf.pageText(d.id, p); } catch {}
    texts.current.set(p, s);
    return s;
  }, []);
  const goTo = useCallback((p: number) => {
    const b = layout.boxes[Math.max(0, Math.min(layout.boxes.length - 1, p - 1))];
    if (b) vScroll.current?.scrollTo({ y: Math.max(0, b.top - GAP), animated: true });
  }, [layout.boxes]);
  useImperativeHandle(ref, () => ({
    goTo,
    pageText,
    textSupported: !!doc?.text,
    allText: async (maxPages, maxChars, progress) => {
      const d = docRef.current;
      if (!d || !d.text) return null;
      const total = d.pages;
      const n = Math.min(total, maxPages);
      const pages: string[] = [];
      let chars = 0;
      let read = 0;
      for (let p = 1; p <= n; p++) {
        if (!alive.current) return null;
        const s = await pageText(p);
        pages.push(s);
        read++;
        chars += s.length;
        progress?.(read, n);
        if (chars >= maxChars) break;
      }
      return { pages, read, total, truncated: read < total };
    },
  }), [goTo, pageText, doc]);

  const runSearch = async () => {
    const d = docRef.current;
    if (!d) return;
    if (!d.text) { onFallback?.('pesquisa'); return; }
    setSearching(true);
    const all: string[] = [];
    for (let p = 1; p <= Math.min(d.pages, 500); p++) all.push(await pageText(p));
    if (!alive.current) return;
    const found = searchPages(all, q);
    setHits(found);
    setHit(0);
    setSearching(false);
    if (found.length) goTo(found[0].page);
  };
  const step = (dir: 1 | -1) => {
    if (!hits?.length) return;
    const i = (hit + dir + hits.length) % hits.length;
    setHit(i);
    goTo(hits[i].page);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => { setOffset(e.nativeEvent.contentOffset.y); };
  const onLayout = (e: LayoutChangeEvent) => { const { width, height } = e.nativeEvent.layout; setSize({ w: width, h: height }); };

  // ---------- ecrãs de estado
  if (status === 'password') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: theme.bg }}>
        <Card>
          <Dot size={20}>Documento protegido</Dot>
          <T size={14} muted style={{ marginTop: 8, lineHeight: 21 }}>{err?.message ?? 'Este PDF pede uma palavra-passe.'} Não fica guardada.</T>
          <Field value={pw} onChangeText={setPw} secureTextEntry autoFocus autoCapitalize="none" autoCorrect={false} placeholder="Palavra-passe do documento" returnKeyType="go"
            onSubmitEditing={() => { if (pw) open(pw); }} accessibilityLabel="Palavra-passe do documento" containerStyle={{ marginTop: 16 }} />
          <View style={{ flexDirection: 'row', marginTop: 16 }}><Button kind="accent" label="Abrir" disabled={!pw} onPress={() => open(pw)} style={{ flex: 1 }} /></View>
        </Card>
      </View>
    );
  }
  if (status === 'error') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: theme.bg }}>
        <Card>
          <Dot size={20}>{err?.title ?? 'Não foi possível abrir'}</Dot>
          <T size={14} muted style={{ marginTop: 8, lineHeight: 21 }}>{err?.message ?? ''}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
            <Button kind="accent" label="Tentar de novo" onPress={() => open(null)} style={{ flex: 1 }} />
            {!!onFallback && err?.compativel && <Button kind="ghost" label="Modo compatível" onPress={() => onFallback('abrir')} style={{ flex: 1 }} />}
          </View>
        </Card>
      </View>
    );
  }

  const contentW = size.w > 0 ? Math.max(size.w, (layout.boxes[0]?.width ?? size.w) + GAP * 2) : 0;
  const shown = doc ? windowPages(first + 1, last + 1, doc.pages, 1) : [];
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ flex: 1 }} onLayout={onLayout} {...pan.panHandlers}>
        {status === 'loading' || !doc ? (
          <View style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]}><Loading label="A abrir o documento" /></View>
        ) : (
          <ScrollView horizontal scrollEnabled={zoom > 1.01} nestedScrollEnabled showsHorizontalScrollIndicator={false}
            onScroll={(e) => setScrollX(e.nativeEvent.contentOffset.x)} onMomentumScrollEnd={scheduleDetail} scrollEventThrottle={64}
            contentContainerStyle={{ width: contentW }}>
            <ScrollView ref={vScroll as React.Ref<any>} nestedScrollEnabled onScroll={onScroll} scrollEventThrottle={32} onMomentumScrollEnd={scheduleDetail} onScrollEndDrag={scheduleDetail}
              style={{ width: contentW }} contentContainerStyle={{ height: layout.total, width: contentW }}>
              <Pressable onPress={onTap} style={{ height: layout.total, width: contentW, transform: [{ scale: pinchScale }] }} accessibilityRole="none">
                {shown.map((p) => {
                  const b = layout.boxes[p - 1];
                  const img = images[p];
                  return (
                    <View key={p} style={{ position: 'absolute', top: b.top, left: GAP, width: b.width, height: b.height, backgroundColor: MEDIA.papel, borderRadius: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, overflow: 'hidden' }}
                      accessible accessibilityLabel={`Página ${p} de ${doc.pages}`}>
                      {img ? <Image source={{ uri: img.uri }} style={{ width: b.width, height: b.height }} resizeMode="stretch" fadeDuration={0} />
                        : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T size={13} style={{ color: MEDIA.marcaPapel }}>{String(p)}</T></View>}
                      {detail && detail.page === p && (
                        <Image source={{ uri: detail.img.uri }} style={{ position: 'absolute', left: detail.left, top: detail.top, width: detail.width, height: detail.height }} fadeDuration={0} />
                      )}
                    </View>
                  );
                })}
              </Pressable>
            </ScrollView>
          </ScrollView>
        )}
        {status === 'ready' && doc && chrome && !searchOn && (
          <View pointerEvents="none" style={{ position: 'absolute', top: 10, alignSelf: 'center', paddingHorizontal: 16, minHeight: 30, borderRadius: 15, backgroundColor: theme.invert, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={13} weight="600" style={{ color: theme.onInvert, fontVariant: ['tabular-nums'] }}>{`${page} de ${doc.pages}`}</T>
            {marked?.(page) && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
          </View>
        )}
      </View>
      {status === 'ready' && searchOn && (
        <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <TextInput value={q} onChangeText={setQ} onSubmitEditing={runSearch} autoFocus returnKeyType="search" placeholder="Procurar no documento" placeholderTextColor={theme.muted}
              selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Procurar no documento" maxLength={120}
              style={{ flex: 1, minHeight: 44, fontSize: 16, color: theme.ink, paddingHorizontal: 16, borderRadius: 22, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
            <T size={13} muted style={{ minWidth: 60, textAlign: 'center', fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="polite">
              {searching ? 'A procurar' : hits ? (hits.length ? `${hit + 1} de ${hits.length}` : 'Sem resultados') : ''}
            </T>
            <GlyphButton name="up" label="Resultado anterior" disabled={!hits?.length} onPress={() => step(-1)} />
            <GlyphButton name="down" label="Resultado seguinte" disabled={!hits?.length} onPress={() => step(1)} />
            <GlyphButton name="close" label="Fechar a pesquisa" onPress={() => { setSearchOn(false); setHits(null); setQ(''); }} />
          </View>
          {!!hits?.length && <T size={12} muted numberOfLines={2}>{`Página ${hits[hit].page}: ${hits[hit].excerpt}`}</T>}
        </View>
      )}
      {status === 'ready' && chrome && !searchOn && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <GlyphButton name="minus" label="Reduzir" disabled={zoom <= ZOOM_MIN} onPress={() => setZoomKeep(zoom / 1.25)} />
            <Pressable onPress={() => { tap('select'); setZoomKeep(1); }} accessibilityRole="button" accessibilityLabel={`Ampliação de ${Math.round(zoom * 100)} por cento. Toque para voltar a 100`} style={{ minWidth: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <T size={14} weight="600" style={{ fontVariant: ['tabular-nums'] }}>{`${Math.round(zoom * 100)}%`}</T>
            </Pressable>
            <GlyphButton name="plus" label="Ampliar" disabled={zoom >= ZOOM_MAX} onPress={() => setZoomKeep(zoom * 1.25)} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            <GlyphButton name="search" label={doc?.text ? 'Procurar no documento' : 'Procurar no documento, no modo compatível'} onPress={() => { if (doc?.text) { setSearchOn(true); setChrome(true); } else onFallback?.('pesquisa'); }} />
            {extra}
          </View>
        </View>
      )}
    </View>
  );
});
