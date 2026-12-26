/*
 * Peças do navegador sem interface: endereços, motores de pesquisa e os pequenos scripts
 * que correm dentro das páginas (toque longo em ligações, modo de leitura, procurar na página).
 */

export type EngineId = 'duckduckgo' | 'google' | 'bing' | 'startpage' | 'ecosia';
export const ENGINES: { id: EngineId; label: string; home: string; search: (q: string) => string }[] = [
  { id: 'duckduckgo', label: 'DuckDuckGo', home: 'https://duckduckgo.com', search: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}&kl=pt-pt` },
  { id: 'google', label: 'Google', home: 'https://www.google.com', search: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=pt-PT` },
  { id: 'bing', label: 'Bing', home: 'https://www.bing.com', search: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=pt-PT` },
  { id: 'startpage', label: 'Startpage', home: 'https://www.startpage.com', search: (q) => `https://www.startpage.com/do/search?q=${encodeURIComponent(q)}&language=portugues` },
  { id: 'ecosia', label: 'Ecosia', home: 'https://www.ecosia.org', search: (q) => `https://www.ecosia.org/search?q=${encodeURIComponent(q)}` },
];
export const engineById = (id: string) => ENGINES.find((e) => e.id === id) ?? ENGINES[0];

export const HOME = 'about:blank';

/** Converte o que foi escrito num endereço ou numa pesquisa no motor escolhido. */
export function toUrl(input: string, engine: EngineId = 'duckduckgo') {
  const s = input.trim();
  if (!s) return HOME;
  if (/^(https?|about|data):/i.test(s)) return s;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/\S*)?$/i.test(s)) return `http://${s}`;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(s) && !s.includes(' ')) return `https://${s}`;
  return engineById(engine).search(s);
}

