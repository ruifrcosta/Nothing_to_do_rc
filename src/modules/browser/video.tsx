import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenProps } from '../../core/registry';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { EMBED_ORIGIN, parseYouTube, youtubeEmbed, youtubeErrorText, youtubeHtml, youtubePage } from '../../core/openInside';
import { useOpenInside } from '../../ui/ExternalAppSheet';
import { Button, Card, Dot, EmptyState, Screen, T, tap, usePlayerInset } from '../../ui/kit';
import { floatAvailable, openFloat } from '../streaming/float';
import { CompactHeader } from './page';

/*
 * Vídeos e emissões em directo do YouTube dentro do NOTHING, com o leitor incorporado
 * oficial (permitido pelos termos do YouTube; nada de extrair o vídeo). Ecrã inteiro pelo
 * botão do próprio leitor e mini janela flutuante dentro do NOTHING.
 */

const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { injectJavaScript(js: string): void };

/** Endereço do leitor a partir dos parâmetros do ecrã (ids validados) ou do endereço já pronto. */
export function embedFromParams(p: Record<string, any>, autoplay: boolean): { embed: string | null; watch: string; live: boolean } {
  const start = Number(p.start) || 0;
  if (typeof p.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(p.videoId)) {
    const ref = { type: 'video' as const, id: p.videoId, start };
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

function MiniGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 20, height: 15, borderRadius: 3, borderWidth: 1.6, borderColor: color, alignItems: 'flex-end', justifyContent: 'flex-end', padding: 2 }}>
      <View style={{ width: 8, height: 5, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

export function VideoScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, go } = useNav();
  const inside = useOpenInside();
  const insets = useSafeAreaInsets();
  const playerInset = usePlayerInset();
  const { width } = useWindowDimensions();
  const { embed, watch, live } = embedFromParams(params, true);
  const title = typeof params.title === 'string' && params.title ? params.title : live ? 'Emissão em directo' : 'Vídeo';
  const [error, setError] = useState<number | null>(null);
  const [key, setKey] = useState(0);
  const time = useRef(Number(params.start) || 0);
  const web = useRef<WebViewRef | null>(null);
  const source = useMemo(() => (embed ? { html: youtubeHtml(embed), baseUrl: EMBED_ORIGIN } : null), [embed]);

  if (!embed || !source) {
    return (
      <Screen title="Vídeo">
        <EmptyState title="Vídeo indisponível" hint="O endereço deste vídeo não é válido." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }

  const openPage = () => { if (watch) go('browser', 'pagina', { url: watch, title }); };
  const share = () => {
    const pub = watch.replace('https://m.youtube.com', 'https://www.youtube.com');
    Share.share({ message: pub, title }).catch(() => {});
  };
  const mini = () => {
    tap();
    openFloat({
      uri: '', title, src: 'youtube', id: String(params.videoId ?? params.channelId ?? embed), position: live ? 0 : time.current,
      youtube: { videoId: typeof params.videoId === 'string' ? params.videoId : undefined, channelId: typeof params.channelId === 'string' ? params.channelId : undefined, embed },
    });
    back();
  };

  const onMessage = (raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.type === 'time' && Number.isFinite(m.t)) time.current = m.t;
    else if (m?.type === 'error') setError(Number(m.code) || 0);
    else if (m?.type === 'state' && m.s === 1) setError(null);
  };

  const onShouldStart = (req: { url: string; isTopFrame?: boolean }) => {
    if (req.isTopFrame === false) return true;
    const u = req.url;
    if (/^about:/i.test(u) || u.startsWith(EMBED_ORIGIN)) return true;
    const ref = parseYouTube(u);
    if (ref) go('browser', 'pagina', { url: youtubePage(ref), title });
    else inside(u);
    return false;
  };

  const h = Math.round(Math.min(width, 1100) * 9 / 16);
  const can = floatAvailable() && Platform.OS !== 'web';

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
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
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + playerInset + 24 }}>
        <View style={{ width: '100%', height: h, backgroundColor: '#000' }}>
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
              style={{ flex: 1, backgroundColor: '#000' }}
            />
          )}
        </View>
        <View style={{ paddingHorizontal: 20, paddingTop: 20, gap: 12 }}>
          <Dot size={28}>{title}</Dot>
          <T size={14} muted>{live ? 'Emissão do canal oficial, vista dentro do NOTHING. Se o canal não estiver em directo, o leitor avisa.' : 'Vídeo visto dentro do NOTHING com o leitor oficial. Use o botão do leitor para ecrã inteiro.'}</T>
          {error != null && (
            <Card>
              <Dot size={20}>O vídeo não abriu</Dot>
              <T muted size={14} style={{ marginTop: 6 }}>{youtubeErrorText(error, live)}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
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
