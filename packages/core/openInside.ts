/*
 * Ligações dentro do NOTHING. Decide para onde vai cada endereço sem sair da app:
 * páginas web para o visualizador interno, vídeos e emissões do YouTube para o leitor
 * incorporado oficial, correio para o Correio, coordenadas para os Mapas. Só tel: e sms:
 * seguem para o sistema (são funções do telefone). Esquemas de outras apps (intent:,
 * market:, whatsapp:, ...) nunca abrem sozinhos: a app pergunta primeiro.
 *
 * Este ficheiro é lógica pura (sem React nem módulos nativos) para poder ser testado.
 */

export type OpenOpts = { title?: string; reader?: boolean };

export type InsideTarget =
  | { kind: 'page'; url: string; reader: boolean }
  | { kind: 'youtube'; embed: string; watch: string; videoId?: string; channelId?: string; live: boolean }
  | { kind: 'mail'; to: string; subject: string }
  | { kind: 'map'; lat: number; lon: number; label: string }
  | { kind: 'system'; url: string }
  | { kind: 'app'; url: string; scheme: string; fallback: string | null }
  | { kind: 'invalid'; url: string };

/** Identificação do NOTHING perante o leitor incorporado do YouTube (cabeçalho Referer e origin). */
export const EMBED_ORIGIN = 'https://com.osam.nothingapp';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const LIST_ID = /^[A-Za-z0-9_-]{10,64}$/;
const YT_HOST = /^(?:www\.|m\.)?(?:youtube\.com|youtube-nocookie\.com)$/i;

