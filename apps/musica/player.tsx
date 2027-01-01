import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { usePlayerProgress, usePlayerState, useQueueExtender, type Track } from '@nothing/core/player';
import { hasModule } from '@nothing/core/registry';
import { Attribution, Button, Dot, EmptyState, ErrorState, HeroFade, IconButton, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/componentes';
import { fullTrackQuery, SAMPLE_LABEL } from './sources';
import { TrackActions, useLibrary } from './library';
import { LetraSheet } from './letra';
import { maxRetries, minutesLeft } from '@nothing/core/playerLogic';
import {
  ChevronGlyph, ClockGlyph, CloseGlyph, Cover, DotProgress, FadeGlyph, FavGlyph, fmt, HandleGlyph, LiveDot, MediaRow, openLink, PauseGlyph, PlayGlyph, QueueGlyph, SkipGlyph,
} from '@nothing/services/media/audioUi';
import { tMusica } from './i18n';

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

const LONG_KINDS = new Set(['podcast', 'book', 'story']);

/** Barra de pontos com os tempos; só esta parte volta a desenhar a cada segundo. */
function Progress() {
  const p = usePlayerState();
  const { position, duration } = usePlayerProgress();
  const frac = duration > 0 ? Math.min(1, position / duration) : 0;
  return (
    <View style={{ gap: 2 }}>
      <DotProgress fraction={frac} disabled={!(duration > 0)} onSeek={(f) => p.seekTo(f * duration)} label={tMusica('player.posicao_faixa')}
        valueText={`${fmt(position)} de ${fmt(duration)}`} onIncrement={() => p.seekBy(30)} onDecrement={() => p.seekBy(-15)} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={12} muted>{fmt(position)}</T>
        <T size={12} muted>{duration > 0 ? `-${fmt(Math.max(0, duration - position))}` : '0:00'}</T>
      </View>
    </View>
  );
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const SLEEP = [15, 30, 45, 60, 90];
const FADES = [0, 3, 6, 10];

/** Botão secundário com legenda por baixo. */
function Secondary({ label, caption, onPress, active, children }: { label: string; caption: string; onPress: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: 8, flex: 1 }}>
      <IconButton label={label} onPress={onPress} active={active} size={48}>{children}</IconButton>
      <T size={12} muted numberOfLines={1}>{caption}</T>
    </View>
  );
}

/** Símbolo da letra: três linhas de texto de comprimentos diferentes, com um ponto no fim da última. */
function LyricsGlyph({ color }: { color: string }) {
  return (
    <View style={{ gap: 4, width: 18 }} importantForAccessibility="no-hide-descendants">
      {[18, 12, 15].map((w, i) => <View key={i} style={{ width: w, height: 2, borderRadius: 1, backgroundColor: color }} />)}
    </View>
  );
}

// ---- fila com arrastar para ordenar

const ROW = 64;

