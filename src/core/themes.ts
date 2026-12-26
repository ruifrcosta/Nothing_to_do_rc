import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import { Ponto } from '../../modules/ponto';
import { themeControl, type AccentName } from './theme';
import { setPrefs, type HomeStyle, type IconSize } from './launcher';
import { setPages, type Placed } from '../home/widgets';
import { setWall, type Analysis, type Surface } from './wallpaper';
import { load, save } from './storage';

/*
 * Temas prontos do NOTHING. Cada tema muda, num toque e sem apps de terceiros:
 * modo claro ou escuro, cor de destaque, fundo do início e do bloqueio, estilo do ecrã inicial,
 * disposição dos widgets em várias páginas, superfície dos widgets e tamanho dos ícones.
 * Os fundos são padrões de pontos originais, gerados por scripts/temas-fundos.py.
 */

export type ReadyTheme = {
  id: string; name: string; note: string;
  mode: 'light' | 'dark'; accent: AccentName;
  wallpaper: number; style: HomeStyle; icon: IconSize; labels: boolean;
  surface: Surface; opacity: number; placement: 'auto' | 'topo' | 'baixo';
  pages: Placed[][];
};

let n = 0;
const w = (type: Placed['type'], size: Placed['size']): Placed => ({ id: `t${++n}`, type, size });

