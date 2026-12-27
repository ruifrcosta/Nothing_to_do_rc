import Constants from 'expo-constants';

/**
 * App NOTHING autónoma: o mesmo código compilado como app própria (por exemplo com.osam.nothing.notas),
 * sem ecrã inicial. Vem de app.config.js quando a compilação corre com NOTHING_APP=<nome>.
 * No launcher, SOLO é null.
 */
type Solo = { app: string; modules: string[] };
const extra = (Constants.expoConfig?.extra ?? {}) as { nothingApp?: string; nothingModules?: string[]; nothingCanal?: string };

export const SOLO: Solo | null = typeof extra.nothingApp === 'string' && Array.isArray(extra.nothingModules) && extra.nothingModules.length
  ? { app: extra.nothingApp, modules: extra.nothingModules }
  : null;

/** Primeira app registada pela app autónoma (a que abre ao tocar no ícone). */
export const soloRoot = () => SOLO?.modules[0] ?? null;

/**
 * Canal de distribuição. github: APK do GitHub, das lojas alternativas e da NOTHING Store, com actualizações próprias.
 * play: versão para a Play Store, sem actualizações próprias nem instalação de outras apps (regras da Google).
 */
export const CANAL: 'github' | 'play' = extra.nothingCanal === 'play' ? 'play' : 'github';
export const selfUpdates = () => CANAL === 'github' && !SOLO;
