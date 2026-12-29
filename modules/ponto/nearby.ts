import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Perto de mim (Conversas): mensagens entre telefones próximos, sem internet, pelo Nearby Connections
 * dos serviços Google Play (NearbyModule.kt, estratégia P2P_CLUSTER, Bluetooth e Wi-Fi) ou, sem esses
 * serviços (Huawei), pelo Bluetooth do próprio Android (NearbyFallback.kt), com os mesmos acontecimentos. O conteúdo
 * chega aqui já cifrado: o módulo só transporta bytes (em Base64). Também dá bytes aleatórios do
 * SecureRandom do Android, usados para gerar chaves e nonces.
 */

export type NearbyFoundEvent = { endpointId: string; name: string };
export type NearbyEndpointEvent = { endpointId: string };
export type NearbyRequestEvent = { endpointId: string; name: string; digits: string; incoming: boolean };
export type NearbyResultEvent = { endpointId: string; ok: boolean; status: number };
export type NearbyMessageEvent = { endpointId: string; data: string };

export type NearbyEvents = {
  onFound: (e: NearbyFoundEvent) => void;
  onLost: (e: NearbyEndpointEvent) => void;
  onConnectionRequest: (e: NearbyRequestEvent) => void;
  onConnectionResult: (e: NearbyResultEvent) => void;
  onDisconnected: (e: NearbyEndpointEvent) => void;
  onMessage: (e: NearbyMessageEvent) => void;
};

/** google: Nearby Connections. bluetooth: Bluetooth do Android, para telefones sem serviços Google. */
export type NearbyTransport = 'google' | 'bluetooth' | 'none';

export type NearbyNative = {
  /** Há forma de falar com telefones próximos: Nearby da Google ou, sem ele, Bluetooth do Android. */
  available(): boolean;
  /** Transporte em uso. Falta em versões instaladas antes do modo Bluetooth. */
  transport?(): NearbyTransport;
  /** auto: Nearby da Google quando existe. bluetooth: sempre Bluetooth (para falar com Huawei). Fecha tudo antes. */
  setTransport?(mode: 'auto' | 'bluetooth'): NearbyTransport;
  /** Versão do Android (SDK), para saber que autorizações pedir. */
  sdk(): number;
  /** n bytes aleatórios do SecureRandom, em Base64 (1 a 4096). */
  randomBytes(n: number): string;
  startAdvertising(name: string): Promise<boolean>;
  startDiscovery(): Promise<boolean>;
  /** Pára de anunciar e de procurar e fecha todas as ligações. */
  stopAll(): boolean;
  requestConnection(name: string, endpointId: string): Promise<boolean>;
  acceptConnection(endpointId: string): Promise<boolean>;
  rejectConnection(endpointId: string): Promise<boolean>;
  send(endpointId: string, base64: string): Promise<boolean>;
  disconnect(endpointId: string): boolean;
  addListener<K extends keyof NearbyEvents>(name: K, listener: NearbyEvents[K]): { remove(): void };
};

export const PontoNearby: NearbyNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<NearbyNative>('PontoNearby') : null;

/** Mensagem de erro para mostrar: as do módulo já vêm em português; as restantes ficam genéricas. */
export function nearbyErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  const last = raw.split('\n').map((l) => l.replace(/^.*Caused by:\s*/, '').trim()).filter(Boolean).pop() ?? '';
  if (/[ãõçáéíóúâêô]/i.test(last) || /^(O |A |Não |Sem |Esta |Este |Ligue |Active )/.test(last)) return last;
  return 'O Perto de mim não respondeu. Confirme que o Bluetooth está ligado e tente de novo.';
}

/** Transporte em uso, com segurança para versões antigas da app (sem a função, era sempre o da Google). */
export function nearbyTransport(n: NearbyNative | null = PontoNearby): NearbyTransport {
  if (!n) return 'none';
  try {
    if (typeof n.transport === 'function') return n.transport();
    return n.available() ? 'google' : 'none';
  } catch {
    return 'none';
  }
}