function QueueRow({ t, i, count, drag, dy, onStart, onMove, onEnd, onPlay, onRemove }: {
  t: Track; i: number; count: number; drag: { from: number; to: number } | null; dy: Animated.Value;
  onStart: (i: number) => void; onMove: (i: number, d: number) => void; onEnd: (i: number, d: number) => void; onPlay: () => void; onRemove: () => void;
}) {
  const { theme } = useTheme();
  const cb = useRef({ onStart, onMove, onEnd });
  cb.current = { onStart, onMove, onEnd };
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => cb.current.onStart(i),
    onPanResponderMove: (_, g) => cb.current.onMove(i, g.dy),
    onPanResponderRelease: (_, g) => cb.current.onEnd(i, g.dy),
    onPanResponderTerminate: (_, g) => cb.current.onEnd(i, g.dy),
  }), [i]);
  const dragging = drag?.from === i;
  const shift = !drag || dragging ? 0 : drag.from < i && i <= drag.to ? -ROW : drag.to <= i && i < drag.from ? ROW : 0;
  return (
    <Animated.View style={{ height: ROW, zIndex: dragging ? 2 : 0, transform: [{ translateY: dragging ? dy : shift }], backgroundColor: dragging ? theme.card : 'transparent', borderRadius: dragging ? 16 : 0 }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: i === count - 1 || dragging ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
        <Pressable onPress={() => { tap(); onPlay(); }} accessibilityRole="button" accessibilityLabel={tMusica('player.tocar_agora', { tTitle: t.title })} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Cover uri={t.artwork} seed={t.title} width={44} radius={10} />
          <View style={{ flex: 1 }}>
            <T size={15} weight="600" numberOfLines={1}>{t.title}</T>
            <T size={12} muted numberOfLines={1}>{t.subtitle}</T>
          </View>
        </Pressable>
        <IconButton label={tMusica('player.tirar_fila', { tTitle: t.title })} onPress={onRemove} size={36}><CloseGlyph color={theme.muted} size={12} /></IconButton>
        <View {...responder.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={tMusica('player.mudar_sitio_fila', { tTitle: t.title })}
          accessibilityActions={[{ name: 'increment', get label() { return tMusica('player.mais_baixo'); } }, { name: 'decrement', get label() { return tMusica('player.mais_cima'); } }]}
          onAccessibilityAction={(e) => cb.current.onEnd(i, e.nativeEvent.actionName === 'increment' ? ROW : -ROW)}
          style={{ width: 44, height: ROW, alignItems: 'center', justifyContent: 'center' }} hitSlop={6}>
          <HandleGlyph color={theme.muted} />
        </View>
      </View>
    </Animated.View>
  );
}

/** Folha da fila: tocar, tirar e arrastar pela pega para mudar a ordem. */
function QueueSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const p = usePlayerState();
  const first = p.index + 1;
  const items = p.queue.slice(first);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dy = useRef(new Animated.Value(0)).current;
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const clampTo = (i: number, d: number) => Math.max(0, Math.min(items.length - 1, i + Math.round(d / ROW)));
  return (
    <Sheet visible={visible} onClose={onClose} title={tMusica('player.fila')}>
      {p.track && <MediaRow title={p.track.title} subtitle={tMusica('player.tocar', { subtitle: p.track.subtitle })} active left={<Cover uri={p.track.artwork} seed={p.track.title} width={44} radius={10} />} last={!items.length} />}
      {items.length ? (
        <>
          <T size={13} muted>{tMusica('player.seguir_arraste_pela_pega', { count: items.length })}</T>
          <ScrollView scrollEnabled={!drag} style={{ maxHeight: 440 }} keyboardShouldPersistTaps="handled">
            {items.map((t, i) => (
              <QueueRow key={`${t.id}-${first + i}`} t={t} i={i} count={items.length} drag={drag} dy={dy}
                onStart={(at) => { tap('select'); dy.setValue(0); setDrag({ from: at, to: at }); }}
                onMove={(at, d) => { dy.setValue(d); const to = clampTo(at, d); if (dragRef.current && dragRef.current.to !== to) setDrag({ from: at, to }); }}
                onEnd={(at, d) => { const to = clampTo(at, d); dy.setValue(0); setDrag(null); if (to !== at) { tap('select'); p.moveInQueue(first + at, first + to); } }}
                onPlay={() => p.jumpTo(first + i)} onRemove={() => p.removeFromQueue(first + i)} />
            ))}
          </ScrollView>
        </>
      ) : <T size={14} muted>{p.track?.kind === 'radio' ? tMusica('player.radio_toca_sem_fila') : tMusica('player.nao_ha_mais_faixas')}</T>}
    </Sheet>
  );
}

// ---- ecrã A tocar

