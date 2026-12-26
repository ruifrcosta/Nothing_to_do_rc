import { useEffect, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import type { ScreenProps } from '../../core/registry';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { usePlayer, type Track } from '../../core/player';
import { Attribution, Button, Dot, EmptyState, ErrorState, IconButton, Screen, SectionTitle, Sheet, T, tap } from '../../ui/kit';
import { fullTrackQuery, SAMPLE_LABEL } from './sources';
import { ClockGlyph, Cover, fmt, MediaRow, NowDot, openLink, PauseGlyph, PlayGlyph, QueueGlyph, SkipGlyph } from './ui';

/** De onde vem a faixa, para a atribuição no fim do leitor. */
export function trackSource(t: Track): { name: string; link: string } {
  if (t.id.startsWith('au:')) return { name: 'Audius', link: 'Ver no Audius' };
  if (t.id.startsWith('ia:')) return { name: 'Internet Archive, licença Creative Commons ou domínio público', link: 'Ver no Internet Archive' };
  if (t.id.startsWith('jam-')) return { name: 'Jamendo, licença Creative Commons', link: 'Ver no Jamendo' };
  if (t.id.startsWith('cc:')) return { name: 'ccMixter, licença Creative Commons', link: 'Ver no ccMixter' };
  if (t.id.startsWith('dz:')) return { name: 'Deezer, amostra oficial de 30 segundos', link: 'Ouvir completa no Deezer' };
  if (t.id.startsWith('pod:')) return { name: 'feed público do podcast', link: 'Site do podcast' };
  if (t.id.startsWith('lv:')) return { name: 'LibriVox, domínio público', link: 'Ver na LibriVox' };
  return { name: 'Radio Browser. A estação transmite o seu próprio sinal', link: 'Site da estação' };
}

/** Barra de progresso: tocar ou arrastar salta para essa parte da faixa. */
function Scrubber() {
  const p = usePlayer();
  const { theme } = useTheme();
  const [w, setW] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const canSeek = p.duration > 0 && w > 0;
  const frac = drag ?? (p.duration ? Math.min(1, p.position / p.duration) : 0);
  const at = (x: number) => Math.max(0, Math.min(1, x / (w || 1)));
  return (
    <View style={{ gap: 4 }}>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => canSeek}
        onMoveShouldSetResponder={() => canSeek}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => setDrag(at(e.nativeEvent.locationX))}
        onResponderMove={(e) => setDrag(at(e.nativeEvent.locationX))}
        onResponderRelease={() => { if (drag != null) { tap('select'); p.seekTo(drag * p.duration); } setDrag(null); }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Posição na faixa"
        accessibilityValue={{ text: `${fmt(p.position)} de ${fmt(p.duration)}` }}
        accessibilityActions={[{ name: 'increment', label: 'Avançar 30 segundos' }, { name: 'decrement', label: 'Recuar 15 segundos' }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? p.seekBy(30) : p.seekBy(-15))}
        style={{ height: 32, justifyContent: 'center' }}
      >
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: theme.line }}>
          <View style={{ width: `${frac * 100}%`, height: 4, borderRadius: 2, backgroundColor: theme.accent }} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, frac * w - (drag != null ? 9 : 6)), width: drag != null ? 18 : 12, height: drag != null ? 18 : 12, borderRadius: 9, backgroundColor: theme.accent }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={12} muted>{fmt(drag != null ? drag * p.duration : p.position)}</T>
        <T size={12} muted>{p.duration > 0 ? `-${fmt(Math.max(0, p.duration - (drag != null ? drag * p.duration : p.position)))}` : '0:00'}</T>
      </View>
    </View>
  );
}

function useMinutesLeft(at: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!at) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [at]);
  return at ? Math.max(1, Math.ceil((at - now) / 60000)) : 0;
}

const SLEEP = [15, 30, 45, 60, 90];

/** Botão secundário com legenda por baixo. */
function Secondary({ label, caption, onPress, active, children }: { label: string; caption: string; onPress: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: 6, flex: 1 }}>
      <IconButton label={label} onPress={onPress} active={active} size={48}>{children}</IconButton>
      <T size={12} muted>{caption}</T>
    </View>
  );
}

