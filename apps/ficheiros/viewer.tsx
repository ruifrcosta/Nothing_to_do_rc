// Visualizadores dos Ficheiros do NOTHING: fotografias com ampliação (dois dedos ou dois toques) e passagem entre
// elas, vídeos no leitor interno (expo-video) e PDF no leitor nativo do Android. Nada abre noutra app.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Image, PanResponder, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, Field, Screen, Sheet, T, tap, alerta, MEDIA } from '@nothing/ui/componentes';
import { GlyphButton } from '@nothing/services/productivity/taskUi';
import { NativePdfViewer, nativePdfAvailable } from '@nothing/services/pdf/nativeViewer';
import { NothingFicheiros, type MediaItem } from '@nothing/native/ficheiros';
import { ZOOM_DOUBLE, clampPan, clampScale, cleanName, containSize, fmtDuration, fmtSize } from './logic';
import { getViewerList } from './media';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';

/** Fotografia ampliável: dois dedos para ampliar, um dedo para mover quando ampliada, dois toques para 2,5x. */
function ZoomImage({ item, width, height, onZoom, onTap }: { item: MediaItem; width: number; height: number; onZoom: (zoomed: boolean) => void; onTap: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const st = useRef({ s: 1, x: 0, y: 0, startDist: 0, startS: 1, startX: 0, startY: 0, lastTap: 0, moved: false, downX: 0, downY: 0 });
  const content = containSize(item.width, item.height, width, height);
  const apply = (s: number, x: number, y: number) => {
    const c = clampPan(s, x, y, content.w, content.h, width, height);
    st.current.s = s; st.current.x = c.x; st.current.y = c.y;
    scale.setValue(s); tx.setValue(c.x); ty.setValue(c.y);
  };
  const reset = (to = 1) => {
    apply(to, 0, 0);
    onZoom(to > 1);
  };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2 || st.current.s > 1,
    onMoveShouldSetPanResponder: (e, g) => e.nativeEvent.touches.length === 2 || (st.current.s > 1 && (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4)),
    onPanResponderGrant: (e) => {
      const t = e.nativeEvent.touches;
      st.current.moved = false;
      st.current.startS = st.current.s; st.current.startX = st.current.x; st.current.startY = st.current.y;
      st.current.startDist = t.length === 2 ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) : 0;
    },
    onPanResponderMove: (e, g) => {
      const t = e.nativeEvent.touches;
      if (t.length === 2) {
        const d = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
        if (!st.current.startDist) { st.current.startDist = d; st.current.startS = st.current.s; return; }
        apply(clampScale(st.current.startS * (d / st.current.startDist)), st.current.x, st.current.y);
        st.current.moved = true;
      } else if (st.current.s > 1) {
        apply(st.current.s, st.current.startX + g.dx, st.current.startY + g.dy);
        if (Math.abs(g.dx) + Math.abs(g.dy) > 6) st.current.moved = true;
      }
    },
    onPanResponderRelease: () => { onZoom(st.current.s > 1.01); if (st.current.s <= 1.01) reset(1); },
    onPanResponderTerminate: () => { onZoom(st.current.s > 1.01); },
  }), [width, height, content.w, content.h]); // eslint-disable-line react-hooks/exhaustive-deps
  const press = () => {
    const now = Date.now();
    if (now - st.current.lastTap < 280) { st.current.lastTap = 0; tap('select'); reset(st.current.s > 1.01 ? 1 : ZOOM_DOUBLE); return; }
    st.current.lastTap = now;
    setTimeout(() => { if (st.current.lastTap === now) onTap(); }, 290);
  };
  return (
    <View style={{ width, height, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }} {...pan.panHandlers}
      onTouchStart={(e) => { st.current.downX = e.nativeEvent.pageX; st.current.downY = e.nativeEvent.pageY; st.current.moved = false; }}
      onTouchEnd={(e) => {
        const dx = Math.abs(e.nativeEvent.pageX - st.current.downX);
        const dy = Math.abs(e.nativeEvent.pageY - st.current.downY);
        if (e.nativeEvent.touches.length === 0 && !st.current.moved && dx < 10 && dy < 10) press();
      }}>
      <Animated.Image source={{ uri: item.uri }} resizeMode="contain" resizeMethod="resize" accessibilityLabel={item.name}
        style={{ width, height, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }} />
    </View>
  );
}

/** Informação do ficheiro, com mudar o nome. */
export function InfoSheet({ item, onClose, onRenamed }: { item: MediaItem | null; onClose: () => void; onRenamed?: (name: string) => void }) {
  const [name, setName] = useState('');
  useEffect(() => { setName(item?.name ?? ''); }, [item]);
  if (!item) return null;
  const rename = async () => {
    const clean = cleanName(name, item.name);
    if (!clean) { alerta('Nome inválido', 'O nome não pode ficar vazio nem ter barras.'); return; }
    if (clean === item.name) { onClose(); return; }
    try {
      const done = await NothingFicheiros?.rename(item.uri, clean);
      if (done) { tap('success'); onRenamed?.(done); onClose(); } else alerta('Nome não mudou', 'O Android não autorizou a mudança.');
    } catch { alerta('Nome não mudou', 'O Android não deixou mudar o nome deste ficheiro.'); }
  };
  const when = new Date(item.taken > 0 ? item.taken : item.modified);
  return (
    <Sheet visible={!!item} onClose={onClose}>
      <Dot size={20} numberOfLines={2}>{item.name}</Dot>
      <T size={13} muted>{[
        fmtSize(item.size),
        when.toLocaleString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        item.width > 0 ? `${item.width} x ${item.height}` : '',
        item.duration > 0 ? fmtDuration(item.duration) : '',
        item.path ? `Pasta ${item.path.replace(/\/$/, '')}` : '',
      ].filter(Boolean).join('\n')}</T>
      <Field label="Nome" value={name} onChangeText={setName} returnKeyType="done" onSubmitEditing={rename} autoCapitalize="none" />
      <Button kind="accent" label="Mudar o nome" disabled={!name.trim() || name === item.name} onPress={rename} />
    </Sheet>
  );
}

