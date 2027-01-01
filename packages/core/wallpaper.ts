import { useEffect, useState } from 'react';
import { Dimensions, Platform } from 'react-native';
import { Asset } from 'expo-asset';
import * as ImagePicker from 'expo-image-picker';
import { Ponto } from '@nothing/native';
import { PontoFundos, type FundoNativo } from '@nothing/native/fundos';
import { load, save } from './storage';
import type { Theme } from './theme';
import type { Receita } from './fundos/modelo';
import type { Cena } from './fundos/animado';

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
  dim: number;                   // escurecimento aplicado à imagem do início
  blur: boolean;
  /** Ajustes próprios do bloqueio (escurecimento e desfocagem). */
  lockDim: number;
  lockBlur: boolean;
  /** O bloqueio usa outra imagem, guardada em 'wallpaper:lockUri'. */
  lockOwn: boolean;
  /** Recorte: ao centro com a proporção do ecrã, ou escolhido à mão no editor do Android. */
  crop: 'centro' | 'manual';
  analysis: Analysis | null;
  /** imagem: fotografia ou fundo de tema; sistema: o fundo que o Android já tinha; gerado: fundo do FDAIE;
   *  animado: fundo animado do FDAIE (packages/core/fundos/animado.ts). */
  source: 'imagem' | 'sistema' | 'gerado' | 'animado' | null;
  /** Receita do fundo gerado (packages/core/fundos). */
  receita?: Receita | null;
  /** Cena do fundo animado. */
  cena?: Cena | null;
  /** O fundo é desenhado pelo próprio ecrã inicial (o Android recusou, a pessoa escolheu ou é a web). */
  local?: boolean;
  /** Imagem que o ecrã inicial desenha em modo local (file:// no Android). */
  localUri?: string | null;
  /** A cor de destaque do tema segue a cor viva do fundo. */
  temaSegueFundo?: boolean;
};

const DEFAULT: WallPrefs = {
  enabled: false, mode: 'auto', surface: 'vidro-escuro', opacity: 0.72, placement: 'auto', tintAccent: false, dim: 0, blur: false,
  lockDim: 0, lockBlur: false, lockOwn: false, crop: 'centro', analysis: null, source: null,
  receita: null, cena: null, local: false, localUri: null, temaSegueFundo: false,
};
let prefs: WallPrefs | null = null;
const listeners = new Set<(p: WallPrefs) => void>();

async function get() {
  if (!prefs) prefs = { ...DEFAULT, ...(await load<Partial<WallPrefs>>('wallpaper', {})) };
  return prefs;
}
/** Preferências actuais do fundo. */
export async function getWall() { return get(); }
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
export type WallTarget = 'home' | 'lock' | 'both';

/** Abre a galeria; com recorte manual, o editor do Android mostra a proporção do ecrã. */
async function chooseImage(crop: WallPrefs['crop']): Promise<string | null> {
  const { width, height } = Dimensions.get('screen');
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], quality: 1,
    allowsEditing: crop === 'manual',
    aspect: crop === 'manual' ? [Math.round(width), Math.round(height)] : undefined,
  });
  if (r.canceled || !r.assets?.[0]) return null;
  return r.assets[0].uri;
}

/** Escolher uma imagem da galeria sem a aplicar (o Personalizar guarda-a no rascunho e só a aplica em Aplicar). */
export async function escolherImagem(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  const p = await get();
  return chooseImage(p.crop);
}

/** Último resultado detalhado do Android (para a mensagem de sucesso ou de falha). */
let lastResult: FundoNativo | null = null;
export const lastWallResult = () => lastResult;

async function applyOne(uri: string, target: WallTarget, dim: number, blur: boolean): Promise<boolean> {
  // Caminho novo: tamanho real do ecrã, início e bloqueio em separado e motivo da falha.
  if (PontoFundos && typeof PontoFundos.applyImage === 'function') {
    try { lastResult = await PontoFundos.applyImage(uri, target, dim, blur); return !!lastResult?.ok; } catch { lastResult = null; return false; }
  }
  if (!Ponto) return false;
  lastResult = null;
  return Ponto.applyWallpaperImage(uri, target, dim, blur);
}

