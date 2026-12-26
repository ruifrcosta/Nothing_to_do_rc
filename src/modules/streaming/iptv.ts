import { getText, HttpError } from '../../core/http';
import { load, save } from '../../core/storage';

/*
 * Canais de TV em directo: listas públicas do iptv-org (domínio público, Unlicense).
 * Uma lista M3U por país; cada entrada aponta para o sinal publicado pelo próprio canal.
 * https://github.com/iptv-org/iptv
 */

export type Channel = {
  id: string;
  name: string;
  logo?: string;
  categories: string[];
  url: string;
  headers?: Record<string, string>;
  quality?: string;
  notes: string[];
  country: string;
};

export const COUNTRIES: { code: string; label: string }[] = [
  { code: 'ao', label: 'Angola' },
  { code: 'pt', label: 'Portugal' },
  { code: 'br', label: 'Brasil' },
  { code: 'mz', label: 'Moçambique' },
  { code: 'cv', label: 'Cabo Verde' },
];

const CATEGORY: Record<string, string> = {
  general: 'Geral', news: 'Informação', sports: 'Desporto', music: 'Música', religious: 'Religião', entertainment: 'Entretenimento',
  kids: 'Infantil', movies: 'Filmes', series: 'Séries', documentary: 'Documentários', culture: 'Cultura', education: 'Educação',
  lifestyle: 'Estilo de vida', business: 'Economia', legislative: 'Parlamento', comedy: 'Comédia', cooking: 'Culinária', travel: 'Viagens',
  weather: 'Meteorologia', animation: 'Animação', family: 'Família', science: 'Ciência', classic: 'Clássicos', auto: 'Automóveis', outdoor: 'Ar livre', relax: 'Relaxar', shop: 'Compras',
};

const NOTE: Record<string, string> = { 'not 24/7': 'Nem sempre no ar', 'geo-blocked': 'Pode estar bloqueado fora do país' };

export const listUrl = (code: string) => `https://iptv-org.github.io/iptv/countries/${code}.m3u`;
const cacheKey = (code: string) => `http:GET:${listUrl(code)}`;

const attr = (line: string, name: string) => new RegExp(`${name}="([^"]*)"`, 'i').exec(line)?.[1]?.trim() || undefined;

/** Lê uma lista M3U do iptv-org e devolve só os canais com endereço de sinal válido. */
export function parseM3u(text: string, country: string): Channel[] {
  const out: Channel[] = [];
  const seen = new Set<string>();
  let info: string | null = null;
  let headers: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) { info = line; headers = {}; continue; }
    if (line.startsWith('#EXTVLCOPT:')) {
      const [k, ...v] = line.slice(11).split('=');
      const value = v.join('=').trim();
      if (/http-referrer/i.test(k) && value) headers.Referer = value;
      if (/http-user-agent/i.test(k) && value) headers['User-Agent'] = value;
      continue;
    }
    if (line.startsWith('#')) continue;
    if (!info || !/^https?:\/\//i.test(line)) { info = null; continue; }
    let name = info.slice(info.lastIndexOf(',') + 1).trim();
    const notes: string[] = [];
    name = name.replace(/\[([^\]]+)\]/g, (_, n: string) => { const pt = NOTE[n.trim().toLowerCase()]; if (pt) notes.push(pt); return ''; });
    let quality: string | undefined;
    name = name.replace(/\((\d{3,4}p)\)/i, (_, q: string) => { quality = q; return ''; }).replace(/\s+/g, ' ').trim();
    const tvg = attr(info, 'tvg-id');
    const id = `${country}:${tvg || name}:${line}`;
    if (name && !seen.has(id)) {
      seen.add(id);
      const categories = (attr(info, 'group-title') ?? '').split(';').map((c) => CATEGORY[c.trim().toLowerCase()]).filter((c): c is string => !!c);
      const logo = attr(info, 'tvg-logo');
      out.push({ id, name, logo: logo?.startsWith('https://') ? logo : undefined, categories, url: line, headers: Object.keys(headers).length ? headers : undefined, quality, notes, country });
    }
    info = null;
  }
  return out;
}

/** Canais de um país; guarda a última lista para abrir sem rede (o useResource lê-a pela cacheUrl). */
export async function channels(code: string): Promise<Channel[]> {
  const mem = await load<{ at: number; data: Channel[] } | null>(cacheKey(code), null);
  if (mem && Date.now() - mem.at < 6 * 3600000 && mem.data?.length) return mem.data;
  const text = await getText(listUrl(code), 20000);
  if (!/#EXTM3U/i.test(text)) throw new HttpError('A lista de canais veio num formato inesperado. Tente de novo mais tarde.');
  const list = parseM3u(text, code);
  save(cacheKey(code), { at: Date.now(), data: list });
  return list;
}
