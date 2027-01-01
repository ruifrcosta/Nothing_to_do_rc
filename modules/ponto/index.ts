import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** Estado da escuta e da fala do FDAIE, lido várias vezes por segundo pelo modo de voz. */
export type VoiceState = { rms: number; partial: string; phase: 'idle' | 'starting' | 'ready' | 'speech' | 'processing'; speaking: boolean; engine: '' | 'telefone' | 'sem-rede' | 'servico' };
export type VoiceInfo = { recognition: boolean; onDevice: boolean; ttsLanguage: string | null; ttsReady: boolean; sdk: number };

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
  /** Language resolved on the JavaScript side, for notifications, the keyboard and the alarm screen (docs/I18N.md). */
  setAppLanguage(lang: 'pt' | 'en'): boolean;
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
  media(): MediaInfo;
  mediaAction(action: 'previous' | 'toggle' | 'next'): boolean;
  /** Salta para a posição dada, em milissegundos, quando o leitor da outra app o permite. */
  mediaSeek(ms: number): boolean;
  /** Muda sempre que chega ou sai uma notificação: a central só relê a lista quando muda. */
  notificationsVersion(): number;
  notificationAction(key: string, index: number): boolean;
  replyNotification(key: string, index: number, text: string): boolean;
  /** Adia (Android 8 ou superior); o Android volta a mostrá-la passado o tempo pedido. */
  snoozeNotification(key: string, ms: number): boolean;
  notificationHistory(): NotificationHistoryItem[];
  clearNotificationHistory(): boolean;
  setAutoRotate(on: boolean): boolean;
  setAutoBrightness(on: boolean): boolean;
  /** Página das definições ligada a um mosaico (toque longo); tenta alternativas e acaba nas Definições. */
  openTileSettings(kind: string): boolean;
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
  /** Ouve uma frase; rejeita com code: empty, permission, network, audio, busy, unavailable, cancelled, error. */
  listen(lang: string, silenceMs: number): Promise<string>;
  stopListening(): boolean;
  cancelListening(): boolean;
  voiceState(): VoiceState;
  voiceInfo(): VoiceInfo;
  voicePrepare(lang: string): Promise<string | null>;
  speak(text: string, lang: string): boolean;
  speakAsync(text: string, lang: string, rate: number, flush: boolean): Promise<'done' | 'stopped' | 'error' | 'unavailable'>;
  silence(): boolean;
  isAssistantApp(): boolean | null;
  openAssistantSettings(): boolean;
  publishVoiceShortcut(): boolean;
  analyzeImage(uri: string): Promise<Record<string, any>>;
  applyWallpaperImage(uri: string, target: 'home' | 'lock' | 'both', dim: number, blur: boolean): Promise<boolean>;
  systemWallpaperColors(): Record<string, any> | null;
  openBackgroundSettings(): boolean;
  ignoresBatteryOptimizations(): boolean;
  openNotificationAccess(): boolean;
  openAppNotifications(): boolean;
  openOwnAppInfo(): boolean;
  requestTile(kind: 'fdaie' | 'music' | 'voice'): boolean;
  canRequestTile(): boolean;
  clearIconCache(): boolean;
  /** Pacotes de ícones instalados (formato ADW e Nova). */
  iconPacks(): Promise<IconPack[]>;
  /** Ícones temáticos por lote; a chave é "pacote/actividade". mono[i] false não gera a silhueta. */
  themedIcons(packages: string[], activities: string[], mono: boolean[], pack: string | null): Promise<Record<string, ThemedIcon | null>>;
  clearThemedIcons(): boolean;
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
  startUpdate(url: string, sha256?: string | null): boolean;
  /** SHA-256 de um ficheiro da pasta da app (modelos); null fora dela ou sem leitura. */
  fileSha256?(path: string): Promise<string | null>;
  /** Abre o ecrã de confirmação do Android guardado (versões antigas da app não têm). */
  confirmUpdate?(): boolean;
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

  // Ficha do telefone para o gestor de modelos do FDAIE (DeviceSpecs.kt). Pode faltar em versões antigas da app.
  deviceSpecs?(): DeviceSpecsNative;
  /** Estado térmico do Android: 0 normal a 6 a desligar; -1 quando não se pode ler (Android 9 ou anterior). */
  thermalStatus?(): number;
  memoryNow?(): { availRam: number | null; lowMemory: boolean; threshold: number | null };

  // Passos e confirmação do aparelho (Steps.kt), usados pela app Bem-estar.
  stepInfo(): StepInfo;
  /** Lê o contador de passos uma vez; espera no máximo 4 segundos por uma leitura nova. */
  stepsToday(): Promise<StepRead>;
  /** Liga o detector de passos (telefones sem contador); só conta enquanto estiver ligado. */
  startStepDetector(): boolean;
  stopStepDetector(): boolean;
  /** true quando o telefone tem PIN, padrão, palavra-passe ou biometria configurados. */
  deviceSecure(): boolean;
  confirmDevice(title: string, text: string): Promise<'ok' | 'cancelled' | 'unavailable'>;

  // Segurança (Security.kt): biometria, PIN da app (só o hash fica no telefone), janela protegida e cofre.
  securityInfo(): SecurityInfo;
  /** Impressão digital ou bloqueio do telefone; nunca rejeita. */
  authenticate(title: string, subtitle: string): Promise<AuthResult>;
  pinCheck(pin: string): Promise<PinCheck>;
  /** Grava um PIN de 4 a 8 algarismos; com PIN já definido pede o actual (ou um desbloqueio forte recente). */
  pinSet(pin: string, old: string | null): Promise<PinChange>;
  pinRemove(old: string | null): Promise<PinChange>;
  setSecure(on: boolean): boolean;
  /** Mantém o ecrã aceso (FLAG_KEEP_SCREEN_ON). Pode faltar em versões antigas da app. */
  keepScreenOn?(on: boolean): boolean;
  /** Android 13 ou superior: cartão vazio nas apps recentes. */
  setRecentsHidden(on: boolean): boolean;
  vaultAvailable(): boolean;
  vaultSet(key: string, value: string): Promise<boolean>;
  vaultGet(key: string): Promise<string | null>;
  vaultDelete(key: string): Promise<boolean>;

  // Health Connect (HealthConnect.kt), usado pela app Saúde. Pode faltar em versões antigas da app.
  healthStatus?(): HealthStatus;
  /** Chaves autorizadas, por exemplo "read:steps" ou "write:weight". */
  healthGranted?(): Promise<string[]>;
  /** Abre o ecrã de autorizações do Health Connect; null quando não abriu. */
  healthRequest?(keys: string[]): Promise<string[] | null>;
  healthOpenSettings?(): boolean;
  healthOpenInstall?(): boolean;
  healthDaily?(days: number): Promise<HealthDailyRead>;
  healthSessions?(days: number): Promise<HealthSessionsRead>;
  healthLatestHeartRate?(): Promise<{ bpm: number; at: number; source: string } | null>;
  healthWriteHydration?(ml: number, at: number): Promise<boolean>;
  healthWriteWeight?(kg: number, at: number): Promise<boolean>;
  /** type: tipo de exercício do Health Connect (70 treino de força, 0 outro). */
  healthWriteExercise?(start: number, end: number, type: number, title: string): Promise<boolean>;

  // Último erro nativo que fechou a app.
  lastNativeCrash(): NativeCrash | null;
  clearNativeCrash(): boolean;
  // Diagnóstico (Crash.kt): podem faltar em versões antigas da app.
  processUptimeMs?(): number;
  /** Android 11 ou superior; lista vazia em versões anteriores. */
  exitReasons?(sinceMs: number): ExitReason[];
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
export type ExitReason = { reason: 'anr' | 'crash_native' | 'crash' | 'low_memory' | 'excessive_resource_usage' | 'initialization_failure' | 'signaled' | 'user_requested' | 'exit_self' | 'other'; at: number; description: string; importance: number; pssKb: number; rssKb: number; trace: string | null };
export type BiometricState = 'available' | 'none-enrolled' | 'no-hardware' | 'unavailable' | 'unknown';
export type SecurityInfo = { sdk: number; biometric: BiometricState; deviceSecure: boolean; pinSet: boolean; pinLength: number; pinWaitMs: number; pinFails: number; vault: boolean; recentsHide: boolean };
export type AuthResult = { result: 'ok' | 'cancel' | 'error' | 'none'; message: string };
export type PinCheck = { ok: boolean; set: boolean; waitMs: number; fails: number; left: number };
export type PinChange = 'ok' | 'invalid' | 'wrong' | 'wait';
export type HealthStatus = { status: 'available' | 'update' | 'unavailable'; sdk: number; builtIn: boolean; manufacturer: string };
export type HealthDay = { steps?: number; kcal?: number; waterMl?: number; sleepMin?: number; exerciseMin?: number; restingHr?: number; hrAvg?: number; hrMin?: number; hrMax?: number; weightKg?: number };
export type HealthDailyRead = { days: Record<string, HealthDay>; sources: string[] };
export type HealthSession = { start: number; end: number; title: string | null; source: string; type?: number; stages?: number };
export type HealthSessionsRead = { sleep: HealthSession[]; exercise: HealthSession[] };
export type StepPermission = 'granted' | 'denied' | 'not-needed';
export type StepInfo = { counter: boolean; detector: boolean; permission: StepPermission; sdk: number };
/** mode: counter (leitura nova), stale (valor guardado), detector, permission (falta autorização), none (sem sensor). */
export type StepRead = { mode: 'counter' | 'stale' | 'detector' | 'permission' | 'none'; steps: number; since: number | null; permission: StepPermission; history: Record<string, number> };
export type DeviceSpecsNative = {
  totalRam: number | null; availRam: number | null; lowMemory: boolean; lowRamDevice: boolean; memoryClassMb?: number;
  cores: number; maxFreqsKhz: number[]; bigCores: number; topFreqKhz: number;
  abis: string[]; dotprod: boolean; i8mm: boolean; fp16: boolean; sve: boolean;
  socManufacturer: string | null; socModel: string | null; hardware: string | null;
  freeStorage: number | null; totalStorage: number | null;
  thermalStatus: number; battery: number; charging: boolean; batteryTempC: number | null; powerSave: boolean;
  sdk: number; model: string; manufacturer: string;
};