/** Aplica uma imagem ao alvo pedido, com os ajustes do início e do bloqueio de cada um. */
export async function applyImage(uri: string, target: WallTarget): Promise<boolean> {
  if (!Ponto && !PontoFundos) return false;
  const p = await get();
  let ok = true;
  // Mesmos ajustes nos dois: uma só passagem.
  if (target === 'both' && p.dim === p.lockDim && p.blur === p.lockBlur) return applyOne(uri, 'both', p.dim, p.blur);
  if (target === 'home' || target === 'both') ok = (await applyOne(uri, 'home', p.dim, p.blur)) && ok;
  if (target === 'lock' || target === 'both') ok = (await applyOne(uri, 'lock', p.lockDim, p.lockBlur)) && ok;
  return ok;
}

/** Escolher da galeria, analisar e aplicar ao início, ao bloqueio ou aos dois. */
export async function pickWallpaper(target: WallTarget): Promise<PickResult> {
  if (Platform.OS !== 'android' || !Ponto) return 'unsupported';
  const p = await get();
  const uri = await chooseImage(p.crop);
  if (!uri) return 'cancelled';
  return applyPicked(uri, target);
}

/** Aplica uma imagem já escolhida (galeria ou fundo de tema) e guarda-a para os ajustes e os ambientes. */
export async function applyPicked(uri: string, target: WallTarget): Promise<PickResult> {
  if (!Ponto) return 'unsupported';
  const ok = await applyImage(uri, target);
  if (!ok) return 'failed';
  if (target === 'lock') {
    await save('wallpaper:lockUri', uri);
    await setWall({ lockOwn: true });
    return 'ok';
  }
  let analysis: Analysis | null = null;
  try { const a = (await Ponto.analyzeImage(uri)) as Analysis; analysis = a?.ok ? a : null; } catch {}
  await save('wallpaper:uri', uri);
  if (target === 'both') { await save('wallpaper:lockUri', null); await setWall({ lockOwn: false }); }
  await setWall({ enabled: true, analysis, source: 'imagem', receita: null, local: false, localUri: lastResult?.uri ?? null });
  return 'ok';
}

/** Fundo de um tema pronto (imagem incluída na app). */
export async function applyAssetImage(module: number, target: WallTarget): Promise<PickResult> {
  if (Platform.OS !== 'android' || !Ponto) return 'unsupported';
  try {
    const a = Asset.fromModule(module);
    await a.downloadAsync();
    return applyPicked(a.localUri ?? a.uri, target);
  } catch { return 'failed'; }
}

/** Volta a aplicar a imagem do início com outro escurecimento ou desfocagem. */
export async function reapply(patch: { dim?: number; blur?: boolean }) {
  await setWall(patch);
  const uri = await load<string | null>('wallpaper:uri', null);
  if (!uri || (!Ponto && !PontoFundos)) return false;
  const p = await get();
  return applyOne(uri, 'home', p.dim, p.blur);
}

/** Volta a aplicar a imagem do bloqueio (a própria ou a do início) com os ajustes do bloqueio. */
export async function reapplyLock(patch: { lockDim?: number; lockBlur?: boolean }) {
  await setWall(patch);
  const p = await get();
  const uri = (p.lockOwn ? await load<string | null>('wallpaper:lockUri', null) : null) ?? (await load<string | null>('wallpaper:uri', null));
  if (!uri || (!Ponto && !PontoFundos)) return false;
  return applyOne(uri, 'lock', p.lockDim, p.lockBlur);
}

/** Usar o fundo que o Android já tem, com as cores que o sistema extrai dele. */
export async function applySystemWallpaper() {
  const c = Ponto?.systemWallpaperColors() as Analysis | null | undefined;
  await setWall({ enabled: true, source: 'sistema', analysis: c ? { ...c, ok: true } : null, receita: null, local: false });
  return !!c;
}

