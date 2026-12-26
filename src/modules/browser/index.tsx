import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Share, View } from 'react-native';
import { WebView as RNWebView, type WebViewNavigation } from 'react-native-webview';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { goBack(): void; goForward(): void; reload(): void };
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerModule } from '../../core/registry';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { load, save } from '../../core/storage';
import { Card, Dot, Field, T } from '../../ui/kit';

/** Converte o que foi escrito num endereço ou numa pesquisa no DuckDuckGo. */
export function toUrl(input: string) {
  const s = input.trim();
  if (!s) return HOME;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) && !s.includes(' ')) return `https://${s}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(s)}`;
}

const HOME = 'about:blank';
const FAVORITOS = [
  { label: 'Pesquisa', url: 'https://duckduckgo.com' },
  { label: 'Wikipédia', url: 'https://pt.wikipedia.org' },
  { label: 'Notícias', url: 'https://news.google.com/?hl=pt-PT&gl=AO&ceid=AO:pt-150' },
  { label: 'GitHub', url: 'https://github.com/ruifrcosta/Nothing_to_do_rc' },
];

type Visit = { url: string; title: string };

function Barra({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => ({ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
      <T size={13} weight="600" style={{ color: theme.ink }}>{label}</T>
    </Pressable>
  );
}

function Navegador({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { back, depth } = useNav();
  const insets = useSafeAreaInsets();
  const web = useRef<WebViewRef>(null);
  const [url, setUrl] = useState<string>(params.url ? toUrl(String(params.url)) : HOME);
  const [text, setText] = useState(params.url ? String(params.url) : '');
  const [nav, setNav] = useState<{ back: boolean; fwd: boolean; loading: boolean; title: string }>({ back: false, fwd: false, loading: false, title: '' });
  const [hist, setHist] = useState<Visit[]>([]);
  useEffect(() => { load<Visit[]>('browser:history', []).then(setHist); }, []);

  const onNav = (e: WebViewNavigation) => {
    setNav({ back: e.canGoBack, fwd: e.canGoForward, loading: e.loading, title: e.title });
    if (!e.loading && e.url.startsWith('http')) {
      setText(e.url);
      setHist((h) => {
        const next = [{ url: e.url, title: e.title || e.url }, ...h.filter((x) => x.url !== e.url)].slice(0, 12);
        save('browser:history', next);
        return next;
      });
    }
  };
  const go = (u: string) => { const t = toUrl(u); setUrl(t); setText(t === HOME ? '' : t); };
  const atHome = url === HOME;

  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, padding: 20, paddingTop: insets.top + 20, gap: 14, backgroundColor: theme.bg }}>
        <Dot size={26}>Navegador</Dot>
        <Field placeholder="Pesquisar ou escrever endereço" value={text} onChangeText={setText} onSubmitEditing={() => Linking.openURL(toUrl(text))} returnKeyType="go" />
        <T size={13} muted>Na Web o endereço abre num separador novo. O navegador completo funciona na app instalada.</T>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
        {depth > 1 && (
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Fechar navegador" hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
            <T size={18}>‹</T>
          </Pressable>
        )}
        <Field
          style={{ flex: 1, minHeight: 44 }}
          placeholder="Pesquisar ou escrever endereço"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => go(text)}
          returnKeyType="go"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          selectTextOnFocus
          accessibilityLabel="Endereço"
        />
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: nav.loading ? theme.accent : theme.line }} accessibilityLabel={nav.loading ? 'A carregar' : 'Carregado'} />
      </View>

      {atHome ? (
        <View style={{ flex: 1, padding: 20, gap: 16 }}>
          <Dot size={34}>NOTHING</Dot>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {FAVORITOS.map((f) => (
              <Card key={f.url} onPress={() => go(f.url)} style={{ minWidth: 140 }} accessibilityLabel={f.label}>
                <Dot size={22}>{f.label.slice(0, 1)}</Dot>
                <T size={14} weight="600" style={{ marginTop: 8 }}>{f.label}</T>
              </Card>
            ))}
          </View>
          {hist.length > 0 && <T size={13} muted weight="600">Visitados recentemente</T>}
          {hist.slice(0, 6).map((h) => (
            <Pressable key={h.url} onPress={() => go(h.url)} accessibilityRole="link" style={{ paddingVertical: 8 }}>
              <T size={15} numberOfLines={1}>{h.title}</T>
              <T size={12} muted numberOfLines={1}>{h.url}</T>
            </Pressable>
          ))}
        </View>
      ) : (
        <WebView
          ref={web}
          source={{ uri: url }}
          onNavigationStateChange={onNav}
          allowsBackForwardNavigationGestures
          setSupportMultipleWindows={false}
          pullToRefreshEnabled
          forceDarkOn={theme.mode === 'dark'}
          style={{ flex: 1, backgroundColor: theme.bg }}
        />
      )}

      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: theme.line, paddingBottom: insets.bottom }}>
        <Barra label="Voltar" disabled={!nav.back} onPress={() => web.current?.goBack()} />
        <Barra label="Avançar" disabled={!nav.fwd} onPress={() => web.current?.goForward()} />
        <Barra label="Recarregar" disabled={atHome} onPress={() => web.current?.reload()} />
        <Barra label="Início" onPress={() => go('')} />
        <Barra label="Partilhar" disabled={atHome} onPress={() => Share.share({ message: text })} />
      </View>
    </View>
  );
}

registerModule({
  id: 'browser',
  title: 'Navegador',
  glyph: 'W',
  tagline: 'Navegador NOTHING com pesquisa privada',
  order: 12,
  screens: { index: Navegador },
  search: async (q) => [{ id: `web:${q}`, moduleId: 'browser', title: `Pesquisar "${q}" na Web`, subtitle: 'DuckDuckGo', screen: 'index', params: { url: q } }],
  sources: [{ name: 'DuckDuckGo', url: 'https://duckduckgo.com', licence: 'Motor de pesquisa; cada site tem os seus termos' }],
});
