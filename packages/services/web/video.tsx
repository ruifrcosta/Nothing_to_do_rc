import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StatusBar, StyleSheet, View, useWindowDimensions } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenProps } from '@nothing/core/registry';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { EMBED_ORIGIN, parseYouTube, youtubeEmbed, youtubeErrorText, youtubeHtml, youtubePage, type YouTubeRef } from '@nothing/core/openInside';
import { useOpenInside } from '../ExternalAppSheet';
import { Button, Card, Dot, EmptyState, Screen, T, tap, usePlayerInset, MEDIA } from '@nothing/ui/componentes';
import { PauseGlyph, PlayGlyph } from '../media/audioUi';
import { floatAvailable, openFloat } from '../media/float';
import { forgetProgress, recordProgress, resumeOf } from '../media/library';
import { ytThumb } from '../media/youtube';
import { CompactHeader } from './page';
import { viewerModule } from './viewer';
import { webBlocked } from '../adblock/web';

/*
 * Vídeos e emissões em directo do YouTube dentro do NOTHING, com o leitor incorporado
 * oficial (permitido pelos termos do YouTube; nada de extrair o vídeo). Controlos do NOTHING
 * por baixo do leitor (tocar, 10 s para trás e para a frente, ecrã inteiro), ecrã inteiro na
 * horizontal dentro da app (o leitor roda quando o telefone está fixo na vertical), retoma no
 * ponto onde parou e mini janela flutuante dentro do NOTHING.
 */

const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { injectJavaScript(js: string): void };

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LIST_ID = /^[A-Za-z0-9_-]{10,64}$/;

/** Endereço do leitor a partir dos parâmetros do ecrã (ids validados) ou do endereço já pronto. */
export function embedFromParams(p: Record<string, any>, autoplay: boolean): { embed: string | null; watch: string; live: boolean } {
  const start = Number(p.start) || 0;
  if (typeof p.videoId === 'string' && VIDEO_ID.test(p.videoId)) {
    const ref = { type: 'video' as const, id: p.videoId, start };
    return { embed: youtubeEmbed(ref, { autoplay }), watch: youtubePage(ref), live: false };
  }
  if (typeof p.list === 'string' && LIST_ID.test(p.list)) {
    const ref: YouTubeRef = { type: 'playlist', list: p.list };
    return { embed: youtubeEmbed(ref, { autoplay }), watch: youtubePage(ref), live: false };
  }
  if (typeof p.channelId === 'string' && /^UC[A-Za-z0-9_-]{22}$/.test(p.channelId)) {
    const ref = { type: 'channel' as const, id: p.channelId };
    return { embed: youtubeEmbed(ref, { autoplay }), watch: youtubePage(ref), live: true };
  }
  const ref = typeof p.embed === 'string' ? parseYouTube(p.embed) : null;
  const embed = ref ? youtubeEmbed(ref, { autoplay }) : null;
  return { embed, watch: ref ? youtubePage(ref) : (typeof p.watch === 'string' ? p.watch : ''), live: ref?.type === 'channel' };
}

/** Medidas do leitor em ecrã inteiro: ocupa a janela; na vertical roda 90 graus para ficar na horizontal. */
export function fullFrame(w: number, h: number): { width: number; height: number; left: number; top: number; rotate: boolean } {
  if (w >= h) return { width: w, height: h, left: 0, top: 0, rotate: false };
  return { width: h, height: w, left: (w - h) / 2, top: (h - w) / 2, rotate: true };
}

function MiniGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 20, height: 15, borderRadius: 3, borderWidth: 1.6, borderColor: color, alignItems: 'flex-end', justifyContent: 'flex-end', padding: 2 }}>
      <View style={{ width: 8, height: 5, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

/** Quatro cantos finos; com exit os cantos viram para dentro. */
function FullGlyph({ color, exit }: { color: string; exit?: boolean }) {
  const c = { position: 'absolute' as const, width: 6, height: 6, borderColor: color };
  const a = exit ? 0 : 2;
  const b = exit ? 2 : 0;
  return (
    <View style={{ width: 16, height: 16 }}>
      <View style={[c, { left: 0, top: 0, borderLeftWidth: a, borderTopWidth: a, borderRightWidth: b, borderBottomWidth: b }]} />
      <View style={[c, { right: 0, top: 0, borderRightWidth: a, borderTopWidth: a, borderLeftWidth: b, borderBottomWidth: b }]} />
      <View style={[c, { left: 0, bottom: 0, borderLeftWidth: a, borderBottomWidth: a, borderRightWidth: b, borderTopWidth: b }]} />
      <View style={[c, { right: 0, bottom: 0, borderRightWidth: a, borderBottomWidth: a, borderLeftWidth: b, borderTopWidth: b }]} />
    </View>
  );
}

/** Botão redondo dos controlos do NOTHING, com rótulo para leitores de ecrã e alvo de 48. */
function Ctrl({ label, onPress, children, accent }: { label: string; onPress: () => void; children: React.ReactNode; accent?: boolean }) {
  const { theme } = useTheme();
  const size = accent ? 56 : 48;
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: accent ? theme.accent : 'transparent', borderWidth: accent ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {children}
    </Pressable>
  );
}

export function VideoScreen({ params }: ScreenProps) {
  const videoId = typeof params.videoId === 'string' && VIDEO_ID.test(params.videoId) ? params.videoId : null;
  const given = Number(params.start) || 0;
  // Retoma: só para vídeos (não emissões nem listas) e quando o ecrã não pediu outro ponto de partida.
  const [start, setStart] = useState<number | null>(videoId && !given ? null : given);
  useEffect(() => {
    if (start != null || !videoId) return;
    let live = true;
    resumeOf(`yt:${videoId}`).then((s) => { if (live) setStart(s > 10 ? s : 0); }).catch(() => { if (live) setStart(0); });
    return () => { live = false; };
  }, [videoId, start]);
  if (start == null) return <Screen title="Vídeo"><T muted size={14}>A preparar o vídeo</T></Screen>;
  return <VideoBody params={params} start={start} />;
}

function VideoBody({ params, start }: { params: Record<string, any>; start: number }) {
  const { theme } = useTheme();
  const { back, go } = useNav();
  const inside = useOpenInside();
  const insets = useSafeAreaInsets();
  const playerInset = usePlayerInset();
  const { width, height } = useWindowDimensions();
  const { embed, watch, live } = embedFromParams({ ...params, start }, true);
  const videoId = typeof params.videoId === 'string' && VIDEO_ID.test(params.videoId) ? params.videoId : undefined;
  const channel = typeof params.channel === 'string' ? params.channel : undefined;
  const title = typeof params.title === 'string' && params.title ? params.title : live ? 'Emissão em directo' : 'Vídeo';
  const [error, setError] = useState<number | null>(null);
  const [key, setKey] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [full, setFull] = useState(false);
  const [headerH, setHeaderH] = useState(57);
  const time = useRef(start);
  const web = useRef<WebViewRef | null>(null);
  const source = useMemo(() => (embed ? { html: youtubeHtml(embed), baseUrl: EMBED_ORIGIN } : null), [embed]);
  const landscape = width > height;

  // Num aparelho que roda (tablets), virar para a horizontal entra em ecrã inteiro e virar de volta sai.
  const wasLandscape = useRef(landscape);
  useEffect(() => {
    if (landscape && !wasLandscape.current) setFull(true);
    if (!landscape && wasLandscape.current) setFull(false);
    wasLandscape.current = landscape;
  }, [landscape]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    StatusBar.setHidden(full, 'fade');
    return () => { StatusBar.setHidden(false, 'fade'); };
  }, [full]);

  useBackIntercept(() => {
    if (!full) return false;
    setFull(false);
    return true;
  });

  // Guarda a posição de 10 em 10 s e ao sair, para "Continuar a ver".
  useEffect(() => {
    if (!videoId || live) return;
    const item = () => ({
      key: `yt:${videoId}`, title, thumb: ytThumb(videoId), subtitle: channel ?? 'YouTube',
      route: { module: viewerModule(), screen: 'video', params: { videoId, title, channel } }, pos: time.current, at: Date.now(),
    });
    const t = setInterval(() => { if (time.current > 10) recordProgress(item()).catch(() => {}); }, 10000);
    return () => { clearInterval(t); if (time.current > 10) recordProgress(item()).catch(() => {}); };
  }, [videoId, live, title, channel]);

  if (!embed || !source) {
    return (
      <Screen title="Vídeo">
        <EmptyState title="Vídeo indisponível" hint="O endereço deste vídeo não é válido." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }

  const cmd = (fn: string, args: unknown[] = []) => web.current?.injectJavaScript(`window.nothingCmd&&window.nothingCmd(${JSON.stringify(fn)},${JSON.stringify(args)});true;`);
  const toggle = () => { cmd(playing ? 'pauseVideo' : 'playVideo'); setPlaying(!playing); };
  const seek = (d: number) => { const t = Math.max(0, time.current + d); time.current = t; cmd('seekTo', [t, true]); };

  const openPage = () => { if (watch) go(viewerModule(), 'pagina', { url: watch, title }); };
  const share = () => {
    const pub = watch.replace('https://m.youtube.com', 'https://www.youtube.com');
    Share.share({ message: pub, title }).catch(() => {});
  };
  const mini = () => {
    tap();
    openFloat({
      uri: '', title, src: 'youtube', id: String(params.videoId ?? params.list ?? params.channelId ?? embed), position: live ? 0 : time.current,
      youtube: { videoId, channelId: typeof params.channelId === 'string' ? params.channelId : undefined, embed },
    });
    back();
  };

  const onMessage = (raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.type === 'time' && Number.isFinite(m.t)) time.current = m.t;
    else if (m?.type === 'error') setError(Number(m.code) || 0);
    else if (m?.type === 'state') {
      if (m.s === 1) { setError(null); setPlaying(true); }
      else if (m.s === 2) setPlaying(false);
      else if (m.s === 0) { setPlaying(false); if (videoId) { time.current = 0; forgetProgress(`yt:${videoId}`).catch(() => {}); } }
    }
  };

  const onShouldStart = (req: { url: string; isTopFrame?: boolean }) => {
    if (req.isTopFrame === false) return true;
    const u = req.url;
    if (/^about:/i.test(u) || u.startsWith(EMBED_ORIGIN)) return true;
    if (webBlocked(u)) return false;
    const ref = parseYouTube(u);
    if (ref) go(viewerModule(), 'pagina', { url: youtubePage(ref), title });
    else inside(u);
    return false;
  };

  const h = Math.round(Math.min(width, 1100) * 9 / 16);
  const can = floatAvailable() && Platform.OS !== 'web';
  const f = fullFrame(width, height);
  // O leitor é sempre o mesmo elemento (só muda de medida), para o vídeo não recomeçar ao entrar em ecrã inteiro.
  const playerStyle = full
    ? { position: 'absolute' as const, zIndex: 10, left: f.left, top: f.top, width: f.width, height: f.height, backgroundColor: MEDIA.fundo, transform: f.rotate ? [{ rotate: '90deg' }] : [] }
    : { position: 'absolute' as const, zIndex: 10, left: 0, top: insets.top + headerH, width, height: h, backgroundColor: MEDIA.fundo, transform: [] };

  return (
    <View style={{ flex: 1, backgroundColor: full ? MEDIA.fundo : theme.bg }}>
      {!full ? (
        <View style={{ paddingTop: insets.top }} onLayout={(e) => setHeaderH(Math.max(0, e.nativeEvent.layout.height - insets.top))}>
          <CompactHeader
            title={title}
            subtitle={live ? 'Em directo, leitor oficial do YouTube' : 'Leitor oficial do YouTube'}
            onClose={back}
            right={can ? (
              <Pressable onPress={mini} accessibilityRole="button" accessibilityLabel="Continuar numa mini janela" hitSlop={6}
                style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
                <MiniGlyph color={theme.ink} />
              </Pressable>
            ) : undefined}
          />
        </View>
      ) : null}
      {!full ? (
        <ScrollView contentContainerStyle={{ paddingTop: h, paddingBottom: insets.bottom + playerInset + 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            {!live && <Ctrl label="Recuar 10 segundos" onPress={() => seek(-10)}><T size={13} weight="700">-10</T></Ctrl>}
            <Ctrl label={playing ? 'Pausa' : 'Tocar'} onPress={toggle} accent>{playing ? <PauseGlyph size={20} color={theme.accentInk} /> : <PlayGlyph size={22} color={theme.accentInk} />}</Ctrl>
            {!live && <Ctrl label="Avançar 10 segundos" onPress={() => seek(10)}><T size={13} weight="700">+10</T></Ctrl>}
            <Ctrl label="Ecrã inteiro na horizontal" onPress={() => setFull(true)}><FullGlyph color={theme.ink} /></Ctrl>
          </View>
          <View style={{ paddingHorizontal: 20, paddingTop: 20, gap: 12 }}>
            <Dot size={28}>{title}</Dot>
            {!!channel && <T size={14} weight="600">{channel}</T>}
            <T size={14} muted>{live ? 'Emissão do canal oficial, vista dentro do NOTHING. Se o canal não estiver em directo, o leitor avisa.' : start > 10 ? 'Retomado onde tinha parado. Vídeo visto dentro do NOTHING com o leitor oficial.' : 'Vídeo visto dentro do NOTHING com o leitor oficial.'}</T>
            {error != null && (
              <Card>
                <Dot size={20}>O vídeo não abriu</Dot>
                <T muted size={14} style={{ marginTop: 8 }}>{youtubeErrorText(error, live)}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                  <Button label="Tentar de novo" onPress={() => { setError(null); setKey((k) => k + 1); }} />
                  {!!watch && <Button kind="ghost" label={live ? 'Ver a página do canal' : 'Ver a página do vídeo'} onPress={openPage} />}
                </View>
              </Card>
            )}
            <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, marginTop: 4 }}>
              {can && <ActionRow label="Mini janela" hint="Continua a ver enquanto usa o NOTHING" onPress={mini} />}
              {!!watch && <ActionRow label={live ? 'Página do canal' : 'Página do vídeo'} hint="Abre dentro do NOTHING" onPress={openPage} />}
              <ActionRow label="Partilhar" onPress={share} />
            </View>
          </View>
        </ScrollView>
      ) : null}
      <View style={playerStyle}>
        {Platform.OS === 'web' ? null : (
          <WebView
            key={key}
            ref={(r: WebViewRef | null) => { web.current = r; }}
            source={source}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={onShouldStart}
            onOpenWindow={(e: { nativeEvent: { targetUrl: string } }) => onShouldStart({ url: e.nativeEvent.targetUrl })}
            onMessage={(e: { nativeEvent: { data: string } }) => onMessage(e.nativeEvent.data)}
            onRenderProcessGone={() => setKey((k) => k + 1)}
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            allowsPictureInPictureMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
            setSupportMultipleWindows
            scrollEnabled={false}
            style={{ flex: 1, backgroundColor: MEDIA.fundo }}
          />
        )}
        {full && (
          <Pressable onPress={() => { tap('select'); setFull(false); }} accessibilityRole="button" accessibilityLabel="Sair do ecrã inteiro" hitSlop={8}
            style={({ pressed }) => ({ position: 'absolute', right: 16, top: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <FullGlyph color={MEDIA.texto} exit />
          </Pressable>
        )}
      </View>
    </View>
  );
}

function ActionRow({ label, hint, onPress }: { label: string; hint?: string; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button"
      style={({ pressed }) => ({ minHeight: 56, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <T size={16} weight="500">{label}</T>
      {!!hint && <T size={13} muted>{hint}</T>}
    </Pressable>
  );
}