export function PlayerScreen({ params }: ScreenProps) {
  const p = usePlayer();
  const { theme } = useTheme();
  const { go, setParams } = useNav();
  const { width } = useWindowDimensions();
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const queueY = useRef(0);
  const [sleepOpen, setSleepOpen] = useState(false);
  const left = useMinutesLeft(p.sleepAt);

  // Pesquisa global: abre o leitor com a faixa escolhida, uma só vez.
  useEffect(() => {
    const t = params.track as Track | undefined;
    if (t?.uri && t.id !== p.track?.id) p.play(t);
    if (t) setParams({ track: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!p.track) {
    return (
      <Screen title="A tocar">
        <EmptyState title="Nada a tocar" hint="Escolha uma faixa, rádio, podcast ou audiolivro." action={{ label: 'Abrir a Música', onPress: () => go('audio') }} />
      </Screen>
    );
  }

  const t = p.track;
  const live = t.kind === 'radio';
  const side = Math.min(width - 40, 360);
  const upcoming = p.queue.slice(p.index + 1);
  const src = trackSource(t);
  const fg = theme.ink;

  return (
    <Screen title="A tocar" scrollRef={scroll}>
      <View style={{ alignItems: 'center', paddingTop: 8 }}>
        <Cover uri={t.artwork} seed={t.title} width={side} radius={24} />
      </View>
      <View style={{ gap: 4, marginTop: 8 }}>
        <Dot size={28} numberOfLines={2} accessibilityRole="header" style={{ letterSpacing: 0 }}>{t.title}</Dot>
        <T muted numberOfLines={2}>{t.subtitle}</T>
      </View>

      {live ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
          <NowDot />
          <T size={14} weight="600">{p.playing ? 'Em directo' : 'Em pausa'}</T>
        </View>
      ) : <Scrubber />}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, paddingVertical: 4 }}>
        <IconButton label={p.index > 0 ? 'Faixa anterior' : 'Voltar ao início da faixa'} onPress={p.previous} size={56}>
          <SkipGlyph back color={fg} />
        </IconButton>
        <Pressable onPress={() => { tap(); p.toggle(); }} accessibilityRole="button" accessibilityLabel={p.playing ? 'Pausa' : 'Tocar'} hitSlop={8}
          style={({ pressed }) => ({ width: 84, height: 84, borderRadius: 42, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
          {p.playing ? <PauseGlyph size={28} color="#FFFFFF" /> : <PlayGlyph size={30} color="#FFFFFF" />}
        </Pressable>
        <View style={{ opacity: upcoming.length ? 1 : 0.35 }}>
          <IconButton label="Faixa seguinte" onPress={() => { if (upcoming.length) p.next(); }} size={56}>
            <SkipGlyph color={fg} />
          </IconButton>
        </View>
      </View>
      {p.buffering && <T size={13} muted style={{ textAlign: 'center' }}>A carregar</T>}

      <View style={{ flexDirection: 'row', marginTop: 4 }}>
        {!live && (
          <Secondary label="Recuar 15 segundos" caption="Recuar" onPress={() => p.seekBy(-15)}>
            <T size={14} weight="700">15</T>
          </Secondary>
        )}
        {!live && (
          <Secondary label="Avançar 30 segundos" caption="Avançar" onPress={() => p.seekBy(30)}>
            <T size={14} weight="700">30</T>
          </Secondary>
        )}
        <Secondary label={p.sleepAt ? `Temporizador ligado, faltam ${left} minutos` : 'Temporizador para parar'} caption={p.sleepAt ? `${left} min` : 'Temporizador'} active={!!p.sleepAt} onPress={() => setSleepOpen(true)}>
          {p.sleepAt ? <T size={13} weight="700" style={{ color: '#FFFFFF' }}>{left}</T> : <ClockGlyph color={fg} />}
        </Secondary>
        <Secondary label="Ver a fila" caption="Fila" onPress={() => scroll.current?.scrollTo({ y: queueY.current, animated: true })}>
          <QueueGlyph color={fg} />
        </Secondary>
      </View>

      {p.error && <ErrorState message={`${p.error} Tente de novo ou escolha outra faixa.`} onRetry={() => p.playQueue(p.queue, p.index)} />}

      {t.id.startsWith('dz:') && (
        <View style={{ gap: 8 }}>
          <T size={14} muted>{`${SAMPLE_LABEL}. A faixa completa está no Deezer ou pode existir numa fonte livre.`}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button kind="accent" label="Procurar a faixa completa numa fonte livre" onPress={() => go('audio', 'index', { tab: 'musica', musicaTerm: fullTrackQuery(t) })} />
            {!!t.artistId && <Button kind="ghost" label="Mais do artista" onPress={() => go('audio', 'dzartist', { id: t.artistId })} />}
          </View>
        </View>
      )}

      {!!t.artistId && t.id.startsWith('au:') && (
        <MediaRow title={`Mais de ${t.subtitle}`} subtitle="Faixas do artista no Audius" onPress={() => go('audio', 'artist', { id: t.artistId, name: t.subtitle })} last />
      )}

      <View onLayout={(e) => { queueY.current = e.nativeEvent.layout.y; }}>
        <SectionTitle>A seguir</SectionTitle>
        {upcoming.length ? upcoming.map((q, i) => (
          <MediaRow key={`${q.id}-${i}`} title={q.title} subtitle={q.subtitle} left={<Cover uri={q.artwork} seed={q.title} width={44} radius={12} />}
            right={<T size={13} muted>{`${i + 1}`}</T>} onPress={() => p.playQueue(p.queue, p.index + 1 + i)} last={i === upcoming.length - 1} />
        )) : <T size={14} muted style={{ marginTop: 8 }}>{live ? 'A rádio toca sem fila.' : 'Não há mais faixas na fila.'}</T>}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {!!t.homepage && <Button kind="ghost" label={src.link} onPress={() => openLink(t.homepage)} />}
        <Button kind="ghost" label="Parar" onPress={p.stop} />
      </View>
      <Attribution>{`Fonte: ${src.name}.`}</Attribution>

      <Sheet visible={sleepOpen} onClose={() => setSleepOpen(false)}>
        <Dot size={22}>Temporizador</Dot>
        <T size={14} muted>A reprodução pára sozinha no fim do tempo escolhido.</T>
        <View>
          {SLEEP.map((m, i) => (
            <MediaRow key={m} title={`${m} minutos`} onPress={() => { p.setSleep(m); setSleepOpen(false); }} last={i === SLEEP.length - 1 && !p.sleepAt} />
          ))}
          {!!p.sleepAt && <MediaRow title="Desligar o temporizador" subtitle={`Faltam ${left} min`} active onPress={() => { p.setSleep(null); setSleepOpen(false); }} last />}
        </View>
      </Sheet>
    </Screen>
  );
}
