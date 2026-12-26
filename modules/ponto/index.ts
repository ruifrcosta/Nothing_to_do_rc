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
  notifications(): SysNotification[] | null;
  openNotification(key: string): boolean;
  dismissNotification(key: string): boolean;
  dismissAllNotifications(): boolean;
  media(): { title: string; artist: string; playing: boolean; package: string; active: boolean };
  mediaAction(action: 'previous' | 'toggle' | 'next'): boolean;
  controlState(): ControlState;
  setTorch(on: boolean): boolean;
  setVolume(v: number): boolean;
  setBrightness(v: number): boolean;
  openWriteSettings(): boolean;
  setDnd(on: boolean): boolean;
  openDndAccess(): boolean;
  setRinger(mode: 'normal' | 'vibrate' | 'silent'): boolean;
  openPanel(kind: 'wifi' | 'internet' | 'bluetooth' | 'volume' | 'nfc' | 'location' | 'airplane' | 'battery' | 'display' | 'hotspot'): boolean;
  openEmail(): boolean;
  appsChanged(): boolean;
  analyzeImage(uri: string): Promise<Record<string, any>>;
  applyWallpaperImage(uri: string, target: 'home' | 'lock' | 'both', dim: number, blur: boolean): Promise<boolean>;
  systemWallpaperColors(): Record<string, any> | null;
  openBackgroundSettings(): boolean;
  ignoresBatteryOptimizations(): boolean;
  openNotificationAccess(): boolean;
  openAppNotifications(): boolean;
  openOwnAppInfo(): boolean;
  requestTile(kind: 'fdaie' | 'music'): boolean;
  canRequestTile(): boolean;
  clearIconCache(): boolean;
  storageInfo(): { cache: number; data: number };
  addListener(event: 'onHome', cb: (e: { at: number }) => void): { remove(): void };
  setLockScreen(dark: boolean, labels: string[], texts: string[], day: number): Promise<boolean>;
  openLiveWallpaper(): boolean;
  isLiveWallpaperActive(): boolean;
  appVersion(): { name: string; code: number };
  canInstallUpdates(): boolean;
  openInstallPermission(): boolean;
  startUpdate(url: string): boolean;
  updateState(): { state: 'idle' | 'downloading' | 'confirm' | 'installing' | 'done' | 'error'; progress: number; error: string | null };
};

export type SysNotification = { key: string; package: string; app: string; title: string; text: string; time: number; clearable: boolean; category: string };
export type ControlState = {
  volume: number; volumeMax: number; ringer: 'normal' | 'vibrate' | 'silent'; brightness: number; autoBrightness: boolean;
  canWriteSettings: boolean; dnd: boolean; dndAccess: boolean; torch: boolean; battery: number; charging: boolean; notificationAccess: boolean;
};

export type Role = 'phone' | 'messages' | 'camera' | 'browser';
export type InstalledApp = { label: string; package: string; activity: string; icon: string | null };
export type DeviceInfo = {
  manufacturer: string; model: string; sdk: number; isTablet: boolean;
  hasPlayStore: boolean; hasAppGallery: boolean; isHuawei: boolean;
};

export const Ponto: PontoNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<PontoNative>('Ponto') : null;
