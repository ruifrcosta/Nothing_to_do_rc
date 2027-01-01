import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { useTheme } from '@nothing/core/theme';
import { Button, T } from '@nothing/ui/componentes';
import { openInside } from '@nothing/core/openInside';
import { estiloMarca } from '@nothing/services/mapas/estilo';
import { RELEVO, ZOOM_MAX } from '@nothing/services/mapas/fontes';
import type { Relato } from '@nothing/services/mapas/multidao';
import { OLMS_JS, OL_JS } from './vendor/openlayers';
import { tMapas } from './i18n';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;

/*
 * Mapa do FDAIE (motor da WebView): OpenLayers embutido (vendor/openlayers.ts, sem CDN), desenho em Canvas 2D e sem
 * WebGL, porque o WebGL na WebView fechava a app em alguns telefones (por exemplo Samsung com Android 16).
 * - Mosaicos vectoriais do OpenFreeMap com o estilo da marca (packages/services/mapas/estilo.ts), nomes em
 *   português, ampliação até ao nível 24: os vectores acima do nível 14 continuam nítidos e a app diz até onde há
 *   dados (fontes.ts, detalhe).
 * - Sem rede: a página pede cada mosaico à app (pacotes em offlineStore.ts) antes de ir à rede.
 * - Camadas: satélite (NASA GIBS ou EOX), relevo sombreado a partir da altitude Terrarium, nomes por cima do
 *   satélite, rotas (principal no vermelho da marca, alternativas em cinzento), paragens, relatos e a posição com
 *   o rumo. Na navegação, a câmara segue a pessoa e roda com a marcha.
 * - Toque longo num ponto do mapa: a app abre esse lugar.
 * Na pré-visualização web a mesma página corre num iframe.
 * O motor nativo (MapLibre, com edifícios em 3D) está em MapaNativo.tsx, atrás de EXPO_PUBLIC_MAPAS_MOTOR=nativo.
 */

/** preco: intervalo curto no pino ("2 500 a 3 200 Kz"), só quando há preço. */
export type Marker = { lat: number; lon: number; label: string; preco?: string };
export type LatLon = { lat: number; lon: number };
export type RotaDesenho = { linha: [number, number][]; principal: boolean; id: number };
export type Camadas = { satelite: { url: string; nivelMax: number; atribuicao: string } | null; relevo: boolean };
export type Vista = { lat: number; lon: number; zoom: number; rotacao: number; daPessoa: boolean };
export type MapHandle = {
  flyTo: (p: LatLon, zoom?: number) => void;
  fit: (points: LatLon[], maxZoom?: number) => void;
  /** Navegação: centra na posição e roda o mapa com o rumo (graus). */
  seguir: (p: LatLon, rumo: number | null, zoom?: number) => void;
  norte: () => void;
  zoom: (delta: number) => void;
};
export type MapProps = {
  center: LatLon;
  me?: (LatLon & { rumo?: number | null }) | null;
  markers?: Marker[];
  selected?: number | null;
  /** Rotas a desenhar; a principal por cima, no destaque. `route` desenha uma só linha. */
  rotas?: RotaDesenho[];
  route?: [number, number][] | null;
  paragens?: LatLon[];
  relatos?: Relato[];
  camadas?: Camadas;
  offline?: boolean;
  zoom?: number;
  /** Espaço tapado por cima e por baixo (barra de pesquisa, folha de resultados), para centrar no espaço visível. */
  padding?: { top: number; bottom: number };
  onSelect?: (index: number) => void;
  onSelectRota?: (id: number) => void;
  onSelectRelato?: (id: string) => void;
  /** Centro e nível depois de a câmara parar (pela pessoa ou pela app). */
  onVista?: (v: Vista) => void;
  /** Centro do mapa depois de a pessoa o mover. */
  onMove?: (center: LatLon, zoom: number) => void;
  onTapMap?: () => void;
  onLongPress?: (p: LatLon) => void;
  /** Pedido de um mosaico guardado (sem rede): devolve base64 ou null. */
  lerMosaico?: (z: number, x: number, y: number) => Promise<string | null>;
};

export type Opcoes = { dark: boolean; accent: string; ink: string; bg: string; muted: string; line: string; center: LatLon; zoom: number; offline?: boolean };

