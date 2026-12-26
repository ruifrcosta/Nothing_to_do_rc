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
  isDefaultLauncher(): boolean;
  listApps(mono: boolean): Promise<InstalledApp[]>;
  launchApp(pkg: string, activity?: string | null): boolean;
  openAppInfo(pkg: string): boolean;
  uninstallApp(pkg: string): boolean;
  defaultApps(): Record<Role, string | null>;
  openRole(role: Role): boolean;
  device(): DeviceInfo;
  lastLocation(): { lat: number; lon: number } | null;
  fitOrientation(): boolean;
};

export type Role = 'phone' | 'messages' | 'camera' | 'browser';
export type InstalledApp = { label: string; package: string; activity: string; icon: string | null };
export type DeviceInfo = {
  manufacturer: string; model: string; sdk: number; isTablet: boolean;
  hasPlayStore: boolean; hasAppGallery: boolean; isHuawei: boolean;
};

export const Ponto: PontoNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<PontoNative>('Ponto') : null;
