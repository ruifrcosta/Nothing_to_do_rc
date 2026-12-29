import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Modal, Platform, Pressable, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useNav, useRootApp } from '@nothing/core/nav';
import { EXTERNAL_APPS, checkApp, openUrl, storeUrl, type Availability, type ExternalApp } from '@nothing/core/externalApps';
import { routeUrl, setInsideOpener, type InsideTarget, type OpenOpts } from '@nothing/core/openInside';
import { hasModule } from '@nothing/core/registry';
import { viewerModule } from './web/viewer';
import { fromIntent } from './web/engine';
import { Button, Dot, T } from '@nothing/ui/kit';
import { Ponto } from '@nothing/native';
import { storeName } from '@nothing/core/launcher';

type Request = {
  appId: keyof typeof EXTERNAL_APPS | string;
  /** Endereço que abre o conteúdo na app (esquema próprio ou ligação universal). */
  deepLink?: string;
  /** Endereço próprio para Android, quando o esquema do iOS não existe lá. */
  androidDeepLink?: string;
  /** Página oficial do conteúdo. Abre dentro do NOTHING por omissão. */
  webUrl: string;
  /** Título da página, mostrado no cabeçalho do visualizador. */
  title?: string;
  /** Mostra a escolha entre ver no NOTHING (primeira opção) e abrir na app externa. */
  ask?: boolean;
  /** Alternativa dentro do NOTHING, quando existe. */
  alternative?: { label: string; run: () => void };
};

type AppAsk = { url: string; scheme: string; fallback: string | null; onStay?: () => void };

type Api = {
  open: (r: Request) => Promise<void>;
  inside: (url: string, opts?: OpenOpts) => void;
  askApp: (url: string, opts?: { fallback?: string | null; onStay?: () => void }) => void;
};

const Ctx = createContext<Api>({ open: async () => {}, inside: () => {}, askApp: () => {} });

const SCHEME_LABEL: Record<string, string> = {
  market: 'a loja de apps', intent: 'uma app do Android', whatsapp: 'o WhatsApp', fb: 'o Facebook', instagram: 'o Instagram', twitter: 'o X',
  spotify: 'o Spotify', tg: 'o Telegram', geo: 'uma app de mapas', zoomus: 'o Zoom', msteams: 'o Teams', comgooglemaps: 'o Google Maps', waze: 'o Waze',
};
const schemeLabel = (s: string) => SCHEME_LABEL[s] ?? `outra app (${s})`;

/**
 * Tudo o que se abre a partir de uma app do NOTHING fica dentro do NOTHING: páginas no
 * visualizador interno, vídeos do YouTube no leitor incorporado, correio no Correio, locais
 * nos Mapas. Só chamadas e SMS seguem para o sistema. Abrir uma app externa é sempre
 * uma escolha da pessoa, numa folha que pergunta primeiro.
 */