/** Lê um parâmetro de uma query string sem depender de URL (que falta em alguns motores JS). */
function param(query: string, name: string): string | null {
  for (const part of query.replace(/^[?#]/, '').split(/[&#]/)) {
    const i = part.indexOf('=');
    const k = i < 0 ? part : part.slice(0, i);
    if (k === name) {
      try { return decodeURIComponent((i < 0 ? '' : part.slice(i + 1)).replace(/\+/g, ' ')); } catch { return null; }
    }
  }
  return null;
}

/** "90", "1m30s", "1h2m3s" em segundos. */
export function startSeconds(v: string | null | undefined): number {
  if (!v) return 0;
  if (/^\d+$/.test(v)) return Number(v);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(v);
  if (!m || !m[0]) return 0;
  return (Number(m[1] ?? 0) * 3600) + (Number(m[2] ?? 0) * 60) + Number(m[3] ?? 0);
}

export type YouTubeRef =
  | { type: 'video'; id: string; start: number }
  | { type: 'playlist'; list: string }
  | { type: 'channel'; id: string }
  | { type: 'handle'; handle: string; live: boolean };

/** Reconhece ligações do YouTube (web, curtas, incorporadas, vnd.youtube e youtube://). */
export function parseYouTube(raw: string): YouTubeRef | null {
  const s = raw.trim();
  const vnd = /^vnd\.youtube:(?:\/\/)?([A-Za-z0-9_-]{11})/i.exec(s);
  if (vnd) return { type: 'video', id: vnd[1], start: 0 };
  const m = /^(?:https?|youtube):\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(s);
  if (!m) return null;
  const host = m[1].toLowerCase();
  const path = m[2] || '/';
  const query = m[3] ?? '';
  const start = startSeconds(param(query, 't') ?? param(query, 'start') ?? param(m[4] ?? '', 't'));
  if (host === 'youtu.be') {
    const id = path.split('/')[1] ?? '';
    return VIDEO_ID.test(id) ? { type: 'video', id, start } : null;
  }
  if (!YT_HOST.test(host)) return null;
  const parts = path.split('/').filter(Boolean);
  const v = param(query, 'v');
  if (parts[0] === 'watch' && v && VIDEO_ID.test(v)) return { type: 'video', id: v, start };
  if (['shorts', 'embed', 'live', 'v'].includes(parts[0] ?? '') && VIDEO_ID.test(parts[1] ?? '')) return { type: 'video', id: parts[1], start };
  const list = param(query, 'list');
  if ((parts[0] === 'playlist' || (parts[0] === 'embed' && parts[1] === 'videoseries')) && list && LIST_ID.test(list)) return { type: 'playlist', list };
  if (parts[0] === 'embed' && parts[1] === 'live_stream') {
    const ch = param(query, 'channel');
    return ch && CHANNEL_ID.test(ch) ? { type: 'channel', id: ch } : null;
  }
  if (parts[0] === 'channel' && CHANNEL_ID.test(parts[1] ?? '')) return { type: 'channel', id: parts[1] };
  if (parts[0]?.startsWith('@') && /^@[\w.-]{2,100}$/.test(parts[0])) return { type: 'handle', handle: parts[0], live: parts[1] === 'live' || parts[1] === 'streams' };
  return null;
}

/** Endereço do leitor incorporado oficial (o único permitido pelos termos do YouTube). */
export function youtubeEmbed(ref: YouTubeRef, opts: { autoplay?: boolean; start?: number } = {}): string | null {
  const common = `playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(EMBED_ORIGIN)}&hl=pt-PT${opts.autoplay ? '&autoplay=1' : ''}`;
  if (ref.type === 'video') {
    const start = Math.max(0, Math.floor(opts.start ?? ref.start));
    return `https://www.youtube-nocookie.com/embed/${ref.id}?${common}${start > 0 ? `&start=${start}` : ''}`;
  }
  if (ref.type === 'playlist') return `https://www.youtube-nocookie.com/embed/videoseries?list=${ref.list}&${common}`;
  if (ref.type === 'channel') return `https://www.youtube.com/embed/live_stream?channel=${ref.id}&${common}`;
  return null;
}

/** Página do YouTube equivalente, para abrir dentro do NOTHING quando o leitor incorporado não serve. */
export function youtubePage(ref: YouTubeRef): string {
  if (ref.type === 'video') return `https://m.youtube.com/watch?v=${ref.id}`;
  if (ref.type === 'playlist') return `https://m.youtube.com/playlist?list=${ref.list}`;
  if (ref.type === 'channel') return `https://m.youtube.com/channel/${ref.id}/live`;
  return `https://m.youtube.com/${ref.handle}${ref.live ? '/live' : ''}`;
}

/** Converte intent://...#Intent;scheme=x;...;end na alternativa web, se a página a deu. */
function intentFallback(url: string): string | null {
  const m = /#Intent;(.*)end;?$/i.exec(url);
  if (!m) return null;
  const f = /(?:^|;)S\.browser_fallback_url=([^;]*)/.exec(m[1]);
  if (!f) return null;
  try { const d = decodeURIComponent(f[1]); return /^https?:\/\//i.test(d) ? d : null; } catch { return null; }
}

/** Decide para onde vai um endereço dentro do NOTHING. */
export function routeUrl(raw: string | null | undefined, opts: OpenOpts = {}): InsideTarget {
  const s = (raw ?? '').trim();
  if (!s) return { kind: 'invalid', url: s };
  const scheme = (/^([a-z][a-z0-9+.-]*):/i.exec(s)?.[1] ?? '').toLowerCase();

  if (!scheme || scheme === 'http' || scheme === 'https' || scheme === 'youtube' || scheme === 'vnd.youtube') {
    let url = s;
    if (!scheme) {
      if (!/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/.test(s)) return { kind: 'invalid', url: s };
      url = `https://${s}`;
    }
    const yt = parseYouTube(url);
    if (yt) {
      const embed = youtubeEmbed(yt);
      if (embed) {
        return {
          kind: 'youtube', embed, watch: youtubePage(yt), live: yt.type === 'channel',
          ...(yt.type === 'video' ? { videoId: yt.id } : {}), ...(yt.type === 'channel' ? { channelId: yt.id } : {}),
        };
      }
      return { kind: 'page', url: youtubePage(yt), reader: false };
    }
    if (scheme === 'youtube' || scheme === 'vnd.youtube') return { kind: 'page', url: 'https://m.youtube.com', reader: false };
    return { kind: 'page', url, reader: !!opts.reader };
  }

  if (scheme === 'tel' || scheme === 'sms' || scheme === 'smsto') return { kind: 'system', url: s };

  if (scheme === 'mailto') {
    const [addr, query] = s.slice(7).split('?');
    let to = addr ?? '';
    try { to = decodeURIComponent(to); } catch {}
    return { kind: 'mail', to, subject: param(query ?? '', 'subject') ?? '' };
  }

  if (scheme === 'geo') {
    const m = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)[^?]*(?:\?(.*))?$/i.exec(s);
    if (m) {
      let lat = Number(m[1]);
      let lon = Number(m[2]);
      const q = m[3] ? param(m[3], 'q') ?? '' : '';
      const inQ = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s*(?:\((.*)\))?$/.exec(q);
      let label = q;
      if (inQ) { lat = Number(inQ[1]); lon = Number(inQ[2]); label = inQ[3] ?? ''; }
      const known = !(lat === 0 && lon === 0);
      if (known && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { kind: 'map', lat, lon, label: label.trim() || 'Local' };
    }
    return { kind: 'app', url: s, scheme, fallback: null };
  }

  if (scheme === 'about' || scheme === 'javascript' || scheme === 'data' || scheme === 'file' || scheme === 'blob') return { kind: 'invalid', url: s };

  return { kind: 'app', url: s, scheme, fallback: scheme === 'intent' ? intentFallback(s) : null };
}

/** Página HTML que envolve o leitor incorporado e avisa a app do tempo, do estado e dos erros. */
export function youtubeHtml(embed: string): string {
  const src = embed.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{position:absolute;top:0;left:0;width:100%;height:100%;border:0}</style></head>
<body><iframe id="p" src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
<script>(function(){var f=document.getElementById('p');
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
function hello(){try{f.contentWindow.postMessage(JSON.stringify({event:'listening',id:'p',channel:'widget'}),'*')}catch(e){}}
window.nothingCmd=function(fn,args){try{f.contentWindow.postMessage(JSON.stringify({event:'command',func:fn,args:args||[],id:'p',channel:'widget'}),'*')}catch(e){}};
f.addEventListener('load',function(){hello();setTimeout(hello,800)});
window.addEventListener('message',function(e){var d;try{d=typeof e.data==='string'?JSON.parse(e.data):e.data}catch(x){return}if(!d)return;
if(d.event==='infoDelivery'&&d.info){if(typeof d.info.currentTime==='number')post({type:'time',t:d.info.currentTime});if(typeof d.info.playerState==='number')post({type:'state',s:d.info.playerState})}
else if(d.event==='onStateChange')post({type:'state',s:d.info});
else if(d.event==='onError')post({type:'error',code:d.info});
else if(d.event==='onReady')post({type:'ready'});});
})();true;</script></body></html>`;
}

/** Texto para os erros do leitor incorporado do YouTube. */
export function youtubeErrorText(code: number, live: boolean): string {
  if (code === 101 || code === 150 || code === 152) return 'O dono deste vídeo não permite vê-lo fora do YouTube. Pode abrir a página do vídeo aqui no NOTHING.';
  if (code === 2 || code === 100) return live ? 'O canal não está a emitir em directo agora. Pode ver a página do canal aqui no NOTHING.' : 'Este vídeo foi retirado ou o endereço está errado.';
  if (code === 153) return 'O YouTube recusou o leitor incorporado. Abra a página do vídeo aqui no NOTHING.';
  return 'O vídeo não abriu. Verifique a ligação à Internet e tente de novo.';
}

// ---------- pedidos automáticos para sair ----------

const declined = new Set<string>();
/** Uma página que já recebeu "Ficar no NOTHING" para este esquema não volta a perguntar nesta sessão. */
export function shouldAskLeave(host: string, scheme: string) { return !declined.has(`${host}|${scheme}`); }
export function rememberStay(host: string, scheme: string) { declined.add(`${host}|${scheme}`); }

// ---------- abridor global ----------

type Opener = (url: string, opts?: OpenOpts) => void;
/**
 * Um abridor por superfície React ('' é o launcher; as outras são apps nas suas tarefas próprias, docs/APPS-REAIS.md).
 * O endereço abre na superfície que está à frente, que é onde a pessoa tocou.
 */
const openers = new Map<string, Opener>();
let frontOf: () => string | null = () => null;

/** Liga o abridor de uma superfície (feito pelo ExternalAppProvider, que conhece a navegação dela). */
export function setInsideOpener(fn: Opener | null, root: string | null = null) {
  const key = root ?? '';
  if (fn) openers.set(key, fn); else openers.delete(key);
}

/** Diz qual superfície está à frente (ligado por packages/core/tasks.ts). */
export function setInsideFront(fn: () => string | null) { frontOf = fn; }

/** Abre um endereço dentro do NOTHING a partir de qualquer código. Devolve false se ainda não há abridor. */
export function openInside(url?: string | null, opts?: OpenOpts): boolean {
  if (!url) return false;
  let front: string | null = null;
  try { front = frontOf(); } catch {}
  const opener = openers.get(front ?? '') ?? openers.get('') ?? [...openers.values()].pop();
  if (!opener) return false;
  try { opener(url, opts); return true; } catch { return false; }
}
