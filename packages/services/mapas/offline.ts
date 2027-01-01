/*
 * Mapas sem rede: zonas para descarregar, conta de mosaicos, estimativa do tamanho e divisão em partes que
 * cumprem os termos do OpenFreeMap (openfreemap.org/tos, lidos a 01/01/2027): cada descarga tem no máximo
 * 3000 mosaicos e 50 MB, no máximo 4 pedidos em paralelo, agente próprio da app, e cada parte começa por um
 * toque da pessoa. Os mosaicos ficam num ficheiro MBTiles (SQLite) no telefone.
 */
import { caixaEmVolta, mosaicosNaCaixa, type Caixa, type LatLon } from './geo';

export const LIMITE_MOSAICOS = 3000;
export const LIMITE_BYTES = 50 * 1024 * 1024;
export const PARALELO_MAX = 4;
/** Os mosaicos vectoriais do OpenFreeMap vão até ao nível 14; acima disso o mapa amplia-os (sem perder nitidez). */
export const NIVEL_MAX_DADOS = 14;

export type Zona = { id: string; nome: string; caixa: Caixa; centro: LatLon };

const zona = (id: string, nome: string, centro: LatLon, raioKm: number): Zona => ({ id, nome, centro, caixa: caixaEmVolta(centro, raioKm) });

/**
 * Zonas sugeridas. Cidades com um raio à volta do centro (as caixas das províncias não estão aqui porque não
 * temos limites oficiais confirmados depois da divisão administrativa de 2024); para outra zona, a pessoa
 * descarrega a parte visível do mapa.
 */
export const ZONAS: Zona[] = [
  zona('luanda', 'Luanda (centro, Maianga, Ingombota, Talatona)', { lat: -8.8383, lon: 13.2344 }, 9),
  zona('luanda-grande', 'Grande Luanda (Viana, Cacuaco, Kilamba, Camama)', { lat: -8.92, lon: 13.3 }, 22),
  zona('kilamba', 'Centralidade do Kilamba', { lat: -8.995, lon: 13.27 }, 4),
  zona('benguela-lobito', 'Benguela e Lobito', { lat: -12.45, lon: 13.5 }, 18),
  zona('huambo', 'Huambo', { lat: -12.776, lon: 15.739 }, 8),
  zona('lubango', 'Lubango', { lat: -14.917, lon: 13.492 }, 8),
  zona('cabinda', 'Cabinda', { lat: -5.55, lon: 12.2 }, 7),
  zona('malanje', 'Malanje', { lat: -9.54, lon: 16.34 }, 6),
  zona('angola', 'Angola, vista geral (estradas principais e cidades)', { lat: -11.2, lon: 17.9 }, 760),
];

/** Níveis que cada zona descarrega: as grandes param mais cedo para caber no telefone. */
export function niveisPorOmissao(c: Caixa): [number, number] {
  const largura = Math.max(c[2] - c[0], c[3] - c[1]);
  if (largura > 5) return [0, 8];
  if (largura > 1) return [0, 12];
  return [0, NIVEL_MAX_DADOS];
}

/** Bytes médios de um mosaico vectorial por nível: estimativa por cima (cidade densa); a app mostra o tamanho real no fim. */
export function bytesMedios(z: number, urbano = true): number {
  const base = z <= 5 ? 45_000 : z <= 8 ? 30_000 : z <= 11 ? 22_000 : z <= 13 ? 18_000 : 26_000;
  return Math.round(base * (urbano ? 1 : 0.35));
}

export type Estimativa = { mosaicos: number; bytes: number; porNivel: { z: number; mosaicos: number }[] };

export function estimar(c: Caixa, zMin: number, zMax: number, urbano = true): Estimativa {
  const porNivel: { z: number; mosaicos: number }[] = [];
  let mosaicos = 0, bytes = 0;
  for (let z = zMin; z <= zMax; z++) {
    const n = mosaicosNaCaixa(c, z).total;
    porNivel.push({ z, mosaicos: n });
    mosaicos += n;
    bytes += n * bytesMedios(z, urbano);
  }
  return { mosaicos, bytes, porNivel };
}

export type Parte = { caixa: Caixa; zMin: number; zMax: number; mosaicos: number; bytes: number };

/**
 * Divide a descarga em partes dentro dos limites. Os níveis baixos (poucos mosaicos) vão numa parte própria; a
 * caixa dos níveis altos parte-se em quatro até cada pedaço caber. Os mosaicos nas bordas repetem-se entre
 * partes vizinhas, por isso a soma pode passar um pouco o total.
 */
