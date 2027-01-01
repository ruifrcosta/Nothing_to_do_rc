import React, { useRef, useState } from 'react';
import { Linking, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenProps } from '@nothing/core/registry';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { parseYouTube, rememberStay, routeUrl, shouldAskLeave } from '@nothing/core/openInside';
import { useAskApp, useOpenInside } from '../ExternalAppSheet';
import { Button, Card, Dot, EmptyState, Screen, Sheet, T, tap, usePlayerInset, alerta } from '@nothing/ui/componentes';
import { copyText } from '@nothing/native/mail';
import { READER, hostOf, isSecure, isWeb } from './engine';
import { adblockPageScript, webBlocked } from '../adblock/web';
import { ReaderPanel, type Article } from './reader';
import { hasModule } from '@nothing/core/registry';

/*
 * Página aberta a partir de outra app do NOTHING (sites oficiais, documentação, artigos,
 * pré-visualizações). Cabeçalho compacto com o título e um botão de fechar; o botão voltar
 * do Android recua na página e, no início, volta à app que a abriu. Ligações para outras
 * apps (intent:, market:, ...) nunca saem sozinhas: o NOTHING pergunta primeiro.
 */

const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { goBack(): void; reload(): void; stopLoading(): void; injectJavaScript(js: string): void };

export function CrossGlyph({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: 1.6, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', width: size, height: 1.6, backgroundColor: color, transform: [{ rotate: '-45deg' }] }} />
    </View>
  );
}
export function DotsGlyph({ color }: { color: string }) {
  return <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />)}</View>;
}

/** Cabeçalho compacto: fechar, título com o domínio por baixo e um botão à direita. */
export function CompactHeader({ title, subtitle, onClose, right, progress }: { title: string; subtitle?: string; onClose: () => void; right?: React.ReactNode; progress?: number | null }) {
  const { theme } = useTheme();
  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 8, gap: 4 }}>
        <Pressable onPress={() => { tap('select'); onClose(); }} accessibilityRole="button" accessibilityLabel="Fechar e voltar" hitSlop={6}
          style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
          <CrossGlyph color={theme.ink} size={14} />
        </Pressable>
        <View style={{ flex: 1, paddingHorizontal: 4 }}>
          <T size={15} weight="600" numberOfLines={1}>{title}</T>
          {!!subtitle && <T size={12} muted numberOfLines={1}>{subtitle}</T>}
        </View>
        {right ?? <View style={{ width: 48 }} />}
      </View>
      {progress != null && (
        <View style={{ height: 2, width: `${Math.max(0.06, progress) * 100}%`, backgroundColor: theme.accent }}
          accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} />
      )}
    </View>
  );
}

