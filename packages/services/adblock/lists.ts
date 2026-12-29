/*
 * Listas de bloqueio de anúncios: catálogo, leitura dos formatos hosts e de domínios, validação,
 * compactação e procura com domínios pai. Lógica pura, sem módulos nativos (testada em __tests__/adblock.test.ts).
 */

export type BlockList = {
  id: string;
  name: string;
  desc: string;
  /** Ficheiro descarregado. */
  url: string;
  /** Página do projecto, mostrada nos créditos. */
  home: string;
  licence: string;
  defaultOn: boolean;
  /** Abaixo deste número de domínios a transferência é recusada (ficheiro cortado ou errado). */
  minDomains: number;
};

/**
 * Listas abertas, descarregadas no telefone (não vêm dentro da app). Licenças confirmadas nos repositórios:
 * StevenBlack MIT, HaGeZi GPL 3.0, 1Hosts MPL 2.0.
 */
export const LISTS: BlockList[] = [
  {
    id: 'stevenblack',
    name: 'StevenBlack hosts, unificada',
    desc: 'Anúncios, rastreadores e programas maliciosos. Junta várias listas conhecidas. Equilibrada, raramente estraga sites.',
    url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts',
    home: 'https://github.com/StevenBlack/hosts',
    licence: 'MIT',
    defaultOn: true,
    minDomains: 20000,
  },
  {
    id: 'hagezi-pro',
    name: 'HaGeZi Multi PRO',
    desc: 'Mais ampla: anúncios, rastreadores, telemetria, burlas e páginas falsas. Pode bloquear alguns serviços legítimos.',
    url: 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro-onlydomains.txt',
    home: 'https://github.com/hagezi/dns-blocklists',
    licence: 'GPL 3.0',
    defaultOn: false,
    minDomains: 50000,
  },
  {
    id: '1hosts-lite',
    name: '1Hosts Lite',
    desc: 'Anúncios e rastreadores, com poucos falsos positivos.',
    url: 'https://raw.githubusercontent.com/badmojr/1Hosts/main/Lite/domains.txt',
    home: 'https://github.com/badmojr/1Hosts',
    licence: 'MPL 2.0',
    defaultOn: false,
    minDomains: 50000,
  },
];

export const listById = (id: string) => LISTS.find((l) => l.id === id) ?? null;

/** Identificador da lista mínima incluída na app, usada antes da primeira transferência. */
export const BASE_ID = 'base';
/** Sobe quando BUILTIN muda, para a app voltar a escrever a lista mínima. */
export const BASE_VERSION = 1;

/**
 * Lista mínima incluída na app: servidores de anúncios e rastreio muito comuns.
 * Garante algum bloqueio antes da primeira transferência e nas WebViews quando não há listas.
 */
export const BUILTIN: string[] = [
  // Google
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com', 'googletagservices.com',
  'adservice.google.com', 'pagead2.googlesyndication.com', 'app-measurement.com',
  // Trocas de anúncios e redes
  'adnxs.com', 'adsrvr.org', 'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'amazon-adsystem.com',
  'pubmatic.com', 'rubiconproject.com', 'openx.net', 'casalemedia.com', 'smartadserver.com', 'adform.net',
  'teads.tv', 'yieldmo.com', 'sharethrough.com', '33across.com', 'indexww.com', 'contextweb.com', 'lijit.com',
  'bidswitch.net', 'mathtag.com', 'media.net', 'adroll.com', 'zedo.com', 'revcontent.com', 'mgid.com',
  'advertising.com', 'adtechus.com', 'yieldlab.net', 'improvedigital.com', 'adition.com', 'serving-sys.com',
  'sizmek.com', 'flashtalking.com', 'adsafeprotected.com', 'moatads.com', 'doubleverify.com',
  // Medição e rastreio
  'scorecardresearch.com', 'quantserve.com', 'quantcount.com', 'demdex.net', 'everesttech.net', 'rlcdn.com',
  'krxd.net', 'bluekai.com', 'exelator.com', 'agkn.com', 'tapad.com', 'hotjar.com', 'mouseflow.com',
  'chartbeat.net', 'nr-data.net', 'appsflyer.com', 'flurry.com',
  'analytics.tiktok.com', 'ads-twitter.com', 'ads.linkedin.com', 'an.facebook.com', 'pixel.facebook.com',
  // Anúncios em apps
  'applovin.com', 'applvn.com', 'unityads.unity3d.com', 'mopub.com', 'inmobi.com', 'chartboost.com', 'vungle.com',
  'startappservice.com', 'adcolony.com', 'ironsrc.com', 'supersonicads.com', 'tapjoy.com', 'fyber.com',
  'mintegral.com', 'mintegral.net', 'pangle.io', 'pangleglobal.com', 'admob.com',
  // Janelas e redireccionamentos
  'popads.net', 'popcash.net', 'propellerads.com', 'adsterra.com', 'exoclick.com', 'juicyads.com',
  'trafficjunky.net', 'hilltopads.net', 'onclickads.net', 'adcash.com', 'clickadu.com', 'richpush.co',
  'pushwhy.com', 'popmyads.com', 'admaven.com', 'ad-maven.com',
];

/** Nomes que aparecem em ficheiros hosts e nunca são domínios a bloquear. */
const IGNORED = new Set(['localhost', 'localhost.localdomain', 'local', 'broadcasthost', '0.0.0.0', 'ip6-localhost', 'ip6-loopback',
  'ip6-localnet', 'ip6-mcastprefix', 'ip6-allnodes', 'ip6-allrouters', 'ip6-allhosts']);