export function planear(c: Caixa, zMin: number, zMax: number, urbano = true): Parte[] {
  const partes: Parte[] = [];
  let zBaixo = zMin;
  // Níveis baixos juntos enquanto couberem numa parte.
  let corte = zMin;
  while (corte <= zMax) {
    const e = estimar(c, zMin, corte, urbano);
    if (e.mosaicos > LIMITE_MOSAICOS || e.bytes > LIMITE_BYTES) break;
    corte++;
  }
  if (corte > zMin) {
    const e = estimar(c, zMin, corte - 1, urbano);
    partes.push({ caixa: c, zMin, zMax: corte - 1, mosaicos: e.mosaicos, bytes: e.bytes });
    zBaixo = corte;
  }
  const dividir = (cx: Caixa, z0: number, z1: number, fundo: number) => {
    const e = estimar(cx, z0, z1, urbano);
    if (e.mosaicos <= LIMITE_MOSAICOS && e.bytes <= LIMITE_BYTES) { if (e.mosaicos > 0) partes.push({ caixa: cx, zMin: z0, zMax: z1, mosaicos: e.mosaicos, bytes: e.bytes }); return; }
    if (z0 < z1 && fundo > 0 && estimar(cx, z0, z0, urbano).mosaicos <= LIMITE_MOSAICOS / 4) {
      // Primeiro separa níveis; só depois parte a caixa.
      dividir(cx, z0, z0, fundo);
      dividir(cx, z0 + 1, z1, fundo);
      return;
    }
    if (fundo <= 0) return;
    const mx = (cx[0] + cx[2]) / 2, my = (cx[1] + cx[3]) / 2;
    for (const q of [[cx[0], cx[1], mx, my], [mx, cx[1], cx[2], my], [cx[0], my, mx, cx[3]], [mx, my, cx[2], cx[3]]] as Caixa[]) dividir(q, z0, z1, fundo - 1);
  };
  if (zBaixo <= zMax) dividir(c, zBaixo, zMax, 12);
  return partes;
}

/** Linha do MBTiles (esquema TMS: a linha conta de baixo para cima). */
export const linhaTms = (y: number, z: number) => 2 ** z - 1 - y;

/** Lista os mosaicos de uma parte, do nível mais baixo para o mais alto. */
export function* mosaicosDaParte(p: Parte): Generator<[number, number, number]> {
  for (let z = p.zMin; z <= p.zMax; z++) {
    const r = mosaicosNaCaixa(p.caixa, z);
    for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) yield [z, x, y];
  }
}

/** "12 MB", "850 kB", "1,4 GB". */
export function fmtBytes(b: number): string {
  if (!Number.isFinite(b) || b < 0) return '';
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} kB`;
  if (b < 1024 ** 3) return `${Math.round(b / 1024 ** 2)} MB`;
  return `${(b / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
}

export type PacoteGuardado = { id: string; nome: string; caixa: Caixa; zMin: number; zMax: number; mosaicos: number; bytes: number; criado: number; partesFeitas: number; partesTotal: number; comPesquisa: boolean; comRotas: boolean };

/** Há mosaicos sem rede para este ponto e nível (os níveis acima do máximo usam o do máximo). */
export function cobre(p: PacoteGuardado, ponto: LatLon, z: number): boolean {
  return ponto.lon >= p.caixa[0] && ponto.lon <= p.caixa[2] && ponto.lat >= p.caixa[1] && ponto.lat <= p.caixa[3] && z >= p.zMin && p.partesFeitas >= p.partesTotal;
}

// ------------------------------------------------------------------ rotas guardadas

export type RotaGuardada<R> = { chave: string; at: number; rotas: R[] };
export const MAX_ROTAS_GUARDADAS = 30;

/** Chave de uma rota: modo, evitamentos e pontos arredondados a cerca de 100 m. */
export function chaveRota(modo: string, pontos: LatLon[], evitar: object = {}): string {
  const e = Object.entries(evitar).filter(([, v]) => v).map(([k]) => k).sort().join('+');
  return `${modo}|${e}|${pontos.map((p) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`).join(';')}`;
}

/** Junta uma rota à lista guardada: a mais recente primeiro, sem repetidas, até ao máximo. */
export function guardarRota<R>(lista: RotaGuardada<R>[], chave: string, rotas: R[], agora = Date.now()): RotaGuardada<R>[] {
  return [{ chave, at: agora, rotas }, ...lista.filter((r) => r.chave !== chave)].slice(0, MAX_ROTAS_GUARDADAS);
}
