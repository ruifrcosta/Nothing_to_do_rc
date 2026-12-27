/**
 * NOTHING Store: regras puras (sem React Native), testadas em __tests__/store.test.ts.
 * Os dados vêm da lista leve que Store.kt deriva do index-v2.json dos repositórios F-Droid.
 */

export type RepoId = 'fdroid' | 'izzy';
export type Repo = { id: RepoId; name: string; base: string; site: string; note: string; byDefault: boolean };

/** Fontes legais: repositórios públicos no formato F-Droid, com apps de licença livre. */
export const REPOS: Repo[] = [
  {
    id: 'fdroid', name: 'F-Droid', base: 'https://f-droid.org/repo', site: 'https://f-droid.org', byDefault: true,
    note: 'Repositório principal do F-Droid: apps de software livre compiladas pelo próprio F-Droid a partir do código-fonte.',
  },
  {
    id: 'izzy', name: 'IzzyOnDroid', base: 'https://apt.izzysoft.de/fdroid/repo', site: 'https://apt.izzysoft.de/fdroid/', byDefault: false,
    note: 'Repositório compatível com o F-Droid: apps de licença livre, com os APK publicados pelos próprios autores.',
  },
];

/** Entrada da lista leve (chaves curtas para ocupar pouco). */
export type StoreApp = {
  p: string; n: string; s: string; sl: string; i: string; c: string[]; l: string;
  a: number; u: number; v: string; vc: number; z: number; h: string; f: string; g: string; m: number;
  x: string[]; ok: boolean; o: number; ol: number;
  /** Repositório de onde veio (acrescentado ao ler). */
  repo: RepoId;
};

export type StoreDetails = { d: string; dl: string; sh: string[]; au: string; w: string; src: string; it: string; ar: Record<string, string>; wn: string };

export type InstalledInfo = { vc: number; v: string; signers: string[]; installer: string | null };

const repoOf = (id: RepoId) => REPOS.find((r) => r.id === id) ?? REPOS[0];

