/*
 * Funções puras da ligação ao relógio (Health Connect): nomes das apps de origem, leitura do resumo diário
 * e escolha do melhor valor entre o relógio e o telefone. Sem módulos nativos: testadas em __tests__/saude.test.ts.
 */

export type HealthDay = { steps?: number; kcal?: number; waterMl?: number; sleepMin?: number; exerciseMin?: number; restingHr?: number; hrAvg?: number; hrMin?: number; hrMax?: number; weightKg?: number };
export type HealthDays = Record<string, HealthDay>;

/** Tipos que o NOTHING pede ao Health Connect. */
export const READ_KEYS = ['read:steps', 'read:heartRate', 'read:restingHeartRate', 'read:sleep', 'read:exercise', 'read:calories', 'read:weight', 'read:hydration'];
export const WRITE_KEYS = ['write:hydration', 'write:weight', 'write:exercise'];

export const KEY_LABEL: Record<string, string> = {
  'read:steps': 'Passos', 'read:heartRate': 'Frequência cardíaca', 'read:restingHeartRate': 'Frequência em repouso', 'read:sleep': 'Sono',
  'read:exercise': 'Sessões de exercício', 'read:calories': 'Calorias gastas', 'read:weight': 'Peso', 'read:hydration': 'Água',
  'write:hydration': 'Escrever água', 'write:weight': 'Escrever peso', 'write:exercise': 'Escrever treinos',
};

/** Apps conhecidas que escrevem no Health Connect. As restantes aparecem pelo nome do pacote. */
const SOURCES: Record<string, string> = {
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.google.android.apps.healthdata': 'Health Connect',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.withings.wiscale2': 'Withings',
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.mi.health': 'Mi Fitness',
  'com.ouraring.oura': 'Oura',
  'com.polar.polarflow': 'Polar Flow',
  'com.suunto.android': 'Suunto',
  'com.strava': 'Strava',
  'com.huawei.health': 'Huawei Health',
  'com.heytap.health': 'OPPO Saúde',
  'com.oneplus.health': 'OnePlus Saúde',
  'com.google.android.wearable.healthservices': 'Relógio Wear OS',
  'com.osam.nothingapp': 'NOTHING',
};

export function sourceName(pkg: string | null | undefined): string {
  if (!pkg) return 'Origem desconhecida';
  return SOURCES[pkg] ?? pkg;
}

/** Lista legível das origens, sem repetidos e sem o próprio NOTHING. */
export function sourcesText(pkgs: string[] | null | undefined): string {
  const names = [...new Set((pkgs ?? []).filter((p) => p && p !== 'com.osam.nothingapp').map(sourceName))];
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

const finite = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);

/** Limpa o que veio do módulo nativo: só números válidos, só dias no formato AAAA-MM-DD. */
export function cleanDays(raw: unknown): HealthDays {
  const out: HealthDays = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [day, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !v || typeof v !== 'object') continue;
    const d: HealthDay = {};
    for (const k of ['steps', 'kcal', 'waterMl', 'sleepMin', 'exerciseMin', 'restingHr', 'hrAvg', 'hrMin', 'hrMax', 'weightKg'] as const) {
      const n = finite((v as Record<string, unknown>)[k]);
      if (n !== undefined) d[k] = n;
    }
    if (Object.keys(d).length) out[day] = d;
  }
  return out;
}

/**
 * Passos do dia: o relógio e o telefone contam os mesmos passos de formas diferentes, por isso não se somam.
 * Fica o maior dos dois e diz-se de onde veio.
 */
export function bestSteps(phone: number | null | undefined, watch: number | null | undefined): { steps: number; from: 'telefone' | 'relógio' | null } {
  const p = finite(phone) ?? 0;
  const w = finite(watch) ?? 0;
  if (!p && !w) return { steps: 0, from: null };
  return w > p ? { steps: Math.round(w), from: 'relógio' } : { steps: Math.round(p), from: 'telefone' };
}

/** Sono da última noite: o valor do dia de hoje (a sessão que acabou esta manhã) ou, sem ele, o de ontem. */
export function lastNightSleep(days: HealthDays, today: string, yesterday: string): number | null {
  const v = days[today]?.sleepMin ?? days[yesterday]?.sleepMin;
  return typeof v === 'number' && v > 0 ? v : null;
}

/** Último peso conhecido nos dias lidos. */
export function latestWeight(days: HealthDays): { day: string; kg: number } | null {
  const keys = Object.keys(days).filter((k) => typeof days[k].weightKg === 'number').sort();
  const k = keys[keys.length - 1];
  return k ? { day: k, kg: Math.round((days[k].weightKg as number) * 10) / 10 } : null;
}

/** Explicação curta do estado do Health Connect neste telefone. */
export function statusText(status: 'available' | 'update' | 'unavailable' | 'none', manufacturer = ''): string {
  if (status === 'available') return 'Health Connect disponível neste telefone.';
  if (status === 'update') return 'O Health Connect precisa de ser actualizado antes de ligar o relógio.';
  if (status === 'none') return 'A ligação ao relógio só existe na app Android instalada.';
  return /huawei|honor/i.test(manufacturer)
    ? 'Este telefone não tem o Health Connect. A Huawei Health não escreve no Health Connect, por isso os relógios Huawei não aparecem aqui.'
    : 'O Health Connect não está instalado. Instale-o pela loja do telefone para ligar o relógio.';
}
