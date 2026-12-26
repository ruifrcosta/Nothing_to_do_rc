import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { WebView as RNWebView, type WebViewNavigation } from 'react-native-webview';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { goBack(): void; goForward(): void; reload(): void };
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerModule } from '../../core/registry';
import { useBackIntercept, useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { load, save } from '../../core/storage';
import { Button, Card, Dot, Field, IconButton, SectionTitle, T, tap } from '../../ui/kit';

/** Converte o que foi escrito num endereço ou numa pesquisa no DuckDuckGo. */
export function toUrl(input: string) {
  const s = input.trim();
  if (!s) return HOME;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) && !s.includes(' ')) return `https://${s}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(s)}`;
}

const HOME = 'about:blank';
type Visit = { url: string; title: string };

/** Favoritos de arranque, genéricos. A pessoa junta e remove os seus. */
const FAVORITOS_INICIAIS: Visit[] = [
  { title: 'Pesquisa', url: 'https://duckduckgo.com' },
  { title: 'Wikipédia', url: 'https://pt.wikipedia.org' },
  { title: 'Notícias', url: 'https://news.google.com/?hl=pt-PT&gl=AO&ceid=AO:pt-150' },
];

/** Esquemas que a WebView abre. Os restantes (tel:, mailto:, geo:, whatsapp:, intent:) vão para a app certa. */
const INTERNO = /^(https?|about|data|blob|javascript):/i;

