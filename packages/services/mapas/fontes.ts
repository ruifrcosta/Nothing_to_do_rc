/*
 * Fontes do mapa, com licença e limite de pormenor de cada uma. Sem chaves. Termos lidos a 01/01/2027
 * (ver docs/MAPAS.md): o que não pudemos confirmar fica desligado ou como endereço configurável.
 *
 * Esri World Imagery NÃO entra: os termos da Esri pedem subscrição ArcGIS e proíbem recolher mosaicos e guardá-los
 * fora dos pacotes da Esri.
 */
import { metrosPorPixel, fmtEscala } from './geo';

export type Fonte = {
  id: string;
  nome: string;
  tipo: 'vector' | 'raster' | 'relevo';
  url: string;
  /** Nível mais alto com dados próprios; acima disso o mapa amplia o último nível. */
  nivelMax: number;
  atribuicao: string;
  licenca: string;
  /** Só uso não comercial (a app avisa e deixa desligar). */
  naoComercial?: boolean;
};

export const VECTOR: Fonte = {
  id: 'openfreemap', nome: 'Mapa', tipo: 'vector', url: 'https://tiles.openfreemap.org/planet', nivelMax: 14,
  atribuicao: '© OpenMapTiles, dados © colaboradores do OpenStreetMap', licenca: 'ODbL (dados), BSD e CC BY (esquema OpenMapTiles); OpenFreeMap sem chave',
};

/** Blue Marble da NASA (GIBS): imagem sem nuvens de todo o planeta, 500 m por píxel (nível 8). */
export const SATELITE_GIBS: Fonte = {
  id: 'gibs', nome: 'Satélite global (NASA)', tipo: 'raster', nivelMax: 8,
  url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
  atribuicao: "Imagem dos serviços GIBS da NASA (Global Imagery Browse Services), parte do ESDIS", licenca: 'Dados abertos da NASA, com menção da origem',
};

/** Sentinel-2 cloudless da EOX: cerca de 10 m por píxel (nível 14), só para uso não comercial. */
export const SATELITE_EOX: Fonte = {
  id: 'eox', nome: 'Satélite 10 m (EOX Sentinel-2)', tipo: 'raster', nivelMax: 14, naoComercial: true,
  url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg',
  atribuicao: 'EOxCloudless https://cloudless.eox.at por EOX IT Services GmbH (contém dados Copernicus Sentinel modificados, 2023)',
  licenca: 'CC BY-NC-SA 4.0: uso não comercial; uso comercial pede licença da EOX',
};

/** Relevo: mosaicos de altitude Terrarium (Mapzen, Registo de Dados Abertos da AWS), sombreado no telefone. */
export const RELEVO: Fonte = {
  id: 'terrarium', nome: 'Relevo', tipo: 'relevo', nivelMax: 15,
  url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  atribuicao: 'Altitude: Mapzen Terrain Tiles (SRTM, GMTED, ETOPO1 e outras fontes)', licenca: 'Dados abertos com atribuição das fontes',
};

export const FONTES_SATELITE = [SATELITE_GIBS, SATELITE_EOX];

/** Nível mais alto de ampliação da app. Um píxel do ecrã cobre então cerca de 2 cm no equador. */
export const ZOOM_MAX = 24;

export type Detalhe = { ampliado: boolean; nivelDados: number; mpp: number; texto: string };

/**
 * Pormenor no nível actual: se o mapa já está a ampliar o último nível com dados, diz até onde há dados.
 * Os vectores ampliados continuam nítidos; as imagens de satélite ficam desfocadas.
 */
export function detalhe(z: number, lat: number, fonte: Fonte = VECTOR): Detalhe {
  const mpp = metrosPorPixel(lat, z);
  const ampliado = z > fonte.nivelMax + 0.5;
  const mppDados = metrosPorPixel(lat, fonte.nivelMax);
  const base = fmtEscala(mpp);
  const texto = !ampliado ? base
    : fonte.tipo === 'vector' ? `${base}. Pormenor máximo disponível: linhas do nível ${fonte.nivelMax}, ampliadas`
      : `${base}. Pormenor máximo disponível: imagem de ${fmtEscala(mppDados).replace('1 px = ', '')} por píxel, ampliada`;
  return { ampliado, nivelDados: Math.min(Math.floor(z), fonte.nivelMax), mpp, texto };
}

/** Texto de atribuição das camadas visíveis, sem repetidos. */
export function atribuicoes(fontes: Fonte[]): string {
  return [...new Set(fontes.map((f) => f.atribuicao))].join('. ');
}
