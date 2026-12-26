import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import { Ponto, type DeviceSpecsNative } from '../../modules/ponto';

/*
 * Ficha do telefone para o gestor de modelos do FDAIE.
 * Lê do nativo (DeviceSpecs.kt). Numa versão antiga da app, sem essa função, devolve o que
 * se consegue saber em JavaScript (espaço livre) e marca o resto como desconhecido: nada fecha a app.
 */

export type DeviceSpecs = {
  /** false quando a ficha veio só do JavaScript (versão antiga da app ou fora do Android). */
  native: boolean;
  totalRam: number | null; availRam: number | null; lowMemory: boolean; lowRamDevice: boolean;
  cores: number; bigCores: number; topFreqKhz: number;
  abis: string[]; arm64: boolean; dotprod: boolean; i8mm: boolean;
  soc: string | null;
  freeStorage: number | null;
  thermalStatus: number; battery: number; charging: boolean; powerSave: boolean;
};

export const THERMAL_SEVERE = 3;

/** Nome em português do estado térmico do Android. */
export function thermalLabel(t: number): string {
  if (t < 0) return 'Sem leitura';
  return ['Normal', 'Ligeiramente quente', 'Quente', 'Muito quente', 'Crítica', 'Emergência', 'A desligar'][Math.min(6, t)] ?? 'Sem leitura';
}

const GB = 1e9;
const nf = (digits: number) => {
  try { return new Intl.NumberFormat('pt-PT', { minimumFractionDigits: digits, maximumFractionDigits: digits }); } catch { return null; }
};

/** Tamanho com vírgula decimal: 812 MB, 1,1 GB. */
export function formatBytes(b: number | null | undefined): string {
  if (b == null || !isFinite(b) || b < 0) return 'sem leitura';
  if (b >= GB) {
    const v = b / GB;
    const f = nf(1);
    return `${f ? f.format(v) : v.toFixed(1).replace('.', ',')} GB`;
  }
  return `${Math.max(1, Math.round(b / 1e6))} MB`;
}

function socName(n: DeviceSpecsNative): string | null {
  const parts = [n.socManufacturer, n.socModel].filter((x): x is string => !!x && x.trim().length > 0);
  if (parts.length) return parts.join(' ');
  return n.hardware && n.hardware.trim() ? n.hardware.trim() : null;
}

let cache: { at: number; specs: DeviceSpecs } | null = null;

/** Lê a ficha do telefone (guardada 20 segundos; force relê). */
export async function readDeviceSpecs(force = false): Promise<DeviceSpecs> {
  if (!force && cache && Date.now() - cache.at < 20000) return cache.specs;
  let free: number | null = null;
  let specs: DeviceSpecs | null = null;
  try {
    const n = Platform.OS === 'android' && typeof Ponto?.deviceSpecs === 'function' ? Ponto.deviceSpecs() : null;
    if (n && typeof n === 'object') {
      const abis = Array.isArray(n.abis) ? n.abis.map(String) : [];
      specs = {
        native: true,
        totalRam: typeof n.totalRam === 'number' && n.totalRam > 0 ? n.totalRam : null,
        availRam: typeof n.availRam === 'number' ? n.availRam : null,
        lowMemory: !!n.lowMemory, lowRamDevice: !!n.lowRamDevice,
        cores: Number(n.cores) || 0, bigCores: Number(n.bigCores) || 0, topFreqKhz: Number(n.topFreqKhz) || 0,
        abis, arm64: abis.includes('arm64-v8a') || abis.includes('x86_64'), dotprod: !!n.dotprod, i8mm: !!n.i8mm,
        soc: socName(n),
        freeStorage: typeof n.freeStorage === 'number' ? n.freeStorage : null,
        thermalStatus: typeof n.thermalStatus === 'number' ? n.thermalStatus : -1,
        battery: typeof n.battery === 'number' ? n.battery : -1, charging: !!n.charging, powerSave: !!n.powerSave,
      };
    }
  } catch {}
  if (!specs || specs.freeStorage == null) {
    try { free = await FS.getFreeDiskStorageAsync(); } catch {}
  }
  if (!specs) {
    specs = {
      native: false, totalRam: null, availRam: null, lowMemory: false, lowRamDevice: false,
      cores: 0, bigCores: 0, topFreqKhz: 0, abis: [], arm64: Platform.OS === 'android', dotprod: false, i8mm: false, soc: null,
      freeStorage: free, thermalStatus: -1, battery: -1, charging: false, powerSave: false,
    };
  } else if (specs.freeStorage == null) specs.freeStorage = free;
  cache = { at: Date.now(), specs };
  return specs;
}

/** Estado térmico agora (-1 sem leitura). */
export function thermalNow(): number {
  try { return typeof Ponto?.thermalStatus === 'function' ? Number(Ponto.thermalStatus()) : -1; } catch { return -1; }
}

/** Memória disponível agora (null sem leitura). */
export function memoryNow(): { availRam: number | null; lowMemory: boolean } {
  try {
    if (typeof Ponto?.memoryNow === 'function') {
      const m = Ponto.memoryNow();
      return { availRam: typeof m?.availRam === 'number' ? m.availRam : null, lowMemory: !!m?.lowMemory };
    }
  } catch {}
  return { availRam: null, lowMemory: false };
}

export function useDeviceSpecs() {
  const [specs, setSpecs] = useState<DeviceSpecs | null>(cache?.specs ?? null);
  const refresh = useCallback(async () => { const s = await readDeviceSpecs(true); setSpecs(s); return s; }, []);
  useEffect(() => { let alive = true; readDeviceSpecs().then((s) => { if (alive) setSpecs(s); }); return () => { alive = false; }; }, []);
  return { specs, refresh };
}
