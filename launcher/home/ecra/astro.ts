/*
 * Céu calculado no telefone, sem rede: fase da lua (pelo ciclo sinódico desde uma lua nova conhecida) e nascer e
 * pôr do sol (algoritmo do almanaque, precisão de um ou dois minutos). Lógica pura, testada.
 */

const SYNODIC = 29.530588853;
/** Lua nova de referência: 6 de Janeiro de 2000, 18:14 UTC. */
const NEW_MOON_2000 = Date.UTC(2000, 0, 6, 18, 14);
const DAY = 86400000;

export type MoonPhase = { age: number; fraction: number; illumination: number; name: string; waxing: boolean };

const PHASES: [number, string][] = [
  [1.84566, 'Lua nova'], [5.53699, 'Lua crescente'], [9.22831, 'Quarto crescente'], [12.91963, 'Crescente gibosa'],
  [16.61096, 'Lua cheia'], [20.30228, 'Minguante gibosa'], [23.99361, 'Quarto minguante'], [27.68493, 'Lua minguante'], [SYNODIC, 'Lua nova'],
];

export function moonPhase(at: number): MoonPhase {
  const days = (at - NEW_MOON_2000) / DAY;
  const age = ((days % SYNODIC) + SYNODIC) % SYNODIC;
  const fraction = age / SYNODIC;
  const illumination = (1 - Math.cos(2 * Math.PI * fraction)) / 2;
  const name = PHASES.find(([lim]) => age < lim)?.[1] ?? 'Lua nova';
  return { age, fraction, illumination, name, waxing: fraction < 0.5 };
}

/** Dias até à próxima lua cheia (fracção 0,5). */
export function daysToFullMoon(at: number): number {
  const f = moonPhase(at).fraction;
  const d = (f <= 0.5 ? 0.5 - f : 1.5 - f) * SYNODIC;
  return Math.round(d * 10) / 10;
}

export type SunTimes = { sunrise: number | null; sunset: number | null; noon: number; dayMinutes: number | null; polar: 'dia' | 'noite' | null };

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Nascer e pôr do sol para um dia (data local do telefone) num lugar. Horas em ms desde 1970. */
export function sunTimes(day: number, lat: number, lon: number): SunTimes {
  const d = new Date(day);
  const start = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const n = Math.floor((start - Date.UTC(2000, 0, 1, 12)) / DAY) + 1;
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(rad(M)) + 0.02 * Math.sin(rad(2 * M)) + 0.0003 * Math.sin(rad(3 * M));
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545 + jStar + 0.0053 * Math.sin(rad(M)) - 0.0069 * Math.sin(rad(2 * lambda));
  const decl = Math.asin(Math.sin(rad(lambda)) * Math.sin(rad(23.44)));
  const cosH = (Math.sin(rad(-0.833)) - Math.sin(rad(lat)) * Math.sin(decl)) / (Math.cos(rad(lat)) * Math.cos(decl));
  const toMs = (j: number) => (j - 2440587.5) * DAY;
  const noon = toMs(jTransit);
  if (cosH > 1) return { sunrise: null, sunset: null, noon, dayMinutes: 0, polar: 'noite' };
  if (cosH < -1) return { sunrise: null, sunset: null, noon, dayMinutes: 24 * 60, polar: 'dia' };
  const H = deg(Math.acos(cosH));
  const sunrise = toMs(jTransit - H / 360);
  const sunset = toMs(jTransit + H / 360);
  return { sunrise, sunset, noon, dayMinutes: Math.round((sunset - sunrise) / 60000), polar: null };
}

/** Fracção do dia solar já passada (0 ao nascer, 1 ao pôr), ou null de noite. */
export function dayProgress(now: number, s: SunTimes): number | null {
  if (s.sunrise === null || s.sunset === null) return s.polar === 'dia' ? 0.5 : null;
  if (now < s.sunrise || now > s.sunset) return null;
  return (now - s.sunrise) / (s.sunset - s.sunrise);
}