const HOST_IP = /^(0\.0\.0\.0|127\.0\.0\.1|::1?|::0|0:0:0:0:0:0:0:0|fe80::1%lo0|ff0[02]::\d)$/i;
const LABEL = /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Domínio normalizado (minúsculas, sem ponto final nem *.) ou null se não for um nome válido com pelo menos um ponto. */
export function cleanDomain(raw: string): string | null {
  let d = raw.trim().toLowerCase();
  if (d.startsWith('*.')) d = d.slice(2);
  if (d.endsWith('.')) d = d.slice(0, -1);
  if (!d || d.length > 253 || IGNORED.has(d) || IPV4.test(d) || d.startsWith('ip6-')) return null;
  const labels = d.split('.');
  if (labels.length < 2) return null;
  for (const l of labels) if (!LABEL.test(l)) return null;
  return d;
}

/** Domínio de uma linha de lista: formato hosts (0.0.0.0 nome), domínio simples, *.domínio ou ||domínio^. */
export function parseLine(line: string): string | null {
  let s = line;
  const hash = s.indexOf('#');
  if (hash >= 0) s = s.slice(0, hash);
  s = s.trim();
  if (!s || s[0] === '!' || s[0] === '[') return null;
  if (s.startsWith('||')) {
    const m = /^\|\|([a-z0-9._*-]+)\^$/i.exec(s);
    return m ? cleanDomain(m[1]) : null;
  }
  const parts = s.split(/\s+/);
  if (parts.length >= 2 && HOST_IP.test(parts[0])) return cleanDomain(parts[1]);
  if (parts.length === 1) return cleanDomain(parts[0]);
  return null;
}

/** Lê uma lista inteira e devolve os domínios sem repetidos. */
export function parseList(text: string): string[] {
  const out = new Set<string>();
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const d = parseLine(lines[i]);
    if (d) out.add(d);
  }
  return [...out];
}

/** Igual a parseList, mas devolve o controlo à interface a cada bloco de linhas (listas grandes no telefone). */
export async function parseListAsync(text: string, chunk = 20000): Promise<string[]> {
  const out = new Set<string>();
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const d = parseLine(lines[i]);
    if (d) out.add(d);
    if (i > 0 && i % chunk === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return [...out];
}

/** Erro já escrito para a pessoa, ou null se a lista parecer certa. */
export function validateList(text: string, domains: string[], minDomains: number): string | null {
  if (text.length < 1000) return 'O ficheiro descarregado está vazio ou incompleto.';
  if (text.length > 40 * 1024 * 1024) return 'O ficheiro descarregado é grande demais.';
  if (/<html|<!doctype/i.test(text.slice(0, 600))) return 'A fonte devolveu uma página web em vez da lista.';
  if (domains.length < minDomains) return `A lista tem só ${domains.length} domínios; esperavam-se pelo menos ${minDomains}.`;
  return null;
}

/** Pais de um domínio, sem o domínio de topo: a.b.exemplo.com dá b.exemplo.com e exemplo.com. */
export function parents(host: string): string[] {
  const out: string[] = [];
  let i = host.indexOf('.');
  while (i >= 0) {
    const rest = host.slice(i + 1);
    if (rest.indexOf('.') < 0) break;
    out.push(rest);
    i = host.indexOf('.', i + 1);
  }
  return out;
}

/** Retira domínios cujo pai já está na lista (a procura com domínios pai já os bloqueia). */
export function compact(domains: string[]): string[] {
  const set = new Set(domains);
  return domains.filter((d) => !parents(d).some((p) => set.has(p)));
}

/** Procura com domínios pai: ads.exemplo.com fica bloqueado se exemplo.com estiver na lista. Os permitidos ganham sempre. */
export class DomainMatcher {
  private block: Set<string>;
  private allow: Set<string>;
  constructor(block: Iterable<string>, allow: Iterable<string> = []) {
    this.block = new Set([...block].map((d) => cleanDomain(d)).filter((d): d is string => !!d));
    this.allow = new Set([...allow].map((d) => cleanDomain(d)).filter((d): d is string => !!d));
  }
  get size() { return this.block.size; }
  private hit(set: Set<string>, host: string) { return set.has(host) || parents(host).some((p) => set.has(p)); }
  blocks(host: string): boolean {
    const h = cleanDomain(host);
    if (!h) return false;
    return !this.hit(this.allow, h) && this.hit(this.block, h);
  }
}

/** Domínio escrito pela pessoa para os permitidos: aceita um endereço completo (https://site/caminho) ou só o nome. */
export function normaliseHost(input: string): string | null {
  let s = input.trim();
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(s);
  if (m) s = m[1];
  s = s.replace(/^[^@]*@/, '').replace(/:\d+$/, '').split(/[/?#]/)[0];
  return cleanDomain(s);
}

/** Domínio de um endereço web, ou null. */
export function hostOfUrl(url: string): string | null {
  const m = /^https?:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i.exec(url);
  return m ? m[1].toLowerCase() : null;
}

/** Uma lista é actualizada de novo depois de uma semana. */
export const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
export const isStale = (updatedAt: number | undefined, now = Date.now()) => !updatedAt || now - updatedAt > REFRESH_MS;