export type NotificationAction = { index: number; title: string; reply: boolean; placeholder: string };
export type SysNotification = {
  key: string; package: string; app: string; title: string; text: string; time: number; clearable: boolean; category: string;
  subText?: string; lines?: string[]; ongoing?: boolean; group?: string; conversation?: boolean; silent?: boolean; importance?: number;
  /** Notificação de leitor (MediaStyle): a central mostra-a no cartão de música. */
  media?: boolean;
  /** 0 a 1, ou -1 sem barra de progresso. */
  progress?: number;
  actions?: NotificationAction[];
};
export type NotificationHistoryItem = { id: string; key: string; package: string; app: string; title: string; text: string; time: number };
export type MediaInfo = {
  title: string; artist: string; playing: boolean; package: string; active: boolean;
  album?: string; app?: string; position?: number; duration?: number; canSeek?: boolean;
  /** Capa reduzida em data URI, ou null. */
  art?: string | null;
};
export type NetworkKind = 'wifi' | 'mobile' | 'ethernet' | 'other' | 'none' | 'unknown';
export type ControlState = {
  volume: number; volumeMax: number; ringer: 'normal' | 'vibrate' | 'silent'; brightness: number; autoBrightness: boolean;
  canWriteSettings: boolean; dnd: boolean; dndAccess: boolean; torch: boolean; battery: number; charging: boolean; notificationAccess: boolean;
  /** null quando o estado não se pode ler neste aparelho. */
  wifi?: boolean | null; bluetooth?: boolean | null; airplane?: boolean; location?: boolean | null; autoRotate?: boolean;
  powerSave?: boolean; hasNfc?: boolean; nfc?: boolean | null; hasFlash?: boolean; network?: NetworkKind;
};

