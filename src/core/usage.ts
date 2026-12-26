import { load, save } from './storage';
import { clearLearning, logOpen, logScreen, setPausedFlag } from './learn';

// Uso local por módulo e por app, para ordenar e sugerir. Fica só no aparelho e pode ser apagado.
let counts: Record<string, number> | null = null;
let hours: Record<string, number[]> | null = null;
let enabled: boolean | null = null;

export async function learningEnabled() {
  if (enabled === null) enabled = await load('usage:enabled', true);
  return enabled;
}

/** Um só interruptor: desliga também o registo do FDAIE (src/core/learn.ts). */
export async function setLearning(v: boolean) {
  enabled = v;
  setPausedFlag(!v);
  await save('usage:enabled', v);
}

export async function getUsage() {
  if (!counts) counts = await load<Record<string, number>>('usage', {});
  return counts;
}

export async function getHours() {
  if (!hours) hours = await load<Record<string, number[]>>('usage:hours', {});
  return hours;
}

/**
 * Regista uma abertura. id é o módulo ("music") ou a app instalada ("app:com.whatsapp").
 * screen, quando vem da navegação, distingue abrir o módulo (index) de visitar um ecrã dele.
 */
export async function track(id: string, screen?: string) {
  if (!(await learningEnabled())) return;
  if (screen && screen !== 'index') { logScreen(id, screen).catch(() => {}); return; }
  logOpen(id).catch(() => {});
  const c = await getUsage();
  c[id] = (c[id] ?? 0) + 1;
  save('usage', c);
  const h = await getHours();
  const row = h[id] ?? Array(24).fill(0);
  row[new Date().getHours()] += 1;
  h[id] = row;
  save('usage:hours', h);
}

/**
 * Pontuação para "agora": aberturas nesta hora e nas vizinhas pesam mais,
 * o total pesa menos. Um modelo simples, local e explicável.
 */
export async function scoreNow(): Promise<Record<string, number>> {
  const c = await getUsage();
  const h = await getHours();
  const now = new Date().getHours();
  const out: Record<string, number> = {};
  for (const id of new Set([...Object.keys(c), ...Object.keys(h)])) {
    const row = h[id] ?? [];
    const near = (row[now] ?? 0) * 3 + (row[(now + 23) % 24] ?? 0) + (row[(now + 1) % 24] ?? 0);
    out[id] = near * 2 + Math.log1p(c[id] ?? 0);
  }
  return out;
}

export async function clearUsage() {
  counts = {};
  hours = {};
  await clearLearning(true);
  await save('usage', counts);
  await save('usage:hours', hours);
}
