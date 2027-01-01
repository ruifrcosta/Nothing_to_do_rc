import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { estiloMarca } from '@nothing/services/mapas/estilo';
import { ZOOM_MAX } from '@nothing/services/mapas/fontes';
import { MOTOR_NATIVO } from './config';
import { MapView, type MapHandle, type MapProps } from './MapView';

/*
 * Motor nativo (MapLibre Native pelo @maplibre/maplibre-react-native 11, só a nova arquitectura): edifícios em 3D
 * (fill-extrusion com render_height do OpenMapTiles), inclinação e desenho na GPU, fora da WebView. Fica atrás de
 * EXPO_PUBLIC_MAPAS_MOTOR=nativo e só arranca se o pacote estiver instalado; sem ele (o caso de hoje) usa o
 * motor da WebView. Instalar: npx expo install @maplibre/maplibre-react-native e o plugin no app.json
 * (docs/MAPAS.md). Precisa de ser experimentado no telefone antes de passar a omissão, por causa das falhas de
 * gráficos vistas em alguns Samsung.
 */
let ML: any = null;
try {
  // Dependência opcional: o Metro aceita require dentro de try sem o pacote instalado.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ML = MOTOR_NATIVO ? require('@maplibre/maplibre-react-native') : null;
} catch { ML = null; }

export const temMotorNativo = () => !!ML?.Map;

const Nativo = forwardRef<MapHandle, MapProps>(function Nativo(p, ref) {
  const { theme } = useTheme();
  const cam = useRef<any>(null);
  const estilo = useMemo(() => JSON.stringify(estiloMarca({ bg: theme.bg, ink: theme.ink, muted: theme.muted, line: theme.line, accent: theme.accent, dark: theme.mode === 'dark' }, { tresD: true })),
    [theme.bg, theme.ink, theme.muted, theme.line, theme.accent, theme.mode]);
  useImperativeHandle(ref, () => ({
    flyTo: (c, z) => cam.current?.flyTo?.({ center: [c.lon, c.lat], zoom: z, duration: 700 }),
    fit: (pts) => { if (!pts.length) return; const lons = pts.map((x) => x.lon), lats = pts.map((x) => x.lat); cam.current?.fitBounds?.([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], { padding: { top: 48, right: 48, bottom: 48, left: 48 }, duration: 700 }); },
    seguir: (c, rumo, z) => cam.current?.easeTo?.({ center: [c.lon, c.lat], bearing: rumo ?? undefined, pitch: 50, zoom: z, duration: 600 }),
    norte: () => cam.current?.easeTo?.({ bearing: 0, pitch: 0, duration: 300 }),
    zoom: () => {},
  }), []);
  const rotas = p.rotas ?? (p.route ? [{ linha: p.route, principal: true, id: 0 }] : []);
  const geo = {
    type: 'FeatureCollection',
    features: rotas.map((r) => ({ type: 'Feature', properties: { principal: r.principal, id: r.id }, geometry: { type: 'LineString', coordinates: r.linha.map(([la, lo]) => [lo, la]) } })),
  };
  const pontos = {
    type: 'FeatureCollection',
    features: (p.markers ?? []).map((m, i) => ({ type: 'Feature', properties: { i, sel: p.selected === i }, geometry: { type: 'Point', coordinates: [m.lon, m.lat] } })),
  };
  const { Map, Camera, GeoJSONSource, Layer, NativeUserLocation } = ML;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Map style={StyleSheet.absoluteFill} mapStyle={estilo} attributionEnabled logoEnabled={false} maxZoomLevel={ZOOM_MAX}
        onPress={() => p.onTapMap?.()} onLongPress={(e: any) => { const c = e?.geometry?.coordinates ?? e?.nativeEvent?.lngLat; if (c) p.onLongPress?.({ lat: c[1], lon: c[0] }); }}>
        <Camera ref={cam} initialViewState={{ center: [p.center.lon, p.center.lat], zoom: p.zoom ?? 13 }} />
        {NativeUserLocation ? <NativeUserLocation /> : null}
        <GeoJSONSource id="rotas" data={geo}>
          <Layer id="rotas-halo" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': theme.bg, 'line-width': 10 }} />
          <Layer id="rotas-linha" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['case', ['get', 'principal'], theme.accent, theme.muted], 'line-width': 6 }} />
        </GeoJSONSource>
        <GeoJSONSource id="lugares" data={pontos} onPress={(e: any) => { const i = e?.features?.[0]?.properties?.i; if (typeof i === 'number') p.onSelect?.(i); }}>
          <Layer id="lugares-pontos" type="circle" paint={{ 'circle-radius': ['case', ['get', 'sel'], 9, 6], 'circle-color': ['case', ['get', 'sel'], theme.ink, theme.accent], 'circle-stroke-color': theme.bg, 'circle-stroke-width': 2 }} />
        </GeoJSONSource>
      </Map>
    </View>
  );
});

/** Mapa com o motor escolhido: nativo se ligado e instalado, senão o da WebView. */
export const Mapa = forwardRef<MapHandle, MapProps>(function Mapa(p, ref) {
  return temMotorNativo() ? <Nativo ref={ref} {...p} /> : <MapView ref={ref} {...p} />;
});