/** Converte intent://...#Intent;scheme=x;...;end no endereço que a app conhece, com a alternativa web se houver. */
function fromIntent(url: string): { app: string | null; fallback: string | null } {
  const m = /^intent:\/\/([^#]*)#Intent;(.*)end;?$/i.exec(url);
  if (!m) return { app: null, fallback: null };
  const parts: Record<string, string> = Object.fromEntries(m[2].split(';').filter(Boolean).map((p) => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));
  let fallback: string | null = null;
  try { fallback = parts['S.browser_fallback_url'] ? decodeURIComponent(parts['S.browser_fallback_url']) : null; } catch {}
  return { app: parts.scheme ? `${parts.scheme}://${m[1]}` : null, fallback: fallback && /^https?:\/\//i.test(fallback) ? fallback : null };
}

const nomeDe = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const semApp = () => Alert.alert('Ligação não suportada', 'Nenhuma app deste aparelho abre esta ligação.');

function Barra({ label, onPress, onLongPress, disabled, hint }: { label: string; onPress: () => void; onLongPress?: () => void; disabled?: boolean; hint?: string }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled }} hitSlop={6}
      style={({ pressed }) => ({ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
      <T size={13} weight="600" style={{ color: theme.ink }}>{label}</T>
    </Pressable>
  );
}

/** Favorito em cartão: toque abre, toque longo remove. */
function Favorito({ f, onOpen, onRemove }: { f: Visit; onOpen: () => void; onRemove: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onOpen(); }} onLongPress={() => { tap('warn'); onRemove(); }} accessibilityRole="button" accessibilityLabel={f.title} accessibilityHint="Toque longo para remover dos favoritos"
      style={({ pressed }) => ({ minWidth: 140, flexGrow: 1, flexBasis: '45%', backgroundColor: theme.card, borderRadius: 28, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <Dot size={22}>{f.title.slice(0, 1).toUpperCase()}</Dot>
      <T size={14} weight="600" numberOfLines={1} style={{ marginTop: 8 }}>{f.title}</T>
      <T size={12} muted numberOfLines={1}>{nomeDe(f.url)}</T>
    </Pressable>
  );
}

function Navegador({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { back, depth } = useNav();
  const insets = useSafeAreaInsets();
  const web = useRef<WebViewRef>(null);
  const start = params.url ? toUrl(String(params.url)) : HOME;
  const [url, setUrl] = useState<string>(start);
  const [text, setText] = useState(start === HOME ? '' : start);
  /** Página que está mesmo aberta (pode ser diferente do que foi escrito na barra). */
  const [page, setPage] = useState<Visit>({ url: start, title: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [failed, setFailed] = useState<{ url: string; desc: string } | null>(null);
  const [nav, setNav] = useState<{ back: boolean; fwd: boolean; loading: boolean }>({ back: false, fwd: false, loading: false });
  const [hist, setHist] = useState<Visit[]>([]);
  const [favs, setFavs] = useState<Visit[]>(FAVORITOS_INICIAIS);
  useEffect(() => {
    load<Visit[]>('browser:history', []).then(setHist);
    load<Visit[]>('browser:favs', FAVORITOS_INICIAIS).then(setFavs);
  }, []);

  const atHome = url === HOME;

  const go = (u: string) => {
    const t = toUrl(u);
    setFailed(null);
    setText(t === HOME ? '' : t);
    setPage({ url: t, title: '' });
    if (t === HOME) { setNav({ back: false, fwd: false, loading: false }); setUrl(HOME); return; }
    // O mesmo endereço outra vez não muda a fonte da WebView: recria-a para recarregar.
    if (t === url) setLoadKey((k) => k + 1);
    setUrl(t);
  };
  const retry = (u: string) => { setFailed(null); setUrl(u); setLoadKey((k) => k + 1); };

  // As outras apps (por exemplo, as Notícias) abrem artigos aqui com params.url.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (params.url) go(String(params.url));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.url]);

  // Botão voltar do Android: volta à página anterior antes de fechar o navegador.
  useBackIntercept(() => {
    if (!atHome && nav.back) { setFailed(null); web.current?.goBack(); return true; }
    return false;
  });

  const onNav = (e: WebViewNavigation) => {
    setNav({ back: e.canGoBack, fwd: e.canGoForward, loading: e.loading });
    if (!e.url.startsWith('http')) return;
    setPage({ url: e.url, title: e.title || '' });
    if (!e.loading) {
      setText(e.url);
      setHist((h) => {
        const next = [{ url: e.url, title: e.title || e.url }, ...h.filter((x) => x.url !== e.url)].slice(0, 12);
        save('browser:history', next);
        return next;
      });
    }
  };

  const openOutside = (target: string) => {
    if (/^intent:/i.test(target)) {
      const { app, fallback } = fromIntent(target);
      const toFallback = () => { if (fallback) go(fallback); else semApp(); };
      if (app) Linking.openURL(app).catch(toFallback); else toFallback();
      return;
    }
    Linking.openURL(target).catch(semApp);
  };

  const onShouldStart = (req: { url: string }) => {
    if (INTERNO.test(req.url)) return true;
    openOutside(req.url);
    return false;
  };

  const isFav = favs.some((f) => f.url === page.url);
  const saveFavs = (next: Visit[]) => { setFavs(next); save('browser:favs', next); };
  const addFav = () => {
    if (atHome || !page.url.startsWith('http')) return;
    if (isFav) { Alert.alert('Já está nos favoritos', page.title || nomeDe(page.url)); return; }
    saveFavs([...favs, { url: page.url, title: (page.title || nomeDe(page.url)).slice(0, 40) }]);
    tap('success');
  };
  const removeFav = (f: Visit) => Alert.alert('Remover favorito', `Remover "${f.title}" dos favoritos?`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Remover', style: 'destructive', onPress: () => saveFavs(favs.filter((x) => x.url !== f.url)) },
  ]);
  const clearHist = () => Alert.alert('Limpar histórico', 'Apagar a lista de páginas visitadas neste aparelho?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Limpar', style: 'destructive', onPress: () => { setHist([]); save('browser:history', []); } },
  ]);
  const share = () => {
    if (!page.url.startsWith('http')) return;
    Share.share({ message: page.url }).catch(() => {});
  };

  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, padding: 20, paddingTop: insets.top + 20, gap: 14, backgroundColor: theme.bg }}>
        <Dot size={26}>Navegador</Dot>
        <Field placeholder="Pesquisar ou escrever endereço" value={text} onChangeText={setText} onSubmitEditing={() => Linking.openURL(toUrl(text)).catch(() => {})} returnKeyType="go" />
        <T size={13} muted>Na Web o endereço abre num separador novo. O navegador completo funciona na app instalada.</T>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
        {depth > 1 && (
          <IconButton label="Fechar navegador" onPress={back}>
            <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginLeft: 4 }} />
          </IconButton>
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
        {!atHome && (
          <IconButton label={isFav ? 'Está nos favoritos' : 'Juntar aos favoritos'} onPress={addFav} active={isFav}>
            <T size={18} weight="700" style={{ color: isFav ? '#FFFFFF' : theme.ink }}>{isFav ? '★' : '☆'}</T>
          </IconButton>
        )}
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: nav.loading ? theme.accent : theme.line }} accessibilityLabel={nav.loading ? 'A carregar' : 'Carregado'} />
      </View>

      {atHome ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
          <Dot size={34}>NOTHING</Dot>
          <SectionTitle>Favoritos</SectionTitle>
          {favs.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {favs.map((f) => <Favorito key={f.url} f={f} onOpen={() => go(f.url)} onRemove={() => removeFav(f)} />)}
            </View>
          ) : <T size={14} muted>Sem favoritos. Abra uma página e toque na estrela para a guardar aqui.</T>}
          <T size={12} muted>Toque longo num favorito para o remover. Numa página aberta, a estrela ou um toque longo em Início guarda-a aqui.</T>
          {hist.length > 0 && (
            <>
              <SectionTitle action={<Pressable onPress={clearHist} accessibilityRole="button" hitSlop={12} style={{ minHeight: 32, justifyContent: 'center' }}><T size={13} weight="600">Limpar histórico</T></Pressable>}>
                Visitados recentemente
              </SectionTitle>
              {hist.slice(0, 8).map((h) => (
                <Pressable key={h.url} onPress={() => go(h.url)} accessibilityRole="link" style={{ paddingVertical: 8, minHeight: 44 }}>
                  <T size={15} numberOfLines={1}>{h.title}</T>
                  <T size={12} muted numberOfLines={1}>{h.url}</T>
                </Pressable>
              ))}
            </>
          )}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <WebView
            key={loadKey}
            ref={web}
            source={{ uri: url }}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={onShouldStart}
            onNavigationStateChange={onNav}
            onError={(e: { nativeEvent: { url?: string; description?: string } }) => setFailed({ url: e.nativeEvent.url || page.url, desc: e.nativeEvent.description || '' })}
            renderError={() => <View style={{ flex: 1, backgroundColor: theme.bg }} />}
            allowsBackForwardNavigationGestures
            setSupportMultipleWindows={false}
            pullToRefreshEnabled
            forceDarkOn={theme.mode === 'dark'}
            style={{ flex: 1, backgroundColor: theme.bg }}
          />
          {failed && (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, padding: 20 }]}>
              <Card>
                <Dot size={20}>Não consegui abrir a página</Dot>
                <T muted size={14} style={{ marginTop: 6 }}>{`${nomeDe(failed.url)} não respondeu. Confirme a ligação à Internet e o endereço, e tente de novo.`}</T>
                {!!failed.desc && <T muted size={12} style={{ marginTop: 4 }}>{failed.desc}</T>}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                  <Button label="Tentar de novo" onPress={() => retry(failed.url)} />
                  <Button kind="ghost" label="Início" onPress={() => go('')} />
                </View>
              </Card>
            </View>
          )}
        </View>
      )}

      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: theme.line, paddingBottom: insets.bottom }}>
        <Barra label="Voltar" disabled={atHome || !nav.back} onPress={() => { setFailed(null); web.current?.goBack(); }} />
        <Barra label="Avançar" disabled={atHome || !nav.fwd} onPress={() => web.current?.goForward()} />
        <Barra label="Recarregar" disabled={atHome} onPress={() => (failed ? retry(failed.url) : web.current?.reload())} />
        <Barra label="Início" hint="Toque longo para juntar a página aberta aos favoritos" onPress={() => go('')} onLongPress={atHome ? undefined : addFav} />
        <Barra label="Partilhar" disabled={atHome || !page.url.startsWith('http')} onPress={share} />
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