export function ExternalAppProvider({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const [state, setState] = useState<{ req: Request; app: ExternalApp; availability: Availability } | null>(null);
  const [ask, setAsk] = useState<AppAsk | null>(null);
  const goRef = useRef(go);
  goRef.current = go;

  const askApp = useCallback((url: string, opts?: { fallback?: string | null; onStay?: () => void }) => {
    const scheme = (/^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1] ?? '').toLowerCase();
    setAsk({ url, scheme, fallback: opts?.fallback ?? null, onStay: opts?.onStay });
  }, []);

  const run = useCallback((t: InsideTarget, opts?: OpenOpts) => {
    const nav = goRef.current;
    switch (t.kind) {
      case 'page':
        if (Platform.OS === 'web') { Linking.openURL(t.url).catch(() => {}); return; }
        nav(viewerModule(), 'pagina', { url: t.url, title: opts?.title ?? '', reader: t.reader });
        return;
      case 'youtube':
        if (Platform.OS === 'web') { Linking.openURL(t.watch).catch(() => {}); return; }
        nav(viewerModule(), 'video', { embed: t.embed, watch: t.watch, title: opts?.title ?? '', videoId: t.videoId, channelId: t.channelId, live: t.live });
        return;
      case 'mail':
        // Numa app autónoma sem o Correio, o endereço segue para a app de correio do telefone.
        if (hasModule('mail')) nav('mail', 'compose', { to: t.to, subject: t.subject });
        else Linking.openURL(`mailto:${encodeURIComponent(t.to)}${t.subject ? `?subject=${encodeURIComponent(t.subject)}` : ''}`).catch(() => Alert.alert('Não foi possível abrir', 'O telefone não tem uma app de correio.'));
        return;
      case 'map':
        // Sem os Mapas no pacote, o local abre no OpenStreetMap, no visualizador da app.
        if (hasModule('maps')) nav('maps', 'index', { hit: { place_id: 0, display_name: t.label, name: t.label, lat: String(t.lat), lon: String(t.lon), type: 'ponto' } });
        else nav(viewerModule(), 'pagina', { url: `https://www.openstreetmap.org/?mlat=${t.lat}&mlon=${t.lon}#map=16/${t.lat}/${t.lon}`, title: t.label });
        return;
      case 'system':
        Linking.openURL(t.url).catch(() => Alert.alert('Não foi possível abrir', 'O telefone não tem uma app para esta acção.'));
        return;
      case 'app':
        // Com versão web, abre dentro do NOTHING; só pergunta quando não há alternativa interna.
        if (t.fallback && /^https:\/\//i.test(t.fallback) && Platform.OS !== 'web') {
          nav(viewerModule(), 'pagina', { url: t.fallback, title: opts?.title ?? '' });
          return;
        }
        setAsk({ url: t.url, scheme: t.scheme, fallback: t.fallback });
        return;
      default:
        Alert.alert('Ligação inválida', 'Este endereço não pode ser aberto. Confirme a ligação e tente de novo.');
    }
  }, []);

  const inside = useCallback((url: string, opts?: OpenOpts) => run(routeUrl(url, opts), opts), [run]);

  // Cada superfície (launcher ou app na sua tarefa própria) tem o seu abridor.
  const rootApp = useRootApp();
  useEffect(() => {
    setInsideOpener(inside, rootApp);
    return () => setInsideOpener(null, rootApp);
  }, [inside, rootApp]);

  const open = useCallback(async (req: Request) => {
    // Tudo abre dentro do NOTHING: nenhuma app NOTHING passa a pessoa para outra app ou para o navegador do telefone.
    inside(req.webUrl, { title: req.title });
  }, [inside]);

  const close = () => setState(null);
  const after = async (fn: () => unknown) => { close(); await fn(); };

  const openApp = async (a: AppAsk) => {
    setAsk(null);
    let target = a.url;
    if (a.scheme === 'intent') {
      const { app } = fromIntent(a.url);
      if (!app) { Alert.alert('Ligação não suportada', 'Nenhuma app deste aparelho abre esta ligação.'); return; }
      target = app;
    }
    if (!(await openUrl(target))) Alert.alert('Ligação não suportada', 'Nenhuma app deste aparelho abre esta ligação.');
  };
  const stay = (a: AppAsk) => {
    setAsk(null);
    if (a.onStay) a.onStay();
    else if (a.fallback) inside(a.fallback);
  };

  const value = useMemo(() => ({ open, inside, askApp }), [open, inside, askApp]);
  const link = state ? (Platform.OS === 'android' ? state.req.androidDeepLink ?? state.req.deepLink : state.req.deepLink) : undefined;

  const sheet = { position: 'absolute' as const, left: 0, right: 0, bottom: 0, backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 36, gap: 12, maxWidth: 560, alignSelf: 'center' as const, width: '100%' as const };
  const head = (title: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />
      <Dot size={22}>{title}</Dot>
    </View>
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <Modal visible={!!state} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={close} accessibilityLabel="Fechar" />
        {state && (
          <View accessibilityViewIsModal style={sheet}>
            {head(state.app.name)}
            <T>{`Pode ver este conteúdo aqui no NOTHING ou abri-lo na app ${state.app.name}.`}</T>
            {state.availability === 'missing' && <T size={13} muted>{`O ${state.app.name} não está instalado. O NOTHING não instala apps por si.`}</T>}
            <View style={{ gap: 8, marginTop: 6 }}>
              <Button kind="accent" label="Abrir no NOTHING" onPress={() => after(() => inside(state.req.webUrl, { title: state.req.title }))} />
              {state.req.alternative && <Button kind="ghost" label={state.req.alternative.label} onPress={() => after(state.req.alternative!.run)} />}
              {state.availability !== 'missing' && link && (
                <Button kind="ghost" label={`Abrir na app ${state.app.name}`} onPress={() => after(async () => { if (!(await openUrl(link))) inside(state.req.webUrl, { title: state.req.title }); })} />
              )}
              {state.availability === 'missing' && (
                <Button kind="ghost" label={Platform.OS === 'android' && Ponto ? `Instalar na ${storeName()}` : `Instalar ${state.app.name}`}
                  onPress={() => after(() => (Platform.OS === 'android' && Ponto ? Ponto.openStore(state.app.androidPackage) : openUrl(storeUrl(state.app))))} />
              )}
              <Button kind="ghost" label="Cancelar" onPress={close} />
            </View>
          </View>
        )}
      </Modal>
      <Modal visible={!!ask} transparent animationType="fade" onRequestClose={() => { if (ask) stay(ask); }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={() => { if (ask) stay(ask); }} accessibilityLabel="Ficar no NOTHING" />
        {ask && (
          <View accessibilityViewIsModal style={sheet}>
            {head('Sair do NOTHING?')}
            <T>{`Esta ligação quer abrir ${schemeLabel(ask.scheme)}. Nada abre fora do NOTHING sem a sua escolha.`}</T>
            <View style={{ gap: 8, marginTop: 6 }}>
              <Button kind="accent" label={ask.fallback ? 'Ver a página no NOTHING' : 'Ficar no NOTHING'} onPress={() => stay(ask)} />
              <Button kind="ghost" label={ask.scheme === 'market' ? 'Abrir a loja de apps' : 'Abrir a outra app'} onPress={() => openApp(ask)} />
            </View>
          </View>
        )}
      </Modal>
    </Ctx.Provider>
  );
}

/** Pedido antigo de app externa: agora abre a página oficial dentro do NOTHING (com ask: true, deixa escolher). */
export const useExternalApp = () => useContext(Ctx).open;
/** Abre qualquer endereço dentro do NOTHING (página, vídeo do YouTube, correio, mapa). */
export const useOpenInside = () => useContext(Ctx).inside;
/** Pergunta antes de abrir outra app (esquemas intent:, market:, whatsapp: e afins). */
export const useAskApp = () => useContext(Ctx).askApp;
