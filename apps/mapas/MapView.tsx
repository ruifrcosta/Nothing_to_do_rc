import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { useTheme } from '@nothing/core/theme';
import { Button, T } from '@nothing/ui/kit';
import { openInside } from '@nothing/core/openInside';
import { OLMS_JS, OL_JS } from './vendor/openlayers';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;

/*
 * Mapa do NOTHING: OpenLayers numa WebView, com os estilos vectoriais públicos do OpenFreeMap
 * (sem chave, sem registo, sem cookies). Positron no tema claro, Dark no escuro.
 * Desenha em Canvas 2D, sem WebGL: o WebGL na WebView corre dentro do processo da app e, em alguns
 * telefones (por exemplo Samsung com Android 16 ou superior), um erro do controlador gráfico fechava o NOTHING.
 * As bibliotecas vêm embutidas na app (vendor/openlayers.ts), por isso o mapa não depende de CDNs.
 * Marcadores em pontos na cor de destaque, a posição da pessoa e a rota de carro. A câmara só se move
 * quando o ecrã pede (voar para um lugar, enquadrar resultados), para não saltar a cada actualização.
 */

export type Marker = { lat: number; lon: number; label: string };
export type LatLon = { lat: number; lon: number };
export type MapHandle = {
  flyTo: (p: LatLon, zoom?: number) => void;
  fit: (points: LatLon[], maxZoom?: number) => void;
};
type Props = {
  center: LatLon;
  me?: LatLon | null;
  markers?: Marker[];
  selected?: number | null;
  route?: [number, number][] | null;
  zoom?: number;
  /** Espaço tapado por cima e por baixo (barra de pesquisa, folha de resultados), para centrar no espaço visível. */
  padding?: { top: number; bottom: number };
  onSelect?: (index: number) => void;
  /** Centro do mapa depois de a pessoa o mover. */
  onMove?: (center: LatLon, zoom: number) => void;
  /** Toque numa zona vazia do mapa. */
  onTapMap?: () => void;
};

const STYLE = { light: 'https://tiles.openfreemap.org/styles/positron', dark: 'https://tiles.openfreemap.org/styles/dark' };

