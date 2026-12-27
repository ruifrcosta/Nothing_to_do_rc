import { getJson, qs } from '@nothing/core/http';

// Open-Meteo: sem chave, uso não comercial até 10 000 pedidos/dia, dados CC BY 4.0.
export const weatherUrl = (lat: number, lon: number) =>
  `https://api.open-meteo.com/v1/forecast?${qs({ latitude: lat.toFixed(3), longitude: lon.toFixed(3), current: 'temperature_2m,weather_code,wind_speed_10m', daily: 'temperature_2m_max,temperature_2m_min', timezone: 'auto', forecast_days: 1 })}`;

const CODES: [number[], string][] = [
  [[0], 'Céu limpo'], [[1, 2], 'Pouco nublado'], [[3], 'Nublado'], [[45, 48], 'Nevoeiro'],
  [[51, 53, 55, 56, 57], 'Chuvisco'], [[61, 63, 65, 66, 67, 80, 81, 82], 'Chuva'], [[71, 73, 75, 77, 85, 86], 'Neve'], [[95, 96, 99], 'Trovoada'],
];
export const describe = (code: number) => CODES.find(([c]) => c.includes(code))?.[1] ?? 'Tempo variável';

export type Weather = { temp: number; code: number; wind: number; max: number; min: number };
export async function getWeather(lat: number, lon: number): Promise<Weather> {
  const r = await getJson<any>(weatherUrl(lat, lon), { ttlMs: 30 * 60000 });
  return { temp: r.current.temperature_2m, code: r.current.weather_code, wind: r.current.wind_speed_10m, max: r.daily.temperature_2m_max[0], min: r.daily.temperature_2m_min[0] };
}
