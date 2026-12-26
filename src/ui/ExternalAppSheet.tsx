import React, { createContext, useCallback, useContext, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useTheme } from '../core/theme';
import { EXTERNAL_APPS, checkApp, openUrl, storeUrl, type Availability, type ExternalApp } from '../core/externalApps';
import { Button, Dot, T } from './kit';
import { Ponto } from '../../modules/ponto';
import { storeName } from '../core/launcher';

type Request = {
  appId: keyof typeof EXTERNAL_APPS | string;
  /** Endereço que abre o conteúdo na app (esquema próprio ou ligação universal). */
  deepLink?: string;
  /** Endereço próprio para Android, quando o esquema do iOS não existe lá. */
  androidDeepLink?: string;
  /** Página oficial do conteúdo, para abrir no navegador. */
  webUrl: string;
  /** Alternativa dentro do NOTHING, quando existe. */
  alternative?: { label: string; run: () => void };
};

const Ctx = createContext<(r: Request) => Promise<void>>(async () => {});

/**
 * Abre conteúdo numa app externa. Se a app estiver instalada, abre directamente.
 * Se faltar, ou se não for possível confirmar (Web), mostra um alerta com
 * instalar, abrir a página oficial ou usar a alternativa interna.
 */
export function ExternalAppProvider({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const [state, setState] = useState<{ req: Request; app: ExternalApp; availability: Availability } | null>(null);

  const open = useCallback(async (req: Request) => {
    const app = EXTERNAL_APPS[req.appId];
    if (!app) {
      await WebBrowser.openBrowserAsync(req.webUrl).catch(() => openUrl(req.webUrl));
      return;
    }
    const availability = await checkApp(app);
    const link = Platform.OS === 'android' ? req.androidDeepLink ?? req.deepLink : req.deepLink;
    if (availability === 'installed' && link) {
      if (await openUrl(link)) return;
    }
    setState({ req, app, availability });
  }, []);

  const close = () => setState(null);
  const run = async (fn: () => unknown) => {
    close();
    await fn();
  };

  return (
    <Ctx.Provider value={open}>
      {children}
      <Modal visible={!!state} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={close} accessibilityLabel="Fechar" />
        {state && (
          <View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 36, gap: 12, maxWidth: 560, alignSelf: 'center', width: '100%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />
              <Dot size={22}>{state.app.name}</Dot>
            </View>
            <T>
              {state.availability === 'missing'
                ? `O ${state.app.name} não está instalado neste aparelho. Precisa dele para ${state.app.purpose}.`
                : state.availability === 'installed'
                  ? `O ${state.app.name} está instalado, mas não abriu este conteúdo.`
                  : `O navegador não permite confirmar se o ${state.app.name} está instalado. Precisa dele para ${state.app.purpose}.`}
            </T>
            <T size={13} muted>O NOTHING não instala apps por si. A instalação é feita na loja oficial.</T>
            <View style={{ gap: 8, marginTop: 6 }}>
              {state.availability !== 'installed' && (
                <Button label={Platform.OS === 'android' && Ponto ? `Instalar na ${storeName()}` : `Instalar ${state.app.name}`} onPress={() => run(() => (Platform.OS === 'android' && Ponto ? Ponto.openStore(state.app.androidPackage) : openUrl(storeUrl(state.app))))} />
              )}
              <Button kind="ghost" label="Abrir página oficial" onPress={() => run(() => (Platform.OS === 'web' ? openUrl(state.req.webUrl) : WebBrowser.openBrowserAsync(state.req.webUrl)))} />
              {state.req.alternative && (
                <Button kind="accent" label={state.req.alternative.label} onPress={() => run(state.req.alternative!.run)} />
              )}
              <Button kind="ghost" label="Cancelar" onPress={close} />
            </View>
          </View>
        )}
      </Modal>
    </Ctx.Provider>
  );
}

export const useExternalApp = () => useContext(Ctx);