export type IconPack = { package: string; label: string };
/** uri: PNG em cache. pack true: desenho do pacote de ícones, a cores. pack false: silhueta branca para pintar com a cor do tema. */
export type ThemedIcon = { uri: string; pack: boolean };
export type Role = 'phone' | 'messages' | 'camera' | 'browser';
export type InstalledApp = { label: string; package: string; activity: string; icon: string | null };
export type DeviceInfo = {
  manufacturer: string; model: string; sdk: number; isTablet: boolean;
  hasPlayStore: boolean; hasAppGallery: boolean; isHuawei: boolean;
};

/**
 * O Android tem dois módulos nativos (Ponto e PontoExtra), porque o Kotlin limita o tamanho de cada um.
 * Aqui juntam-se num só objecto: o resto da app continua a usar Ponto.qualquerFunção.
 */
function joinNative(): PontoNative | null {
  if (Platform.OS !== 'android') return null;
  const base = requireOptionalNativeModule<any>('Ponto');
  const extra = requireOptionalNativeModule<any>('PontoExtra');
  if (!base) return null;
  if (!extra) return base as PontoNative;
  const bound = new Map<PropertyKey, unknown>();
  return new Proxy(base, {
    get(t, k) {
      if (bound.has(k)) return bound.get(k);
      const own = t[k as any];
      const src = own !== undefined ? t : extra;
      const v = own !== undefined ? own : extra[k as any];
      if (typeof v !== 'function') return v;
      // Cada função corre com o seu próprio módulo como this (os eventos e as funções nativas precisam).
      const f = v.bind(src);
      bound.set(k, f);
      return f;
    },
    has(t, k) { return (k in t) || (k in extra); },
  }) as PontoNative;
}

