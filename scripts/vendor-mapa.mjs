// Gera apps/mapas/vendor/openlayers.ts com o OpenLayers e o ol-mapbox-style (licença BSD-2) embutidos.
// O mapa deixa de depender de CDNs e desenha os mosaicos vectoriais do OpenFreeMap em Canvas 2D, sem WebGL.
// Correr depois de actualizar as versões: node scripts/vendor-mapa.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const ol = readFileSync('node_modules/ol/dist/ol.js', 'utf8');
const olms = readFileSync('node_modules/ol-mapbox-style/dist/olms.js', 'utf8');
for (const [n, s] of [['ol', ol], ['olms', olms]]) if (/<\/script/i.test(s)) throw new Error(`${n} contém </script>`);
const vOl = JSON.parse(readFileSync('node_modules/ol/package.json', 'utf8')).version;
const vOlms = JSON.parse(readFileSync('node_modules/ol-mapbox-style/package.json', 'utf8')).version;
const out = `/* eslint-disable */
// Gerado por scripts/vendor-mapa.mjs. Não editar à mão.
// OpenLayers ${vOl} (BSD-2-Clause, OpenLayers Contributors) e ol-mapbox-style ${vOlms} (BSD-2-Clause, ol-mapbox-style contributors).
export const OL_VERSION = ${JSON.stringify(vOl)};
export const OLMS_VERSION = ${JSON.stringify(vOlms)};
export const OL_JS: string = ${JSON.stringify(ol)};
export const OLMS_JS: string = ${JSON.stringify(olms)};
`;
writeFileSync('apps/mapas/vendor/openlayers.ts', out);
console.log(`openlayers.ts: ${(out.length / 1048576).toFixed(2)} MB`);
