import { PontoAdBlock } from '@nothing/native/adblock';
import { BUILTIN, DomainMatcher, hostOfUrl } from './lists';
import { getPrefs } from './store';

/*
 * Bloqueio de anúncios nas WebViews do próprio NOTHING (Navegador, páginas abertas pelas apps, leitor de vídeo).
 * Funciona em todas as versões, incluindo a da Play Store: só actua nas páginas abertas dentro do NOTHING.
 *   1. Navegações e janelas novas para domínios das listas são recusadas (webBlocked).
 *   2. Um filtro visual pequeno esconde contentores de anúncios comuns, retira barras de anúncio fixas
 *      e recusa janelas abertas sem toque da pessoa (ADBLOCK_PAGE, injectado antes de a página carregar).
 * Os pedidos dos anúncios dentro da página (imagens, scripts) só são travados pelo bloqueio de todo o telefone.
 */

const builtin = new DomainMatcher(BUILTIN);

/** O endereço aponta para um domínio de anúncios ou rastreio (lista mínima e listas descarregadas). */
export function webBlocked(url: string): boolean {
  if (!getPrefs().inApp) return false;
  const host = hostOfUrl(url);
  if (!host) return false;
  if (getPrefs().allow.some((a) => host === a || host.endsWith(`.${a}`))) return false;
  if (builtin.blocks(host)) return true;
  try { return !!PontoAdBlock?.isBlocked(host); } catch { return false; }
}

/** Domínios da lista mínima que o filtro visual usa para esconder iframes de anúncios. */
const IFRAME_HOSTS = JSON.stringify(BUILTIN.slice(0, 60));

/** Contentores de anúncios muito comuns. Escolhidos para não apanhar elementos normais das páginas. */
const SELECTORS = [
  'ins.adsbygoogle', '.adsbygoogle', 'amp-ad', 'amp-embed[type="taboola"]', 'amp-sticky-ad',
  'iframe[id^="google_ads_iframe"]', 'div[id^="google_ads_iframe"]', 'div[id^="div-gpt-ad"]', '[data-google-query-id]',
  '[data-ad-slot]', '[data-ad-unit]', '[id^="taboola-"]', '.trc_rbox_container', '.OUTBRAIN', '.ob-widget',
  '.ad-container', '.ad-slot', '.ad-banner', '.ads-banner', '#ad-banner', '.ad-unit', '.advertisement',
  '.sticky-ad', '.adhesion', '.adhesion-ad', '#sticky-ad', '[class*="sticky-ad"]', '[id*="sticky-ad"]',
].join(',');

/**
 * Filtro visual, injectado antes do conteúdo (injectedJavaScriptBeforeContentLoaded).
 * Sem ligações a servidores: só CSS, um observador do documento e um limite ao window.open.
 */
export const ADBLOCK_PAGE = String.raw`(function(){
if(window.__nothingAB)return;window.__nothingAB=1;
var HOSTS=${IFRAME_HOSTS};
function bad(u){try{var h=new URL(u,location.href).hostname.toLowerCase();for(var i=0;i<HOSTS.length;i++){var d=HOSTS[i];if(h===d||h.slice(-d.length-1)==='.'+d)return true}}catch(e){}return false}
var css=${JSON.stringify(SELECTORS)}+'{display:none!important;visibility:hidden!important;height:0!important;min-height:0!important}';
function style(){if(document.getElementById('__nothing_ab'))return;var s=document.createElement('style');s.id='__nothing_ab';s.textContent=css;(document.head||document.documentElement).appendChild(s)}
style();
var last=0;['pointerdown','touchstart','keydown','click'].forEach(function(t){window.addEventListener(t,function(){last=Date.now()},true)});
var open=window.open;
window.open=function(u){var gesture=(navigator.userActivation&&navigator.userActivation.isActive)||Date.now()-last<1000;if(!gesture||bad(u||''))return null;return open.apply(window,arguments)};
var WORD=/(^|[\s_-])(ad|ads|advert|advertisement|adhesion|sponsor)([\s_-]|$)/i;
var runs=0;
function sweep(){
if(++runs>60)return;
try{document.querySelectorAll('iframe[src]').forEach(function(f){if(bad(f.src)){f.style.setProperty('display','none','important')}});
document.querySelectorAll('body *').forEach(function(el){
if(el.children.length>40)return;var id=(el.id||'')+' '+(typeof el.className==='string'?el.className:'');if(!WORD.test(id))return;
var cs=getComputedStyle(el);if(cs.position==='fixed'||cs.position==='sticky'){el.style.setProperty('display','none','important')}})}catch(e){}}
var t=null;function later(){if(t||runs>60)return;t=setTimeout(function(){t=null;style();sweep()},400)}
document.addEventListener('DOMContentLoaded',later);window.addEventListener('load',later);
try{new MutationObserver(later).observe(document.documentElement,{childList:true,subtree:true})}catch(e){}
})();true;`;

/** Script a injectar antes do conteúdo: vazio se a pessoa desligou o bloqueio dentro das páginas. */
export const adblockPageScript = () => (getPrefs().inApp ? ADBLOCK_PAGE : '');
