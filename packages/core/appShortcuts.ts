import { Ponto } from '@nothing/native';
import { getModule, getModules } from './registry';
import { getUsage } from './usage';
import { load, save } from './storage';
import { SOLO } from './solo';

/**
 * Atalhos das apps do NOTHING no Android (AppShortcuts.kt): toque sem largar no ícone do NOTHING mostra as
 * apps mais usadas, e cada app pode ir para o ecrã inicial de outro launcher (útil quando o NOTHING não
 * pode ser o ecrã inicial, como no Huawei). As funções faltam fora do Android ou numa versão antiga do módulo.
 */
type ShortcutNative = {
  setAppShortcuts?: (ids: string[], labels: string[], glyphs: string[], accent: string | null) => boolean;
  canPinShortcuts?: () => boolean;
  pinAppShortcut?: (id: string, label: string, glyph: string, accent: string | null) => boolean;
  reportShortcutUsed?: (id: string) => boolean;
  consumeLaunchLink?: () => string | null;
  moveToBack?: () => boolean;
  expandStatusBar?: () => boolean;
};
const native = () => Ponto as unknown as ShortcutNative | null;
const safe = <R,>(fn: () => R, fallback: R): R => { try { return fn(); } catch { return fallback; } };

/** Quantas apps do NOTHING aparecem no toque sem largar (o Android junta o atalho do FDAIE). */
const DYNAMIC = 3;
/** Sem uso registado, as primeiras sugestões. */
const FALLBACK = ['assistant', 'wallet', 'music'];

export const canPinShortcuts = () => safe(() => !!native()?.canPinShortcuts?.(), false);
export const hasShortcutSupport = () => typeof native()?.setAppShortcuts === 'function';

/** Pede ao launcher do telefone que ponha a app no ecrã inicial. Devolve false se o launcher não aceita. */
export function pinAppShortcut(moduleId: string, accent?: string) {
  const m = getModule(moduleId);
  if (!m) return false;
  return safe(() => !!native()?.pinAppShortcut?.(m.id, m.title, m.glyph, accent ?? null), false);
}

export function reportShortcutUsed(moduleId: string) {
  safe(() => native()?.reportShortcutUsed?.(moduleId), false);
}

/** Lê e limpa a ligação com que o Android abriu o NOTHING (atalho, mosaico). */
export const consumeLaunchLink = (): string | null => safe(() => native()?.consumeLaunchLink?.() ?? null, null);
export const canConsumeLaunchLink = () => typeof native()?.consumeLaunchLink === 'function';

/** Manda o NOTHING para trás, como o voltar de uma app normal. */
export const moveToBack = () => safe(() => !!native()?.moveToBack?.(), false);

/** Painel de notificações do Android, pela reflexão do StatusBarManager. */
export const expandStatusBar = () => safe(() => !!native()?.expandStatusBar?.(), false);
export const canExpandStatusBar = () => typeof native()?.expandStatusBar === 'function';

let lastRun = 0;
/**
 * Actualiza os atalhos dinâmicos com as apps mais usadas. Corre no máximo de 6 em 6 horas e só chama o
 * Android quando a lista muda (o Android limita as alterações feitas em segundo plano).
 */
export async function refreshAppShortcuts(accent?: string, force = false) {
  // Uma app autónoma não tem outras apps para mostrar: os atalhos são só do launcher.
  if (SOLO || !hasShortcutSupport()) return;
  if (!force && Date.now() - lastRun < 6 * 3600 * 1000) return;
  lastRun = Date.now();
  try {
    const usage = await getUsage();
    const mods = getModules();
    const ranked = mods.map((m) => [m, usage[m.id] ?? 0] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([m]) => m);
    for (const id of FALLBACK) { const m = mods.find((x) => x.id === id); if (m && !ranked.includes(m)) ranked.push(m); }
    const pick = ranked.slice(0, DYNAMIC);
    const sig = `${pick.map((m) => m.id).join(',')}|${accent ?? ''}`;
    if (!force && (await load<string>('shortcuts:sig', '')) === sig) return;
    const ok = native()?.setAppShortcuts?.(pick.map((m) => m.id), pick.map((m) => m.title), pick.map((m) => m.glyph), accent ?? null);
    if (ok) save('shortcuts:sig', sig);
  } catch {}
}
