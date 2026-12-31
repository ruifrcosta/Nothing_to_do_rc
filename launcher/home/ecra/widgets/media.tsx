import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { usePlayer, usePlayerProgress } from '@nothing/core/player';
import { Ponto } from '@nothing/native';
import { T, tap } from '@nothing/ui/componentes';
import { isReduced } from '@nothing/ui/motion';
import { toTrack } from '@nothing/app-radio';
import { useNews } from '@nothing/app-noticias/store';
import { registerWidget, type WProps } from '../../widgetRegistry';
import { mediaPoll, usePoller, useTick } from '../base';
import { useBibleLast, useLibrary, useRadioFavs, useVerse } from '../dados';
import { Icon, Invite, Label, Progress, RoundBtn, Tap } from '../primitivos';

/*
 * Música e leitura: o que está a tocar (com capa, progresso e controlos), rádio favorita, notícias de IA a
 * passar, manchete, artigo do dia do Estudo, versículo do dia e a leitura em curso na Bíblia.
 * Tocar e pausar é a pessoa a mexer no leitor do NOTHING, como no próprio leitor.
 */

const MusicaAgora = memo(function MusicaAgora({ w, h, width, height, theme }: WProps) {
  const p = usePlayer();
  const prog = usePlayerProgress();
  const ext = usePoller(mediaPoll, !p.track);
  const { go } = useNav();
  const title = p.track?.title ?? ext?.title ?? null;
  if (!title) return <Invite title="Nada a tocar" hint="Toque para escolher música, rádio ou um podcast." icon="onda" compact={w < 2} onPress={() => go('audio')} />;
  const sub = p.track?.subtitle ?? ext?.artist ?? '';
  const art = p.track?.artwork ?? ext?.art ?? null;
  const playing = p.track ? p.playing : !!ext?.playing;
  const ctl = !p.track && !!ext?.active;
  const media = (a: 'previous' | 'toggle' | 'next') => { try { Ponto?.mediaAction(a); } catch {} mediaPoll.read(); };
  const toggle = () => { tap('light'); if (p.track) p.toggle(); else if (ctl) media('toggle'); };
  const next = () => { tap('light'); if (p.track) p.next(); else media('next'); };
  const prev = () => { tap('light'); if (p.track) p.previous(); else media('previous'); };
  const frac = p.track && prog.duration > 0 ? prog.position / prog.duration : ext?.duration ? (ext.position ?? 0) / ext.duration : null;
  const artSize = w >= 4 && h >= 2 ? height - 28 : h >= 2 ? Math.min(width * 0.38, height * 0.45) : height - 24;
  const cover = (
    <View style={{ width: artSize, height: artSize, borderRadius: Math.min(18, artSize / 4), backgroundColor: theme.soft ?? theme.line, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {art ? <Image source={{ uri: art }} style={{ width: artSize, height: artSize }} /> : <Icon name="onda" size={artSize * 0.4} color={theme.muted} />}
    </View>
  );
  if (w < 2) return <Tap onPress={toggle} label={playing ? `Pausar ${title}` : `Tocar ${title}`} style={{ alignItems: 'center', justifyContent: 'center' }}><Icon name={playing ? 'pausa' : 'play'} size={width * 0.36} /></Tap>;
  const controls = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {(h >= 2 || w >= 4) && <RoundBtn label="Anterior" onPress={prev} size={36}><Icon name="anterior" size={14} /></RoundBtn>}
      <RoundBtn label={playing ? 'Pausa' : 'Tocar'} onPress={toggle} solid size={42}><Icon name={playing ? 'pausa' : 'play'} size={16} color={theme.onInvert} /></RoundBtn>
      {(h >= 2 || w >= 4) && <RoundBtn label="Seguinte" onPress={next} size={36}><Icon name="seguinte" size={14} /></RoundBtn>}
    </View>
  );
  const text = (
    <View style={{ flex: 1, gap: 2 }}>
      <EqBars playing={playing} />
      <T size={h >= 2 ? 16 : 14} weight="600" numberOfLines={h >= 2 ? 2 : 1}>{title}</T>
      {!!sub && <T size={12} muted numberOfLines={1}>{sub}</T>}
    </View>
  );
  return (
    <Pressable onPress={() => go('audio', p.track ? 'player' : 'index')} accessibilityRole="button" accessibilityLabel={`${title}. Abrir o leitor`} style={{ flex: 1, padding: 12, gap: 12, flexDirection: h >= 2 && w < 4 ? 'column' : 'row', alignItems: h >= 2 && w < 4 ? 'stretch' : 'center' }}>
      {h >= 2 && w < 4 ? <View style={{ flexDirection: 'row', gap: 12 }}>{cover}{text}</View> : <>{cover}{text}</>}
      <View style={{ gap: 8, alignItems: h >= 2 && w < 4 ? 'stretch' : 'flex-end' }}>
        {h >= 2 && frac !== null && <Progress value={frac} height={3} />}
        <View style={{ alignItems: h >= 2 && w < 4 ? 'center' : 'flex-end' }}>{controls}</View>
      </View>
    </Pressable>
  );
});

/** Barras do equalizador; paradas quando nada toca ou com menos movimento. */
function EqBars({ playing }: { playing: boolean }) {
  const { theme } = useTheme();
  const vals = useRef([0, 1, 2, 3].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    if (!playing || isReduced()) { vals.forEach((v) => v.setValue(0.3)); return; }
    const loop = Animated.loop(Animated.parallel(vals.map((v, i) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.3, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]))));
    loop.start();
    return () => loop.stop();
  }, [playing, vals]);
  return <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 12 }}>{vals.map((v, i) => <Animated.View key={i} style={{ width: 3, height: 12, borderRadius: 1.5, backgroundColor: theme.accent, transform: [{ scaleY: v }] }} />)}</View>;
}

