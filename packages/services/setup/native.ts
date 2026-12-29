import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import { Ponto, PontoSystem, type SetupScreen, type SetupStatusNative } from '@nothing/native';
import { PontoAdBlock } from '@nothing/native/adblock';
import { readCapabilities } from '@nothing/core/capabilities';
import { CANAL, SOLO } from '@nothing/core/solo';
import { openHomeSettings } from '@nothing/core/launcher';
import { NO_FACTS, bluetoothPermissions, runtimePermissions, type Facts, type SetupId, type StatusInput } from './logic';

/*
 * Leitura do telefone e abertura dos ecrãs para a configuração inicial.
 * Usa SetupStatus.kt (PontoSystem.setupStatus e openSetupScreen). Numa versão instalada sem essas funções,
 * usa as funções antigas do módulo Ponto e as autorizações de execução lidas pelo React Native.
 * Nenhuma função lança: uma leitura que falha conta como "falta" e um ecrã que não abre devolve false.
 */

/** Passos acrescentados por fora (o launcher regista o modelo do FDAIE, que as apps autónomas não trazem). */
export type SetupProvider = { read: () => boolean | Promise<boolean>; open: (ctx: SetupContext) => void };
export type SetupContext = { go: (moduleId: string | null, screen?: string, params?: Record<string, unknown>) => void };

const providers = new Map<SetupId, SetupProvider>();
export function registerSetupProvider(id: SetupId, p: SetupProvider) { providers.set(id, p); }
export const providerIds = () => Array.from(providers.keys());

const android = Platform.OS === 'android';
const safe = <T,>(f: () => T, fallback: T): T => { try { return f(); } catch { return fallback; } };

function nativeStatus(): Partial<SetupStatusNative> | null {
  if (!android) return null;
  return safe(() => PontoSystem?.setupStatus?.() ?? null, null);
}

async function check(perms: string[]): Promise<boolean> {
  if (!android || perms.length === 0) return true;
  for (const p of perms) {
    try { if (!(await PermissionsAndroid.check(p as Permission))) return false; } catch { return false; }
  }
  return true;
}

export type Snapshot = { facts: Facts; status: StatusInput; native: Partial<SetupStatusNative> | null };

/** Lê tudo de uma vez: o que o telefone tem e o estado de cada autorização. */
export async function readSnapshot(): Promise<Snapshot> {
  if (!android) return { facts: NO_FACTS, status: emptyStatus(), native: null };
  const caps = readCapabilities(true);
  const n = nativeStatus();
  const sdk = n?.sdk ?? caps.apiLevel;
  const facts: Facts = {
    android: true,
    sdk,
    samsung: n?.samsung ?? /samsung/i.test(caps.manufacturer),
    huawei: n?.huawei ?? caps.isHuawei,
    huaweiChina: caps.huaweiChina,
    hasGms: caps.hasGms,
    sideloaded: n?.sideloaded ?? CANAL !== 'play',
    soloApp: SOLO?.app ?? null,
    canal: CANAL,
    // Sem a leitura nativa: o launcher tem os serviços; as apps autónomas não (plugins/withSolo.js retira-os).
    listenerComponent: n?.listenerComponent ?? !SOLO,
    accessibilityComponent: n?.accessibilityComponent ?? !SOLO,
    vpnComponent: n?.vpnComponent ?? safe(() => !!PontoAdBlock?.supported(), false),
    usageDeclared: n?.usageDeclared ?? false,
    exactDeclared: n?.exactDeclared ?? false,
    installDeclared: n?.installDeclared ?? (!SOLO || SOLO.app === 'store'),
    bluetoothFeature: n?.bluetoothFeature ?? caps.bluetooth,
    gps: n?.gps ?? true,
    stepSensor: caps.stepCounter,
    healthConnect: caps.healthConnect && safe(() => Ponto?.healthStatus?.().status === 'available', false),
    autoBlockerHint: n?.autoBlockerHint ?? false,
    providers: providerIds(),
  };
  const [notifications, location, calendar, activity, bluetooth, health, model, fullScreen, media, camera, shade] = await Promise.all([
    n ? Promise.resolve(!!n.notifications) : check(runtimePermissions('notificacoes', facts)),
    n ? Promise.resolve(!!n.location) : check(['android.permission.ACCESS_COARSE_LOCATION']),
    n ? Promise.resolve(!!n.calendar) : check(runtimePermissions('calendario', facts)),
    n ? Promise.resolve(!!n.activity) : check(runtimePermissions('actividade', facts)),
    // A lista certa depende dos serviços Google (Nearby ou Bluetooth): lê-se sempre pelo React Native.
    check(bluetoothPermissions(sdk, facts.hasGms)),
    readHealth(facts),
    readProvider('modelo'),
    readProvider('ecra_completo'),
    readProvider('multimedia'),
    readProvider('camara'),
    readProvider('centro_proprio'),
  ]);
  const status: StatusInput = {
    home: n?.home ?? safe(() => !!Ponto?.isDefaultLauncher(), false),
    notifications,
    listener: n?.listener ?? safe(() => !!Ponto?.hasMediaAccess(), false),
    accessibility: n?.accessibility ?? safe(() => !!Ponto?.isControlEnabled(), false),
    restricted: n?.restricted ?? 'unknown',
    battery: n?.battery ?? safe(() => !!Ponto?.ignoresBatteryOptimizations(), false),
    usage: n?.usage ?? false,
    exact: n?.exact ?? true,
    location,
    calendar,
    activity,
    bluetooth,
    health,
    install: n?.install ?? safe(() => !!Ponto?.canInstallUpdates(), false),
    vpn: n?.vpn ?? safe(() => !!PontoAdBlock?.isPrepared(), false),
    model,
    fullScreen,
    media,
    camera,
    shade,
  };
  return { facts, status, native: n };
}