const ROTULOS = ['vias-principais', 'vias', 'nomes-vias', 'bairros', 'cidades', 'paises', 'lugares-poi', 'numeros'];
const LETRA_RELATO: Record<string, string> = { acidente: 'A', obra: 'O', buraco: 'B', controlo: 'C', inundacao: 'I', parado: 'P', perigo: '!' };

export function mapHtml(o: Opcoes) {
  const estilo = estiloMarca({ bg: o.bg, ink: o.ink, muted: o.muted, line: o.line, accent: o.accent, dark: o.dark });
  const c = { accent: o.accent, ink: o.ink, bg: o.bg, muted: o.muted };
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body,#m{height:100%;width:100%;margin:0;padding:0;background:${o.bg};overflow:hidden;-webkit-tap-highlight-color:transparent;font-family:sans-serif}
.ol-viewport{touch-action:none}
.me{position:relative;width:18px;height:18px;border-radius:9px;background:${o.accent};border:2px solid ${o.bg};box-shadow:0 0 0 8px ${o.accent}33}
.cone{position:absolute;left:50%;top:50%;width:0;height:0;margin-left:-9px;margin-top:-30px;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:22px solid ${o.accent}55;transform-origin:9px 30px}
.pin{width:12px;height:12px;border-radius:6px;background:${o.accent};border:2px solid ${o.bg};transition:transform .18s cubic-bezier(.23,1,.32,1)}
.pin.sel{transform:scale(1.6);background:${o.ink};border-color:${o.accent}}
.pp{padding:2px 8px;border-radius:10px;background:${o.ink};color:${o.bg};font:700 11px sans-serif;white-space:nowrap;border:2px solid ${o.bg};box-shadow:0 1px 4px rgba(0,0,0,.25);transition:transform .18s cubic-bezier(.23,1,.32,1)}
.pp.sel{transform:scale(1.12);background:${o.accent};color:${o.bg}}
.stop{min-width:20px;height:20px;border-radius:10px;background:${o.ink};color:${o.bg};font:700 11px sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid ${o.bg}}</style>
<script>${OL_JS}</script>
<script>${OLMS_JS}</script></head>
<body><div id="m"></div>
<script>
var S=${JSON.stringify(estilo)},C=${JSON.stringify(c)},OFF=${o.offline ? 'true' : 'false'},ROT=${JSON.stringify(ROTULOS)},LR=${JSON.stringify(LETRA_RELATO)};
var map=null,view=null,markers=[],stops=[],meMk=null,meCone=null,queue=[],loaded=false,rotasSrc=null,relSrc=null,userMove=false,base=null,rotulos=null,sat=null,relevo=null;
var pedidos={},seq=0,longo=null,inicio=null;
function post(o){var s=JSON.stringify(o);try{if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else if(window.parent&&window.parent!==window)window.parent.postMessage({mapas:s},'*')}catch(e){}}
function ll(p){return ol.proj.fromLonLat([p.lon,p.lat])}
function el(cls,txt){var w=document.createElement('div'),d=document.createElement('div');d.className=cls;if(txt)d.textContent=txt;w.appendChild(d);w.style.padding='10px';w.style.cursor='pointer';return w}
function overlay(e,p){var o=new ol.Overlay({element:e,position:ll(p),positioning:'center-center',stopEvent:true});map.addOverlay(o);return o}
function b64buf(b){var s=atob(b),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u.buffer}
function pedirMosaico(z,x,y){return new Promise(function(res){var id=++seq;pedidos[id]=res;post({type:'mosaico',id:id,z:z,x:x,y:y});setTimeout(function(){if(pedidos[id]){delete pedidos[id];res(null)}},4000)})}
function carregador(src){var fmt=(src.getFormat&&src.getFormat())||src.format_||new ol.format.MVT();return function(tile,url){tile.setLoader(function(extent,resolution,projection){
  var k=tile.getTileCoord();
  function usar(buf){try{tile.setFeatures(fmt.readFeatures(buf,{extent:extent,featureProjection:projection}))}catch(e){tile.setState(3)}}
  function rede(){fetch(url).then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()}).then(usar).catch(function(){tile.setState(3)})}
  if(OFF)pedirMosaico(k[0],k[1],k[2]).then(function(b){if(b)usar(b64buf(b));else rede()});else rede();
})}}
function estiloRota(f){var t=f.get('tipo');
  if(t==='principal')return [new ol.style.Style({stroke:new ol.style.Stroke({color:C.bg,width:10,lineCap:'round',lineJoin:'round'}),zIndex:2}),new ol.style.Style({stroke:new ol.style.Stroke({color:C.accent,width:6,lineCap:'round',lineJoin:'round'}),zIndex:3})];
  return [new ol.style.Style({stroke:new ol.style.Stroke({color:C.bg,width:8,lineCap:'round',lineJoin:'round'}),zIndex:0}),new ol.style.Style({stroke:new ol.style.Stroke({color:C.muted,width:5,lineCap:'round',lineJoin:'round'}),zIndex:1})]}