export function PlayerScreen({ params }: ScreenProps) {
  const p = usePlayerState();
  const L = useLibrary();
  const { theme } = useTheme();
  const { go, back, depth, setParams } = useNav();
  const { width } = useWindowDimensions();
  const [sheet, setSheet] = useState<'sleep' | 'queue' | 'fade' | 'menu' | 'letra' | null>(null);
  const now = useNow(!!p.sleepAt);
  const left = minutesLeft(p.sleepAt, now);

  // Pesquisa global: abre o leitor com a faixa escolhida, uma só vez.
  useEffect(() => {
    const t = params.track as Track | undefined;
    if (t?.uri && t.id !== p.track?.id) p.play(t);
    if (t) setParams({ track: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const collapse = () => (depth > 1 ? back() : go('audio'));
  // Hooks antes de qualquer retorno antecipado: o ecrã alterna entre vazio e com faixa.
  const radioOn = useQueueExtender();

  if (!p.track) {
    return (
      <Screen title={tMusica('player.tocar_2')}>
        <EmptyState title={tMusica('player.nada_tocar')} hint={tMusica('player.escolha_faixa_radio_podcast')} action={{ get label() { return tMusica('player.abrir_musica'); }, onPress: () => go('audio') }} />
      </Screen>
    );
  }

  const t = p.track;
  const live = t.kind === 'radio';
  const long = LONG_KINDS.has(t.kind);
  const side = Math.min(width - 40, 380);
  const upcoming = p.queue.slice(p.index + 1);
  const src = trackSource(t);
  const fg = theme.ink;
  const fav = L.isFav(t.id);
  const status = p.reconnecting ? `Sem sinal. A ligar de novo, tentativa ${p.reconnecting} de ${maxRetries(t.kind)}`
    : p.buffering ? 'A carregar' : live ? (p.playing ? 'Em directo' : 'Em pausa') : '';
  const sleepCaption = p.sleepEndOfTrack ? 'Fim da faixa' : p.sleepAt ? `${left} min` : 'Temporizador';

  return (
    <Screen padded>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
        <IconButton label={tMusica('player.fechar_ecra_tocar')} onPress={collapse}><ChevronGlyph color={fg} /></IconButton>
        <View style={{ alignItems: 'center', flex: 1 }}>
          <T size={12} muted weight="600">{live ? tMusica('player.radio') : t.kind === 'podcast' ? tMusica('player.podcast') : t.kind === 'book' || t.kind === 'story' ? tMusica('player.audiolivro') : tMusica('player.tocar_2')}</T>
          {upcoming.length > 0 && <T size={12} muted numberOfLines={1}>{`${p.index + 1} de ${p.queue.length}`}</T>}
        </View>
        {live ? <View style={{ width: 44 }} /> : (
          <IconButton label={tMusica('player.mais_opcoes')} onPress={() => setSheet('menu')}>
            <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: fg }} />)}</View>
          </IconButton>
        )}
      </View>

      <HeroFade id={t.id} style={{ alignItems: 'center', paddingTop: 8 }}>
        <Cover uri={t.artwork} seed={t.title} width={side} radius={28} />
      </HeroFade>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Dot size={26} numberOfLines={2} accessibilityRole="header" style={{ letterSpacing: 0 }}>{t.title}</Dot>
          <T muted numberOfLines={2}>{t.subtitle}</T>
          {!!t.licence && !/amostra/i.test(t.subtitle) && <T size={12} muted numberOfLines={1}>{tMusica('player.licenca', { licence: t.licence })}</T>}
        </View>
        {!live && (
          <IconButton label={fav ? tMusica('player.tirar_favoritas') : tMusica('player.guardar_nas_favoritas')} active={fav} onPress={() => { tap('success'); L.toggleFav(t); }}>
            <FavGlyph on={fav} color={fg} fill={theme.accentInk} />
          </IconButton>
        )}
      </View>

      {live ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 }} accessibilityLiveRegion="polite">
          <LiveDot on={p.playing} />
          <T size={14} weight="600">{status}</T>
        </View>
      ) : <Progress />}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, paddingVertical: 4 }}>
        <IconButton label={p.index > 0 ? tMusica('player.faixa_anterior') : tMusica('player.voltar_ao_inicio_faixa')} onPress={p.previous} size={56}>
          <SkipGlyph back color={fg} />
        </IconButton>
        <Pressable onPress={() => { tap(); p.toggle(); }} accessibilityRole="button" accessibilityLabel={p.playing ? tMusica('player.pausa') : tMusica('player.tocar_3')} hitSlop={8}
          style={({ pressed }) => ({ width: 84, height: 84, borderRadius: 42, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
          {p.playing ? <PauseGlyph size={28} color={theme.accentInk} /> : <PlayGlyph size={30} color={theme.accentInk} />}
        </Pressable>
        <View style={{ opacity: upcoming.length ? 1 : 0.35 }}>
          <IconButton label={upcoming.length ? tMusica('player.faixa_seguinte') : tMusica('player.nao_ha_faixa_seguinte')} onPress={() => { if (upcoming.length) p.next(); }} size={56}>
            <SkipGlyph color={fg} />
          </IconButton>
        </View>
      </View>
      {!live && !!status && <T size={13} muted style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">{status}</T>}

      <View style={{ flexDirection: 'row', marginTop: 4 }}>
        {long && (
          <Secondary label={tMusica('player.recuar_15_segundos')} caption="Recuar" onPress={() => p.seekBy(-15)}>
            <T size={14} weight="700">15</T>
          </Secondary>
        )}
        {long && (
          <Secondary label={tMusica('player.avancar_30_segundos')} caption="Avançar" onPress={() => p.seekBy(30)}>
            <T size={14} weight="700">30</T>
          </Secondary>
        )}
        <Secondary label={p.sleepAt ? tMusica('player.temporizador_ligado_faltam_minutos', { left }) : p.sleepEndOfTrack ? tMusica('player.temporizador_fim_faixa') : tMusica('player.temporizador_parar')} caption={sleepCaption}
          active={!!p.sleepAt || p.sleepEndOfTrack} onPress={() => setSheet('sleep')}>
          {p.sleepAt ? <T size={13} weight="700" tone="accentInk">{left}</T> : <ClockGlyph color={p.sleepEndOfTrack ? theme.accentInk : fg} />}
        </Secondary>
        {!live && !long && (
          <Secondary label={p.fade ? tMusica('player.transicao_suave_segundos', { fade: p.fade }) : tMusica('player.transicao_suave_entre_faixas')} caption={p.fade ? `${p.fade} s` : 'Transição'} active={!!p.fade} onPress={() => setSheet('fade')}>
            <FadeGlyph color={p.fade ? theme.accentInk : fg} />
          </Secondary>
        )}
        {!live && (
          <Secondary label={tMusica('player.ver_editar_fila')} caption="Fila" onPress={() => setSheet('queue')}>
            <QueueGlyph color={fg} />
          </Secondary>
        )}
        {t.kind === 'track' && !t.id.startsWith('dz:') && (
          <Secondary label={tMusica('player.ver_letra_faixa')} caption="Letra" onPress={() => setSheet('letra')}>
            <LyricsGlyph color={fg} />
          </Secondary>
        )}
      </View>

      {p.error && <ErrorState message={tMusica('player.tente_novo', { error: p.error, v: live ? tMusica('player.ou_escolha_outra_estacao') : upcoming.length ? tMusica('player.ou_passe_seguinte') : '' })} onRetry={p.toggle} />}

      {t.id.startsWith('dz:') && (
        <View style={{ gap: 8 }}>
          <T size={14} muted>{tMusica('player.faixa_completa_esta_deezer', { SAMPLE_LABEL: SAMPLE_LABEL() })}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button kind="accent" label={tMusica('player.procurar_faixa_completa')} onPress={() => go('audio', 'index', { view: 'pesquisa', musicaTerm: fullTrackQuery(t) })} />
            {!!t.artistId && <Button kind="ghost" label={tMusica('player.mais_artista')} onPress={() => go('audio', 'dzartist', { id: t.artistId })} />}
          </View>
        </View>
      )}

      {!live && (
        <>
          <SectionTitle action={upcoming.length > 3 ? <Button kind="ghost" label={tMusica('player.ver_tudo')} style={{ minHeight: 36, paddingHorizontal: 16 }} onPress={() => setSheet('queue')} /> : undefined}>{tMusica('player.seguir')}</SectionTitle>
          {upcoming.length ? (
            <View>
              {upcoming.slice(0, 3).map((q, i, arr) => (
                <MediaRow key={`${q.id}-${i}`} title={q.title} subtitle={q.subtitle} left={<Cover uri={q.artwork} seed={q.title} width={44} radius={12} />}
                  onPress={() => p.jumpTo(p.index + 1 + i)} last={i === arr.length - 1} />
              ))}
            </View>
          ) : <T size={14} muted>{radioOn ? tMusica('player.radio_junta_mais_faixas') : tMusica('player.nao_ha_mais_faixas_2')}</T>}
          {radioOn && upcoming.length > 0 && <T size={13} muted>{tMusica('player.radio_ligada_fila_continua')}</T>}
          {!!t.artistId && t.id.startsWith('au:') && (
            <MediaRow title={tMusica('player.mais', { subtitle: t.subtitle })} subtitle={tMusica('player.faixas_artista_audius')} onPress={() => go('audio', 'artist', { id: t.artistId, name: t.subtitle })} last />
          )}
        </>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {!!t.homepage && <Button kind="ghost" label={src.link} onPress={() => openLink(t.homepage)} />}
        {!live && hasModule('sound') && <Button kind="ghost" label={tMusica('player.equalizador')} onPress={() => go('sound')} />}
        <Button kind="ghost" label={tMusica('player.parar_fechar_leitor')} onPress={() => { p.stop(); collapse(); }} />
      </View>
      <Attribution>{tMusica('player.fonte', { srcName: src.name })}</Attribution>

      <Sheet visible={sheet === 'sleep'} onClose={() => setSheet(null)} title={tMusica('player.temporizador')} subtitle={tMusica('player.reproducao_sozinha_fim_tempo')}>
        <View>
          {SLEEP.map((m) => <MediaRow key={m} title={`${m} minutos`} onPress={() => { p.setSleep(m); setSheet(null); }} />)}
          {!live && <MediaRow title={tMusica('player.fim_desta_faixa')} active={p.sleepEndOfTrack} onPress={() => { p.setSleepEndOfTrack(true); setSheet(null); }} last={!p.sleepAt && !p.sleepEndOfTrack} />}
          {(!!p.sleepAt || p.sleepEndOfTrack) && (
            <MediaRow title={tMusica('player.desligar_temporizador')} subtitle={p.sleepAt ? tMusica('player.faltam_min', { left }) : tMusica('player.fim_faixa')} active onPress={() => { p.setSleep(null); p.setSleepEndOfTrack(false); setSheet(null); }} last />
          )}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'fade'} onClose={() => setSheet(null)} title={tMusica('player.transicao_suave')}
        subtitle={tMusica('player.volume_desce_nos_ultimos')}>
        <View>
          {FADES.map((s, i) => (
            <MediaRow key={s} title={s ? `${s} segundos` : tMusica('player.desligada')} active={p.fade === s} right={p.fade === s ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} /> : undefined}
              onPress={() => { p.setFade(s); setSheet(null); }} last={i === FADES.length - 1} />
          ))}
        </View>
      </Sheet>

      <QueueSheet visible={sheet === 'queue'} onClose={() => setSheet(null)} />
      <LetraSheet visible={sheet === 'letra'} onClose={() => setSheet(null)} />
      <TrackActions track={sheet === 'menu' ? t : null} onClose={() => setSheet(null)} inQueue />
    </Screen>
  );
}
