import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Ponto, PontoSystem, type DeviceCapabilitiesNative, type DeviceInfo } from '@nothing/native';

/*
 * O que este telefone consegue fazer, para esconder o que não funciona com uma explicação de uma linha
 * em vez de mostrar erros. Pensado para os Huawei sem serviços Google (P40 Pro, Mate 30 e seguintes).
 *
 * Lê Capabilities.kt (PontoSystem.deviceCapabilities). Numa versão instalada sem essa função, deduz o
 * que pode a partir de Ponto.device(): sem Play Store conta como sem serviços Google.
 */

export type Capabilities = {
  /** false quando veio só do JavaScript (fora do Android ou versão antiga da app). */
  native: boolean;
  android: boolean;
  apiLevel: number;
  release: string;
  manufacturer: string;
  model: string;
  isHuawei: boolean;
  /** Huawei ou Honor da versão chinesa (ELS-AN00, ALN-AL00): não deixa escolher outro ecrã inicial. */
  huaweiChina: boolean;
  hasGms: boolean;
  hasPlayStore: boolean;
  hasHms: boolean;
  hasAppGallery: boolean;
  harmonyOs: boolean;
  emui: string | null;
  bluetooth: boolean;
  stepCounter: boolean;
  healthConnect: boolean;
};

export type Feature = 'nearby' | 'watch' | 'healthConnect' | 'steps' | 'location' | 'defaultLauncher' | 'pushNotifications';
export type FeatureSupport = {
  /** false: esconder a função e mostrar reason. */
  ok: boolean;
  /** Funciona de outra forma (por exemplo Bluetooth em vez do Nearby da Google). */
  mode: 'normal' | 'alternative' | 'none';
  /** Uma linha para a pessoa; null quando funciona como sempre. */
  reason: string | null;
};

/** Versão mínima do Android que o NOTHING instala (expo-build-properties, minSdkVersion em app.json). */
export const MIN_API_LEVEL = 26;

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const bool = (v: unknown) => v === true;

/** Huawei ou Honor da versão chinesa: o modelo acaba em AL00, AN00, TN00, CL00, DL00, BD00 e semelhantes. */
export function isHuaweiChinaModel(manufacturer: string, model: string): boolean {
  return /^(huawei|honor)$/i.test(manufacturer.trim()) && /-(A|T|C|D|B)[A-Z]\d{2}$/i.test(model.trim());
}

/** Junta a leitura nativa (ou a ficha antiga do aparelho) numa ficha com valores sempre definidos. */
export function parseCapabilities(raw: Partial<DeviceCapabilitiesNative> | null | undefined, device?: DeviceInfo | null, android = true): Capabilities {
  const r = raw && typeof raw === 'object' ? raw : null;
  const manufacturer = str(r?.manufacturer) || str(device?.manufacturer);
  const model = str(r?.model) || str(device?.model);
  const apiLevel = Number(r?.sdk ?? device?.sdk) || 0;
  const isHuawei = /^(huawei|honor)$/i.test(manufacturer) || bool(device?.isHuawei);
  const hasPlayStore = r ? bool(r.hasPlayStore) : bool(device?.hasPlayStore);
  return {
    native: !!r,
    android,
    apiLevel,
    release: str(r?.release),
    manufacturer,
    model,
    isHuawei,
    huaweiChina: isHuaweiChinaModel(isHuawei ? 'HUAWEI' : manufacturer, model),
    // Sem a leitura nativa, a Play Store é o melhor sinal que há dos serviços Google.
    hasGms: r ? bool(r.hasGms) : hasPlayStore,
    hasPlayStore,
    hasHms: bool(r?.hasHms),
    hasAppGallery: r ? bool(r.hasAppGallery) : bool(device?.hasAppGallery),
    harmonyOs: bool(r?.harmonyOs),
    emui: r && typeof r.emui === 'string' && r.emui ? r.emui : null,
    // Sem leitura nativa assume-se que existe: o próprio ecrã avisa se falhar.
    bluetooth: r ? bool(r.bluetooth) : android,
    stepCounter: r ? bool(r.stepCounter) || bool(r.stepDetector) : android,
    healthConnect: r ? bool(r.healthConnect) : android && (apiLevel >= 34 || hasPlayStore),
  };
}