export const Ponto: PontoNative | null = joinNative();

// ---- NOTHING Store, ícones próprios das apps do NOTHING e pega do painel por cima das apps
// (Store.kt, ModuleIcons.kt, Overlay.kt). Todas opcionais: faltam numa versão antiga da app instalada.
export type StoreInfoNative = { path: string | null; updatedAt: number; count: number; repoTimestamp: number };
export type StoreInstallState = 'idle' | 'downloading' | 'verifying' | 'confirm' | 'installing' | 'done' | 'error' | 'permission';
export type StoreInstalledNative = { vc: number; v: string; signers: string[]; installer: string | null };
export type StoreNative = {
  /** Lê o index-v2.json do repositório em fluxo e guarda a lista leve; rejeita com origem, ocupado ou falha. */
  storeRefresh?(repo: string, base: string, force: boolean): Promise<StoreInfoNative>;
  storeRefreshState?(): { repo: string; bytes: number; apps: number; running: boolean };
  storeInfo?(repo: string): StoreInfoNative;
  storeDetails?(repo: string, offset: number, length: number): Promise<string | null>;
  storeInstalled?(packages: string[]): Promise<Record<string, StoreInstalledNative>>;
  /** Descarrega por https, confirma o SHA-256 e entrega ao instalador do Android. false se não começou. */
  storeInstall?(url: string, sha256: string, pkg: string): boolean;
  storeState?(): { state: StoreInstallState; progress: number; error: string | null; package: string };
  storeCancel?(): boolean;
  /** Abre o ecrã de confirmação do Android guardado pela última instalação. */
  storeConfirm?(): boolean;
  storeResetState?(): boolean;
  setModuleIconEnabled?(id: string, on: boolean): boolean;
  moduleIconStates?(ids: string[]): Record<string, boolean>;
  getLaunchAlias?(): string | null;
  consumeLaunchAlias?(): string | null;
  panelHandleEnabled?(): boolean;
  panelHandleShowing?(): boolean;
  setPanelHandle?(on: boolean): boolean;
};
export const PontoStore = Ponto as unknown as StoreNative | null;

