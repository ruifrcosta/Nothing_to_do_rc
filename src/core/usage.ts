import { load, save } from './storage';

// Uso local por módulo, para ordenar cartões e atalhos. Fica só no aparelho.
let counts: Record<string, number> | null = null;

export async function getUsage() {
  if (!counts) counts = await load<Record<string, number>>('usage', {});
  return counts;
}

export async function track(moduleId: string) {
  const c = await getUsage();
  c[moduleId] = (c[moduleId] ?? 0) + 1;
  save('usage', c);
}