export const hostOf = (url: string) => {
  const m = /^[a-z]+:\/\/([^/?#:]+)/i.exec(url);
  return m ? m[1].replace(/^www\./i, '') : url;
};
export const isSecure = (url: string) => /^https:/i.test(url);
export const isWeb = (url: string) => /^https?:/i.test(url);

/** Esquemas que a WebView abre. Os restantes (tel:, mailto:, geo:, whatsapp:, intent:) vão para a app certa. */
export const INTERNO = /^(https?|about|data|blob|javascript):/i;

/** Ficheiros que se descarregam em vez de abrir: seguem para o sistema. */
export const DOWNLOAD = /\.(pdf|zip|rar|7z|apk|mp3|m4a|mp4|mkv|docx?|xlsx?|pptx?|odt|ods|epub|csv|exe|dmg|iso|tar|gz)(\?|#|$)/i;

/** Converte intent://...#Intent;scheme=x;...;end no endereço que a app conhece, com a alternativa web se houver. */
export function fromIntent(url: string): { app: string | null; fallback: string | null } {
  const m = /^intent:\/\/([^#]*)#Intent;(.*)end;?$/i.exec(url);
  if (!m) return { app: null, fallback: null };
  const parts: Record<string, string> = Object.fromEntries(m[2].split(';').filter(Boolean).map((p) => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));
  let fallback: string | null = null;
  try { fallback = parts['S.browser_fallback_url'] ? decodeURIComponent(parts['S.browser_fallback_url']) : null; } catch {}
  return { app: parts.scheme ? `${parts.scheme}://${m[1]}` : null, fallback: fallback && /^https?:\/\//i.test(fallback) ? fallback : null };
}

/** Identificação de navegador de computador, para a versão completa dos sites. */
export const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Toque longo em ligações e imagens: a página avisa a app, que mostra o menu próprio. */
export const LONG_PRESS = String.raw`(function(){
if(window.__nothingLP)return;window.__nothingLP=1;
var t=null,sx=0,sy=0,fired=false;
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
function near(el,sel){return el&&el.closest?el.closest(sel):null}
document.addEventListener('touchstart',function(e){
fired=false;var a=near(e.target,'a[href]');var img=near(e.target,'img');
if(!a&&!img)return;var p=e.touches[0];sx=p.clientX;sy=p.clientY;
t=setTimeout(function(){t=null;fired=true;post({type:'press',href:a?a.href:'',text:a?(a.innerText||'').trim().slice(0,200):'',img:img?(img.currentSrc||img.src||''):''})},550);
},{passive:true,capture:true});
document.addEventListener('touchmove',function(e){if(!t)return;var p=e.touches[0];if(Math.abs(p.clientX-sx)>10||Math.abs(p.clientY-sy)>10){clearTimeout(t);t=null}},{passive:true,capture:true});
document.addEventListener('touchend',function(e){if(t){clearTimeout(t);t=null}if(fired&&e.cancelable)e.preventDefault()},{capture:true,passive:false});
document.addEventListener('click',function(e){if(fired){e.preventDefault();e.stopPropagation();fired=false}},true);
document.addEventListener('contextmenu',function(e){if(fired)e.preventDefault()},true);
})();true;`;

/** Modo de leitura: encontra o bloco com mais texto corrido (como o Readability) e devolve os parágrafos. */
export const READER = String.raw`(function(){
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
try{
var scores=new Map();
document.querySelectorAll('p').forEach(function(p){var l=(p.innerText||'').trim().length;if(l<40)return;var a=p.parentElement;if(!a)return;scores.set(a,(scores.get(a)||0)+l);var b=a.parentElement;if(b)scores.set(b,(scores.get(b)||0)+l/2)});
var best=document.querySelector('article')||document.body,bs=0;
scores.forEach(function(v,k){if(v>bs){bs=v;best=k}});
var out=[],last='';
best.querySelectorAll('h2,h3,h4,p,li,blockquote,pre').forEach(function(n){
if(n.closest('nav,footer,aside,form,button,figcaption'))return;
if(n.parentElement&&n.parentElement.closest('li,blockquote')&&n.tagName!=='LI')return;
var t=(n.innerText||'').replace(/\s+/g,' ').trim();
if(t.length<2||t===last)return;if(n.tagName==='LI'&&t.length<25)return;
last=t;out.push(t)});
var h1=document.querySelector('h1');
var title=((h1&&h1.innerText)||document.title||'').trim();
var meta=document.querySelector('meta[name="author"]');
post({type:'reader',title:title,byline:meta?meta.getAttribute('content')||'':'',paras:out.slice(0,800),site:location.hostname.replace(/^www\./,''),url:location.href});
}catch(e){post({type:'reader',title:'',byline:'',paras:[],site:'',url:location.href})}
})();true;`;

/** Procurar na página: marca as ocorrências e salta entre elas. pattern já vem escapado. */
export function findScript(term: string, dir: 1 | -1 | 0) {
  const pattern = term.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  return String.raw`(function(P,Q,D){
var s=window.__nf||(window.__nf={q:'',marks:[],i:0});
function clear(){s.marks.forEach(function(m){var p=m.parentNode;if(!p)return;p.replaceChild(document.createTextNode(m.textContent),m);p.normalize()});s.marks=[]}
if(Q!==s.q){clear();s.q=Q;s.i=0;
if(Q){var test=new RegExp(P,'i');var re=new RegExp(P,'gi');
var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:function(n){var p=n.parentNode;if(!p||/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|MARK)$/.test(p.nodeName))return NodeFilter.FILTER_REJECT;return test.test(n.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP}});
var nodes=[];while(w.nextNode())nodes.push(w.currentNode);
for(var k=0;k<nodes.length&&s.marks.length<500;k++){var n=nodes[k],text=n.nodeValue,frag=document.createDocumentFragment(),lastI=0,m;re.lastIndex=0;
while((m=re.exec(text))){if(!m[0].length){re.lastIndex++;continue}frag.appendChild(document.createTextNode(text.slice(lastI,m.index)));var mk=document.createElement('mark');mk.textContent=m[0];mk.style.color='#000';frag.appendChild(mk);s.marks.push(mk);lastI=m.index+m[0].length}
frag.appendChild(document.createTextNode(text.slice(lastI)));n.parentNode.replaceChild(frag,n)}}}
else if(s.marks.length&&D){s.i=(s.i+D+s.marks.length)%s.marks.length}
s.marks.forEach(function(m,j){m.style.background=j===s.i?'#FF9F1C':'#FFE066'});
if(s.marks[s.i])s.marks[s.i].scrollIntoView({block:'center'});
try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'find',count:s.marks.length,index:s.marks.length?s.i+1:0}))}catch(e){}
})(` + `${JSON.stringify(pattern)},${JSON.stringify(term)},${dir});true;`;
}

/** Retira as marcas da procura. */
export const FIND_CLEAR = String.raw`(function(){var s=window.__nf;if(!s)return;s.marks.forEach(function(m){var p=m.parentNode;if(!p)return;p.replaceChild(document.createTextNode(m.textContent),m);p.normalize()});s.marks=[];s.q='';})();true;`;