/* ---- cores e contraste (WCAG 2.x) */

/** Lê '#RGB', '#RRGGBB' ou 'rgba(r,g,b,a)'. Devolve [r, g, b, a] com r, g, b de 0 a 255. */
export function parseColor(c: string): [number, number, number, number] {
  const m = c.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const [r, g, b, al] = m[1].split(',').map((x) => parseFloat(x));
    return [r || 0, g || 0, b || 0, Number.isFinite(al) ? al : 1];
  }
  let h = c.replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
}
const hexToRgb = (h: string) => parseColor(h).slice(0, 3);
export const rgba = (h: string, a: number) => { const [r, g, b] = parseColor(h); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; };
const toHex = (rgb: number[]) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a: string, b: string, t: number) => {
  const x = hexToRgb(a), y = hexToRgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
const lumOf = (h: string) => { const [r, g, b] = hexToRgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };

/** Luminância relativa WCAG de uma cor opaca. */
export function relLum(c: string) {
  const [r, g, b] = parseColor(c).map((v, i) => (i < 3 ? v / 255 : v));
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** Razão de contraste WCAG entre duas cores opacas (1 a 21). */
export function contrast(a: string, b: string) {
  const x = relLum(a), y = relLum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Cor que se vê: uma cor com transparência por cima de outra opaca. */
export function over(top: string, under: string) {
  const [r, g, b, a] = parseColor(top);
  const [r2, g2, b2] = parseColor(under);
  return toHex([r * a + r2 * (1 - a), g * a + g2 * (1 - a), b * a + b2 * (1 - a)]);
}
/** Contraste pedido para texto pequeno (WCAG AA). */
export const MIN_CONTRAST = 4.5;
export const INK_LIGHT = '#F4F4F1';
export const INK_DARK = '#111111';

/** Cor estimada da imagem na zona dos widgets: a cor dominante, com a luz medida nessa zona. */
export function underColor(p: WallPrefs, fallback: string) {
  const a = p.analysis;
  if (!p.enabled || !a) return fallback;
  const bands = a.bands;
  const zone = bands && bands.length >= 5
    ? (placementFor(p) === 'topo' ? (bands[0].lum + bands[1].lum + bands[2].lum) / 3 : (bands[2].lum + bands[3].lum + bands[4].lum) / 3)
    : a.luminance;
  const base = a.dominant || fallback;
  const l = lumOf(base);
  // Aproxima a luz da cor dominante à luz medida na zona.
  return zone > l ? mix(base, '#FFFFFF', Math.min(1, (zone - l) / Math.max(0.01, 1 - l))) : mix(base, '#000000', Math.min(1, (l - zone) / Math.max(0.01, l)));
}

export type Surfacing = { card: string; ink: string; muted: string; soft: string; line: string; ratio: number; alpha: number };

/**
 * Escolhe a cor do texto e a opacidade do fundo de um widget para cumprir o contraste de 4,5:1.
 * cardBase: cor do cartão sem transparência. alpha: opacidade pedida (1 opaco). ink: automática ou fixa.
 * Em automático, se nem texto claro nem escuro chegam a 4,5:1, a opacidade sobe até chegar.
 */
export function surfaceFor(cardBase: string, alpha: number, under: string, ink: 'auto' | 'claro' | 'escuro', adjust = true): Surfacing {
  const base = toHex(hexToRgb(cardBase));
  let a = Math.max(0, Math.min(1, alpha));
  const pick = (bg: string) => {
    if (ink === 'claro') return INK_LIGHT;
    if (ink === 'escuro') return INK_DARK;
    return contrast(INK_LIGHT, bg) >= contrast(INK_DARK, bg) ? INK_LIGHT : INK_DARK;
  };
  let seen = over(rgba(base, a), under);
  let txt = pick(seen);
  let ratio = contrast(txt, seen);
  if (adjust) {
    for (let i = 0; i < 20 && ratio < MIN_CONTRAST && a < 1; i++) {
      a = Math.min(1, a + 0.05);
      seen = over(rgba(base, a), under);
      txt = pick(seen);
      ratio = contrast(txt, seen);
    }
    // O próprio cartão não chega (texto fixo contra cartão parecido): passa a cartão da cor oposta.
    if (ratio < MIN_CONTRAST && ink !== 'auto') {
      const flip = txt === INK_LIGHT ? '#141414' : '#FFFFFF';
      seen = over(rgba(flip, a), under);
      ratio = contrast(txt, seen);
      return finish(flip, a, txt, ratio);
    }
  }
  return finish(base, a, txt, ratio);
}
function finish(base: string, a: number, txt: string, ratio: number): Surfacing {
  const light = txt === INK_DARK;
  return {
    card: rgba(base, a), ink: txt, ratio, alpha: a,
    soft: light ? '#2E2E2E' : '#D8D8D4',
    muted: light ? 'rgba(17,17,17,0.68)' : 'rgba(244,244,241,0.74)',
    line: light ? 'rgba(17,17,17,0.16)' : 'rgba(244,244,241,0.2)',
  };
}

/** Onde pôr os widgets: na metade com menos detalhe, para não tapar o motivo da imagem. */
export function placementFor(p: WallPrefs): 'topo' | 'baixo' {
  if (p.placement !== 'auto') return p.placement;
  const b = p.analysis?.bands;
  if (!b || b.length < 5) return 'topo';
  const top = b[0].busy + b[1].busy, bottom = b[3].busy + b[4].busy;
  return top > bottom + 0.25 ? 'baixo' : 'topo';
}

/**
 * Cores dos widgets sobre a imagem. Automático lê a luminosidade da zona onde os widgets ficam
 * e sobe a opacidade do vidro até o texto ter contraste de 4,5:1.
 */
export function wallTheme(base: Theme, p: WallPrefs): Partial<Theme> | null {
  if (!p.enabled) return null;
  const a = p.analysis;
  let surface: Surface = p.surface;
  let opacity = p.opacity;
  const under = underColor(p, a?.dominant ?? '#333333');
  if (p.mode === 'auto') {
    const bands = a?.bands;
    const busy = bands ? Math.max(...bands.map((x) => x.busy)) : 0.5;
    surface = relLum(under) > 0.3 ? 'vidro-claro' : 'vidro-escuro';
    // Imagens com muito detalhe pedem cartões mais opacos, para o texto continuar legível.
    opacity = Math.min(0.92, 0.58 + busy * 0.4);
  }
  const lightCard = surface === 'claro' || surface === 'vidro-claro';
  const tint = a?.dominant ?? (lightCard ? '#FFFFFF' : '#111111');
  const cardBase = lightCard ? mix('#FFFFFF', tint, 0.08) : mix('#141414', tint, 0.18);
  const op = surface === 'claro' || surface === 'escuro' ? 1 : opacity;
  const sf = surfaceFor(cardBase, op, under, lightCard ? 'escuro' : 'claro', p.mode === 'auto');
  const lightInk = sf.ink === INK_DARK;
  const vivid = a?.vivid;
  const accent = p.tintAccent && vivid && Math.abs(lumOf(vivid) - lumOf(cardBase)) > 0.25 ? vivid : base.accent;
  return {
    card: sf.card,
    ink: sf.ink,
    soft: sf.soft,
    muted: sf.muted,
    line: sf.line,
    invert: lightInk ? INK_DARK : INK_LIGHT,
    onInvert: lightInk ? INK_LIGHT : INK_DARK,
    bg: 'transparent',
    // Folhas, diálogos e pastas abertas por cima da imagem: cor opaca com a tinta certa para o texto.
    solid: lightInk ? mix('#FFFFFF', tint, 0.06) : mix('#141414', tint, 0.16),
    accent,
    mode: lightInk ? 'light' : 'dark',
    // Texto directamente sobre a imagem (data, relógio, nomes dos ícones): sombra oposta à tinta.
    sobreImagem: true,
    sombra: lightInk ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.7)',
  };
}
