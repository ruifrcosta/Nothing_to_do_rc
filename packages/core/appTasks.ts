/*
 * Apps do NOTHING como apps verdadeiras do Android (docs/APPS-REAIS.md).
 *
 * No launcher, cada app de apps/<nome> com "autonoma" abre numa tarefa própria do Android: entrada própria nos
 * Recentes, ícone próprio na gaveta do telefone e voltar que sai da app. O JavaScript é o mesmo (um só motor
 * Hermes); cada tarefa é uma superfície React própria, registada como NothingApp.
 *
 * Este ficheiro é lógica pura (sem React nem módulos nativos), testada em __tests__/apps-reais.test.ts.
 */

/** Componente registado no AppRegistry para as tarefas das apps (getMainComponentName de AppTaskActivity). */
export const TASK_COMPONENT = 'NothingApp';

/** Uma app do NOTHING com tarefa própria, como vem de app.config.js (extra.nothingTasks). */
export type TaskApp = { app: string; nome: string; modules: string[]; android: string };

const APP_ID = /^[a-z]{2,20}$/;
const MODULE_ID = /^[a-z][a-z0-9-]{0,31}$/;
const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

/** Valida a tabela vinda da configuração. Entradas incompletas ou repetidas ficam de fora. */
export function normaliseTable(raw: unknown): TaskApp[] {
  if (!Array.isArray(raw)) return [];
  const apps = new Set<string>();
  const mods = new Set<string>();
  const out: TaskApp[] = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue;
    const { app, nome, modules, android } = e as Record<string, unknown>;
    if (typeof app !== 'string' || !APP_ID.test(app) || apps.has(app)) continue;
    if (typeof nome !== 'string' || !nome.trim()) continue;
    if (typeof android !== 'string' || !PACKAGE.test(android)) continue;
    const list = Array.isArray(modules) ? modules.filter((m): m is string => typeof m === 'string' && MODULE_ID.test(m) && !mods.has(m)) : [];
    if (!list.length) continue;
    apps.add(app);
    list.forEach((m) => mods.add(m));
    out.push({ app, nome: nome.trim(), modules: list, android });
  }
  return out;
}

/** Dono de cada módulo: módulo para app. */
export function ownersOf(table: readonly TaskApp[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of table) for (const m of t.modules) out[m] = t.app;
  return out;
}

export type OpenTarget = { kind: 'here' } | { kind: 'task'; app: string } | { kind: 'launcher' };

/**
 * Onde abre um destino de go(moduleId, ecrã).
 * - from: app da superfície que pede (null no launcher).
 * - native: as tarefas existem nesta instalação (Android com o módulo e a tabela).
 * No launcher: módulos de uma app com tarefa vão para essa tarefa; os outros (FDAIE, Ponto, dados) ficam no launcher.
 * Numa tarefa: os módulos da própria app e os internos (visualizador de páginas, PDF nativo) ficam na tarefa;
 * módulos de outra app abrem a tarefa dela; o resto do launcher (ecrãs do início, FDAIE, Central) abre no launcher.
 */
export function decideOpen(o: {
  from: string | null;
  moduleId: string | null;
  owners: Record<string, string>;
  native: boolean;
  known: (id: string) => boolean;
  hidden: (id: string) => boolean;
}): OpenTarget {
  if (!o.native) return { kind: 'here' };
  if (o.moduleId === null) return o.from === null ? { kind: 'here' } : { kind: 'launcher' };
  const owner = o.owners[o.moduleId];
  if (owner) return owner === o.from ? { kind: 'here' } : { kind: 'task', app: owner };
  if (o.from === null) return { kind: 'here' };
  // Destino desconhecido: fica na tarefa, que mostra o aviso de destino em falta em vez de um ecrã em branco.
  if (!o.known(o.moduleId) || o.hidden(o.moduleId)) return { kind: 'here' };
  return { kind: 'launcher' };
}

// ---------- ligações nothingapp://

/** Anfitriões de nothingapp:// que não são módulos. */
export const RESERVED_HOSTS: readonly string[] = ['m', 'central', 'api', 'home'];
/** Parâmetros maiores do que isto não viajam na ligação (o ecrã abre sem eles). */
export const MAX_LINK_PARAMS = 4000;

export type TaskLink = { moduleId: string; screen: string; params: Record<string, unknown> };

const SCREEN = /^[A-Za-z][A-Za-z0-9-]{0,40}$/;

/** nothingapp://m/<módulo>/<ecrã>?p=<parâmetros em JSON>. */
export function buildTaskLink(moduleId: string, screen = 'index', params: Record<string, unknown> = {}): string | null {
  if (!MODULE_ID.test(moduleId)) return null;
  const sc = SCREEN.test(screen) ? screen : 'index';
  let query = '';
  if (params && Object.keys(params).length) {
    try {
      const j = JSON.stringify(params);
      if (j.length <= MAX_LINK_PARAMS) query = `?p=${encodeURIComponent(j)}`;
    } catch {}
  }
  return `nothingapp://m/${moduleId}${sc === 'index' && !query ? '' : `/${sc}`}${query}`;
}

