/*
 * Geometria do mapa, sem dependências: distâncias na esfera, rumo, projecção de um ponto numa linha, polilinhas
 * codificadas (OSRM, Valhalla e GraphHopper), conta de mosaicos e escala. As mesmas fórmulas estão em
 * py/mapas/mapas/geo.py e os dois lados passam os vectores de packages/services/mapas/vectores.json.
 */

export type LatLon = { lat: number; lon: number };
/** Par [lat, lon], a forma das linhas de rota dentro da app. */
export type Par = [number, number];
/** Caixa [oeste, sul, este, norte] em graus. */
export type Caixa = [number, number, number, number];

export const RAIO_TERRA_M = 6371008.8;
const RAD = Math.PI / 180;

/** Distância em metros pela fórmula de haversine. */
export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Rumo inicial de a para b, em graus de 0 a 360 (0 é norte, 90 é este). */
export function rumo(a: LatLon, b: LatLon): number {
  const f1 = a.lat * RAD, f2 = b.lat * RAD, dl = (b.lon - a.lon) * RAD;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** Diferença mínima entre dois rumos, de 0 a 180 graus. */
export function difRumo(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return d;
}

/** Ponto a uma distância e rumo dados. */
export function destino(p: LatLon, rumoGraus: number, distM: number): LatLon {
  const d = distM / RAIO_TERRA_M, t = rumoGraus * RAD, f1 = p.lat * RAD, l1 = p.lon * RAD;
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
  return { lat: f2 / RAD, lon: ((l2 / RAD + 540) % 360) - 180 };
}

export type Projeccao = {
  /** Distância do ponto à linha, em metros. */
  distM: number;
  /** Segmento mais próximo (de i a i+1). */
  indice: number;
  /** Posição no segmento, de 0 a 1. */
  t: number;
  /** Ponto da linha mais próximo. */
  ponto: LatLon;
  /** Metros percorridos desde o início da linha até ao ponto projectado. */
  percorridoM: number;
};

/**
 * Projecta um ponto na polilinha (plano local equirectangular, bom para distâncias de rota). Devolve null para
 * linhas vazias.
 */
export function projectar(p: LatLon, linha: Par[]): Projeccao | null {
  if (!linha.length) return null;
  if (linha.length === 1) return { distM: haversineM(p, { lat: linha[0][0], lon: linha[0][1] }), indice: 0, t: 0, ponto: { lat: linha[0][0], lon: linha[0][1] }, percorridoM: 0 };
  const kx = Math.cos(p.lat * RAD) * RAD * RAIO_TERRA_M, ky = RAD * RAIO_TERRA_M;
  let melhor: Projeccao | null = null;
  let acumulado = 0;
  for (let i = 0; i < linha.length - 1; i++) {
    const [la, lo] = linha[i], [lb, lob] = linha[i + 1];
    const ax = (lo - p.lon) * kx, ay = (la - p.lat) * ky, bx = (lob - p.lon) * kx, by = (lb - p.lat) * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? -(ax * dx + ay * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + t * dx, qy = ay + t * dy;
    const d = Math.sqrt(qx * qx + qy * qy);
    const seg = Math.sqrt(l2);
    if (!melhor || d < melhor.distM) {
      melhor = { distM: d, indice: i, t, ponto: { lat: la + t * (lb - la), lon: lo + t * (lob - lo) }, percorridoM: acumulado + t * seg };
    }
    acumulado += seg;
  }
  return melhor;
}

/** Comprimento de uma polilinha em metros. */
export function comprimentoM(linha: Par[]): number {
  let s = 0;
  for (let i = 1; i < linha.length; i++) s += haversineM({ lat: linha[i - 1][0], lon: linha[i - 1][1] }, { lat: linha[i][0], lon: linha[i][1] });
  return s;
}

/** Descodifica uma polilinha codificada (algoritmo da Google), precisão 5 (OSRM por omissão) ou 6 (Valhalla). */
export function descodificarPolilinha(s: string, precisao = 5): Par[] {
  const f = 10 ** precisao;
  const out: Par[] = [];
  let i = 0, lat = 0, lon = 0;
  while (i < s.length) {
    for (const k of [0, 1]) {
      let shift = 0, res = 0, b: number;
      do {
        if (i >= s.length) return out;
        b = s.charCodeAt(i++) - 63;
        res |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    out.push([lat / f, lon / f]);
  }
  return out;
}

/** Codifica pares [lat, lon] como polilinha (inverso de descodificarPolilinha). */
export function codificarPolilinha(pts: Par[], precisao = 5): string {
  const f = 10 ** precisao;
  let pLat = 0, pLon = 0, out = '';
  const enc = (v: number) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (x >= 0x20) { s += String.fromCharCode((0x20 | (x & 0x1f)) + 63); x >>= 5; }
    return s + String.fromCharCode(x + 63);
  };
  for (const [la, lo] of pts) {
    const a = Math.round(la * f), b = Math.round(lo * f);
    out += enc(a - pLat) + enc(b - pLon);
    pLat = a; pLon = b;
  }
  return out;
}

// ------------------------------------------------------------------ mosaicos e escala (Web Mercator)

export const MAX_LAT_MERCATOR = 85.05112878;

export function lonParaX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}
export function latParaY(lat: number, z: number): number {
  const l = Math.max(-MAX_LAT_MERCATOR, Math.min(MAX_LAT_MERCATOR, lat)) * RAD;
  return Math.floor(((1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2) * 2 ** z);
}

/** Intervalo de mosaicos x e y que cobrem a caixa num nível. */
export function mosaicosNaCaixa(c: Caixa, z: number): { x0: number; x1: number; y0: number; y1: number; total: number } {
  const n = 2 ** z - 1;
  const x0 = Math.max(0, lonParaX(c[0], z)), x1 = Math.min(n, lonParaX(c[2], z));
  const y0 = Math.max(0, latParaY(c[3], z)), y1 = Math.min(n, latParaY(c[1], z));
  const total = x1 >= x0 && y1 >= y0 ? (x1 - x0 + 1) * (y1 - y0 + 1) : 0;
  return { x0, x1, y0, y1, total };
}

/** Metros no terreno por píxel do ecrã (píxel CSS de mosaicos de 256) numa latitude e nível. */
export function metrosPorPixel(lat: number, z: number): number {
  // Web Mercator usa o raio equatorial do WGS 84.
  return (Math.cos(lat * RAD) * 2 * Math.PI * 6378137) / (256 * 2 ** z);
}

/** Caixa à volta de um ponto, com um raio em quilómetros. */
export function caixaEmVolta(p: LatLon, raioKm: number): Caixa {
  const dLat = raioKm / 111.32;
  const dLon = raioKm / (111.32 * Math.max(0.01, Math.cos(p.lat * RAD)));
  return [p.lon - dLon, p.lat - dLat, p.lon + dLon, p.lat + dLat];
}

export const dentroDaCaixa = (p: LatLon, c: Caixa) => p.lon >= c[0] && p.lon <= c[2] && p.lat >= c[1] && p.lat <= c[3];

// ------------------------------------------------------------------ texto

/** "350 m", "1,2 km", "12 km". */
export function fmtDistancia(m: number): string {
  if (!Number.isFinite(m) || m < 0) return '';
  if (m < 1000) return `${Math.max(0, Math.round(m / (m < 100 ? 5 : 10)) * (m < 100 ? 5 : 10))} m`;
  const km = m / 1000;
  return km < 10 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km)} km`;
}

/** Escala legível de um píxel: "1 px = 3 cm", "1 px = 1,2 m", "1 px = 150 m". */
export function fmtEscala(mpp: number): string {
  if (!Number.isFinite(mpp) || mpp <= 0) return '';
  if (mpp < 1) return `1 px = ${Math.max(1, Math.round(mpp * 100))} cm`;
  if (mpp < 10) return `1 px = ${mpp.toFixed(1).replace('.', ',')} m`;
  if (mpp < 1000) return `1 px = ${Math.round(mpp)} m`;
  return `1 px = ${(mpp / 1000).toFixed(1).replace('.', ',')} km`;
}