function MenuRow({ label, onPress }: { label: string; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button"
      style={({ pressed }) => ({ minHeight: 50, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <T size={16} weight="500">{label}</T>
    </Pressable>
  );
}

export function PageScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, go } = useNav();
  const inside = useOpenInside();
  const askApp = useAskApp();
  const insets = useSafeAreaInsets();
  const playerInset = usePlayerInset();
  const first = typeof params.url === 'string' && isWeb(params.url) ? params.url : '';
  const [src, setSrc] = useState(first);
  const [key, setKey] = useState(0);
  const [url, setUrl] = useState(first);
  const [title, setTitle] = useState(typeof params.title === 'string' ? params.title : '');
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [canBack, setCanBack] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [reader, setReader] = useState<Article | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const web = useRef<WebViewRef | null>(null);
  const wantReader = useRef(!!params.reader);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = (msg: string) => {
    setNote(msg);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 2200);
  };
  const load = (u: string) => { setFailed(null); setSrc(u); setUrl(u); setKey((k) => k + 1); setLoading(true); };

  useBackIntercept(() => {
    if (menu) { setMenu(false); return true; }
    if (reader) { setReader(null); return true; }
    if (canBack && !failed) { web.current?.goBack(); return true; }
    return false;
  });

  if (!first) {
    return (
      <Screen title="Página">
        <EmptyState title="Endereço inválido" hint="Esta ligação não tem um endereço web que o NOTHING consiga abrir." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }

  const onShouldStart = (req: { url: string; isTopFrame?: boolean }) => {
    const u = req.url;
    if (req.isTopFrame === false) return true;
    if (/^(about|data|blob):/i.test(u)) return true;
    if (isWeb(u)) {
      if (webBlocked(u)) return false;
      // Vídeo do YouTube a partir de outro site: leitor incorporado do NOTHING.
      if (!/youtube\.com$|youtu\.be$/i.test(hostOf(url)) && parseYouTube(u)?.type === 'video') { inside(u); return false; }
      return true;
    }
    const t = routeUrl(u);
    if (t.kind === 'app') {
      const host = hostOf(url);
      if (!shouldAskLeave(host, t.scheme)) return false;
      askApp(u, { fallback: t.fallback, onStay: () => { rememberStay(host, t.scheme); if (t.fallback) load(t.fallback); } });
      return false;
    }
    if (t.kind !== 'invalid') inside(u);
    return false;
  };

  const onNav = (e: { url: string; title?: string; loading: boolean; canGoBack: boolean }) => {
    setCanBack(e.canGoBack);
    setLoading(e.loading);
    if (isWeb(e.url)) {
      setUrl(e.url);
      if (e.title && !/^https?:\/\//.test(e.title) && e.title !== 'about:blank') setTitle(e.title);
    }
  };

  const onMessage = (raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.type !== 'reader') return;
    const paras: string[] = Array.isArray(m.paras) ? m.paras.map(String) : [];
    if (paras.length < 3) { alerta('Sem artigo nesta página', 'O modo de leitura funciona em páginas com um texto longo, como notícias e artigos.'); return; }
    setReader({ title: String(m.title || title || ''), byline: String(m.byline || ''), paras, site: String(m.site || hostOf(url)), url: String(m.url || url) });
  };

  const copy = async () => {
    if (await copyText(url)) { tap('success'); flash('Endereço copiado'); }
    else Share.share({ message: url }).catch(() => {});
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <CompactHeader
        title={title || hostOf(url)}
        subtitle={`${isSecure(url) ? 'Ligação segura, ' : ''}${hostOf(url)}`}
        onClose={back}
        progress={loading ? progress : null}
        right={(
          <Pressable onPress={() => { tap(); setMenu(true); }} accessibilityRole="button" accessibilityLabel="Mais opções" hitSlop={6}
            style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
            <DotsGlyph color={theme.ink} />
          </Pressable>
        )}
      />
      <View style={{ flex: 1, paddingBottom: playerInset }}>
        {Platform.OS === 'web' ? (
          <View style={{ padding: 20 }}><T muted>A página abre dentro do NOTHING na app instalada.</T></View>
        ) : (
          <WebView
            key={key}
            ref={(r: WebViewRef | null) => { web.current = r; }}
            source={{ uri: src }}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={onShouldStart}
            injectedJavaScriptBeforeContentLoaded={adblockPageScript()}
            onNavigationStateChange={onNav}
            onLoadProgress={(e: { nativeEvent: { progress: number } }) => setProgress(e.nativeEvent.progress)}
            onLoadEnd={() => { if (wantReader.current) { wantReader.current = false; web.current?.injectJavaScript(READER); } }}
            onMessage={(e: { nativeEvent: { data: string } }) => onMessage(e.nativeEvent.data)}
            onOpenWindow={(e: { nativeEvent: { targetUrl: string } }) => { const u = e.nativeEvent.targetUrl; if (isWeb(u)) { if (!webBlocked(u)) load(u); } else onShouldStart({ url: u }); }}
            onError={(e: { nativeEvent: { url?: string } }) => { setFailed(e.nativeEvent.url || url); setLoading(false); }}
            onRenderProcessGone={() => load(url)}
            renderError={() => <View style={{ flex: 1, backgroundColor: theme.bg }} />}
            javaScriptCanOpenWindowsAutomatically={false}
            setSupportMultipleWindows
            forceDarkOn={theme.mode === 'dark'}
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction
            downloadingMessage="A transferir o ficheiro"
            lackPermissionToDownloadMessage="Sem autorização para guardar ficheiros. Autorize nas definições da app e tente de novo."
            setBuiltInZoomControls
            setDisplayZoomControls={false}
            allowsBackForwardNavigationGestures
            style={{ flex: 1, backgroundColor: theme.bg }}
          />
        )}
        {!!failed && (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, padding: 20, justifyContent: 'center' }]}>
            <Card>
              <Dot size={22}>Página indisponível</Dot>
              <T muted size={14} style={{ marginTop: 8 }}>{isSecure(failed) ? `${hostOf(failed)} não respondeu. Confirme a ligação à Internet e tente de novo.` : `${hostOf(failed)} não abriu. A página usa http, sem cifra, e esta app pode só aceitar páginas seguras: tente por https ou abra no navegador do telefone.`}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                {isSecure(failed) ? <Button label="Tentar de novo" onPress={() => load(failed)} /> : <Button label="Tentar por https" onPress={() => load(failed.replace(/^http:/i, 'https:'))} />}
                {!isSecure(failed) && <Button kind="ghost" label="Abrir no navegador" onPress={() => { Linking.openURL(failed).catch(() => {}); }} />}
                <Button kind="ghost" label="Voltar" onPress={back} />
              </View>
            </Card>
          </View>
        )}
        {!!note && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: 16, alignSelf: 'center', backgroundColor: theme.invert, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}>
            <T size={13} weight="600" style={{ color: theme.onInvert }}>{note}</T>
          </View>
        )}
      </View>

      {reader && <View style={StyleSheet.absoluteFill}><ReaderPanel article={reader} open={(u) => { setReader(null); if (u !== url && isWeb(u)) load(u); }} /></View>}

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <View>
          <MenuRow label="Modo de leitura" onPress={() => { setMenu(false); web.current?.injectJavaScript(READER); }} />
          <MenuRow label={loading ? 'Parar' : 'Recarregar'} onPress={() => { setMenu(false); if (loading) web.current?.stopLoading(); else if (failed) load(failed); else web.current?.reload(); }} />
          <MenuRow label="Copiar endereço" onPress={() => { setMenu(false); copy(); }} />
          <MenuRow label="Partilhar" onPress={() => { setMenu(false); Share.share({ message: url, title }).catch(() => {}); }} />
          {hasModule('browser') && <MenuRow label="Abrir no Navegador do NOTHING" onPress={() => { setMenu(false); go('browser', 'index', { url, nonce: Date.now() }); }} />}
        </View>
      </Sheet>
    </View>
  );
}