/**
 * Lê nothingapp://m/<módulo>[/<ecrã>][?p=...] e a forma curta nothingapp://<módulo>[/<ecrã>].
 * isModule decide se a forma curta é mesmo um módulo (evita confundir com central, api).
 */
export function parseTaskLink(url: string | null | undefined, isModule: (id: string) => boolean = () => true): TaskLink | null {
  if (!url) return null;
  const m = /^nothingapp:\/\/([a-z0-9-]+)((?:\/[A-Za-z0-9-]*)*)(?:\?([^#]*))?/i.exec(url.trim());
  if (!m) return null;
  const host = m[1].toLowerCase();
  const parts = (m[2] ?? '').split('/').filter(Boolean);
  let moduleId: string;
  let screen: string | undefined;
  if (host === 'm') {
    moduleId = (parts[0] ?? '').toLowerCase();
    screen = parts[1];
  } else {
    if (RESERVED_HOSTS.includes(host) || !isModule(host)) return null;
    moduleId = host;
    screen = parts[0];
  }
  if (!MODULE_ID.test(moduleId) || !isModule(moduleId)) return null;
  let params: Record<string, unknown> = {};
  const p = (m[3] ?? '').split('&').find((kv) => kv.startsWith('p='));
  if (p && p.length <= MAX_LINK_PARAMS * 3) {
    try {
      const v = JSON.parse(decodeURIComponent(p.slice(2)));
      if (v && typeof v === 'object' && !Array.isArray(v)) params = v as Record<string, unknown>;
    } catch {}
  }
  return { moduleId, screen: screen && SCREEN.test(screen) ? screen : 'index', params };
}

// ---------- ícones na gaveta do telefone

/**
 * Que ícones próprios ficam visíveis na gaveta do telefone (activity-alias .m.<módulo>).
 * - global: a pessoa quer as apps do NOTHING na gaveta do telefone (Definições, por omissão sim).
 * - user: escolha por módulo (falta = ligado para módulos de apps com tarefa).
 * - standalone: apps cuja versão autónoma está instalada; o ícone do launcher esconde-se para não haver duas.
 * Só entram os módulos com alias (aliasIds).
 */
export function iconPlan(o: {
  table: readonly TaskApp[];
  aliasIds: readonly string[];
  global: boolean;
  user: Record<string, boolean>;
  standalone: readonly string[];
}): Record<string, boolean> {
  const owners = ownersOf(o.table);
  const out: Record<string, boolean> = {};
  for (const id of o.aliasIds) {
    const app = owners[id];
    if (!app) continue;
    out[id] = o.global && o.user[id] !== false && !o.standalone.includes(app);
  }
  return out;
}

/** Diferenças entre o estado actual dos ícones e o plano: só estas chamadas vão ao Android. */
export function iconChanges(current: Record<string, boolean>, plan: Record<string, boolean>): [string, boolean][] {
  return Object.entries(plan).filter(([id, on]) => id in current && current[id] !== on);
}

/** Cor da tarefa nos Recentes: #RRGGBB opaco, ou null se o valor não serve. */
export function taskColour(hex: string | null | undefined): string | null {
  const v = (hex ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase();
  // #RRGGBBAA, como no React Native: a transparência fica de fora (os Recentes só aceitam cores opacas).
  if (/^#[0-9a-f]{8}$/i.test(v)) return `#${v.slice(1, 7).toUpperCase()}`;
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${v.slice(1).split('').map((c) => c + c).join('').toUpperCase()}`;
  return null;
}

/** Ecrãs do launcher (início, pesquisa, definições) pedidos a partir de uma tarefa: nothingapp://home/<ecrã>. */
export function buildHomeLink(screen = 'home', params: Record<string, unknown> = {}): string {
  const sc = SCREEN.test(screen) && screen !== 'index' ? screen : 'home';
  let query = '';
  if (params && Object.keys(params).length) {
    try {
      const j = JSON.stringify(params);
      if (j.length <= MAX_LINK_PARAMS) query = `?p=${encodeURIComponent(j)}`;
    } catch {}
  }
  return `nothingapp://home/${sc}${query}`;
}

export function parseHomeLink(url: string | null | undefined): { screen: string; params: Record<string, unknown> } | null {
  const m = /^nothingapp:\/\/home(?:\/([A-Za-z][A-Za-z0-9-]{0,40}))?\/?(?:\?([^#]*))?$/i.exec((url ?? '').trim());
  if (!m) return null;
  let params: Record<string, unknown> = {};
  const p = (m[2] ?? '').split('&').find((kv) => kv.startsWith('p='));
  if (p) {
    try {
      const v = JSON.parse(decodeURIComponent(p.slice(2)));
      if (v && typeof v === 'object' && !Array.isArray(v)) params = v as Record<string, unknown>;
    } catch {}
  }
  return { screen: m[1] ?? 'home', params };
}

/** Primeiro módulo registado de uma app: o que abre ao tocar no ícone. */
export function rootModuleOf(t: TaskApp | null | undefined, isModule: (id: string) => boolean): string | null {
  return t?.modules.find((m) => isModule(m)) ?? null;
}