function emptyStatus(): StatusInput {
  return {
    home: false, notifications: false, listener: false, accessibility: false, restricted: 'unknown', battery: false, usage: false,
    exact: false, location: false, calendar: false, activity: false, bluetooth: false, health: false, install: false, vpn: false, model: false,
  };
}

async function readHealth(f: Facts): Promise<boolean> {
  if (!f.healthConnect || !Ponto?.healthGranted) return false;
  try { return (await Ponto.healthGranted()).length > 0; } catch { return false; }
}

async function readProvider(id: SetupId): Promise<boolean> {
  const p = providers.get(id);
  if (!p) return false;
  try { return !!(await p.read()); } catch { return false; }
}

/** Abre um ecrã das definições: primeiro SetupStatus.kt, depois as funções antigas. */
export function openScreen(item: SetupScreen): boolean {
  if (!android) return false;
  if (PontoSystem?.openSetupScreen) {
    if (safe(() => !!PontoSystem!.openSetupScreen!(item), false)) return true;
  }
  const P = Ponto;
  if (!P) return false;
  return safe(() => {
    switch (item) {
      case 'acesso_notificacoes': return P.openMediaAccess();
      case 'acessibilidade': return P.openControlSettings();
      case 'bateria': case 'arranque': return P.openBackgroundSettings();
      case 'notificacoes': return P.openAppNotifications();
      case 'instalar_apps': return P.openInstallPermission();
      case 'ecra_inicial': return P.openHomeSettings();
      default: return P.openOwnAppInfo();
    }
  }, false);
}

/** Resultado de um passo: opened (abriu um ecrã do Android), granted, denied, blocked (o Android já não pergunta), unavailable. */
export type StepResult = 'opened' | 'granted' | 'denied' | 'blocked' | 'unavailable';

async function request(perms: string[]): Promise<StepResult> {
  try {
    const res = (await PermissionsAndroid.requestMultiple(perms as Permission[])) as Record<string, string>;
    const vals = perms.map((p) => res[p]);
    // Localização: basta a aproximada.
    if (vals.every((v) => v === PermissionsAndroid.RESULTS.GRANTED) || (perms.includes('android.permission.ACCESS_COARSE_LOCATION') && res['android.permission.ACCESS_COARSE_LOCATION'] === PermissionsAndroid.RESULTS.GRANTED)) return 'granted';
    if (vals.some((v) => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) return 'blocked';
    return 'denied';
  } catch {
    return 'unavailable';
  }
}

const HEALTH_KEYS = ['read:steps', 'read:heartRate', 'read:restingHeartRate', 'read:sleep', 'read:exercise', 'read:calories', 'read:weight', 'read:hydration'];

/**
 * Faz o passo: pede a autorização na janela do Android ou abre o ecrã exacto das definições.
 * Quando o Android já não pergunta (recusada duas vezes), abre as informações da app, em Autorizações.
 */
export async function performStep(id: SetupId, f: Facts, ctx: SetupContext | null): Promise<StepResult> {
  if (!android) return 'unavailable';
  const perms = runtimePermissions(id, f);
  if (perms.length) {
    const r = await request(perms);
    if (r === 'blocked') { openScreen(id === 'notificacoes' ? 'notificacoes' : 'app'); return 'blocked'; }
    // Notificações autorizadas mas desligadas nas definições da app: abre essas definições.
    if (r === 'granted' && id === 'notificacoes') {
      const n = nativeStatus();
      if (n && n.notifications === false) return openScreen('notificacoes') ? 'opened' : 'granted';
    }
    return r;
  }
  switch (id) {
    case 'ecra_inicial': {
      const r = safe(() => openHomeSettings(), 'none' as const);
      if (r === 'held') return 'granted';
      if (r === 'requested' || r === 'settings') return 'opened';
      return openScreen('ecra_inicial') ? 'opened' : 'unavailable';
    }
    case 'notificacoes':
      // Android 12 ou anterior: não há janela, só as definições de notificações da app.
      return openScreen('notificacoes') ? 'opened' : 'unavailable';
    case 'saude_connect': {
      if (Ponto?.healthRequest) {
        try { const g = await Ponto.healthRequest(HEALTH_KEYS); if (g) return g.length ? 'granted' : 'denied'; } catch {}
      }
      return safe(() => !!Ponto?.healthOpenSettings?.(), false) ? 'opened' : 'unavailable';
    }
    case 'vpn': {
      if (!PontoAdBlock) return 'unavailable';
      try { return (await PontoAdBlock.prepare()) ? 'granted' : 'denied'; } catch { return 'unavailable'; }
    }
    case 'ecra_completo':
    case 'centro_proprio': {
      const p = providers.get(id);
      if (!p) return 'unavailable';
      try { p.open(ctx ?? { go: () => {} }); return 'opened'; } catch { return 'unavailable'; }
    }
    case 'modelo': {
      const p = providers.get('modelo');
      if (!p || !ctx) return 'unavailable';
      try { p.open(ctx); return 'opened'; } catch { return 'unavailable'; }
    }
    default:
      return openScreen(id as SetupScreen) ? 'opened' : 'unavailable';
  }
}