const RadioFavorita = memo(function RadioFavorita({ w, h, theme }: WProps) {
  const favs = useRadioFavs();
  const p = usePlayer();
  const { go } = useNav();
  if (favs.value === undefined) return <View style={{ flex: 1 }} />;
  if (!favs.value.length) return <Invite title="Rádio favorita" hint="Guarde estações na Rádio para as tocar daqui." icon="onda" compact={w < 2} onPress={() => go('music')} />;
  const list = favs.value.slice(0, w >= 4 ? (h >= 2 ? 6 : 3) : h >= 2 ? 3 : 1);
  const playingId = p.track?.kind === 'radio' ? p.track.id : null;
  const play = (i: number) => {
    const st = favs.value![i];
    tap('light');
    if (playingId === st.stationuuid) p.toggle(); else p.play(toTrack(st as any));
  };
  if (w < 2) {
    const on = playingId === list[0].stationuuid && p.playing;
    return <Tap onPress={() => play(0)} label={`${on ? 'Pausar' : 'Tocar'} ${list[0].name}`} style={{ alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 }}><Icon name={on ? 'pausa' : 'play'} size={22} color={theme.accent} /><T size={10} numberOfLines={1}>{list[0].name.trim()}</T></Tap>;
  }
  return (
    <View style={{ flex: 1, padding: 12, gap: 8 }}>
      <Pressable onPress={() => go('music')} accessibilityRole="button" accessibilityLabel="Abrir a Rádio"><Label accent>Rádio</Label></Pressable>
      <View style={{ flex: 1, flexDirection: w >= 4 ? 'row' : 'column', flexWrap: 'wrap', gap: 8 }}>
        {list.map((st, i) => {
          const on = playingId === st.stationuuid && p.playing;
          return (
            <Pressable key={st.stationuuid} onPress={() => play(i)} accessibilityRole="button" accessibilityLabel={`${on ? 'Pausar' : 'Tocar'} ${st.name}`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: on ? theme.invert : 'transparent', opacity: pressed ? 0.6 : 1, width: w >= 4 ? '48%' : undefined })}>
              <Icon name={on ? 'pausa' : 'play'} size={12} color={on ? theme.onInvert : theme.accent} />
              <T size={13} numberOfLines={1} style={{ flex: 1, color: on ? theme.onInvert : theme.ink }}>{st.name.trim()}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const NoticiasIA = memo(function NoticiasIA({ w, h, theme }: WProps) {
  const news = useNews(false);
  const { go } = useNav();
  const now = useTick(60000).getTime();
  const ai = news.items.filter((x) => x.sections.includes('ia' as any));
  const items = (ai.length ? ai : news.items).slice(0, 12);
  if (!news.ready) return <View style={{ flex: 1 }} />;
  if (!items.length) return <Invite title="Notícias de IA" hint="Abra as Notícias para actualizar." icon="livro" compact={w < 2} onPress={() => go('news')} />;
  // Passa à seguinte a cada minuto: calmo, sem animação contínua.
  const i0 = Math.floor(now / 60000) % items.length;
  const rows = Math.max(1, h * 2 - 1);
  const shown = Array.from({ length: Math.min(rows, items.length) }, (_, k) => items[(i0 + k) % items.length]);
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Pressable onPress={() => go('news')} accessibilityRole="button" accessibilityLabel="Abrir as Notícias" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label accent>{ai.length ? 'Inteligência artificial' : 'Notícias'}</Label>
        <T size={11} muted>{news.offline ? 'guardadas' : `${items.length}`}</T>
      </Pressable>
      {shown.map((it, k) => (
        <Pressable key={it.id ?? it.url} onPress={() => go('news', 'article', { item: it })} accessibilityRole="button" accessibilityLabel={`${it.title}, ${it.source}`} style={{ gap: 2, paddingTop: k ? 6 : 0, borderTopWidth: k ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
          <T size={w >= 4 && k === 0 && h >= 2 ? 15 : 13} weight={k === 0 ? '600' : undefined} numberOfLines={2}>{it.title}</T>
          <T size={11} muted numberOfLines={1}>{it.source}</T>
        </Pressable>
      ))}
    </View>
  );
});

const Manchete = memo(function Manchete({ w, h, width, height, theme }: WProps) {
  const news = useNews(false);
  const { go } = useNav();
  const it = news.items[0];
  if (!news.ready) return <View style={{ flex: 1 }} />;
  if (!it) return <Invite title="Manchete" hint="Abra as Notícias para actualizar." icon="livro" compact={w < 2} onPress={() => go('news')} />;
  const big = h >= 2;
  return (
    <Tap onPress={() => go('news', 'article', { item: it })} label={`${it.title}, ${it.source}`} style={{ padding: 0 }}>
      {big && it.image ? <Image source={{ uri: it.image }} style={{ position: 'absolute', width, height, opacity: 0.25 }} /> : null}
      <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
        <Label accent>{it.source}</Label>
        <T size={big ? (w >= 4 ? 22 : 18) : 15} weight="700" numberOfLines={big ? 4 : 2} style={{ lineHeight: big ? (w >= 4 ? 27 : 23) : 20 }}>{it.title}</T>
        {big && it.summary ? <T size={12} muted numberOfLines={2}>{it.summary}</T> : null}
      </View>
    </Tap>
  );
});

const EstudoArtigo = memo(function EstudoArtigo({ w, h }: WProps) {
  const lib = useLibrary();
  const { go } = useNav();
  const day = Math.floor(Date.now() / 86400000);
  if (lib.value === undefined) return <View style={{ flex: 1 }} />;
  if (!lib.value.length) return <Invite title="Artigo do dia" hint="Guarde artigos no Estudo e um aparece aqui cada dia." icon="livro" compact={w < 2} onPress={() => go('study')} />;
  const s = lib.value[day % lib.value.length];
  const paper = s.paper as any;
  return (
    <Tap onPress={() => go('study', 'biblioteca')} label={`Artigo do dia: ${paper.title}`} style={{ padding: 16, gap: 8 }}>
      <Label accent>Artigo do dia</Label>
      <T size={h >= 2 ? 16 : 14} weight="600" numberOfLines={h >= 2 ? 3 : 2}>{paper.title ?? 'Sem título'}</T>
      {h >= 2 && <T size={12} muted numberOfLines={2}>{[Array.isArray(paper.authors) ? paper.authors.slice(0, 2).join(', ') : paper.authors, paper.year].filter(Boolean).join(', ')}</T>}
      {h >= 2 && w >= 4 && !!s.note && <T size={12} numberOfLines={2}>{s.note}</T>}
    </Tap>
  );
});

const BibliaVersiculo = memo(function BibliaVersiculo({ w, h, theme }: WProps) {
  const v = useVerse();
  const { go } = useNav();
  if (!v.value) return v.error ? <Invite title="Versículo do dia" hint="Toque para abrir a Bíblia." icon="livro" compact={w < 2} onPress={() => go('bible')} /> : <View style={{ flex: 1 }} />;
  const size = h >= 3 ? 19 : h >= 2 ? 16 : 13;
  return (
    <Tap onPress={() => go('bible')} label={`${v.value.text}. ${v.value.ref}`} style={{ padding: 16, justifyContent: 'space-between' }}>
      <T size={size} numberOfLines={Math.max(2, h * 3)} style={{ lineHeight: size * 1.4 }}>{v.value.text}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 12, height: 1, backgroundColor: theme.accent }} /><T size={12} muted numberOfLines={1}>{v.value.ref}</T></View>
    </Tap>
  );
});

const BibliaLeitura = memo(function BibliaLeitura({ w }: WProps) {
  const last = useBibleLast();
  const { go } = useNav();
  if (last.value === undefined) return <View style={{ flex: 1 }} />;
  if (!last.value) return <Invite title="Leitura em curso" hint="Comece a ler na Bíblia e retome daqui." icon="livro" compact={w < 2} onPress={() => go('bible')} />;
  const l = last.value;
  const book = l.bookId.charAt(0).toUpperCase() + l.bookId.slice(1);
  return (
    <Tap onPress={() => go('bible', 'chapter', { bookId: l.bookId, chapter: l.chapter })} label={`Continuar a ler ${book}, capítulo ${l.chapter}`} style={{ padding: 16, justifyContent: 'center', gap: 4 }}>
      <Label accent>Continuar a ler</Label>
      <T size={16} weight="600" numberOfLines={1}>{`${book} ${l.chapter}`}</T>
      {w >= 2 && <T size={12} muted>Toque para abrir o capítulo</T>}
    </Tap>
  );
});

export function registerMedia() {
  registerWidget({ type: 'musica-agora', label: 'A tocar agora', family: 'media', sizes: ['1x1', '4x1', '2x2', '4x2'], defaultSize: '4x1', render: MusicaAgora, heavy: true, description: 'Capa, progresso e controlos do que está a tocar.', keywords: ['música', 'podcast', 'leitor'], apps: ['audio', 'music'] });
  registerWidget({ type: 'radio-favorita', label: 'Rádio favorita', family: 'media', sizes: ['1x1', '2x1', '2x2', '4x2'], defaultSize: '2x2', render: RadioFavorita, description: 'As suas estações guardadas, num toque.', keywords: ['estação', 'ouvir'], apps: ['music'] });
  registerWidget({ type: 'noticias-ia', label: 'Notícias de IA', family: 'leitura', sizes: ['2x1', '4x1', '2x2', '4x2', '4x3'], defaultSize: '4x2', render: NoticiasIA, description: 'As notícias de inteligência artificial, a passar devagar.', keywords: ['tecnologia', 'IA'], apps: ['news'] });
  registerWidget({ type: 'manchete', label: 'Manchete', family: 'leitura', sizes: ['2x1', '4x1', '2x2', '4x2', '4x3'], defaultSize: '4x2', render: Manchete, description: 'A notícia principal do momento.', keywords: ['jornal', 'notícias'], apps: ['news'] });
  registerWidget({ type: 'estudo-artigo', label: 'Artigo do dia', family: 'leitura', sizes: ['2x1', '2x2', '4x2'], defaultSize: '4x2', render: EstudoArtigo, description: 'Um artigo da sua biblioteca do Estudo, diferente cada dia.', keywords: ['ciência', 'estudo'], apps: ['study'] });
  registerWidget({ type: 'biblia-versiculo', label: 'Versículo do dia', family: 'leitura', sizes: ['2x1', '4x1', '2x2', '4x2', '4x3'], defaultSize: '4x2', render: BibliaVersiculo, heavy: true, description: 'O versículo do dia da Bíblia.', keywords: ['bíblia', 'fé'], apps: ['bible'] });
  registerWidget({ type: 'biblia-leitura', label: 'Leitura em curso', family: 'leitura', sizes: ['2x1', '4x1'], defaultSize: '2x1', render: BibliaLeitura, description: 'Retome o capítulo onde parou na Bíblia.', keywords: ['bíblia', 'capítulo'], apps: ['bible'] });
}