/** O que fazer com cada função neste telefone. */
export function featureSupport(c: Capabilities, f: Feature): FeatureSupport {
  const ok: FeatureSupport = { ok: true, mode: 'normal', reason: null };
  if (!c.android) return { ok: false, mode: 'none', reason: 'Só existe na app Android instalada.' };
  switch (f) {
    case 'nearby':
      if (c.hasGms) return ok;
      if (c.bluetooth) return { ok: true, mode: 'alternative', reason: 'Sem serviços Google, o Perto de mim usa o Bluetooth do telefone e só encontra telefones no mesmo modo.' };
      return { ok: false, mode: 'none', reason: 'Este telefone não tem Bluetooth nem serviços Google, por isso o Perto de mim não funciona.' };
    case 'watch':
      if (c.hasGms) return ok;
      return { ok: false, mode: 'none', reason: 'O NOTHING Watch precisa de um relógio Wear OS, que só emparelha com telefones com serviços Google.' };
    case 'healthConnect':
      if (c.healthConnect) return ok;
      return {
        ok: false, mode: 'none',
        reason: c.isHuawei
          ? 'Este telefone não tem o Health Connect. Use o sensor de passos do telefone e os registos manuais.'
          : 'O Health Connect não está instalado. Use o sensor de passos do telefone e os registos manuais.',
      };
    case 'steps':
      if (c.stepCounter) return ok;
      return { ok: false, mode: 'none', reason: 'Este telefone não tem sensor de passos. Pode registar a caminhada à mão.' };
    case 'location':
      if (c.hasGms) return ok;
      return { ok: true, mode: 'alternative', reason: 'Sem serviços Google, a posição vem do GPS e da rede do próprio telefone e pode demorar mais.' };
    case 'defaultLauncher':
      if (c.huaweiChina) return { ok: false, mode: 'none', reason: 'Nos Huawei e Honor da versão chinesa, o sistema não deixa escolher outro ecrã inicial.' };
      return ok;
    case 'pushNotifications':
      // O NOTHING só usa notificações locais; as remotas precisariam do Firebase (serviços Google).
      if (c.hasGms) return ok;
      return { ok: true, mode: 'alternative', reason: 'Os avisos do NOTHING são criados no próprio telefone e funcionam sem serviços Google.' };
    default:
      return ok;
  }
}

/** Funções que não funcionam como de costume, com a explicação de cada uma (para a ficha do aparelho). */
export function limitations(c: Capabilities): { feature: Feature; support: FeatureSupport }[] {
  const all: Feature[] = ['defaultLauncher', 'nearby', 'location', 'healthConnect', 'steps', 'watch'];
  return all.map((feature) => ({ feature, support: featureSupport(c, feature) })).filter((x) => x.support.reason !== null);
}

/** O NOTHING instala neste nível de Android? */
export function installable(apiLevel: number, min = MIN_API_LEVEL): boolean {
  return apiLevel >= min;
}

let cache: Capabilities | null = null;

/** Ficha do aparelho, lida uma vez por sessão (force relê). */
export function readCapabilities(force = false): Capabilities {
  if (cache && !force) return cache;
  const android = Platform.OS === 'android';
  let raw: DeviceCapabilitiesNative | null = null;
  let dev: DeviceInfo | null = null;
  if (android) {
    try { raw = PontoSystem?.deviceCapabilities?.() ?? null; } catch { raw = null; }
    try { dev = Ponto?.device() ?? null; } catch { dev = null; }
  }
  cache = parseCapabilities(raw, dev, android);
  return cache;
}

export const hasGms = () => readCapabilities().hasGms;
export const isHuawei = () => readCapabilities().isHuawei;
export const apiLevel = () => readCapabilities().apiLevel;

export function useCapabilities(): Capabilities {
  const [c, setC] = useState<Capabilities>(() => readCapabilities());
  // Os serviços Google podem ser instalados ou desligados com a app aberta: relê ao montar.
  useEffect(() => { setC(readCapabilities(true)); }, []);
  return c;
}
