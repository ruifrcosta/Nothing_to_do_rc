import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Bloqueio de anúncios por DNS (AdBlockModule.kt, AdBlockVpnService.kt): VPN local que só recebe os pedidos DNS.
 * Os nomes das listas de bloqueio recebem 0.0.0.0; os restantes seguem para o servidor DNS escolhido.
 * O serviço não existe na versão da Play Store nem nas apps autónomas (supported() devolve false);
 * isBlocked() funciona sempre, para as WebViews do NOTHING.
 */

export type AdBlockUpstream = 'sistema' | 'cloudflare' | 'quad9' | 'adguard' | 'familia';
export type AdBlockMode = 'zero' | 'nxdomain';
export type AdBlockPrivateDns = 'off' | 'opportunistic' | 'hostname' | 'unknown';
export type AdBlockStartResult = 'ok' | 'consent' | 'unsupported' | 'error';

export type AdBlockStatus = {
  /** Esta compilação tem o serviço VPN no manifesto. */
  supported: boolean;
  /** A pessoa já autorizou a VPN do NOTHING. */
  prepared: boolean;
  running: boolean;
  /** Ligado pela pessoa (fica ligado depois de reiniciar o serviço). */
  enabled: boolean;
  domains: number;
  allowed: number;
  upstream: AdBlockUpstream;
  mode: AdBlockMode;
  privateDns: AdBlockPrivateDns;
  error: string | null;
};

export type AdBlockStats = {
  today: number;
  total: number;
  queries: number;
  since: number;
  top: { domain: string; count: number }[];
};

export type AdBlockNetwork = { connected: boolean; unmetered: boolean; wifi: boolean };
export type AdBlockStateEvent = { running: boolean; error: string | null };

export type AdBlockNative = {
  supported(): boolean;
  isPrepared(): boolean;
  /** Mostra o diálogo do Android para autorizar a VPN. true se ficou autorizada. */
  prepare(): Promise<boolean>;
  start(): AdBlockStartResult;
  stop(): boolean;
  status(): AdBlockStatus;
  stats(limit: number): AdBlockStats;
  resetStats(): boolean;
  /** Guarda uma lista (um domínio por linha). Devolve o número de linhas. */
  writeList(id: string, text: string): Promise<number>;
  removeList(id: string): Promise<boolean>;
  /** Escolhe as listas activas e recarrega o filtro. Devolve o número de domínios. */
  setLists(ids: string[]): Promise<number>;
  setAllowlist(domains: string[]): Promise<number>;
  getAllowlist(): string[];
  setUpstream(key: AdBlockUpstream): AdBlockUpstream;
  setMode(mode: AdBlockMode): AdBlockMode;
  isBlocked(host: string): boolean;
  network(): AdBlockNetwork;
  openVpnSettings(): boolean;
  openNetworkSettings(): boolean;
  requestTile(): boolean;
  addListener(name: 'onState', listener: (e: AdBlockStateEvent) => void): { remove(): void };
};

export const PontoAdBlock: AdBlockNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<AdBlockNative>('PontoAdBlock') : null;
