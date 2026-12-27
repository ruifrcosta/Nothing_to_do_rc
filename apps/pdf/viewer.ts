// Página do visualizador de PDF do NOTHING (corre dentro de uma WebView).
// Usa o pdf.js (Apache-2.0, Mozilla) carregado do jsDelivr numa versão fixa. O ficheiro nunca
// sai do telefone: chega à página em base64, aos pedaços, por injectJavaScript.
// Lógica pura (só texto), para poder ser testada.

export const PDFJS_VERSION = '3.11.174';
export const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}`;
/** Tamanho de cada pedaço enviado à página (múltiplo de 4, para não partir o base64). */
export const CHUNK = 512 * 1024;

export type ViewerColors = { bg: string; ink: string; muted: string; line: string; accent: string };

/** Comandos do lado da app para a página. */
export type ViewerCmd =
  | { c: 'chunk'; part: string; last: boolean }
  | { c: 'zoom'; by: number }
  | { c: 'zoomTo'; z: number }
  | { c: 'go'; n: number }
  | { c: 'search'; q: string }
  | { c: 'step'; d: 1 | -1 }
  | { c: 'thumbs'; on: boolean };

/** Mensagens da página para a app. */
export type ViewerMsg =
  | { type: 'ready' }
  | { type: 'error'; code: 'lib' | 'open' | 'password' | 'render' }
  | { type: 'loaded'; pages: number }
  | { type: 'page'; n: number; total: number }
  | { type: 'zoom'; z: number }
  | { type: 'search'; count: number; index: number; page?: number }
  | { type: 'searching' }
  | { type: 'tap' }
  | { type: 'thumb'; url: string; pages: number };

/** Código JavaScript que entrega um comando à página. */
export const cmdJs = (cmd: ViewerCmd) => `window.__nd&&window.__nd(${JSON.stringify(cmd)});true;`;

/** Parte o base64 em pedaços com tamanho múltiplo de 4. */
export function chunks(b64: string, size = CHUNK): string[] {
  const step = Math.max(4, size - (size % 4));
  const out: string[] = [];
  for (let i = 0; i < b64.length; i += step) out.push(b64.slice(i, i + step));
  return out.length ? out : [''];
}

/** Lê uma mensagem da página; devolve null se não for reconhecida. */
export function parseMsg(raw: string): ViewerMsg | null {
  try {
    const o = JSON.parse(raw);
    return o && typeof o.type === 'string' ? (o as ViewerMsg) : null;
  } catch { return null; }
}

const safeColor = (c: string) => (/^#[0-9a-fA-F]{3,8}$|^rgba?\([\d\s.,%]+\)$/.test(c) ? c : '#888888');

/** HTML do visualizador ("ver") ou do gerador de miniaturas ("miniatura"). */
export function viewerHtml(mode: 'ver' | 'miniatura', colors: ViewerColors): string {
  const C = { bg: safeColor(colors.bg), ink: safeColor(colors.ink), muted: safeColor(colors.muted), line: safeColor(colors.line), accent: safeColor(colors.accent) };
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;padding:0;background:${C.bg};color:${C.ink};font-family:sans-serif;-webkit-tap-highlight-color:transparent}
body{touch-action:pan-x pan-y;overflow:auto}
#pages{padding:12px 12px 96px;transform-origin:0 0}
.pg{position:relative;margin:0 auto 12px;background:#fff;border:1px solid ${C.line};border-radius:6px;overflow:hidden}
.pg canvas{display:block}
.hl{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none}
.hl i{position:absolute;background:${C.accent};opacity:.28;border-radius:2px}
.hl i.cur{opacity:.6}
#thumbs{position:fixed;left:0;right:0;bottom:0;height:0;overflow-x:auto;overflow-y:hidden;white-space:nowrap;background:${C.bg};border-top:1px solid ${C.line};transition:height .2s cubic-bezier(.23,1,.32,1)}
#thumbs.on{height:112px}
#thumbs .t{display:inline-block;vertical-align:top;margin:10px 6px;text-align:center;font-size:11px;color:${C.muted}}
#thumbs .t div{width:56px;height:76px;background:#fff;border:1px solid ${C.line};border-radius:4px;overflow:hidden}
#thumbs .t.cur div{border:2px solid ${C.accent}}
#thumbs canvas{width:100%;display:block}
</style></head><body>
<div id="pages"></div><div id="thumbs"></div>
<script>
(function(){
var MODE=${JSON.stringify(mode)};
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
window.__libFail=function(){post({type:'error',code:'lib'})};
})();
</script>
<script src="${PDFJS_BASE}/build/pdf.min.js" onerror="window.__libFail()"></script>
<script>
(function(){
var MODE=${JSON.stringify(mode)};
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
if(typeof pdfjsLib==='undefined'){post({type:'error',code:'lib'});return;}
pdfjsLib.GlobalWorkerOptions.workerSrc='${PDFJS_BASE}/build/pdf.worker.min.js';
var buf=[],pdf=null,views=[],zoom=1,cur=0,thumbsOn=false,matches=[],mi=-1,searchToken=0;
var pagesEl=document.getElementById('pages'),thumbsEl=document.getElementById('thumbs');
function bytes(b){var s=atob(b),n=s.length,u=new Uint8Array(n);for(var i=0;i<n;i++)u[i]=s.charCodeAt(i);return u;}
function fold(s){return (s||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();}

function open(b64){
  var data;try{data=bytes(b64);}catch(e){post({type:'error',code:'open'});return;}
  pdfjsLib.getDocument({data:data,isEvalSupported:false,cMapUrl:'${PDFJS_BASE}/cmaps/',cMapPacked:true,standardFontDataUrl:'${PDFJS_BASE}/standard_fonts/'}).promise.then(function(d){
    pdf=d;post({type:'loaded',pages:d.numPages});
    if(MODE==='miniatura')thumb();else layout();
  },function(e){post({type:'error',code:e&&e.name==='PasswordException'?'password':'open'});});
}

// ---------- miniatura da primeira página
function thumb(){
  pdf.getPage(1).then(function(pg){
    var v1=pg.getViewport({scale:1}),vp=pg.getViewport({scale:240/v1.width});
    var c=document.createElement('canvas');c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);
    var ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
    pg.render({canvasContext:ctx,viewport:vp}).promise.then(function(){
      post({type:'thumb',url:c.toDataURL('image/jpeg',0.72),pages:pdf.numPages});pdf.destroy();pdf=null;
    },function(){post({type:'error',code:'render'});});
  },function(){post({type:'error',code:'render'});});
}

// ---------- visualizador
function width(){return Math.max(120,window.innerWidth-24);}
function layout(){
  var n=pdf.numPages,jobs=[];for(var i=1;i<=n;i++)jobs.push(pdf.getPage(i));
  Promise.all(jobs).then(function(pages){
    pages.forEach(function(pg,i){
      var vp=pg.getViewport({scale:1}),el=document.createElement('div'),hl=document.createElement('div');
      el.className='pg';hl.className='hl';el.appendChild(hl);pagesEl.appendChild(el);
      views.push({n:i+1,page:pg,w:vp.width,h:vp.height,el:el,hl:hl,canvas:null,task:null,scale:0,text:null});
    });
    size();buildThumbs();onScroll();
  },function(){post({type:'error',code:'open'});});
}
function size(){
  var W=width()*zoom;
  views.forEach(function(v){v.el.style.width=W+'px';v.el.style.height=(v.h*W/v.w)+'px';});
  drawAllHl();setTimeout(renderVisible,0);
}
function render(v){
  var cssW=v.el.clientWidth,s=cssW/v.w;
  if((v.canvas&&Math.abs(v.scale-s)<0.001)||(v.task&&Math.abs(v.taskScale-s)<0.001))return;
  if(v.task){try{v.task.cancel();}catch(e){}}
  var dpr=Math.min(window.devicePixelRatio||1,3),px=cssW*dpr*v.h*s*dpr,max=12e6;
  if(px>max)dpr=dpr*Math.sqrt(max/px);
  var vp=v.page.getViewport({scale:s*dpr}),c=document.createElement('canvas');
  c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);c.style.width=cssW+'px';c.style.height=(v.h*s)+'px';
  v.taskScale=s;v.task=v.page.render({canvasContext:c.getContext('2d'),viewport:vp});
  v.task.promise.then(function(){if(v.canvas&&v.canvas.parentNode)v.canvas.parentNode.removeChild(v.canvas);v.el.insertBefore(c,v.hl);v.canvas=c;v.scale=s;v.task=null;},function(){v.task=null;});
}
function drop(v){if(v.task){try{v.task.cancel();}catch(e){}v.task=null;}if(v.canvas&&v.canvas.parentNode)v.canvas.parentNode.removeChild(v.canvas);v.canvas=null;v.scale=0;}
function renderVisible(){
  var top=window.scrollY,bot=top+window.innerHeight,m=window.innerHeight;
  views.forEach(function(v){var a=v.el.offsetTop,b=a+v.el.offsetHeight;if(b>top-m&&a<bot+m)render(v);else if(b<top-4*m||a>bot+4*m)drop(v);});
}
var scrollT=null;
function onScroll(){
  var mid=window.scrollY+window.innerHeight/2,n=1;
  for(var i=0;i<views.length;i++){if(views[i].el.offsetTop<=mid)n=views[i].n;else break;}
  if(n!==cur){cur=n;post({type:'page',n:n,total:views.length});markThumb();}
  clearTimeout(scrollT);scrollT=setTimeout(renderVisible,60);
}
window.addEventListener('scroll',onScroll,{passive:true});
window.addEventListener('resize',function(){if(views.length)size();});
function go(n){var v=views[Math.max(0,Math.min(views.length-1,n-1))];if(v)window.scrollTo(window.scrollX,v.el.offsetTop-8);}
function setZoom(z,fx,fy,vx,vy){
  z=Math.max(0.5,Math.min(4,z));if(Math.abs(z-zoom)<0.001)return;
  var r=z/zoom;
  if(fx===undefined){vx=window.innerWidth/2;vy=window.innerHeight/2;fx=window.scrollX+vx;fy=window.scrollY+vy;}
  zoom=z;size();window.scrollTo(Math.max(0,fx*r-vx),Math.max(0,fy*r-vy));post({type:'zoom',z:zoom});
}

// Gestos: beliscar para ampliar, duplo toque alterna 100% e 200%, toque simples mostra ou esconde os controlos.
var pinch=null,lastTap=0,tapT=null,moved=false,startX=0,startY=0;
function dist(t){var dx=t[0].clientX-t[1].clientX,dy=t[0].clientY-t[1].clientY;return Math.sqrt(dx*dx+dy*dy);}
document.addEventListener('touchstart',function(e){
  if(e.touches.length===2){
    var vx=(e.touches[0].clientX+e.touches[1].clientX)/2,vy=(e.touches[0].clientY+e.touches[1].clientY)/2;
    pinch={d:dist(e.touches),r:1,vx:vx,vy:vy,fx:window.scrollX+vx,fy:window.scrollY+vy};
    pagesEl.style.transformOrigin=pinch.fx+'px '+pinch.fy+'px';moved=true;
  }else if(e.touches.length===1){moved=false;startX=e.touches[0].clientX;startY=e.touches[0].clientY;}
},{passive:true});
document.addEventListener('touchmove',function(e){
  if(pinch&&e.touches.length===2){var lim=Math.max(0.5/zoom,Math.min(4/zoom,dist(e.touches)/pinch.d));pinch.r=lim;pagesEl.style.transform='scale('+lim+')';e.preventDefault();}
  else if(e.touches.length===1&&(Math.abs(e.touches[0].clientX-startX)>10||Math.abs(e.touches[0].clientY-startY)>10))moved=true;
},{passive:false});
document.addEventListener('touchend',function(e){
  if(pinch&&e.touches.length<2){var p=pinch;pinch=null;pagesEl.style.transform='';setZoom(zoom*p.r,p.fx,p.fy,p.vx,p.vy);return;}
  if(moved||e.touches.length)return;
  if(e.target&&e.target.closest&&e.target.closest('#thumbs'))return;
  var now=Date.now();
  if(now-lastTap<300){clearTimeout(tapT);lastTap=0;var t=e.changedTouches[0];setZoom(zoom>1.2?1:2,window.scrollX+t.clientX,window.scrollY+t.clientY,t.clientX,t.clientY);return;}
  lastTap=now;tapT=setTimeout(function(){post({type:'tap'});},300);
},{passive:true});

// ---------- miniaturas das páginas
var thumbObs=null;
function buildThumbs(){
  thumbsEl.innerHTML='';
  if('IntersectionObserver' in window)thumbObs=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting)drawThumb(en.target);});},{root:thumbsEl,rootMargin:'0px 200px'});
  views.forEach(function(v){
    var t=document.createElement('div');t.className='t';t.dataset.n=v.n;t.innerHTML='<div></div>'+v.n;
    t.addEventListener('click',function(){go(v.n);});thumbsEl.appendChild(t);v.thumb=t;
    if(thumbObs)thumbObs.observe(t);
  });
}
function drawThumb(t){
  if(t.dataset.done)return;t.dataset.done='1';var v=views[Number(t.dataset.n)-1];if(!v)return;
  var vp=v.page.getViewport({scale:112/v.w}),c=document.createElement('canvas');c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);
  v.page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise.then(function(){t.firstChild.appendChild(c);},function(){});
}
function markThumb(){
  views.forEach(function(v){if(v.thumb)v.thumb.className=v.n===cur?'t cur':'t';});
  var v=views[cur-1];if(thumbsOn&&v&&v.thumb)thumbsEl.scrollLeft=Math.max(0,v.thumb.offsetLeft-window.innerWidth/2+34);
}

// ---------- pesquisa
function textOf(v){if(v.text)return Promise.resolve(v.text);return v.page.getTextContent().then(function(tc){v.text=tc.items.filter(function(it){return it.str;});return v.text;},function(){v.text=[];return v.text;});}
function search(q){
  var token=++searchToken;matches=[];mi=-1;drawAllHl();q=fold((q||'').trim());
  if(!q){post({type:'search',count:0,index:-1});return;}
  post({type:'searching'});
  var p=Promise.resolve();
  views.forEach(function(v){p=p.then(function(){if(token!==searchToken)return;return textOf(v).then(function(items){
    items.forEach(function(it){var t=fold(it.str),i=t.indexOf(q);while(i>=0){matches.push({v:v,it:it,i:i,len:q.length});i=t.indexOf(q,i+q.length);}});
  });});});
  p.then(function(){if(token!==searchToken)return;if(matches.length)step(1);else{drawAllHl();post({type:'search',count:0,index:-1});}});
}
function rect(m){
  var v=m.v,s=v.el.clientWidth/v.w,vp=v.page.getViewport({scale:s}),tx=pdfjsLib.Util.transform(vp.transform,m.it.transform);
  var fh=Math.sqrt(tx[2]*tx[2]+tx[3]*tx[3]),w=m.it.width*s,L=Math.max(1,m.it.str.length);
  return {x:tx[4]+w*(m.i/L),y:tx[5]-fh,w:Math.max(4,w*(m.len/L)),h:fh*1.15};
}
function drawAllHl(){
  views.forEach(function(v){v.hl.innerHTML='';});
  matches.forEach(function(m,k){var r=rect(m),i=document.createElement('i');i.style.left=r.x+'px';i.style.top=r.y+'px';i.style.width=r.w+'px';i.style.height=r.h+'px';if(k===mi)i.className='cur';m.v.hl.appendChild(i);});
}
function step(d){
  if(!matches.length)return;mi=(mi+d+matches.length)%matches.length;drawAllHl();
  var m=matches[mi],r=rect(m);window.scrollTo(window.scrollX,Math.max(0,m.v.el.offsetTop+r.y-window.innerHeight/3));
  post({type:'search',count:matches.length,index:mi,page:m.v.n});
}

window.__nd=function(cmd){
  try{
    if(cmd.c==='chunk'){buf.push(cmd.part);if(cmd.last){var all=buf.join('');buf=[];open(all);}}
    else if(cmd.c==='zoom')setZoom(zoom*cmd.by);
    else if(cmd.c==='zoomTo')setZoom(cmd.z);
    else if(cmd.c==='go')go(cmd.n);
    else if(cmd.c==='search')search(cmd.q);
    else if(cmd.c==='step')step(cmd.d);
    else if(cmd.c==='thumbs'){thumbsOn=!!cmd.on;thumbsEl.className=thumbsOn?'on':'';pagesEl.style.paddingBottom=thumbsOn?'140px':'96px';markThumb();}
  }catch(e){post({type:'error',code:'render'});}
};
post({type:'ready'});
})();
</script></body></html>`;
}
