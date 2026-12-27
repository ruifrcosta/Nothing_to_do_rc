import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { useTheme } from '@nothing/core/theme';
import { Button, T } from '@nothing/ui/kit';
import { openInside } from '@nothing/core/openInside';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;

/*
 * Mapa do NOTHING: MapLibre GL JS numa WebView, com os estilos vectoriais públicos do OpenFreeMap
 * (sem chave, sem registo, sem cookies). Positron no tema claro, Dark no escuro. Marcadores em pontos
 * na cor de destaque, a posição da pessoa e a rota de carro. A câmara só se move quando o ecrã pede
 * (voar para um lugar, enquadrar resultados), para não saltar a cada actualização.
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

const VERSION = '4.7.1';
const STYLE = { light: 'https://tiles.openfreemap.org/styles/positron', dark: 'https://tiles.openfreemap.org/styles/dark' };

function html(dark: boolean, accent: string, ink: string, bg: string, center: LatLon, zoom: number) {
  const cdn = [`https://unpkg.com/maplibre-gl@${VERSION}/dist/`, `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/`];
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body,#m{height:100%;width:100%;margin:0;padding:0;background:${bg};overflow:hidden}
.maplibregl-ctrl-attrib,.maplibregl-ctrl-logo{display:none!important}
.me{width:16px;height:16px;border-radius:8px;background:${accent};border:2px solid ${dark ? '#0A0A0A' : '#FFFFFF'};box-shadow:0 0 0 8px ${accent}33}
.pin{width:12px;height:12px;border-radius:6px;background:${accent};border:2px solid ${dark ? '#0A0A0A' : '#FFFFFF'};transition:transform .18s cubic-bezier(.23,1,.32,1)}
.pin.sel{transform:scale(1.6);background:${ink};border-color:${accent}}</style></head>
<body><div id="m"></div>
<script>
var CDN=${JSON.stringify(cdn)},map=null,markers=[],meMk=null,ready=false,queue=[],loaded=false;
function post(o){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
function css(i){var l=document.createElement('link');l.rel='stylesheet';l.href=CDN[i]+'maplibre-gl.css';l.onerror=function(){if(i+1<CDN.length)css(i+1)};document.head.appendChild(l)}
function js(i){var s=document.createElement('script');s.src=CDN[i]+'maplibre-gl.js';s.onload=start;s.onerror=function(){if(i+1<CDN.length)js(i+1);else post({type:'error',reason:'script'})};document.head.appendChild(s)}
function el(cls){var w=document.createElement('div'),d=document.createElement('div');d.className=cls;w.appendChild(d);w.style.padding='10px';w.style.cursor='pointer';return w}
var api={
  data:function(d){
    markers.forEach(function(m){m.remove()});markers=[];
    (d.markers||[]).forEach(function(p,i){
      var e=el('pin'+(d.selected===i?' sel':''));
      e.addEventListener('click',function(ev){ev.stopPropagation();post({type:'select',index:i})});
      markers.push(new maplibregl.Marker({element:e}).setLngLat([p.lon,p.lat]).addTo(map));
    });
    if(meMk){meMk.remove();meMk=null}
    if(d.me){meMk=new maplibregl.Marker({element:el('me')}).setLngLat([d.me.lon,d.me.lat]).addTo(map)}
    var line={type:'Feature',properties:{},geometry:{type:'LineString',coordinates:(d.route||[]).map(function(p){return [p[1],p[0]]})}};
    var src=map.getSource('rota');
    if(src){src.setData(line)}else{
      map.addSource('rota',{type:'geojson',data:line});
      map.addLayer({id:'rota',type:'line',source:'rota',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'${accent}','line-width':5,'line-opacity':.9}});
    }
  },
  fly:function(c){map.flyTo({center:[c.lon,c.lat],zoom:c.zoom||map.getZoom(),speed:1.4,essential:true})},
  fit:function(c){
    if(!c.points||!c.points.length)return;
    if(c.points.length===1){api.fly({lat:c.points[0].lat,lon:c.points[0].lon,zoom:c.maxZoom||15});return}
    var b=new maplibregl.LngLatBounds();c.points.forEach(function(p){b.extend([p.lon,p.lat])});
    map.fitBounds(b,{padding:48,maxZoom:c.maxZoom||16,duration:700});
  },
  pad:function(p){map.easeTo({padding:{top:p.top,bottom:p.bottom,left:0,right:0},duration:250})}
};
window.cmd=function(c){if(!loaded){queue.push(c);return}try{api[c.op](c)}catch(e){post({type:'log',msg:String(e)})}};
function start(){
  try{
    map=new maplibregl.Map({container:'m',style:'${dark ? STYLE.dark : STYLE.light}',center:[${center.lon},${center.lat}],zoom:${zoom},attributionControl:false,dragRotate:false,pitchWithRotate:false,fadeDuration:150});
    map.touchZoomRotate.disableRotation();
  }catch(e){post({type:'error',reason:'webgl'});return}
  map.on('load',function(){loaded=true;var q=queue;queue=[];q.forEach(window.cmd);post({type:'ready'})});
  map.on('error',function(e){if(!loaded)post({type:'error',reason:'tiles',msg:String(e&&e.error&&e.error.message||'')})});
  map.on('moveend',function(e){if(e.originalEvent){var c=map.getCenter();post({type:'move',lat:c.lat,lon:c.lng,zoom:map.getZoom()})}});
  map.on('click',function(){post({type:'tap'})});
}
css(0);js(0);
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
    () => ({ html: html(theme.mode === 'dark', theme.accent, theme.ink, theme.bg, initial.center, initial.zoom), baseUrl: 'https://nothing.local/' }),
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

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]} accessibilityLabel={`Mapa com ${markers.length} lugares`}>
      <WebView
        key={attempt}
        // Se o processo da página (WebGL) cair, recarrega o mapa em vez de fechar o NOTHING.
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
