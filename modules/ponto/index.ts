import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** Funções nativas do tema Ponto. Só existem na app Android instalada. */
export type PontoNative = {
  isInstalled(pkg: string): boolean;
  firstInstalled(pkgs: string[]): string | null;
  defaultHome(): string | null;
  openHomeSettings(): boolean;
  openApp(pkg: string): boolean;
  openStore(id: string): boolean;
  applyWallpapers(dark: boolean, style: 'grelha' | 'horizonte'): Promise<boolean>;
  setWidgetTheme(dark: boolean): boolean;
  canPinWidgets(): boolean;
  pinWidget(name: 'clock' | 'player' | 'week' | 'battery' | 'search'): boolean;
  hasMediaAccess(): boolean;
  openMediaAccess(): boolean;
  saveWhatsappWallpaper(dark: boolean): boolean;
  openDevOptions(): boolean;
};

export const Ponto: PontoNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<PontoNative>('Ponto') : null;