export function mapHtml(dark: boolean, accent: string, ink: string, bg: string, center: LatLon, zoom: number) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body,#m{height:100%;width:100%;margin:0;padding:0;background:${bg};overflow:hidden;-webkit-tap-highlight-color:transparent}
.ol-viewport{touch-action:none}
.me{width:16px;height:16px;border-radius:8px;background:${accent};border:2px solid ${dark ? '#0A0A0A' : '#FFFFFF'};box-shadow:0 0 0 8px ${accent}33}
.pin{width:12px;height:12px;border-radius:6px;background:${accent};border:2px solid ${dark ? '#0A0A0A' : '#FFFFFF'};transition:transform .18s cubic-bezier(.23,1,.32,1)}
.pin.sel{transform:scale(1.6);background:${ink};border-color:${accent}}</style>
<script>${OL_JS}</script>
<script>${OLMS_JS}</script></head>
<body><div id="m"></div>
<script>
var map=null,view=null,markers=[],meMk=null,queue=[],loaded=false,routeSrc=null,userMove=false;
function post(o){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
function ll(p){return ol.proj.fromLonLat([p.lon,p.lat])}
function el(cls){var w=document.createElement('div'),d=document.createElement('div');d.className=cls;w.appendChild(d);w.style.padding='10px';w.style.cursor='pointer';return w}
function overlay(e,p){var o=new ol.Overlay({element:e,position:ll(p),positioning:'center-center',stopEvent:true});map.addOverlay(o);return o}
var api={
  data:function(d){
    markers.forEach(function(o){map.removeOverlay(o)});markers=[];
    (d.markers||[]).forEach(function(p,i){
      var e=el('pin'+(d.selected===i?' sel':''));
      e.addEventListener('click',function(ev){ev.stopPropagation();post({type:'select',index:i})});
      markers.push(overlay(e,p));
    });
    if(meMk){map.removeOverlay(meMk);meMk=null}
    if(d.me){meMk=overlay(el('me'),d.me)}
    routeSrc.clear();
    if(d.route&&d.route.length>1){routeSrc.addFeature(new ol.Feature(new ol.geom.LineString(d.route.map(function(p){return ol.proj.fromLonLat([p[1],p[0]])}))))}
  },
  fly:function(c){view.animate({center:ll(c),zoom:c.zoom||view.getZoom(),duration:700})},
  fit:function(c){
    if(!c.points||!c.points.length)return;
    if(c.points.length===1){api.fly({lat:c.points[0].lat,lon:c.points[0].lon,zoom:c.maxZoom||15});return}
    var ext=ol.extent.boundingExtent(c.points.map(ll));
    view.fit(ext,{padding:[48,48,48,48],maxZoom:c.maxZoom||16,duration:700});
  },
  pad:function(p){view.padding=[p.top||0,0,p.bottom||0,0]}
};
window.cmd=function(c){if(!loaded){queue.push(c);return}try{api[c.op](c)}catch(e){post({type:'log',msg:String(e)})}};
function start(){
  try{
    view=new ol.View({center:ol.proj.fromLonLat([${center.lon},${center.lat}]),zoom:${zoom},enableRotation:false,maxZoom:19});
    map=new ol.Map({target:'m',view:view,controls:[]});
    routeSrc=new ol.source.Vector();
  }catch(e){post({type:'error',reason:'script',msg:String(e)});return}
  olms.apply(map,'${dark ? STYLE.dark : STYLE.light}').then(function(){
    var route=new ol.layer.Vector({source:routeSrc,zIndex:1000,style:new ol.style.Style({stroke:new ol.style.Stroke({color:'${accent}',width:5,lineCap:'round',lineJoin:'round'})})});
    map.addLayer(route);
    loaded=true;var q=queue;queue=[];q.forEach(window.cmd);post({type:'ready'});
  }).catch(function(e){post({type:'error',reason:'tiles',msg:String(e&&e.message||e)})});
  map.getViewport().addEventListener('pointerdown',function(){userMove=true});
  map.on('moveend',function(){if(!userMove)return;userMove=false;var c=ol.proj.toLonLat(view.getCenter());post({type:'move',lat:c[1],lon:c[0],zoom:view.getZoom()})});
  map.on('singleclick',function(){post({type:'tap'})});
}
if(window.ol&&window.olms)start();else post({type:'error',reason:'script'});
</script></body></html>`;
}

/** Mapa de ecrã inteiro (ocupa o espaço do pai). */
export const MapView = forwardRef<MapHandle, Props>(function MapView({ center, me, markers = [], selected = null, route, zoom = 13, padding, onSelect, onMove, onTapMap }, ref) {
  const { theme } = useTheme();
  const web = useRef<any>(null);
  const [failed, setFailed] = useState<null | 'script' | 'webgl' | 'tiles'>(null);
  const [attempt, setAttempt] = useState(0);
  // A posição inicial só conta ao criar o mapa; depois a câmara move-se por comandos.
  const initial = useRef({ center, zoom }).current;
  const source = useMemo(
    () => ({ html: mapHtml(theme.mode === 'dark', theme.accent, theme.ink, theme.bg, initial.center, initial.zoom), baseUrl: 'https://nothing.local/' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme.mode, theme.accent, theme.ink, theme.bg, attempt],
  );
  const send = useCallback((c: object) => { web.current?.injectJavaScript(`window.cmd&&window.cmd(${JSON.stringify(c)});true;`); }, []);
  const data = useMemo(() => JSON.stringify({ op: 'data', markers, me: me ?? null, route: route ?? null, selected }), [markers, me, route, selected]);
  const lastData = useRef('');
  const lastPad = useRef('');
  const ready = useRef(false);

  useEffect(() => {
    if (!ready.current || data === lastData.current) return;
    lastData.current = data;
    web.current?.injectJavaScript(`window.cmd&&window.cmd(${data});true;`);
  }, [data]);
  const padKey = padding ? `${Math.round(padding.top)}:${Math.round(padding.bottom)}` : '';
  useEffect(() => {
    if (!ready.current || !padding || padKey === lastPad.current) return;
    lastPad.current = padKey;
    send({ op: 'pad', top: padding.top, bottom: padding.bottom });
  }, [padKey, padding, send]);

  // Pedidos de câmara antes de o mapa estar pronto ficam guardados e seguem logo a seguir.
  const pendingCam = useRef<object | null>(null);
  const camera = useCallback((c: object) => { if (ready.current) send(c); else pendingCam.current = c; }, [send]);
  useImperativeHandle(ref, () => ({
    flyTo: (p, z) => camera({ op: 'fly', lat: p.lat, lon: p.lon, zoom: z }),
    fit: (points, maxZoom) => camera({ op: 'fit', points, maxZoom }),
  }), [camera]);

  const onMessage = (e: { nativeEvent: { data: string } }) => {
    let m: any;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'ready') {
      ready.current = true;
      setFailed(null);
      lastData.current = data;
      web.current?.injectJavaScript(`window.cmd&&window.cmd(${data});true;`);
      if (padding) { lastPad.current = padKey; send({ op: 'pad', top: padding.top, bottom: padding.bottom }); }
      if (pendingCam.current) { send(pendingCam.current); pendingCam.current = null; }
    } else if (m.type === 'select' && typeof m.index === 'number') onSelect?.(m.index);
    else if (m.type === 'move' && typeof m.lat === 'number' && typeof m.lon === 'number') onMove?.({ lat: m.lat, lon: m.lon }, m.zoom);
    else if (m.type === 'tap') onTapMap?.();
    else if (m.type === 'error') setFailed(m.reason === 'webgl' ? 'webgl' : m.reason === 'script' ? 'script' : 'tiles');
  };

  const retry = () => { ready.current = false; lastData.current = ''; lastPad.current = ''; setFailed(null); setAttempt((a) => a + 1); };

  // Na pré-visualização web não há WebView: o mapa fica em branco com uma frase, a pesquisa continua na lista.
  if (Platform.OS === 'web') {
    return (
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: theme.bg }]} accessibilityLabel="Mapa só na app instalada">
        <T size={14} muted style={{ textAlign: 'center' }}>O mapa desenha-se na app instalada. A pesquisa e os lugares funcionam na lista.</T>
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]} accessibilityLabel={`Mapa com ${markers.length} lugares`}>
      <WebView
        key={attempt}
        // Se o processo da página cair, recarrega o mapa em vez de fechar o NOTHING.
        onRenderProcessGone={() => setAttempt((a: number) => a + 1)}
        ref={web}
        source={source}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        // Ligações do mapa (atribuição dos dados) abrem no visualizador do NOTHING em vez de substituir o mapa.
        onShouldStartLoadWithRequest={(r: { url: string; isTopFrame?: boolean }) => {
          if (r.isTopFrame === false || /^(about|data|blob):/i.test(r.url) || r.url.startsWith('https://nothing.local/')) return true;
          openInside(r.url);
          return false;
        }}
        applicationNameForUserAgent="NOTHING-launcher/1.0"
        onLoadStart={() => { ready.current = false; }}
        onMessage={onMessage}
        onError={() => setFailed('script')}
        onHttpError={() => {}}
        overScrollMode="never"
        bounces={false}
        style={{ flex: 1, backgroundColor: theme.bg }}
        containerStyle={{ backgroundColor: theme.bg }}
      />
      {failed && (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: theme.bg }]}>
          <T weight="700" style={{ textAlign: 'center' }}>{failed === 'webgl' ? 'Este aparelho não consegue desenhar o mapa' : 'O mapa não carregou'}</T>
          <T size={14} muted style={{ textAlign: 'center' }}>
            {failed === 'webgl'
              ? 'O navegador interno do Android não suporta gráficos de mapa. A pesquisa e os lugares continuam a funcionar na lista.'
              : 'Sem ligação aos servidores do mapa. Verifique a internet e toque em Tentar de novo. A pesquisa continua a funcionar na lista.'}
          </T>
          {failed !== 'webgl' && <Button kind="ghost" label="Tentar de novo" onPress={retry} />}
        </View>
      )}
    </View>
  );
});