function estiloRelato(f){return new ol.style.Style({image:new ol.style.Circle({radius:11,fill:new ol.style.Fill({color:C.ink}),stroke:new ol.style.Stroke({color:C.bg,width:2})}),text:new ol.style.Text({text:LR[f.get('tipo')]||'!',font:'700 11px sans-serif',fill:new ol.style.Fill({color:C.bg})})})}
function sombra(inputs,data){var e=inputs[0],w=e.width,h=e.height,d=e.data,out=new Uint8ClampedArray(d.length),res=data.resolution*2,alt=function(i){return d[i]*256+d[i+1]+d[i+2]/256-32768};
  for(var y=0;y<h;y++)for(var x=0;x<w;x++){var i=(y*w+x)*4,xl=x>0?i-4:i,xr=x<w-1?i+4:i,yu=y>0?i-w*4:i,yd=y<h-1?i+w*4:i;
    var dzx=(alt(xr)-alt(xl))/res,dzy=(alt(yd)-alt(yu))/res,s=Math.atan(Math.sqrt(dzx*dzx+dzy*dzy)),a=Math.atan2(dzy,-dzx);
    var v=Math.cos(0.785)*Math.cos(s)+Math.sin(0.785)*Math.sin(s)*Math.cos(5.5-a);v=Math.max(0,Math.min(1,v));
    var g=Math.round(255*v);out[i]=g;out[i+1]=g;out[i+2]=g;out[i+3]=Math.round(255*(1-v)*0.9)}
  return new ImageData(out,w,h)}
