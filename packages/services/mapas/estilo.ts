/*
 * Estilo do mapa na marca FDE/AI: preto e osso, linhas finas, nomes em português (name:pt, depois name) e o
 * vermelho guardado para a rota e o lugar escolhido (nunca para o próprio mapa). Esquema OpenMapTiles, o dos
 * mosaicos do OpenFreeMap. As cores vêm do tema da pessoa e misturam-se aqui: nenhuma cor do mapa está escrita à
 * mão num ecrã. O mesmo estilo serve o motor da WebView (OpenLayers) e o motor nativo (MapLibre), que junta os
 * edifícios em 3D.
 */
import { VECTOR } from './fontes';

export type Cores = { bg: string; ink: string; muted: string; line: string; accent: string; dark: boolean };

function rgb(h: string): [number, number, number] {
  let s = h.replace('#', '').trim();
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [0, 0, 0];
}
/** Mistura a com b na proporção t (0 é a, 1 é b), em hexadecimal. */
export function misturar(a: string, b: string, t: number): string {
  const x = rgb(a), y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join('')}`;
}

export type OpcoesEstilo = { tresD?: boolean; fonteUrl?: string; tiles?: string[]; nivelMaxDados?: number };

const NOME = ['coalesce', ['get', 'name:pt'], ['get', 'name_int'], ['get', 'name']];
const interp = (pares: [number, number][]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...pares.flat()];

/** Paleta do mapa a partir das cores do tema. */
export function paleta(c: Cores) {
  const m = (t: number) => misturar(c.bg, c.ink, t);
  return {
    fundo: c.bg,
    agua: c.dark ? misturar(c.bg, '#2a3440', 0.55) : misturar(c.bg, '#9fb4c4', 0.55),
    verde: c.dark ? misturar(c.bg, '#27352a', 0.6) : misturar(c.bg, '#c9d3bd', 0.7),
    edificio: m(c.dark ? 0.1 : 0.08),
    edificioLinha: m(c.dark ? 0.16 : 0.14),
    via: c.dark ? m(0.2) : misturar(c.bg, '#ffffff', 0.9),
    viaPrincipal: c.dark ? m(0.3) : '#ffffff',
    contorno: m(c.dark ? 0.08 : 0.26),
    caminho: m(0.3),
    ferrovia: m(0.35),
    fronteira: m(0.45),
    texto: c.ink,
    textoSuave: c.muted,
    halo: c.bg,
    destaque: c.accent,
  };
}

/** Estilo completo (especificação de estilo do MapLibre, versão 8). */
export function estiloMarca(c: Cores, o: OpcoesEstilo = {}) {
  const p = paleta(c);
  const fonte = o.tiles ? { type: 'vector', tiles: o.tiles, maxzoom: o.nivelMaxDados ?? VECTOR.nivelMax } : { type: 'vector', url: o.fonteUrl ?? VECTOR.url };
  const texto = (cor = p.texto) => ({ 'text-color': cor, 'text-halo-color': p.halo, 'text-halo-width': 1.4 });
  const viaLarg = (min: number, max: number) => interp([[10, min], [18, max], [22, max * 6]]);
  const classes = (...cs: string[]) => ['match', ['get', 'class'], cs, true, false];
  const layers: unknown[] = [
    { id: 'fundo', type: 'background', paint: { 'background-color': p.fundo } },
    { id: 'verde', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: classes('wood', 'grass', 'farmland', 'wetland'), paint: { 'fill-color': p.verde, 'fill-opacity': 0.7 } },
    { id: 'parques', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': p.verde } },
    { id: 'usos', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: classes('cemetery', 'pitch', 'stadium', 'playground'), paint: { 'fill-color': p.verde, 'fill-opacity': 0.5 } },
    { id: 'agua', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': p.agua } },
    { id: 'rios', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': p.agua, 'line-width': interp([[8, 0.5], [18, 4]]) } },
    { id: 'pistas', type: 'line', source: 'omt', 'source-layer': 'aeroway', minzoom: 11, paint: { 'line-color': p.via, 'line-width': interp([[11, 2], [18, 40]]) } },
    o.tresD
      ? { id: 'edificios-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-extrusion-color': p.edificio, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.85 } }
      : { id: 'edificios', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': p.edificio, 'fill-outline-color': p.edificioLinha } },
    { id: 'caminhos', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14, filter: classes('path', 'track'), paint: { 'line-color': p.caminho, 'line-width': interp([[14, 0.5], [20, 2]]), 'line-dasharray': [2, 2] } },
    { id: 'vias-contorno', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: classes('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.contorno, 'line-width': viaLarg(1.6, 16) } },
    { id: 'vias-menores-contorno', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14, filter: classes('minor', 'service'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.contorno, 'line-width': viaLarg(1, 11) } },
    { id: 'vias-menores', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12, filter: classes('minor', 'service'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.via, 'line-width': viaLarg(0.6, 9) } },
    { id: 'vias', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: classes('secondary', 'tertiary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.via, 'line-width': viaLarg(1, 13) } },
    { id: 'vias-principais', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: classes('motorway', 'trunk', 'primary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.viaPrincipal, 'line-width': viaLarg(1.2, 14) } },
    { id: 'ferrovia', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: classes('rail', 'transit'), paint: { 'line-color': p.ferrovia, 'line-width': interp([[10, 0.6], [18, 2]]), 'line-dasharray': [3, 3] } },
    { id: 'fronteiras', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4], paint: { 'line-color': p.fronteira, 'line-width': 0.8, 'line-dasharray': [4, 2] } },
    { id: 'nomes-agua', type: 'symbol', source: 'omt', 'source-layer': 'water_name', layout: { 'text-field': NOME, 'text-font': ['Noto Sans Italic'], 'text-size': 12 }, paint: texto(p.textoSuave) },
    { id: 'nomes-vias', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13, layout: { 'symbol-placement': 'line', 'text-field': NOME, 'text-font': ['Noto Sans Regular'], 'text-size': interp([[13, 10], [18, 13], [22, 16]]) }, paint: texto() },
    { id: 'numeros', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 17, layout: { 'text-field': ['get', 'housenumber'], 'text-font': ['Noto Sans Regular'], 'text-size': 10 }, paint: texto(p.textoSuave) },
    { id: 'lugares-poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: ['<=', ['get', 'rank'], 20], layout: { 'text-field': NOME, 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-max-width': 8 }, paint: texto(p.textoSuave) },
    { id: 'bairros', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 11, filter: classes('suburb', 'neighbourhood', 'quarter', 'village', 'hamlet'), layout: { 'text-field': NOME, 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-transform': 'uppercase', 'text-letter-spacing': 0.2 }, paint: texto(p.textoSuave) },
    { id: 'cidades', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: classes('city', 'town'), layout: { 'text-field': NOME, 'text-font': ['Noto Sans Bold'], 'text-size': interp([[4, 11], [12, 18]]) }, paint: texto() },
    { id: 'paises', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 7, filter: classes('country'), layout: { 'text-field': NOME, 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-transform': 'uppercase', 'text-letter-spacing': 0.2 }, paint: texto() },
  ];
  return { version: 8, name: c.dark ? 'FDAIE escuro' : 'FDAIE claro', sources: { omt: fonte }, layers };
}

/** Nomes das camadas do estilo (para testes e para o motor ligar e desligar grupos). */
export const camadasDe = (s: { layers: unknown[] }) => s.layers.map((l) => (l as { id: string }).id);