export const READY_THEMES: ReadyTheme[] = [
  {
    id: 'ponto-noite', name: 'Ponto Noite', note: 'Escuro, grelha de pontos e destaque vermelho.', mode: 'dark', accent: 'vermelho',
    wallpaper: require('../../assets/temas/ponto-noite.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'escuro', opacity: 0.9, placement: 'auto',
    pages: [[w('clock', 'l'), w('weather', 'm'), w('date', 's'), w('torch', 's'), w('music', 'm'), w('battery', 's'), w('holiday', 's')], [w('event', 'l'), w('fdaie', 'm'), w('quote', 'm')]],
  },
  {
    id: 'ponto-papel', name: 'Ponto Papel', note: 'Claro como papel, com uma linha de pontos.', mode: 'light', accent: 'vermelho',
    wallpaper: require('../../assets/temas/ponto-papel.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'claro', opacity: 0.92, placement: 'topo',
    pages: [[w('digital', 'l'), w('date', 's'), w('weather', 's'), w('event', 'm'), w('search', 'm')], [w('music', 'l'), w('quote', 'm')]],
  },
  {
    id: 'horizonte', name: 'Horizonte', note: 'Sol em pontos ao fim do dia, destaque laranja.', mode: 'dark', accent: 'laranja',
    wallpaper: require('../../assets/temas/horizonte.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.7, placement: 'topo',
    pages: [[w('digital', 'm'), w('weather', 'm'), w('battery', 's'), w('torch', 's'), w('date', 's'), w('holiday', 's')]],
  },
  {
    id: 'floresta', name: 'Floresta', note: 'Campo de pontos verdes, calmo para o dia todo.', mode: 'dark', accent: 'verde',
    wallpaper: require('../../assets/temas/floresta.png'), style: 'inteligente', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.75, placement: 'auto',
    pages: [[w('clock', 'l'), w('weather', 'm'), w('quote', 'm'), w('event', 'm')]],
  },
  {
    id: 'oceano', name: 'Oceano', note: 'Ondas azuis em pontos, para música e rádio.', mode: 'dark', accent: 'azul',
    wallpaper: require('../../assets/temas/oceano.png'), style: 'widgets', icon: 'grande', labels: false, surface: 'vidro-escuro', opacity: 0.68, placement: 'topo',
    pages: [[w('music', 'l'), w('digital', 'm'), w('battery', 's'), w('torch', 's')], [w('weather', 'm'), w('event', 'm'), w('fdaie', 'm')]],
  },
  {
    id: 'ametista', name: 'Ametista', note: 'Anéis de pontos violeta à volta do relógio.', mode: 'dark', accent: 'violeta',
    wallpaper: require('../../assets/temas/ametista.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'escuro', opacity: 0.82, placement: 'baixo',
    pages: [[w('clock', 'l'), w('date', 's'), w('battery', 's'), w('fdaie', 'm'), w('quote', 'm')]],
  },
  {
    id: 'areia', name: 'Areia', note: 'Dunas claras e sol amarelo, tons quentes.', mode: 'light', accent: 'areia',
    wallpaper: require('../../assets/temas/areia.png'), style: 'paginas', icon: 'medio', labels: true, surface: 'vidro-claro', opacity: 0.8, placement: 'topo',
    pages: [[w('digital', 'm'), w('weather', 'm'), w('date', 's'), w('holiday', 's'), w('event', 'm')]],
  },
  {
    id: 'cidade', name: 'Cidade', note: 'Prédios em pontos com janelas acesas, destaque ciano.', mode: 'dark', accent: 'ciano',
    wallpaper: require('../../assets/temas/cidade.png'), style: 'grelha', icon: 'pequeno', labels: true, surface: 'escuro', opacity: 0.85, placement: 'topo',
    pages: [[w('digital', 'l'), w('weather', 's'), w('battery', 's'), w('event', 'm')]],
  },
  {
    id: 'rosa', name: 'Rosa Matinal', note: 'Claro, diagonais de pontos rosa.', mode: 'light', accent: 'rosa',
    wallpaper: require('../../assets/temas/rosa.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'claro', opacity: 0.9, placement: 'auto',
    pages: [[w('clock', 'l'), w('date', 's'), w('weather', 's'), w('quote', 'm'), w('music', 'm')]],
  },
  {
    id: 'grafite', name: 'Grafite', note: 'Quase vazio: só o essencial, em lista.', mode: 'dark', accent: 'grafite',
    wallpaper: require('../../assets/temas/grafite.png'), style: 'minimal', icon: 'pequeno', labels: true, surface: 'escuro', opacity: 1, placement: 'topo',
    pages: [[w('digital', 'm'), w('search', 'm')]],
  },
];

export async function currentReadyTheme() { return load<string | null>('theme:ready', null); }

/** Guarda o estado actual para poder voltar atrás depois de experimentar um tema. */
async function snapshot() {
  const keys = ['theme', 'accent', 'launcher:prefs', 'home:pages', 'wallpaper', 'wallpaper:uri', 'theme:ready'];
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = await load<unknown>(k, null);
  await save('theme:previous', out);
}

/** Aplica um tema pronto. Devolve o que não foi possível mudar (por exemplo, o fundo fora do Android). */
export async function applyReadyTheme(t: ReadyTheme, opts: { lock: boolean }): Promise<{ ok: boolean; skipped: string[] }> {
  const skipped: string[] = [];
  await snapshot();
  themeControl.setPref?.(t.mode);
  themeControl.setAccent?.(t.accent);
  await setPrefs({ style: t.style, iconSize: t.icon, labels: t.labels });
  setPages(t.pages.map((p) => p.map((x) => ({ ...x, id: `${t.id}-${x.id}` }))));
  let analysis: Analysis | null = null;
  if (Platform.OS === 'android' && Ponto) {
    try {
      const a = Asset.fromModule(t.wallpaper);
      await a.downloadAsync();
      const uri = a.localUri ?? a.uri;
      const r = (await Ponto.analyzeImage(uri)) as Analysis;
      analysis = r?.ok ? r : null;
      const ok = await Ponto.applyWallpaperImage(uri, opts.lock ? 'both' : 'home', 0, false);
      if (ok) await save('wallpaper:uri', uri); else skipped.push('fundo');
      Ponto.setWidgetTheme(t.mode === 'dark');
    } catch { skipped.push('fundo'); }
  } else skipped.push('fundo');
  await setWall({ enabled: !skipped.includes('fundo'), mode: 'manual', surface: t.surface, opacity: t.opacity, placement: t.placement, analysis, source: skipped.includes('fundo') ? null : 'imagem', dim: 0, blur: false });
  await save('theme:ready', t.id);
  return { ok: skipped.length === 0, skipped };
}

/** Volta ao estado anterior ao último tema aplicado (cores, ecrã inicial e widgets; o fundo fica). */
export async function undoReadyTheme(): Promise<boolean> {
  const prev = await load<Record<string, any> | null>('theme:previous', null);
  if (!prev) return false;
  if (prev.theme) themeControl.setPref?.(prev.theme);
  if (prev.accent) themeControl.setAccent?.(prev.accent);
  if (prev['launcher:prefs']) await setPrefs(prev['launcher:prefs']);
  if (prev['home:pages']) setPages(prev['home:pages']);
  if (prev.wallpaper) await setWall(prev.wallpaper);
  await save('theme:ready', prev['theme:ready'] ?? null);
  await save('theme:previous', null);
  return true;
}
