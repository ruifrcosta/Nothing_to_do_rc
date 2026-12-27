import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * NOTHING Watch: ligação ao relógio Wear OS (WatchModule.kt). Só existe na app Android instalada com os
 * serviços Google Play; noutros casos Watch é null e nada acontece.
 */

export type WatchCommandName = 'water' | 'fast_start' | 'fast_end' | 'refresh';
/** Pedido vindo do relógio. Os de música são tratados no Android e não chegam aqui. */
export type WatchCommand = { id: string; cmd: WatchCommandName; at: number; ml?: number };
export type WatchNode = { id: string; name: string; nearby: boolean };

type WatchNative = {
  isSupported(): boolean;
  /** JSON com a lista de pedidos por tratar; esvazia a lista. */
  takePending(): string;
  sendState(json: string): Promise<boolean>;
  nodes(): Promise<WatchNode[]>;
  addListener(event: 'onCommand', cb: (e: { cmd: string; at: number }) => void): { remove(): void };
};

const native: WatchNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<WatchNative>('PontoWatch') : null;

const NAMES: WatchCommandName[] = ['water', 'fast_start', 'fast_end', 'refresh'];

/** Lê a lista de pedidos guardada pelo Android, ignorando entradas inválidas. */
export function parsePending(json: string | null | undefined): WatchCommand[] {
  let raw: unknown;
  try { raw = JSON.parse(json || '[]'); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: WatchCommand[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (!NAMES.includes(o.cmd as WatchCommandName)) continue;
    const at = Number(o.at);
    const ml = Number(o.ml);
    out.push({
      id: typeof o.id === 'string' ? o.id : '',
      cmd: o.cmd as WatchCommandName,
      at: Number.isFinite(at) && at > 0 ? at : Date.now(),
      ...(o.cmd === 'water' ? { ml: Number.isFinite(ml) ? Math.min(1000, Math.max(50, Math.round(ml))) : 250 } : {}),
    });
  }
  return out;
}

export const Watch = native
  ? {
      isSupported: () => { try { return native.isSupported(); } catch { return false; } },
      takePending: (): WatchCommand[] => { try { return parsePending(native.takePending()); } catch { return []; } },
      sendState: async (json: string) => { try { return await native.sendState(json); } catch { return false; } },
      nodes: async (): Promise<WatchNode[]> => { try { return (await native.nodes()) ?? []; } catch { return []; } },
      onCommand: (cb: (cmd: string) => void) => {
        try { return native.addListener('onCommand', (e) => cb(e?.cmd ?? '')); } catch { return { remove() {} }; }
      },
    }
  : null;