// ---- Painel do sistema, cores dinâmicas e tema aplicado ao telefone (SystemTheme.kt, módulo PontoSystem).
// Módulo à parte e opcional: numa versão instalada sem ele, PontoSystem é null e o NOTHING usa as alternativas.
export type ThemeWallpaperResult = { ok: boolean; backedUp: boolean; reason: 'memoria' | 'permissao' | 'falha' | null };
export type WallpaperBackupInfo = { live: boolean; readable: boolean; hasBackup: boolean };
export type SystemDynamicColors = { a1_200: string; a1_500: string; a1_600: string; a2_500: string; a3_500: string; n1_50: string; n1_900: string };
export type SamsungThemeApps = { samsung: boolean; themes: boolean; goodLock: boolean; quickStar: boolean };
/** Capabilities.kt: o que o aparelho tem (serviços Google, HMS, HarmonyOS, Bluetooth, sensores). */
export type DeviceCapabilitiesNative = {
  sdk: number; release: string; manufacturer: string; brand: string; model: string;
  hasGms: boolean; gmsInstalled: boolean; hasPlayStore: boolean; hasHms: boolean; hasAppGallery: boolean;
  harmonyOs: boolean; emui: string | null;
  bluetooth: boolean; bluetoothLe: boolean; wifiDirect: boolean; gps: boolean;
  stepCounter: boolean; stepDetector: boolean; healthConnect: boolean;
};
/** PlatformLocation.kt: posição pelo LocationManager do Android. fresh false: última posição conhecida. */
export type PlatformLocationNative = { lat: number; lon: number; accuracy: number | null; provider: string | null; at: number; fresh: boolean };
export type PontoSystemNative = {
  /** Abre o painel de notificações do telefone; false se o sistema recusou. */
  expandNotificationsPanel?(): boolean;
  /** Abre as definições rápidas do telefone; false se o sistema recusou. */
  expandQuickSettingsPanel?(): boolean;
  /** Cores Material You do Android 12 ou superior; null antes disso. */
  systemDynamicColors?(): SystemDynamicColors | null;
  wallpaperBackupInfo?(): WallpaperBackupInfo;
  /** Gera e aplica o fundo com as cores do tema; com backup true guarda antes o fundo actual, se o Android deixar. */
  applyThemeWallpaper?(bg: string, accent: string, ink: string, target: 'home' | 'lock' | 'both', backup: boolean): Promise<ThemeWallpaperResult>;
  /** Repõe a cópia guardada ou, sem cópia, o fundo de origem do telefone. */
  restoreWallpaper?(): Promise<{ ok: boolean; how: 'copia' | 'origem' | null }>;
  /** Cores do tema para o fundo animado do NOTHING (o Android volta a ler as cores do fundo). */
  setLiveWallpaperColors?(bg: string, accent: string): boolean;
  openDarkModeSettings?(): boolean;
  samsungThemeApps?(): SamsungThemeApps;
  openSamsungThemeApp?(which: 'themes' | 'goodLock' | 'quickStar'): 'aberta' | 'indisponivel';
  /** Falta em versões instaladas antes do suporte ao Huawei P40 Pro. */
  deviceCapabilities?(): DeviceCapabilitiesNative;
  /** Posição sem serviços Google; null sem autorização, com a localização desligada ou sem resposta. */
  platformLocation?(timeoutMs: number): Promise<PlatformLocationNative | null>;
  /** Estado real das autorizações (SetupStatus.kt). Falta em versões instaladas antes da configuração inicial. */
  setupStatus?(): SetupStatusNative;
  /** Abre o ecrã exacto das definições para um passo; false se nenhum dos ecrãs tentados abriu. */
  openSetupScreen?(item: SetupScreen): boolean;
};
/** Ecrãs das definições que SetupStatus.kt sabe abrir. */
export type SetupScreen =
  | 'app' | 'notificacoes' | 'definicoes_restritas' | 'acesso_notificacoes' | 'acessibilidade' | 'bateria' | 'arranque'
  | 'utilizacao' | 'sobreposicao' | 'alarmes' | 'instalar_apps' | 'bloqueio_automatico' | 'localizacao_sistema' | 'bluetooth_sistema' | 'ecra_inicial';
/** SetupStatus.kt: leitura de todas as autorizações de uma vez. */
export type SetupStatusNative = {
  sdk: number; release: string; manufacturer: string; brand: string; model: string;
  samsung: boolean; huawei: boolean; oneUi: string | null; emui: string | null; autoBlockerHint: boolean;
  /** Quem pediu a instalação (gestor de ficheiros, navegador, loja); null quando o Android não diz. */
  installer: string | null; installerLabel: string | null; sideloaded: boolean;
  home: boolean;
  listenerComponent: boolean; listener: boolean;
  accessibilityComponent: boolean; accessibility: boolean; accessibilityRunning: boolean;
  /** Definições restritas (Android 13 ou superior, apps instaladas fora da loja). */
  restricted: 'allowed' | 'restricted' | 'unknown';
  battery: boolean; batteryRequestDeclared: boolean;
  usageDeclared: boolean; usage: boolean;
  overlayDeclared: boolean; overlay: boolean;
  exactDeclared: boolean; exact: boolean;
  notifications: boolean;
  installDeclared: boolean; install: boolean;
  location: boolean; locationService: boolean; calendar: boolean; activity: boolean; bluetooth: boolean;
  bluetoothFeature: boolean; gps: boolean;
  vpnComponent: boolean; vpn: boolean;
};
export const PontoSystem: PontoSystemNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<PontoSystemNative>('PontoSystem') : null;

// ---- Centro próprio: centro de notificações e controlo por cima das apps, com o tema do NOTHING (centro.ts).
export { shade, PontoCentro } from './centro';
export type { CentroTemaPayload, CentroOpcoes, CentroZona, CentroModo, CentroCapacidade, CentroEstadoNative } from './centro';
