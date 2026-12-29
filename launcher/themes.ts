import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import { Ponto } from '@nothing/native';
import { themeControl, type AccentName } from '@nothing/core/theme';
import { setPrefs, type HomeStyle, type IconSize } from '@nothing/core/launcher';
import { setPages, type Placed } from './home/widgets';
import { applyImage, setWall, type Analysis, type Surface } from '@nothing/core/wallpaper';
import { getLockLook, lockEnabled, setLockLook, type LockStyle } from './system';
import { ACCENTS } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import type { Tema } from '@nothing/core/temas/modelo';

/*
 * Temas prontos do NOTHING. Cada tema muda, num toque e sem apps de terceiros:
 * modo claro ou escuro, cor de destaque, fundo do início e do bloqueio, estilo do ecrã inicial,
 * disposição dos widgets em várias páginas, superfície dos widgets e tamanho dos ícones.
 * Os fundos são padrões de pontos e linhas originais, gerados por scripts/temas-fundos.py.
 */

export type ReadyTheme = {
  id: string; name: string; note: string;
  mode: 'light' | 'dark'; accent: AccentName;
  wallpaper: number; style: HomeStyle; icon: IconSize; labels: boolean;
  surface: Surface; opacity: number; placement: 'auto' | 'topo' | 'baixo';
  pages: Placed[][];
  /** Fundo com cor (para o filtro Coloridos) e estilo do ecrã de bloqueio desenhado pelo NOTHING. */
  colorful: boolean; lock: LockStyle;
};

export type ThemeFilter = 'todos' | 'escuros' | 'claros' | 'coloridos';
export function filterThemes(f: ThemeFilter): ReadyTheme[] {
  if (f === 'escuros') return READY_THEMES.filter((t) => t.mode === 'dark');
  if (f === 'claros') return READY_THEMES.filter((t) => t.mode === 'light');
  if (f === 'coloridos') return READY_THEMES.filter((t) => t.colorful);
  return READY_THEMES;
}

let n = 0;
const w = (type: Placed['type'], size: Placed['size']): Placed => ({ id: `t${++n}`, type, size });

