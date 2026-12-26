import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ponto } from '../../modules/ponto';
import { load, save } from './storage';
import type { Theme } from './theme';

/* Fundo inteligente: a pessoa escolhe uma imagem, o NOTHING analisa-a no telefone, aplica-a como fundo
   do Android e adapta as cores e a posição dos widgets. Em modo Manual, as escolhas da pessoa mandam. */

export type Band = { lum: number; busy: number };
export type Analysis = { ok: boolean; dominant: string; secondary: string; vivid: string; luminance: number; warm?: boolean; bands?: Band[]; darkText?: boolean };
export type Surface = 'claro' | 'escuro' | 'vidro-claro' | 'vidro-escuro';
export type WallPrefs = {
  enabled: boolean;              // o ecrã inicial mostra o fundo do Android
  mode: 'auto' | 'manual';
  surface: Surface;              // usado em Manual
  opacity: number;               // 0.35 a 1, usado em Manual
  placement: 'auto' | 'topo' | 'baixo';
  tintAccent: boolean;           // usar a cor viva da imagem como destaque
  dim: number;                   // escurecimento aplicado à imagem
  blur: boolean;
  analysis: Analysis | null;
  source: 'imagem' | 'sistema' | null;
};

const DEFAULT: WallPrefs = { enabled: false, mode: 'auto', surface: 'vidro-escuro', opacity: 0.72, placement: 'auto', tintAccent: false, dim: 0, blur: false, analysis: null, source: null };
let prefs: WallPrefs | null = null;
const listeners = new Set<(p: WallPrefs) => void>();

async function get() {
  if (!prefs) prefs = { ...DEFAULT, ...(await load<Partial<WallPrefs>>('wallpaper', {})) };
  return prefs;
}
export async function setWall(patch: Partial<WallPrefs>) {
  prefs = { ...(await get()), ...patch };
  listeners.forEach((f) => f(prefs!));
  await save('wallpaper', prefs);
}
export function useWall() {
  const [p, setP] = useState<WallPrefs>(prefs ?? DEFAULT);
  useEffect(() => { listeners.add(setP); get().then(setP); return () => { listeners.delete(setP); }; }, []);
  return p;
}

export type PickResult = 'ok' | 'cancelled' | 'failed' | 'unsupported';

/** Escolher da galeria, analisar e aplicar ao início (e ao bloqueio, se pedido). */
export async function pickWallpaper(target: 'home' | 'both'): Promise<PickResult> {
  if (Platform.OS !== 'android' || !Ponto) return 'unsupported';
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: true });
  if (r.canceled || !r.assets?.[0]) return 'cancelled';
  const uri = r.assets[0].uri;
  const p = await get();
  const analysis = (await Ponto.analyzeImage(uri)) as Analysis;
  const ok = await Ponto.applyWallpaperImage(uri, target, p.dim, p.blur);
  if (!ok) return 'failed';
  await save('wallpaper:uri', uri);
  await setWall({ enabled: true, analysis: analysis.ok ? analysis : null, source: 'imagem' });
  return 'ok';
}

/** Volta a aplicar a última imagem com outro escurecimento ou desfocagem. */
export async function reapply(patch: { dim?: number; blur?: boolean }) {
  await setWall(patch);
  const uri = await load<string | null>('wallpaper:uri', null);
  if (!uri || !Ponto) return false;
  const p = await get();
  return Ponto.applyWallpaperImage(uri, 'home', p.dim, p.blur);
}

/** Usar o fundo que o Android já tem, com as cores que o sistema extrai dele. */
export async function applySystemWallpaper() {
  const c = Ponto?.systemWallpaperColors() as Analysis | null | undefined;
  await setWall({ enabled: true, source: 'sistema', analysis: c ? { ...c, ok: true } : null });
  return !!c;
}

const hexToRgb = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h: string, a: number) => { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; };
const mix = (a: string, b: string, t: number) => {
  const x = hexToRgb(a), y = hexToRgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const lumOf = (h: string) => { const [r, g, b] = hexToRgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };

/** Onde pôr os widgets: na metade com menos detalhe, para não tapar o motivo da imagem. */
export function placementFor(p: WallPrefs): 'topo' | 'baixo' {
  if (p.placement !== 'auto') return p.placement;
  const b = p.analysis?.bands;
  if (!b || b.length < 5) return 'topo';
  const top = b[0].busy + b[1].busy, bottom = b[3].busy + b[4].busy;
  return top > bottom + 0.25 ? 'baixo' : 'topo';
}

/** Cores dos widgets sobre a imagem. Automático lê a luminosidade da zona onde os widgets ficam. */
export function wallTheme(base: Theme, p: WallPrefs): Partial<Theme> | null {
  if (!p.enabled) return null;
  const a = p.analysis;
  let surface: Surface = p.surface;
  let opacity = p.opacity;
  if (p.mode === 'auto') {
    const where = placementFor(p);
    const bands = a?.bands;
    const zone = bands ? (where === 'topo' ? (bands[0].lum + bands[1].lum + bands[2].lum) / 3 : (bands[2].lum + bands[3].lum + bands[4].lum) / 3) : (a?.luminance ?? 0.3);
    const busy = bands ? Math.max(...bands.map((x) => x.busy)) : 0.5;
    surface = zone > 0.58 ? 'vidro-claro' : 'vidro-escuro';
    // Imagens com muito detalhe pedem cartões mais opacos, para o texto continuar legível.
    opacity = Math.min(0.92, 0.58 + busy * 0.4);
  }
  const lightCard = surface === 'claro' || surface === 'vidro-claro';
  const tint = a?.dominant ?? (lightCard ? '#FFFFFF' : '#111111');
  const cardBase = lightCard ? mix('#FFFFFF', tint, 0.08) : mix('#141414', tint, 0.18);
  const op = surface === 'claro' || surface === 'escuro' ? 1 : opacity;
  const ink = lightCard ? '#111111' : '#F4F4F1';
  const vivid = a?.vivid;
  const accent = p.tintAccent && vivid && Math.abs(lumOf(vivid) - lumOf(cardBase)) > 0.25 ? vivid : base.accent;
  return {
    card: rgba(cardBase, op),
    ink,
    soft: lightCard ? '#2E2E2E' : '#D8D8D4',
    muted: lightCard ? 'rgba(17,17,17,0.62)' : 'rgba(244,244,241,0.7)',
    line: lightCard ? 'rgba(17,17,17,0.14)' : 'rgba(244,244,241,0.18)',
    invert: lightCard ? '#111111' : '#F4F4F1',
    onInvert: lightCard ? '#F4F4F1' : '#111111',
    bg: 'transparent',
    accent,
    mode: lightCard ? 'light' : 'dark',
  };
}
