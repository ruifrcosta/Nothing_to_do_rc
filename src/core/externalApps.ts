import { Linking, Platform } from 'react-native';
import { Ponto } from '../../modules/ponto';

export type ExternalApp = {
  id: string;
  name: string;
  /** Para que a app serve no NOTHING (mostrado no alerta). */
  purpose: string;
  /** Endereço usado para saber se está instalada. iOS: esquema listado em LSApplicationQueriesSchemes.
   *  Android: endereço que a app trata, com o pacote declarado em plugins/withAndroidQueries.js. */
  probe: { ios: string; android: string };
  /** Pacote Android (listado em plugins/withAndroidQueries.js). */
  androidPackage: string;
  iosStoreId: string;
  website: string;
};

// Catálogo das apps externas de que alguns módulos precisam.
export const EXTERNAL_APPS: Record<string, ExternalApp> = {
  youtube: { id: 'youtube', name: 'YouTube', purpose: 'ver canais de TV que transmitem em directo no seu canal oficial', probe: { ios: 'youtube://', android: 'vnd.youtube://' }, androidPackage: 'com.google.android.youtube', iosStoreId: '544007664', website: 'https://www.youtube.com' },
  googlemaps: { id: 'googlemaps', name: 'Google Maps', purpose: 'navegação passo a passo', probe: { ios: 'comgooglemaps://', android: 'google.navigation:q=0,0' }, androidPackage: 'com.google.android.apps.maps', iosStoreId: '585027354', website: 'https://www.google.com/maps' },
  waze: { id: 'waze', name: 'Waze', purpose: 'navegação com trânsito em tempo real', probe: { ios: 'waze://', android: 'waze://' }, androidPackage: 'com.waze', iosStoreId: '323229106', website: 'https://www.waze.com' },
  spotify: { id: 'spotify', name: 'Spotify', purpose: 'ouvir o catálogo comercial completo', probe: { ios: 'spotify://', android: 'spotify:' }, androidPackage: 'com.spotify.music', iosStoreId: '324684580', website: 'https://open.spotify.com' },
  vlc: { id: 'vlc', name: 'VLC', purpose: 'abrir rádios em formatos que o leitor interno não suporta', probe: { ios: 'vlc://', android: 'vlc://' }, androidPackage: 'org.videolan.vlc', iosStoreId: '650377962', website: 'https://www.videolan.org/vlc/' },
  youversion: { id: 'youversion', name: 'Bíblia YouVersion', purpose: 'ler traduções protegidas por direitos de autor', probe: { ios: 'youversion://', android: 'youversion://' }, androidPackage: 'com.sirma.mobile.bible.android', iosStoreId: '282935706', website: 'https://www.bible.com' },
  whatsapp: { id: 'whatsapp', name: 'WhatsApp', purpose: 'partilhar conteúdos com os seus contactos', probe: { ios: 'whatsapp://', android: 'whatsapp://send' }, androidPackage: 'com.whatsapp', iosStoreId: '310633997', website: 'https://www.whatsapp.com' },
};

export type Availability = 'installed' | 'missing' | 'unknown';

/**
 * Verifica se a app está instalada. No nativo usa Linking.canOpenURL, que só
 * responde correctamente com as declarações em app.json e no plugin de queries.
 * Na Web o navegador não permite saber: devolve "unknown". Nunca instala nada.
 */
export async function checkApp(app: ExternalApp): Promise<Availability> {
  if (Platform.OS === 'web') return 'unknown';
  // No Android, o módulo nativo pergunta ao sistema pelo pacote.
  if (Platform.OS === 'android' && Ponto) {
    try {
      return Ponto.isInstalled(app.androidPackage) ? 'installed' : 'missing';
    } catch {}
  }
  try {
    return (await Linking.canOpenURL(Platform.OS === 'ios' ? app.probe.ios : app.probe.android)) ? 'installed' : 'missing';
  } catch {
    return 'unknown';
  }
}

export function storeUrl(app: ExternalApp): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent ?? '' : '';
  const ios = Platform.OS === 'ios' || /iPhone|iPad|iPod/i.test(ua);
  if (ios) return `https://apps.apple.com/app/id${app.iosStoreId}`;
  if (Platform.OS === 'android') return `market://details?id=${app.androidPackage}`;
  return `https://play.google.com/store/apps/details?id=${app.androidPackage}`;
}

export async function openUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    if (url.startsWith('market://')) {
      try {
        await Linking.openURL(url.replace('market://details', 'https://play.google.com/store/apps/details'));
        return true;
      } catch {}
    }
    return false;
  }
}