export const READY_THEMES: ReadyTheme[] = [
  {
    id: 'ponto-noite', name: 'Ponto Noite', note: 'Escuro, grelha de pontos e destaque vermelho.', mode: 'dark', accent: 'vermelho',
    wallpaper: require('../assets/temas/ponto-noite.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'escuro', opacity: 0.9, placement: 'auto',
    colorful: false, lock: 'semana',
    pages: [[w('clock', 'l'), w('weather', 'm'), w('date', 's'), w('torch', 's'), w('music', 'm'), w('battery', 's'), w('holiday', 's')], [w('event', 'l'), w('fdaie', 'm'), w('quote', 'm')]],
  },
  {
    id: 'ponto-papel', name: 'Ponto Papel', note: 'Claro como papel, com uma linha de pontos.', mode: 'light', accent: 'vermelho',
    wallpaper: require('../assets/temas/ponto-papel.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'claro', opacity: 0.92, placement: 'topo',
    colorful: false, lock: 'papel',
    pages: [[w('digital', 'l'), w('date', 's'), w('weather', 's'), w('event', 'm'), w('search', 'm')], [w('music', 'l'), w('quote', 'm')]],
  },
  {
    id: 'horizonte', name: 'Horizonte', note: 'Sol em pontos ao fim do dia, destaque laranja.', mode: 'dark', accent: 'laranja',
    wallpaper: require('../assets/temas/horizonte.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.7, placement: 'topo',
    colorful: true, lock: 'foto',
    pages: [[w('digital', 'm'), w('weather', 'm'), w('battery', 's'), w('torch', 's'), w('date', 's'), w('holiday', 's')]],
  },
  {
    id: 'floresta', name: 'Floresta', note: 'Campo de pontos verdes, calmo para o dia todo.', mode: 'dark', accent: 'verde',
    wallpaper: require('../assets/temas/floresta.png'), style: 'inteligente', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.75, placement: 'auto',
    colorful: true, lock: 'foto',
    pages: [[w('clock', 'l'), w('weather', 'm'), w('quote', 'm'), w('event', 'm')]],
  },
  {
    id: 'oceano', name: 'Oceano', note: 'Ondas azuis em pontos, para música e rádio.', mode: 'dark', accent: 'azul',
    wallpaper: require('../assets/temas/oceano.png'), style: 'widgets', icon: 'grande', labels: false, surface: 'vidro-escuro', opacity: 0.68, placement: 'topo',
    colorful: true, lock: 'anel',
    pages: [[w('music', 'l'), w('digital', 'm'), w('battery', 's'), w('torch', 's')], [w('weather', 'm'), w('event', 'm'), w('fdaie', 'm')]],
  },
  {
    id: 'ametista', name: 'Ametista', note: 'Anéis de pontos violeta à volta do relógio.', mode: 'dark', accent: 'violeta',
    wallpaper: require('../assets/temas/ametista.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'escuro', opacity: 0.82, placement: 'baixo',
    colorful: true, lock: 'anel',
    pages: [[w('clock', 'l'), w('date', 's'), w('battery', 's'), w('fdaie', 'm'), w('quote', 'm')]],
  },
  {
    id: 'areia', name: 'Areia', note: 'Dunas claras e sol amarelo, tons quentes.', mode: 'light', accent: 'areia',
    wallpaper: require('../assets/temas/areia.png'), style: 'paginas', icon: 'medio', labels: true, surface: 'vidro-claro', opacity: 0.8, placement: 'topo',
    colorful: true, lock: 'papel',
    pages: [[w('digital', 'm'), w('weather', 'm'), w('date', 's'), w('holiday', 's'), w('event', 'm')]],
  },
  {
    id: 'cidade', name: 'Cidade', note: 'Prédios em pontos com janelas acesas, destaque ciano.', mode: 'dark', accent: 'ciano',
    wallpaper: require('../assets/temas/cidade.png'), style: 'grelha', icon: 'pequeno', labels: true, surface: 'escuro', opacity: 0.85, placement: 'topo',
    colorful: true, lock: 'grelha',
    pages: [[w('digital', 'l'), w('weather', 's'), w('battery', 's'), w('event', 'm')]],
  },
  {
    id: 'rosa', name: 'Rosa Matinal', note: 'Claro, diagonais de pontos rosa.', mode: 'light', accent: 'rosa',
    wallpaper: require('../assets/temas/rosa.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'claro', opacity: 0.9, placement: 'auto',
    colorful: true, lock: 'data',
    pages: [[w('clock', 'l'), w('date', 's'), w('weather', 's'), w('quote', 'm'), w('music', 'm')]],
  },
  {
    id: 'grafite', name: 'Grafite', note: 'Quase vazio: só o essencial, em lista.', mode: 'dark', accent: 'grafite',
    wallpaper: require('../assets/temas/grafite.png'), style: 'minimal', icon: 'pequeno', labels: true, surface: 'escuro', opacity: 1, placement: 'topo',
    colorful: false, lock: 'minimo',
    pages: [[w('digital', 'm'), w('search', 'm')]],
  },
  {
    id: 'luanda', name: 'Luanda ao pôr do sol', note: 'Céu em pontos do violeta ao coral, sol na linha do mar.', mode: 'dark', accent: 'coral',
    wallpaper: require('../assets/temas/luanda.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.7, placement: 'topo', colorful: true, lock: 'foto',
    pages: [[w('digital', 'l'), w('weather', 'm'), w('date', 's'), w('holiday', 's')], [w('music', 'l'), w('quote', 'm')]],
  },
  {
    id: 'kalandula', name: 'Kalandula', note: 'Quedas de água em colunas de pontos, verde turquesa.', mode: 'dark', accent: 'turquesa',
    wallpaper: require('../assets/temas/kalandula.png'), style: 'inteligente', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.72, placement: 'baixo', colorful: true, lock: 'linha',
    pages: [[w('clock', 'l'), w('weather', 'm'), w('event', 'm')]],
  },
  {
    id: 'namibe', name: 'Deserto do Namibe', note: 'Cristas de dunas em traço fino, claro e quente.', mode: 'light', accent: 'terracota',
    wallpaper: require('../assets/temas/namibe.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-claro', opacity: 0.78, placement: 'topo', colorful: true, lock: 'papel',
    pages: [[w('digital', 'm'), w('weather', 'm'), w('date', 's'), w('battery', 's'), w('quote', 'm')]],
  },
  {
    id: 'baia', name: 'Baía', note: 'O arco da baía à noite, com as luzes da marginal.', mode: 'dark', accent: 'azul',
    wallpaper: require('../assets/temas/baia.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.66, placement: 'topo', colorful: true, lock: 'foto',
    pages: [[w('clock', 'l'), w('date', 's'), w('weather', 's'), w('music', 'm')], [w('event', 'l'), w('fdaie', 'm')]],
  },
  {
    id: 'nevoeiro', name: 'Nevoeiro', note: 'Faixas de pontos cinzentos, claro e silencioso.', mode: 'light', accent: 'grafite',
    wallpaper: require('../assets/temas/nevoeiro.png'), style: 'minimal', icon: 'pequeno', labels: true, surface: 'claro', opacity: 0.94, placement: 'topo', colorful: false, lock: 'minimo',
    pages: [[w('digital', 'm'), w('event', 'm'), w('search', 'm')]],
  },
  {
    id: 'tinta', name: 'Tinta', note: 'Um traço de pincel índigo sobre papel claro.', mode: 'light', accent: 'indigo',
    wallpaper: require('../assets/temas/tinta.png'), style: 'paginas', icon: 'medio', labels: true, surface: 'claro', opacity: 0.9, placement: 'baixo', colorful: true, lock: 'papel',
    pages: [[w('clock', 'l'), w('quote', 'm'), w('date', 's'), w('holiday', 's')]],
  },
  {
    id: 'neon', name: 'Néon suave', note: 'Grelha em perspectiva e um sol de pontos lima.', mode: 'dark', accent: 'lima',
    wallpaper: require('../assets/temas/neon.png'), style: 'grelha', icon: 'grande', labels: false, surface: 'escuro', opacity: 0.84, placement: 'topo', colorful: true, lock: 'grelha',
    pages: [[w('digital', 'l'), w('music', 'm'), w('battery', 's'), w('torch', 's')]],
  },
  {
    id: 'papel-japones', name: 'Papel japonês', note: 'Fibras finas e ondas em arcos, claro com um ponto vermelho.', mode: 'light', accent: 'vermelho',
    wallpaper: require('../assets/temas/papel-japones.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-claro', opacity: 0.82, placement: 'topo', colorful: false, lock: 'data',
    pages: [[w('clock', 's'), w('date', 's'), w('quote', 'm'), w('event', 'm')]],
  },
  {
    id: 'marmore', name: 'Mármore', note: 'Veios finos em cinzento e um veio dourado.', mode: 'light', accent: 'areia',
    wallpaper: require('../assets/temas/marmore.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'claro', opacity: 0.88, placement: 'auto', colorful: false, lock: 'anel',
    pages: [[w('digital', 'l'), w('weather', 'm'), w('date', 's'), w('battery', 's')]],
  },
  {
    id: 'aurora', name: 'Aurora', note: 'Cortinas de pontos do verde ao violeta.', mode: 'dark', accent: 'menta',
    wallpaper: require('../assets/temas/aurora.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.7, placement: 'baixo', colorful: true, lock: 'foto',
    pages: [[w('clock', 'l'), w('weather', 'm'), w('fdaie', 'm')], [w('music', 'l'), w('event', 'm')]],
  },
  {
    id: 'tundavala', name: 'Tundavala', note: 'Duas falésias em linhas finas e o vale em pontos.', mode: 'dark', accent: 'terracota',
    wallpaper: require('../assets/temas/tundavala.png'), style: 'inteligente', icon: 'medio', labels: true, surface: 'escuro', opacity: 0.86, placement: 'topo', colorful: true, lock: 'semana',
    pages: [[w('digital', 'm'), w('weather', 'm'), w('event', 'm'), w('quote', 'm')]],
  },
  {
    id: 'kwanza', name: 'Kwanza', note: 'Um rio largo a serpentear, em verde e azul.', mode: 'dark', accent: 'verde',
    wallpaper: require('../assets/temas/kwanza.png'), style: 'widgets', icon: 'medio', labels: true, surface: 'vidro-escuro', opacity: 0.74, placement: 'auto', colorful: true, lock: 'foto',
    pages: [[w('clock', 'l'), w('date', 's'), w('weather', 's'), w('music', 'm')]],
  },
];

export async function currentReadyTheme() { return load<string | null>('theme:ready', null); }

/** Guarda o estado actual inteiro (incluindo a imagem de fundo) para poder voltar atrás depois de experimentar um tema. */
async function snapshot() {
  try {
    const { captureSetup } = require('./home/profiles') as typeof import('./home/profiles');
    await save('theme:previous', { v: 2, setup: await captureSetup() });
  } catch {
    const keys = ['theme', 'accent', 'launcher:prefs', 'home:pages', 'wallpaper', 'wallpaper:uri', 'theme:ready', 'lock:look'];
    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = await load<unknown>(k, null);
    await save('theme:previous', out);
  }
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
  // O fundo do tema entra limpo: sem escurecer nem desfocar, e o bloqueio volta a usar a mesma imagem.
  await setWall({ dim: 0, blur: false, lockDim: 0, lockBlur: false, lockOwn: false });
  if (Platform.OS === 'android' && Ponto) {
    try {
      const a = Asset.fromModule(t.wallpaper);
      await a.downloadAsync();
      const uri = a.localUri ?? a.uri;
      const r = (await Ponto.analyzeImage(uri)) as Analysis;
      analysis = r?.ok ? r : null;
      const ok = await applyImage(uri, opts.lock ? 'both' : 'home');
      if (ok) { await save('wallpaper:uri', uri); await save('wallpaper:lockUri', null); } else skipped.push('fundo');
      Ponto.setWidgetTheme(t.mode === 'dark');
    } catch { skipped.push('fundo'); }
  } else skipped.push('fundo');
  // Estilo do bloqueio desenhado pelo NOTHING: aplica-se já se estiver ligado; senão fica escolhido para quando o ligar.
  if (opts.lock) {
    try {
      const look = { ...(await getLockLook()), style: t.lock, dark: t.mode === 'dark', accent: ACCENTS[t.accent] };
      if (await lockEnabled()) await setLockLook(look); else await save('lock:look', look);
    } catch { skipped.push('bloqueio'); }
  }
  await setWall({ enabled: !skipped.includes('fundo'), mode: 'manual', surface: t.surface, opacity: t.opacity, placement: t.placement, analysis, source: skipped.includes('fundo') ? null : 'imagem' });
  await save('theme:ready', t.id);
  return { ok: skipped.length === 0, skipped };
}

/** Volta ao estado anterior ao último tema aplicado: cores, ecrã inicial, widgets, barra, bloqueio e imagem de fundo. */
export async function undoReadyTheme(): Promise<boolean> {
  const prev = await load<Record<string, any> | null>('theme:previous', null);
  if (!prev) return false;
  if (prev.v === 2 && prev.setup) {
    const { applySetup } = require('./home/profiles') as typeof import('./home/profiles');
    await applySetup(prev.setup);
    await save('theme:previous', null);
    return true;
  }
  if (prev.theme) themeControl.setPref?.(prev.theme);
  if (prev.accent) themeControl.setAccent?.(prev.accent);
  if (prev['launcher:prefs']) await setPrefs(prev['launcher:prefs']);
  if (prev['home:pages']) setPages(prev['home:pages']);
  if (prev.wallpaper) await setWall(prev.wallpaper);
  if (prev['lock:look']) await save('lock:look', prev['lock:look']);
  await save('theme:ready', prev['theme:ready'] ?? null);
  await save('theme:previous', null);
  return true;
}

/**
 * "Aplicar tudo" de um tema do catálogo: além das cores e das letras (que o ThemeProvider já mudou), muda o
 * estilo do ecrã inicial e o desenho do bloqueio sugeridos pelo tema. Devolve o que não foi possível mudar.
 */
export async function applyStyleFull(t: Tema): Promise<string[]> {
  const skipped: string[] = [];
  await snapshot();
  try { await setPrefs({ style: t.inicio }); } catch { skipped.push('ecrã inicial'); }
  try {
    const dark = t.modo === 'claro' ? false : t.modo === 'escuro' ? true : (await load<string>('theme', 'system')) !== 'light';
    const accent = (dark ? t.escuro : t.claro).accent;
    const look = { ...(await getLockLook()), style: t.bloqueio, dark, accent };
    if (await lockEnabled()) await setLockLook(look); else await save('lock:look', look);
    if (Platform.OS === 'android' && Ponto) Ponto.setWidgetTheme(dark);
  } catch { skipped.push('bloqueio'); }
  return skipped;
}