var api={
  data:function(d){
    markers.forEach(function(o){map.removeOverlay(o)});markers=[];
    (d.markers||[]).forEach(function(p,i){var e=p.preco?el('pp'+(d.selected===i?' sel':''),p.preco):el('pin'+(d.selected===i?' sel':''));e.addEventListener('click',function(ev){ev.stopPropagation();post({type:'select',index:i})});markers.push(overlay(e,p))});
    stops.forEach(function(o){map.removeOverlay(o)});stops=[];
    (d.paragens||[]).forEach(function(p,i){stops.push(overlay(el('stop',String(i+1)),p))});
    rotasSrc.clear();
    (d.rotas||[]).forEach(function(r){if(r.linha&&r.linha.length>1){var f=new ol.Feature(new ol.geom.LineString(r.linha.map(function(p){return ol.proj.fromLonLat([p[1],p[0]])})));f.set('tipo',r.principal?'principal':'alt');f.set('id',r.id);rotasSrc.addFeature(f)}});
    relSrc.clear();
    (d.relatos||[]).forEach(function(r){var f=new ol.Feature(new ol.geom.Point(ll(r)));f.set('tipo',r.tipo);f.set('rid',r.id);relSrc.addFeature(f)});
    api.me(d.me);
  },
  me:function(p){
    if(!p){if(meMk){map.removeOverlay(meMk);meMk=null}return}
    if(!meMk){var w=document.createElement('div'),d=document.createElement('div');d.className='me';meCone=document.createElement('div');meCone.className='cone';d.appendChild(meCone);w.appendChild(d);meMk=overlay(w,p)}
    meMk.setPosition(ll(p));meCone.style.display=(p.rumo==null)?'none':'block';if(p.rumo!=null)meCone.style.transform='rotate('+(p.rumo+view.getRotation()*180/Math.PI)+'deg)';
  },
  fly:function(c){view.animate({center:ll(c),zoom:c.zoom||view.getZoom(),duration:700})},
  fit:function(c){
    if(!c.points||!c.points.length)return;
    if(c.points.length===1){api.fly({lat:c.points[0].lat,lon:c.points[0].lon,zoom:c.maxZoom||15});return}
    view.fit(ol.extent.boundingExtent(c.points.map(ll)),{padding:[48,48,48,48],maxZoom:c.maxZoom||16,duration:700});
  },
  seguir:function(c){view.animate({center:ll(c),rotation:c.rumo==null?view.getRotation():-c.rumo*Math.PI/180,zoom:c.zoom||view.getZoom(),duration:600})},
  norte:function(){view.animate({rotation:0,duration:300})},
  zoom:function(c){view.animate({zoom:view.getZoom()+c.delta,duration:250})},
  pad:function(p){view.padding=[p.top||0,0,p.bottom||0,0]},
  mosaico:function(c){var f=pedidos[c.id];if(f){delete pedidos[c.id];f(c.b64||null)}},
  camadas:function(c){
    if(c.satelite){if(!sat){sat=new ol.layer.Tile({zIndex:2,source:new ol.source.XYZ({url:c.satelite.url,maxZoom:c.satelite.nivelMax,crossOrigin:'anonymous',attributions:c.satelite.atribuicao})});map.addLayer(sat)}else if(sat.get('u')!==c.satelite.url){sat.setSource(new ol.source.XYZ({url:c.satelite.url,maxZoom:c.satelite.nivelMax,crossOrigin:'anonymous'}))}sat.set('u',c.satelite.url);sat.setVisible(true)}else if(sat)sat.setVisible(false);
    if(rotulos)rotulos.setVisible(!!c.satelite);
    if(c.relevo&&!relevo){try{var src=new ol.source.Raster({sources:[new ol.source.XYZ({url:'${RELEVO.url}',maxZoom:${RELEVO.nivelMax},crossOrigin:'anonymous'})],operationType:'image',operation:sombra});src.on('beforeoperations',function(e){e.data.resolution=e.resolution});relevo=new ol.layer.Image({source:src,opacity:0.45,zIndex:1});map.addLayer(relevo)}catch(e){post({type:'log',msg:'relevo '+e})}}
    if(relevo)relevo.setVisible(!!c.relevo);
  }
};
window.cmd=function(c){if(!loaded){queue.push(c);return}try{api[c.op](c)}catch(e){post({type:'log',msg:String(e)})}};
function vista(daPessoa){var c=ol.proj.toLonLat(view.getCenter());post({type:'vista',lat:c[1],lon:c[0],zoom:view.getZoom(),rot:view.getRotation(),daPessoa:daPessoa})}
function start(){
  try{
    view=new ol.View({center:ol.proj.fromLonLat([${o.center.lon},${o.center.lat}]),zoom:${o.zoom},maxZoom:${ZOOM_MAX},constrainResolution:false});
    map=new ol.Map({target:'m',view:view,controls:[],interactions:ol.interaction.defaults.defaults({altShiftDragRotate:false,pinchRotate:false})});
    rotasSrc=new ol.source.Vector();relSrc=new ol.source.Vector();
  }catch(e){post({type:'error',reason:'script',msg:String(e)});return}
  olms.apply(map,S).then(function(){
    map.getLayers().forEach(function(l){if(l instanceof ol.layer.VectorTile){base=l;var s=l.getSource();s.setTileLoadFunction(carregador(s))}});
    try{rotulos=new ol.layer.VectorTile({zIndex:3,declutter:true,visible:false});olms.applyStyle(rotulos,S,{source:'omt',layers:ROT,updateSource:false}).then(function(){if(base)rotulos.setSource(base.getSource())}).catch(function(){});map.addLayer(rotulos)}catch(e){}
    map.addLayer(new ol.layer.Vector({source:rotasSrc,zIndex:1000,style:estiloRota}));
    map.addLayer(new ol.layer.Vector({source:relSrc,zIndex:1001,style:estiloRelato}));
    loaded=true;var q=queue;queue=[];q.forEach(window.cmd);post({type:'ready'});vista(false);
  }).catch(function(e){post({type:'error',reason:'tiles',msg:String(e&&e.message||e)})});
  var vp=map.getViewport();
  vp.addEventListener('pointerdown',function(e){userMove=true;inicio=[e.clientX,e.clientY];clearTimeout(longo);longo=setTimeout(function(){var c=ol.proj.toLonLat(map.getCoordinateFromPixel(map.getEventPixel(e)));post({type:'longo',lat:c[1],lon:c[0]});inicio=null},550)});
  vp.addEventListener('pointermove',function(e){if(inicio&&Math.abs(e.clientX-inicio[0])+Math.abs(e.clientY-inicio[1])>8){clearTimeout(longo);inicio=null}});
  vp.addEventListener('pointerup',function(){clearTimeout(longo)});
  vp.addEventListener('pointercancel',function(){clearTimeout(longo)});
  map.on('moveend',function(){var d=userMove;userMove=false;vista(d);if(d){var c=ol.proj.toLonLat(view.getCenter());post({type:'move',lat:c[1],lon:c[0],zoom:view.getZoom()})}});
  map.on('singleclick',function(e){
    var hit=null;map.forEachFeatureAtPixel(e.pixel,function(f){if(!hit)hit=f},{hitTolerance:8});
    if(hit&&hit.get('rid')){post({type:'relato',id:hit.get('rid')});return}
    if(hit&&hit.get('id')!=null&&hit.get('tipo')){post({type:'rota',id:hit.get('id')});return}
    post({type:'tap'});
  });
}
if(window.ol&&window.olms)start();else post({type:'error',reason:'script'});
</script></body></html>`;
}

/** Mapa de ecrã inteiro (ocupa o espaço do pai). */
export const MapView = forwardRef<MapHandle, MapProps>(function MapView(props, ref) {
  const { center, me, markers = [], selected = null, rotas, route, paragens, relatos, camadas, offline = false, zoom = 13, padding } = props;
  const { theme } = useTheme();
  const web = useRef<any>(null);
  const frame = useRef<any>(null);
  const [failed, setFailed] = useState<null | 'script' | 'tiles'>(null);
  const [attempt, setAttempt] = useState(0);
  const cb = useRef(props);
  cb.current = props;
  // A posição inicial só conta ao criar o mapa; depois a câmara move-se por comandos.
  const initial = useRef({ center, zoom }).current;
  const html = useMemo(
    () => mapHtml({ dark: theme.mode === 'dark', accent: theme.accent, ink: theme.ink, bg: theme.bg, muted: theme.muted, line: theme.line, center: initial.center, zoom: initial.zoom, offline }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme.mode, theme.accent, theme.ink, theme.bg, theme.muted, theme.line, offline, attempt],
  );
  const send = useCallback((c: object) => {
    const s = JSON.stringify(c);
    if (Platform.OS === 'web') { try { frame.current?.contentWindow?.cmd?.(JSON.parse(s)); } catch {} return; }
    web.current?.injectJavaScript(`window.cmd&&window.cmd(${s});true;`);
  }, []);
  const desenho = useMemo(() => rotas ?? (route && route.length > 1 ? [{ linha: route, principal: true, id: 0 }] : []), [rotas, route]);
  const data = useMemo(() => ({ op: 'data', markers, me: me ?? null, rotas: desenho, selected, paragens: paragens ?? [], relatos: relatos ?? [] }), [markers, me, desenho, selected, paragens, relatos]);
  const dataKey = useMemo(() => JSON.stringify(data), [data]);
  const camKey = JSON.stringify(camadas ?? null);
  const lastData = useRef('');
  const lastPad = useRef('');
  const lastCam = useRef('');
  const ready = useRef(false);

  useEffect(() => {
    if (!ready.current || dataKey === lastData.current) return;
    lastData.current = dataKey;
    send(data);
  }, [dataKey, data, send]);
  useEffect(() => {
    if (!ready.current || camKey === lastCam.current) return;
    lastCam.current = camKey;
    send({ op: 'camadas', ...(camadas ?? { satelite: null, relevo: false }) });
  }, [camKey, camadas, send]);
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
    seguir: (p, rumo, z) => camera({ op: 'seguir', lat: p.lat, lon: p.lon, rumo, zoom: z }),
    norte: () => camera({ op: 'norte' }),
    zoom: (delta) => camera({ op: 'zoom', delta }),
  }), [camera]);

  const onMessage = useCallback((raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.type !== 'string') return;
    const p = cb.current;
    if (m.type === 'ready') {
      ready.current = true;
      setFailed(null);
      lastData.current = dataKey;
      send(data);
      lastCam.current = camKey;
      send({ op: 'camadas', ...(p.camadas ?? { satelite: null, relevo: false }) });
      if (p.padding) { lastPad.current = padKey; send({ op: 'pad', top: p.padding.top, bottom: p.padding.bottom }); }
      if (pendingCam.current) { send(pendingCam.current); pendingCam.current = null; }
    } else if (m.type === 'select' && typeof m.index === 'number') p.onSelect?.(m.index);
    else if (m.type === 'rota' && typeof m.id === 'number') p.onSelectRota?.(m.id);
    else if (m.type === 'relato' && typeof m.id === 'string') p.onSelectRelato?.(m.id);
    else if (m.type === 'move' && typeof m.lat === 'number' && typeof m.lon === 'number') p.onMove?.({ lat: m.lat, lon: m.lon }, m.zoom);
    else if (m.type === 'vista' && typeof m.zoom === 'number') p.onVista?.({ lat: m.lat, lon: m.lon, zoom: m.zoom, rotacao: m.rot ?? 0, daPessoa: !!m.daPessoa });
    else if (m.type === 'longo' && typeof m.lat === 'number') p.onLongPress?.({ lat: m.lat, lon: m.lon });
    else if (m.type === 'tap') p.onTapMap?.();
    else if (m.type === 'mosaico' && typeof m.id === 'number') {
      const ler = p.lerMosaico;
      (ler ? ler(m.z, m.x, m.y).catch(() => null) : Promise.resolve(null)).then((b64) => send({ op: 'mosaico', id: m.id, b64 }));
    } else if (m.type === 'error') setFailed(m.reason === 'script' ? 'script' : 'tiles');
  }, [data, dataKey, camKey, padKey, send]);

  // Pré-visualização web: a mesma página num iframe, com as mensagens pelo postMessage.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const f = (e: MessageEvent) => { if (e.source === frame.current?.contentWindow && e.data && typeof e.data.mapas === 'string') onMessage(e.data.mapas); };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, [onMessage]);

  const retry = () => { ready.current = false; lastData.current = ''; lastPad.current = ''; lastCam.current = ''; setFailed(null); setAttempt((a) => a + 1); };

  const falha = failed && (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: theme.bg }]}>
      <T weight="700" style={{ textAlign: 'center' }}>{tMapas('mapview.mapa_nao_carregou')}</T>
      <T size="apoio" muted style={{ textAlign: 'center' }}>
        {offline ? tMapas('mapview.sem_ligacao_sem_mapa') : tMapas('mapview.sem_ligacao_aos_servidores')}
      </T>
      <Button kind="ghost" label={tMapas('mapview.tentar_novo')} onPress={retry} />
    </View>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]} accessibilityLabel={tMapas('mapview.mapa_lugares', { markersLength: markers.length })}>
        {React.createElement('iframe', { key: attempt, ref: frame, srcDoc: html, get title() { return tMapas('mapview.mapa'); }, style: { border: 0, width: '100%', height: '100%', display: 'block', background: theme.bg } })}
        {falha}
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]} accessibilityLabel={tMapas('mapview.mapa_lugares', { markersLength: markers.length })}>
      <WebView
        key={attempt}
        // Se o processo da página cair, recarrega o mapa em vez de fechar o FDAIE.
        onRenderProcessGone={() => setAttempt((a: number) => a + 1)}
        ref={web}
        source={{ html, baseUrl: 'https://nothing.local/' }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        // Ligações do mapa (atribuição dos dados) abrem no visualizador do FDAIE em vez de substituir o mapa.
        onShouldStartLoadWithRequest={(r: { url: string; isTopFrame?: boolean }) => {
          if (r.isTopFrame === false || /^(about|data|blob):/i.test(r.url) || r.url.startsWith('https://nothing.local/')) return true;
          openInside(r.url);
          return false;
        }}
        applicationNameForUserAgent="NOTHING-launcher/1.0"
        onLoadStart={() => { ready.current = false; }}
        onMessage={(e: { nativeEvent: { data: string } }) => onMessage(e.nativeEvent.data)}
        onError={() => setFailed('script')}
        onHttpError={() => {}}
        overScrollMode="never"
        bounces={false}
        style={{ flex: 1, backgroundColor: theme.bg }}
        containerStyle={{ backgroundColor: theme.bg }}
      />
      {falha}
    </View>
  );
});
