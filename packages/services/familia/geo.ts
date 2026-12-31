// Família: distâncias, lugares (geocercas) e vista de radar (lógica pura, testada em __tests__/familia-geo.test.ts).
// O mesmo cálculo corre em Kotlin (FamiliaGeo.kt) para os avisos chegarem com a app fechada.
import type { Lugar, Ponto } from './tipos';

export const RAIO_MIN = 50;
export const RAIO_MAX = 2000;
const R = 6371000;

/** Distância em metros (haversine). */
export function distanciaM(a: Ponto, b: Ponto): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

export const pontoValido = (p: unknown): p is Ponto =>
  !!p && typeof (p as Ponto).lat === 'number' && typeof (p as Ponto).lon === 'number' &&
  Math.abs((p as Ponto).lat) <= 90 && Math.abs((p as Ponto).lon) <= 180 && Number.isFinite((p as Ponto).lat) && Number.isFinite((p as Ponto).lon);

export const limitarRaio = (r: number) => Math.round(Math.min(RAIO_MAX, Math.max(RAIO_MIN, Number.isFinite(r) ? r : 150)));

export type Leitura = { lat: number; lon: number; precisao: number | null; t: number };
export type EstadoLugares = Record<string, 'dentro' | 'fora'>;
export type EventoLugar = { lugar: string; tipo: 'chegou' | 'saiu'; t: number };

/** Margem para sair: evita avisos repetidos quando a posição oscila na fronteira. */
export const margemSaida = (raio: number, precisao: number | null) => Math.max(50, Math.min(raio, precisao ?? 50));

/** Uma leitura demasiado imprecisa para este lugar não muda nada. */
export const precisaDemais = (raio: number, precisao: number | null) => precisao !== null && precisao > Math.max(200, raio * 2);

/**
 * Avalia uma leitura contra os lugares. A primeira leitura de cada lugar só fixa o estado (sem aviso), para não
 * avisar "chegou" no momento em que a partilha começa. Entra quando a distância é até ao raio; sai quando passa do
 * raio mais a margem.
 */
export function avaliarLugares(anterior: EstadoLugares, l: Leitura, lugares: Lugar[], membro?: string): { estado: EstadoLugares; eventos: EventoLugar[] } {
  const estado: EstadoLugares = {};
  const eventos: EventoLugar[] = [];
  for (const g of lugares) {
    if (membro && g.membros.length && !g.membros.includes(membro)) continue;
    const antes = anterior[g.id];
    if (precisaDemais(g.raio, l.precisao)) { if (antes) estado[g.id] = antes; continue; }
    const d = distanciaM(l, g);
    let agora: 'dentro' | 'fora';
    if (antes === 'dentro') agora = d > g.raio + margemSaida(g.raio, l.precisao) ? 'fora' : 'dentro';
    else agora = d <= g.raio ? 'dentro' : 'fora';
    estado[g.id] = agora;
    if (antes && antes !== agora) {
      if (agora === 'dentro' && g.chegada) eventos.push({ lugar: g.id, tipo: 'chegou', t: l.t });
      if (agora === 'fora' && g.saida) eventos.push({ lugar: g.id, tipo: 'saiu', t: l.t });
    }
  }
  return { estado, eventos };
}

/** Lugar onde o membro está agora (o mais próximo dentro do raio), para mostrar "Em casa". */
export function lugarAtual(p: Ponto, lugares: Lugar[]): Lugar | null {
  let melhor: Lugar | null = null;
  let dm = Infinity;
  for (const g of lugares) {
    const d = distanciaM(p, g);
    if (d <= g.raio && d < dm) { melhor = g; dm = d; }
  }
  return melhor;
}

export const textoDistancia = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km`);

/**
 * Vista de radar: projecta os pontos num quadrado de lado 1 centrado no centro dado, com a escala escolhida para
 * caber o ponto mais afastado. Devolve x e y entre 0 e 1 e o raio da escala em metros.
 */
export function radar(centro: Ponto, pontos: Ponto[]): { escalaM: number; posicoes: { x: number; y: number }[] } {
  const rad = Math.PI / 180;
  const k = Math.cos(centro.lat * rad);
  const xy = pontos.map((p) => ({ x: (p.lon - centro.lon) * rad * R * k, y: (p.lat - centro.lat) * rad * R }));
  const longe = Math.max(200, ...xy.map((p) => Math.hypot(p.x, p.y)));
  const passos = [200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 500000, 2000000, 20000000];
  const escalaM = passos.find((s) => s >= longe * 1.15) ?? passos[passos.length - 1];
  return { escalaM, posicoes: xy.map((p) => ({ x: 0.5 + p.x / (2 * escalaM), y: 0.5 - p.y / (2 * escalaM) })) };
}