/** Endereço completo de um ficheiro do repositório (ícone, captura, APK). */
export function fileUrl(repo: RepoId, name: string): string | null {
  if (!name) return null;
  if (/^https:\/\//.test(name)) return name;
  const clean = name.startsWith('/') ? name : `/${name}`;
  if (clean.includes('..')) return null;
  return repoOf(repo).base + clean.split('/').map((s) => encodeURIComponent(s)).join('/');
}

/** Valida e normaliza a lista lida de list.json. */
export function parseList(json: string, repo: RepoId): StoreApp[] {
  let data: any;
  try { data = JSON.parse(json); } catch { return []; }
  const apps = Array.isArray(data?.apps) ? data.apps : [];
  const out: StoreApp[] = [];
  for (const a of apps) {
    if (!a || typeof a.p !== 'string' || !/^[A-Za-z0-9._]+$/.test(a.p) || typeof a.h !== 'string' || a.h.length !== 64 || typeof a.f !== 'string') continue;
    out.push({
      p: a.p, n: String(a.n || a.p), s: String(a.s || ''), sl: String(a.sl || ''), i: String(a.i || ''),
      c: Array.isArray(a.c) ? a.c.map(String) : [], l: String(a.l || ''),
      a: Number(a.a) || 0, u: Number(a.u) || 0, v: String(a.v || ''), vc: Number(a.vc) || 0, z: Number(a.z) || 0,
      h: a.h.toLowerCase(), f: a.f, g: String(a.g || '').toLowerCase(), m: Number(a.m) || 1,
      x: Array.isArray(a.x) ? a.x.map(String) : [], ok: a.ok !== false, o: Number(a.o) || 0, ol: Number(a.ol) || 0, repo,
    });
  }
  return out;
}

export function parseDetails(json: string | null): StoreDetails | null {
  if (!json) return null;
  try {
    const d = JSON.parse(json);
    return {
      d: String(d.d || ''), dl: String(d.dl || ''), sh: Array.isArray(d.sh) ? d.sh.map(String).slice(0, 8) : [],
      au: String(d.au || ''), w: String(d.w || ''), src: String(d.src || ''), it: String(d.it || ''),
      ar: d.ar && typeof d.ar === 'object' ? d.ar : {}, wn: String(d.wn || ''),
    };
  } catch { return null; }
}

/** Junta repositórios: uma entrada por pacote (F-Droid primeiro); as outras ficam em alternatives. */
export function mergeRepos(lists: StoreApp[][]): { apps: StoreApp[]; alternatives: Map<string, StoreApp[]> } {
  const byPkg = new Map<string, StoreApp[]>();
  for (const list of lists) for (const a of list) {
    const cur = byPkg.get(a.p);
    if (cur) cur.push(a); else byPkg.set(a.p, [a]);
  }
  const apps: StoreApp[] = [];
  const alternatives = new Map<string, StoreApp[]>();
  for (const [pkg, entries] of byPkg) {
    const order = [...entries].sort((x, y) => REPOS.findIndex((r) => r.id === x.repo) - REPOS.findIndex((r) => r.id === y.repo));
    apps.push(order[0]);
    alternatives.set(pkg, order);
  }
  return { apps, alternatives };
}

// ---------- texto

export const isPortuguese = (locale: string) => /^pt/i.test(locale);

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/** Descrição do índice (HTML simples ou texto) para texto corrido com parágrafos. */
export function htmlToText(html: string): string {
  if (!html) return '';
  let s = html.replace(/\r/g, '');
  s = s.replace(/<\s*br\s*\/?>/gi, '\n');
  s = s.replace(/<\s*\/\s*(p|div|h[1-6]|ul|ol)\s*>/gi, '\n\n');
  s = s.replace(/<\s*li[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (ENTITIES[k] !== undefined) return ENTITIES[k];
    if (k.startsWith('#x')) { const n = parseInt(k.slice(2), 16); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    if (k.startsWith('#')) { const n = parseInt(k.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return m;
  });
  // Travessões e meias-riscas viram vírgulas, como no resto do NOTHING.
  s = s.replace(/\s*[\u2014\u2013]\s*/g, ', ');
  s = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/** Licença SPDX legível em português (os identificadores mantêm-se). */
export function licenceLabel(spdx: string): string {
  if (!spdx) return 'Licença não indicada';
  return spdx
    .replace(/-or-later\b/g, ' ou posterior')
    .replace(/-only\b/g, '')
    .replace(/\bAND\b/g, 'e')
    .replace(/\bOR\b/g, 'ou');
}

export function formatSize(bytes: number): string {
  if (!bytes || bytes < 0) return 'Tamanho desconhecido';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function formatDate(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
}

/** Versões mínimas do Android por nível de API. */
export function androidVersion(sdk: number): string {
  const map: Record<number, string> = { 21: '5', 22: '5.1', 23: '6', 24: '7', 25: '7.1', 26: '8', 27: '8.1', 28: '9', 29: '10', 30: '11', 31: '12', 32: '12L', 33: '13', 34: '14', 35: '15', 36: '16' };
  return map[sdk] ?? (sdk > 36 ? String(sdk - 20) : '4');
}

// ---------- categorias e funcionalidades indesejadas

/** Categorias do F-Droid em português. As que não estão aqui juntam-se em Outras. */
export const CATEGORIES: Record<string, string> = {
  'App Store & Updater': 'Lojas e actualizações', Bookmark: 'Marcadores', Browser: 'Navegadores', Calculator: 'Calculadoras',
  'Calendar & Agenda': 'Calendário e agenda', 'Cloud Storage & File Sync': 'Nuvem e sincronização', Connectivity: 'Ligações',
  Development: 'Programação', Dictionary: 'Dicionários', Draw: 'Desenho', 'Ebook Reader': 'Leitores de livros', Email: 'Correio',
  'File Encryption & Vault': 'Cifra e cofres', 'File Transfer': 'Transferência de ficheiros', 'Finance Manager': 'Finanças',
  Forum: 'Fóruns', Gallery: 'Galerias', Games: 'Jogos', Graphics: 'Gráficos', 'Habit Tracker': 'Hábitos', 'Icon Pack': 'Pacotes de ícones',
  Internet: 'Internet', 'Keyboard & IME': 'Teclados', Launcher: 'Ecrãs iniciais', 'Local Media Player': 'Leitores de média',
  'Location Tracker & Sharer': 'Localização', Messaging: 'Mensagens', Money: 'Dinheiro', Multimedia: 'Multimédia',
  'Music Practice Tool': 'Prática musical', Navigation: 'Navegação', News: 'Notícias', Note: 'Notas', 'Online Media Player': 'Média em linha',
  'Pass Wallet': 'Bilhetes e cartões', 'Password & 2FA': 'Palavras-passe e 2FA', 'Phone & SMS': 'Telefone e SMS', Podcast: 'Podcasts',
  'Public Transport': 'Transportes públicos', Reading: 'Leitura', 'Recipe Manager': 'Receitas', 'Science & Education': 'Ciência e educação',
  Security: 'Segurança', 'Social Network': 'Redes sociais', 'Sports & Health': 'Desporto e saúde', System: 'Sistema', Task: 'Tarefas',
  'Text Editor': 'Editores de texto', Theming: 'Temas', Time: 'Tempo e relógio', 'Translation & Dictionary': 'Tradução',
  'Unit Convertor': 'Conversores', 'Voice & Video Chat': 'Chamadas de voz e vídeo', 'VPN & Proxy': 'VPN e proxy', Wallet: 'Carteiras',
  Wallpaper: 'Fundos', Weather: 'Tempo meteorológico', Workout: 'Treino', Writing: 'Escrita',
};
export const OTHER_CATEGORY = 'Outras';

export const categoryLabel = (c: string) => CATEGORIES[c] ?? OTHER_CATEGORY;

/** Categorias presentes, por número de apps, em português. */
export function categoryCounts(apps: StoreApp[]): { key: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const a of apps) {
    const labels = new Set(a.c.length ? a.c.map(categoryLabel) : [OTHER_CATEGORY]);
    for (const l of labels) counts.set(l, (counts.get(l) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ key: label, label, count }))
    .sort((x, y) => (x.label === OTHER_CATEGORY ? 1 : y.label === OTHER_CATEGORY ? -1 : y.count - x.count));
}

export const inCategory = (a: StoreApp, label: string) => (a.c.length ? a.c.map(categoryLabel) : [OTHER_CATEGORY]).includes(label);

/** Funcionalidades indesejadas (anti-features) do F-Droid: nome e explicação honesta. */
export const ANTI_FEATURES: Record<string, { label: string; text: string }> = {
  Ads: { label: 'Publicidade', text: 'Mostra anúncios.' },
  Tracking: { label: 'Rastreio', text: 'Envia dados sobre o uso ou a pessoa para terceiros.' },
  NonFreeNet: { label: 'Serviço de rede não livre', text: 'Depende de um serviço na internet que não é software livre.' },
  NonFreeAdd: { label: 'Promove extras não livres', text: 'Sugere ou instala complementos que não são software livre.' },
  NonFreeDep: { label: 'Depende de software não livre', text: 'Precisa de outra app ou biblioteca que não é software livre.' },
  NonFreeAssets: { label: 'Conteúdos não livres', text: 'Inclui imagens, sons ou outros conteúdos sem licença livre.' },
  UpstreamNonFree: { label: 'Original não livre', text: 'O projecto original tem partes não livres, retiradas nesta versão.' },
  NSFW: { label: 'Conteúdo para adultos', text: 'Pode mostrar conteúdo impróprio para menores.' },
  KnownVuln: { label: 'Falha de segurança conhecida', text: 'Esta versão tem uma falha de segurança conhecida.' },
  NoSourceSince: { label: 'Código-fonte indisponível', text: 'O código-fonte desta versão deixou de estar publicado.' },
  DisabledAlgorithm: { label: 'Assinatura fraca', text: 'O APK está assinado com um algoritmo considerado fraco.' },
  ApplicationDebuggable: { label: 'Versão de depuração', text: 'A app foi compilada em modo de depuração.' },
  TetheredNet: { label: 'Ligada a um serviço', text: 'Só funciona com um serviço na internet controlado pelo autor.' },
};
export const antiLabel = (k: string) => ANTI_FEATURES[k]?.label ?? 'Outra restrição';
export const antiText = (k: string) => ANTI_FEATURES[k]?.text ?? 'O repositório assinala uma restrição nesta app.';

// ---------- listas da página inicial

/** Apps conhecidas e úteis, mostradas em destaque quando existem no índice. */
export const FEATURED = [
  'app.organicmaps', 'org.videolan.vlc', 'de.danoeh.antennapod', 'org.wikipedia', 'com.beemdevelopment.aegis', 'org.localsend.localsend_app',
  'org.fossify.gallery', 'org.fossify.calendar', 'com.kunzisoft.keepass.libre', 'org.breezyweather', 'org.mozilla.fennec_fdroid',
  'net.osmand.plus', 'org.kde.kdeconnect_tp', 'org.jellyfin.mobile', 'com.nextcloud.client', 'org.fossify.notes',
];

export type Filters = { showIncompatible: boolean; hideAdult: boolean };
export const DEFAULT_FILTERS: Filters = { showIncompatible: false, hideAdult: true };

export function visible(apps: StoreApp[], f: Filters): StoreApp[] {
  return apps.filter((a) => (f.showIncompatible || a.ok) && !(f.hideAdult && a.x.includes('NSFW')));
}

export function featured(apps: StoreApp[], limit = 10): StoreApp[] {
  const by = new Map(apps.map((a) => [a.p, a]));
  return FEATURED.map((p) => by.get(p)).filter((a): a is StoreApp => !!a).slice(0, limit);
}

/** Novas: acrescentadas ao repositório mais recentemente. */
export const newest = (apps: StoreApp[], limit = 20) => [...apps].sort((x, y) => y.a - x.a).slice(0, limit);
/** Actualizadas: com versão nova mais recente, sem repetir as novas. */
export function recentlyUpdated(apps: StoreApp[], limit = 20, exclude: Set<string> = new Set()) {
  return [...apps].filter((a) => !exclude.has(a.p)).sort((x, y) => y.u - x.u).slice(0, limit);
}

// ---------- pesquisa

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function search(apps: StoreApp[], query: string, limit = 60): StoreApp[] {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(/\s+/).filter(Boolean);
  const scored: { a: StoreApp; score: number }[] = [];
  for (const a of apps) {
    const name = norm(a.n);
    const pkg = a.p.toLowerCase();
    const summary = norm(a.s);
    const cats = norm(a.c.map(categoryLabel).join(' '));
    let score = 0;
    if (name === q) score += 100;
    else if (name.startsWith(q)) score += 60;
    else if (name.includes(q)) score += 40;
    if (pkg.includes(q)) score += 15;
    for (const w of words) {
      if (name.includes(w)) score += 8;
      if (summary.includes(w)) score += 4;
      if (cats.includes(w)) score += 3;
    }
    if (score > 0) scored.push({ a, score: score + (a.ok ? 1 : 0) });
  }
  return scored.sort((x, y) => y.score - x.score || x.a.n.localeCompare(y.a.n)).slice(0, limit).map((s) => s.a);
}

// ---------- apps instaladas e actualizações

export type InstallStatus =
  | { kind: 'not-installed' }
  | { kind: 'installed'; version: string }
  | { kind: 'update'; from: string; to: string; entry: StoreApp }
  | { kind: 'other-signer'; version: string }
  | { kind: 'newer'; version: string };

/** Compara a app instalada com as entradas do índice (uma por repositório). */
export function statusOf(entries: StoreApp[], info: InstalledInfo | undefined | null): InstallStatus {
  if (!info) return { kind: 'not-installed' };
  const signers = new Set(info.signers.map((s) => s.toLowerCase()));
  const same = entries.filter((e) => !e.g || signers.has(e.g));
  if (!same.length) return { kind: 'other-signer', version: info.v };
  const best = [...same].filter((e) => e.ok).sort((x, y) => y.vc - x.vc)[0];
  if (best && best.vc > info.vc) return { kind: 'update', from: info.v, to: best.v, entry: best };
  if (best && best.vc < info.vc) return { kind: 'newer', version: info.v };
  return { kind: 'installed', version: info.v };
}

export function updatesFor(apps: StoreApp[], alternatives: Map<string, StoreApp[]>, installed: Record<string, InstalledInfo>) {
  const out: { app: StoreApp; status: Extract<InstallStatus, { kind: 'update' }> }[] = [];
  for (const a of apps) {
    const info = installed[a.p];
    if (!info) continue;
    const st = statusOf(alternatives.get(a.p) ?? [a], info);
    if (st.kind === 'update') out.push({ app: a, status: st });
  }
  return out.sort((x, y) => x.app.n.localeCompare(y.app.n));
}

/** Mensagem para o estado da instalação nativa. */
export function installMessage(state: string, error: string | null): string {
  switch (state) {
    case 'downloading': return 'A descarregar';
    case 'verifying': return 'A verificar o ficheiro';
    case 'confirm': return 'Confirme a instalação no ecrã do Android';
    case 'installing': return 'A instalar';
    case 'done': return 'Instalada';
    case 'permission': return 'O Android ainda não deixa o NOTHING instalar apps. Autorize em Instalar apps desconhecidas e volte a tentar.';
    case 'error':
      if (error === 'verificacao') return 'O ficheiro descarregado não corresponde ao do repositório. Nada foi instalado. Tente de novo mais tarde.';
      if (error === 'origem') return 'O endereço do ficheiro não é de um repositório permitido. Nada foi instalado.';
      if (error === 'conflito') return 'Já existe uma versão desta app assinada por outra fonte. Desinstale-a primeiro para instalar esta.';
      if (error === 'incompativel') return 'Esta app não é compatível com este telefone.';
      if (error === 'espaco') return 'Falta espaço no telefone. Liberte espaço e tente de novo.';
      if (error === 'confirmacao') return 'O ecrã de confirmação do Android não abriu. Tente de novo.';
      if (error && /^http/.test(error)) return 'O repositório não respondeu. Verifique a ligação e tente de novo.';
      return 'A instalação falhou. Verifique a ligação e tente de novo.';
    default: return '';
  }
}

/** A lista do repositório está velha? (actualiza uma vez por dia) */
export const isStale = (updatedAt: number, now = Date.now()) => !updatedAt || now - updatedAt > 24 * 3600 * 1000;

// ---------- ícones próprios das apps do NOTHING

const ALIAS_LINK = /^[a-z0-9]{1,32}$/;
/** Ligação interna para a app aberta por um ícone próprio. */
export const aliasLink = (id: string | null | undefined) => (id && ALIAS_LINK.test(id) ? `nothingapp://m/${id}` : null);
