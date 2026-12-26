import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;
import { useTheme } from '../../core/theme';
import { T } from '../../ui/kit';

/*
 * Mapa real do NOTHING: Leaflet numa WebView, com mosaicos CARTO (claro ou escuro conforme o tema)
 * sobre dados do OpenStreetMap. Marcadores em pontos na cor de destaque, a posição da pessoa,
 * e uma rota desenhada quando existe. Toque num marcador devolve o índice ao ecrã.
 */

export type Marker = { lat: number; lon: number; label: string };
type Props = {
  center: { lat: number; lon: number };
  me?: { lat: number; lon: number } | null;
  markers?: Marker[];
  route?: [number, number][] | null;
  zoom?: number;
  height?: number | `${number}%`;
  onSelect?: (index: number) => void;
};

function html(dark: boolean, accent: string, ink: string) {
  const tiles = dark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#m{height:100%;margin:0;background:${dark ? '#0A0A0A' : '#EEEEEB'}}
.leaflet-control-attribution{font:10px sans-serif;background:${dark ? 'rgba(10,10,10,.6)' : 'rgba(255,255,255,.7)'}!important;color:${dark ? '#8A8A8A' : '#555'}}
.leaflet-control-attribution a{color:inherit}
.leaflet-control-zoom a{background:${dark ? '#161616' : '#fff'};color:${ink};border-color:${dark ? '#2E2E2E' : '#D6D6D2'}}
.me{width:16px;height:16px;border-radius:8px;background:${accent};box-shadow:0 0 0 6px ${accent}33}
.pin{width:14px;height:14px;border-radius:7px;background:${ink};border:2px solid ${accent}}
.pin.sel{width:20px;height:20px;border-radius:10px;background:${accent};border-color:${ink}}</style></head>
<body><div id="m"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var map=L.map('m',{zoomControl:true,attributionControl:true}).setView([-8.8383,13.2344],13);
L.tileLayer('${tiles}',{maxZoom:19,subdomains:'abcd',attribution:'© OpenStreetMap © CARTO'}).addTo(map);
var layer=L.layerGroup().addTo(map),me=null,route=null;
function post(o){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o));}
window.setData=function(d){
  layer.clearLayers();
  if(me){map.removeLayer(me);me=null}
  if(route){map.removeLayer(route);route=null}
  var pts=[];
  (d.markers||[]).forEach(function(m,i){
    var mk=L.marker([m.lat,m.lon],{icon:L.divIcon({className:'',html:'<div class="pin'+(d.markers.length===1?' sel':'')+'"></div>',iconSize:[20,20],iconAnchor:[10,10]})}).addTo(layer);
    mk.bindTooltip(m.label,{direction:'top',offset:[0,-8]});
    mk.on('click',function(){post({type:'select',index:i})});
    pts.push([m.lat,m.lon]);
  });
  if(d.me){me=L.marker([d.me.lat,d.me.lon],{icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:[16,16],iconAnchor:[8,8]})}).addTo(map);pts.push([d.me.lat,d.me.lon]);}
  if(d.route&&d.route.length){route=L.polyline(d.route,{color:'${accent}',weight:5,opacity:.9}).addTo(map);pts=pts.concat(d.route);}
  if(pts.length>1){map.fitBounds(pts,{padding:[40,40],maxZoom:16})}else{map.setView([d.center.lat,d.center.lon],d.zoom||14)}
};
post({type:'ready'});
</script></body></html>`;
}

export function MapView({ center, me, markers = [], route, zoom, height = 320, onSelect }: Props) {
  const { theme } = useTheme();
  const ref = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const source = useMemo(() => ({ html: html(theme.mode === 'dark', theme.accent, theme.ink), baseUrl: 'https://nothing.local/' }), [theme.mode, theme.accent, theme.ink]);
  const data = JSON.stringify({ center, me, markers, route, zoom });
  useEffect(() => {
    if (ready) ref.current?.injectJavaScript(`window.setData(${data});true;`);
  }, [ready, data]);
  return (
    <View style={{ height, borderRadius: 28, overflow: 'hidden', backgroundColor: theme.card }} accessibilityLabel={`Mapa com ${markers.length} lugares`}>
      {failed ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <T muted style={{ textAlign: 'center' }}>Sem ligação para carregar o mapa. Os resultados continuam na lista abaixo.</T>
        </View>
      ) : (
        <WebView
          ref={ref}
          source={source}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          onMessage={(e: { nativeEvent: { data: string } }) => {
            try {
              const m = JSON.parse(e.nativeEvent.data);
              if (m.type === 'ready') setReady(true);
              if (m.type === 'select' && typeof m.index === 'number') onSelect?.(m.index);
            } catch {}
          }}
          onError={() => setFailed(true)}
          onHttpError={() => {}}
          style={{ backgroundColor: 'transparent' }}
          nestedScrollEnabled
        />
      )}
    </View>
  );
}