/** Fotografias: passar com o dedo, ampliar, partilhar, ver a informação e apagar. */
export function PhotoViewer({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back } = useNav();
  const { width, height } = useWindowDimensions();
  const [list, setList] = useState<MediaItem[]>(() => getViewerList());
  const start = Math.max(0, list.findIndex((x) => x.uri === params.uri));
  const [index, setIndex] = useState(start);
  const [zoomed, setZoomed] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [info, setInfo] = useState<MediaItem | null>(null);
  const item = list[index];
  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const v = viewableItems[0];
    if (v && typeof v.index === 'number') setIndex(v.index);
  }).current;
  if (!item) return <Screen title="Fotografia"><T muted>Esta fotografia já não existe.</T></Screen>;
  const remove = () => alerta('Mandar para o lixo?', `${item.name}. No Android 11 ou seguinte fica 30 dias no lixo do Android.`, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Apagar', style: 'destructive', onPress: async () => {
        try {
          const n = (await NothingFicheiros?.remove([item.uri], true)) ?? 0;
          if (!n) return;
          tap('success');
          const next = list.filter((x) => x.uri !== item.uri);
          if (!next.length) { back(); return; }
          setList(next);
          setIndex(Math.min(index, next.length - 1));
        } catch { alerta('Não apagou', 'O Android não deixou apagar este ficheiro.'); }
      },
    },
  ]);
  return (
    <View style={{ flex: 1, backgroundColor: MEDIA.fundo }}>
      <FlatList data={list} horizontal pagingEnabled scrollEnabled={!zoomed} initialScrollIndex={start} keyExtractor={(x) => x.uri}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })} showsHorizontalScrollIndicator={false}
        onViewableItemsChanged={onViewable} viewabilityConfig={{ itemVisiblePercentThreshold: 60 }} windowSize={3} maxToRenderPerBatch={2} initialNumToRender={1}
        renderItem={({ item: it }) => <ZoomImage item={it} width={width} height={height} onZoom={setZoomed} onTap={() => setChrome((c) => !c)} />} />
      {chrome && (
        <>
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 36, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}>
            <Button kind="ghost" label="Voltar" onPress={back} />
            <T size={14} style={{ color: MEDIA.texto, flex: 1, textAlign: 'center' }} numberOfLines={1}>{`${index + 1} de ${list.length}`}</T>
            <View style={{ width: 72 }} />
          </View>
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, paddingBottom: 28, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-around', backgroundColor: 'rgba(0,0,0,0.45)' }}>
            <GlyphButton name="share" label="Partilhar" color={MEDIA.texto} onPress={() => { NothingFicheiros?.share([item.uri], item.name); }} />
            <GlyphButton name="more" label="Informação e mudar o nome" color={MEDIA.texto} onPress={() => setInfo(item)} />
            <GlyphButton name="close" label="Mandar para o lixo" color={theme.accent} onPress={remove} />
          </View>
        </>
      )}
      <InfoSheet item={info} onClose={() => setInfo(null)} onRenamed={(name) => setList((l) => l.map((x) => (x.uri === item.uri ? { ...x, name } : x)))} />
    </View>
  );
}

/** Vídeo no leitor interno do NOTHING (expo-video), com os controlos do leitor. */
export function VideoViewer({ params }: ScreenProps) {
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const title = typeof params.title === 'string' ? params.title : 'Vídeo';
  const player = useVideoPlayer(uri, (p) => { p.loop = false; p.play(); });
  return (
    <Screen title={title} scroll={false} padded={false} right={<AccaoTopo icon="share" label="Partilhar" onPress={() => { NothingFicheiros?.share([uri], title); }} />}>
      <View style={{ flex: 1, backgroundColor: MEDIA.fundo }}>
        <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls contentFit="contain" allowsPictureInPicture />
      </View>
    </Screen>
  );
}

/** PDF no leitor nativo do Android (numa app autónoma sem a app PDF). */
export function PdfFileViewer({ params }: ScreenProps) {
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const title = typeof params.title === 'string' ? params.title : 'Documento';
  return (
    <Screen title={title} scroll={false} padded={false} right={<AccaoTopo icon="share" label="Partilhar" onPress={() => { NothingFicheiros?.share([uri], title); }} />}>
      {nativePdfAvailable() ? <NativePdfViewer uri={uri} />
        : <Card><T size={14}>Esta versão do NOTHING ainda não tem o leitor de PDF nativo. Actualize o NOTHING.</T></Card>}
    </Screen>
  );
}
