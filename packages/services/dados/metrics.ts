// Registo de métricas do NOTHING: cada app regista as séries que produz (horas de jejum, água,
// passos, minutos de treino, humor...) e a camada de dados lê-as sem importar a app.
// Os valores ficam sempre no telefone.

export type Point = { t: number; v: number };
export type Metric = {
  /** Identificador estável, por exemplo 'saude.jejum.horas'. */
  id: string;
  /** Nome para mostrar, em português. */
  label: string;
  /** Unidade para mostrar: 'h', 'ml', 'kcal', 'passos', 'min', '1-5'. */
  unit: string;
  /** App que produz a métrica (id do módulo). */
  app: string;
  /** Como agregar por dia quando há vários pontos no mesmo dia. */
  daily: 'sum' | 'mean' | 'max' | 'last';
  /** Se o valor maior é melhor (true), pior (false) ou neutro (undefined). */
  higherIsBetter?: boolean;
  /** Lê os pontos dos últimos `days` dias, mais antigos primeiro. Nunca deve lançar erro. */
  read: (days: number) => Promise<Point[]>;
};

const metrics = new Map<string, Metric>();
const listeners = new Set<() => void>();

export function registerMetric(m: Metric) {
  metrics.set(m.id, m);
  listeners.forEach((l) => l());
}
export function listMetrics(): Metric[] {
  return [...metrics.values()];
}
export function getMetric(id: string): Metric | undefined {
  return metrics.get(id);
}
export function onMetricsChange(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
/** Lê uma métrica sem nunca lançar erro. */
export async function readMetric(id: string, days: number): Promise<Point[]> {
  const m = metrics.get(id);
  if (!m) return [];
  try {
    const pts = await m.read(days);
    return Array.isArray(pts) ? pts.filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.v)).sort((a, b) => a.t - b.t) : [];
  } catch {
    return [];
  }
}
