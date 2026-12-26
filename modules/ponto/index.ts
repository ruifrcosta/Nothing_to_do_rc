import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** Funções nativas do tema Ponto. Só existem na app Android instalada. */
export type PontoNative = {
  isInstalled(pkg: string): boolean;
  firstInstalled(pkgs: string[]): string | null;
  defaultHome(): string | null;
  openHomeSettings(): boolean;
  requestHomeRole(): 'held' | 'requested' | 'unsupported' | 'unavailable' | 'no-activity' | 'failed';
  showHomeChooser(): boolean;
  openDefaultAppsSettings(): boolean;
  currentHomePackage(): string | null;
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
  setAlarm(hour: number, minute: number, label: string): boolean;
  setTimer(seconds: number, label: string): boolean;
  showAlarms(): boolean;
  dial(number: string): boolean;
  voiceAvailable(): boolean;
  listen(lang: string): Promise<string>;
  stopListening(): boolean;
  speak(text: string, lang: string): boolean;
  silence(): boolean;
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
  setLockTheme(style: string, dark: boolean, accent: string, photo: string | null, labels: string[], texts: string[], day: number): Promise<boolean>;
  lockPreview(style: string, dark: boolean, accent: string, photo: string | null, labels: string[], texts: string[], day: number): Promise<string | null>;
  openLiveWallpaper(): boolean;
  isLiveWallpaperActive(): boolean;
  appVersion(): { name: string; code: number };
  canInstallUpdates(): boolean;
  openInstallPermission(): boolean;
  startUpdate(url: string): boolean;
  updateState(): { state: 'idle' | 'downloading' | 'confirm' | 'installing' | 'done' | 'error'; progress: number; error: string | null };

  // Controlo do telefone pelo FDAIE (serviço de acessibilidade que a pessoa liga nas definições do Android).
  isControlEnabled(): boolean;
  isControlRunning(): boolean;
  openControlSettings(): boolean;
  controlForeground(): string;
  /** Última app usada antes do NOTHING; vazio se não há ou se está bloqueada. */
  controlPreviousApp(): string;
  globalAction(name: GlobalAction): ControlResult;
  readScreen(): Promise<ScreenRead>;
  tapText(text: string): Promise<ControlResult>;
  longPressText(text: string): Promise<ControlResult>;
  tapAt(x: number, y: number): Promise<ControlResult>;
  scroll(direction: 'up' | 'down' | 'left' | 'right'): Promise<ControlResult>;
  typeText(text: string): Promise<ControlResult>;
  controlDenyList(): { builtIn: string[]; user: string[] };
  setControlDenyList(list: string[]): boolean;
  isPackageBlocked(pkg: string): boolean;
  toast(text: string): boolean;
  bringToFront(): boolean;

  // Centro de som.
  soundInfo(): SoundInfo;
  soundEnable(on: boolean): boolean;
  soundBand(index: number, level: number): boolean;
  soundSystemPreset(index: number): boolean;
  soundBass(strength: number): boolean;
  soundVirtualizer(strength: number): boolean;
  soundLoudness(gainMb: number): boolean;
  soundSession(id: number): boolean;
  soundReset(): boolean;

  // PDF.
  writePdf(title: string, text: string, fileName: string): Promise<PdfFile & { pages: number }>;
  listPdfs(): PdfFile[];
  deletePdf(uri: string): boolean;
  openPdf(uri: string): boolean;
  sharePdf(uri: string): boolean;

  // Último erro nativo que fechou a app.
  lastNativeCrash(): NativeCrash | null;
  clearNativeCrash(): boolean;
};

export type GlobalAction = 'back' | 'home' | 'recents' | 'notifications' | 'quick_settings' | 'power_dialog' | 'lock_screen' | 'screenshot' | 'split_screen';
/** ok; off (serviço desligado); blocked (app na lista de bloqueio); self (o NOTHING está à frente); not_found; no_field; password; unsupported; unknown; failed. */
export type ControlResult = 'ok' | 'off' | 'blocked' | 'self' | 'not_found' | 'no_field' | 'password' | 'unsupported' | 'unknown' | 'failed';
export type ScreenNode = { text: string; x: number; y: number; w: number; h: number; click: boolean; edit: boolean; scroll: boolean; focused: boolean };
export type ScreenRead = { ok: boolean; reason: 'off' | 'blocked' | null; package: string; own: boolean; nodes: ScreenNode[] };
export type SoundBand = { index: number; hz: number; level: number };
export type SoundInfo = {
  available: boolean; error: string | null; session: number; enabled: boolean;
  /** Limites de cada banda, em milibéis. */
  min: number; max: number; bands: SoundBand[]; systemPresets: string[];
  bass: number; bassSupported: boolean; virtualizer: number; virtualizerSupported: boolean; loudness: number; loudnessSupported: boolean;
};
export type PdfFile = { name: string; uri: string; contentUri: string; bytes: number; modified: number };
export type NativeCrash = { at: number; text: string };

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
