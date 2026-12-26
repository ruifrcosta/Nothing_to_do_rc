/*
 * Esquema da base local do NOTHING (SQLite no telefone), compatível com Postgres.
 * Cada linha guarda o objecto completo em data (JSON), mais colunas soltas para índices e ordenação.
 * Colunas comuns: id (texto), data, updated_at e deleted_at (milissegundos, apagar é marcar a data,
 * para a sincronização saber o que foi apagado) e dirty (1 enquanto a alteração não chegou à nuvem).
 * O espelho no Neon está em db/neon/002_sync.sql (esquema sync, uma tabela por cada tabela sincronizada).
 * Este ficheiro não importa nada nativo: as funções de conversão são testadas em __tests__/basedados.test.ts.
 */

export type Area = 'wallet' | 'tasks' | 'notes' | 'wellbeing' | 'workout';
export const AREAS: Area[] = ['wallet', 'tasks', 'notes', 'wellbeing', 'workout'];
export const AREA_LABEL: Record<Area, string> = { wallet: 'Carteira', tasks: 'Tarefas', notes: 'Notas', wellbeing: 'Bem-estar', workout: 'Treino' };

type ColType = 'text' | 'integer' | 'real';
export type Col = { name: string; type: ColType; index?: boolean; of: (o: any) => string | number | null };
export type TableSpec = {
  name: string;
  area: Area;
  /** Vai para a nuvem quando a sincronização está ligada. */
  sync: boolean;
  cols: Col[];
  /** A ordem da lista é escolhida pela pessoa: guarda-se a posição em pos. */
  ordered?: boolean;
  orderBy: string;
  idOf: (o: any) => string;
  /** Tira campos que só valem neste telefone (por exemplo, ids de eventos do calendário) antes de enviar. */
  toRemote?: (o: any) => any;
  /** Junta o que veio da nuvem com os campos só deste telefone. */
  fromRemote?: (remote: any, local: any | null) => any;
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? null : String(v));
const c = (name: string, type: ColType, of: (o: any) => string | number | null, index = false): Col => ({ name, type, of, index });

const byId = (o: any) => String(o?.id ?? '');

function spec(name: string, area: Area, orderBy: string, cols: Col[] = [], extra: Partial<TableSpec> = {}): TableSpec {
  return { name, area, sync: true, cols, orderBy, idOf: byId, ...extra };
}

export const TABLES: TableSpec[] = [
  // Preferências de cada área, sincronizadas (id = área:nome, por exemplo wallet:prefs).
  spec('app_settings', 'wallet', 'id', [], {
    idOf: (o) => String(o?.key ?? ''),
    toRemote: (o) => (o?.key === 'wellbeing:settings' && o.value ? { ...o, value: { ...o.value, windDownEvent: null } } : o),
    fromRemote: (r, l) => (r?.key === 'wellbeing:settings' && r.value ? { ...r, value: { ...r.value, windDownEvent: l?.value?.windDownEvent ?? null } } : r),
  }),

  spec('wallet_accounts', 'wallet', 'pos', [c('name', 'text', (o) => str(o.name)), c('currency', 'text', (o) => str(o.currency))], { ordered: true }),
  spec('wallet_transactions', 'wallet', 'date desc, created_at desc', [
    c('account_id', 'text', (o) => str(o.accountId), true), c('to_account_id', 'text', (o) => str(o.toAccountId)), c('type', 'text', (o) => str(o.type)),
    c('amount', 'real', (o) => num(o.amount)), c('category', 'text', (o) => str(o.category), true), c('date', 'text', (o) => str(o.date), true),
    c('created_at', 'integer', (o) => num(o.createdAt)), c('bill_id', 'text', (o) => str(o.billId)),
  ]),
  spec('wallet_budgets', 'wallet', 'id', [c('amount', 'real', (o) => num(o.amount))]),
  spec('wallet_bills', 'wallet', 'pos', [c('account_id', 'text', (o) => str(o.accountId), true), c('day', 'integer', (o) => num(o.day))], { ordered: true }),

  spec('tasks_lists', 'tasks', 'pos', [c('name', 'text', (o) => str(o.name))], { ordered: true }),
  spec('tasks_items', 'tasks', 'created_at desc', [
    c('list_id', 'text', (o) => str(o.listId), true), c('due', 'text', (o) => str(o.due), true), c('done', 'integer', (o) => (o.done ? 1 : 0), true),
    c('priority', 'integer', (o) => num(o.priority)), c('created_at', 'integer', (o) => num(o.createdAt)),
  ], {
    // O id do evento de lembrete é do calendário deste telefone: noutro telefone seria outro evento.
    toRemote: (o) => ({ ...o, eventId: null }),
    fromRemote: (r, l) => ({ ...r, eventId: l?.eventId ?? null }),
  }),

  spec('notes_folders', 'notes', 'pos', [c('name', 'text', (o) => str(o.name))], { ordered: true }),
  spec('notes_items', 'notes', 'created_at desc', [
    c('folder_id', 'text', (o) => str(o.folderId), true), c('pinned', 'integer', (o) => (o.pinned ? 1 : 0)),
    c('created_at', 'integer', (o) => num(o.createdAt)), c('note_updated_at', 'integer', (o) => num(o.updatedAt), true),
  ]),

  spec('wellbeing_habits', 'wellbeing', 'pos', [c('name', 'text', (o) => str(o.name)), c('archived', 'integer', (o) => (o.archived ? 1 : 0))], {
    ordered: true,
    toRemote: (o) => (o?.reminder ? { ...o, reminder: { ...o.reminder, events: [] } } : o),
    fromRemote: (r, l) => (r?.reminder ? { ...r, reminder: { ...r.reminder, events: l?.reminder?.events ?? [] } } : r),
  }),
  spec('wellbeing_checkins', 'wellbeing', 'day', [c('habit_id', 'text', (o) => str(o.habit), true), c('day', 'text', (o) => str(o.day), true), c('value', 'real', (o) => num(o.value))]),
  spec('wellbeing_water', 'wellbeing', 'day', [c('day', 'text', (o) => str(o.day), true), c('total_ml', 'integer', (o) => (Array.isArray(o.amounts) ? o.amounts.reduce((a: number, b: number) => a + (Number(b) || 0), 0) : 0))]),
  spec('wellbeing_sleep', 'wellbeing', 'day desc', [c('day', 'text', (o) => str(o.day), true)]),
  spec('wellbeing_breathing', 'wellbeing', 'at desc', [c('day', 'text', (o) => str(o.day), true), c('at', 'integer', (o) => num(o.at))]),
  spec('wellbeing_diary', 'wellbeing', 'at desc', [c('day', 'text', (o) => str(o.day), true), c('at', 'integer', (o) => num(o.at)), c('mood', 'integer', (o) => num(o.mood))]),
  spec('wellbeing_steps', 'wellbeing', 'day', [c('day', 'text', (o) => str(o.day), true), c('steps', 'integer', (o) => num(o.steps))]),

  spec('workout_routines', 'workout', 'created_at', [c('name', 'text', (o) => str(o.name)), c('created_at', 'integer', (o) => num(o.createdAt))]),
  spec('workout_sessions', 'workout', 'started_at', [c('routine_id', 'text', (o) => str(o.routineId), true), c('started_at', 'integer', (o) => num(o.startedAt), true), c('ended_at', 'integer', (o) => num(o.endedAt))]),
  spec('workout_exercises', 'workout', 'pos', [c('name', 'text', (o) => str(o.name))], { ordered: true }),
  spec('workout_measurements', 'workout', 'date', [c('kind', 'text', (o) => str(o.kind), true), c('date', 'text', (o) => str(o.date), true)]),
  spec('workout_circuits', 'workout', 'at', [c('at', 'text', (o) => str(o.at)), c('plan_id', 'text', (o) => str(o.planId))], { idOf: (o) => String(o?.id ?? o?.at ?? '') }),
];

export const TABLE: Record<string, TableSpec> = Object.fromEntries(TABLES.map((t) => [t.name, t]));
export const SYNC_TABLES = TABLES.filter((t) => t.sync).map((t) => t.name);

/** Área de uma linha (app_settings guarda a área no prefixo do id). */
export function areaOf(table: string, id: string): Area | null {
  if (table === 'app_settings') { const a = id.split(':')[0] as Area; return AREAS.includes(a) ? a : null; }
  return TABLE[table]?.area ?? null;
}
export const areaTables = (a: Area) => TABLES.filter((t) => t.area === a && t.name !== 'app_settings').map((t) => t.name);

/** DDL de uma tabela (SQLite; os tipos e nomes também servem em Postgres). */
export function tableDdl(t: TableSpec): string {
  const cols = t.cols.map((x) => `, ${x.name} ${x.type}`).join('');
  const idx = t.cols.filter((x) => x.index).map((x) => `create index if not exists ${t.name}_${x.name}_idx on ${t.name}(${x.name});`).join('\n');
  return `create table if not exists ${t.name} (
  id text primary key not null, data text not null, updated_at integer not null, deleted_at integer,
  dirty integer not null default 1, pos integer not null default 0${cols}
);
create index if not exists ${t.name}_dirty_idx on ${t.name}(dirty) where dirty = 1;
create index if not exists ${t.name}_updated_idx on ${t.name}(updated_at);
${idx}`;
}

/** Tabelas só locais: séries de treino (índice derivado das sessões) e valores deste telefone. */
export const LOCAL_DDL = `
create table if not exists app_local (key text primary key not null, data text not null, updated_at integer not null);
create table if not exists workout_sets (
  id text primary key not null, session_id text not null, exercise_id text not null, position integer not null,
  reps integer, kg real, seconds integer, km real, done integer not null default 0, started_at integer
);
create index if not exists workout_sets_session_idx on workout_sets(session_id);
create index if not exists workout_sets_exercise_idx on workout_sets(exercise_id, started_at);`;

/** Migrações por área: o passo 1 cria as tabelas. Passos novos acrescentam-se no fim, nunca se alteram. */
export function areaMigrations(a: Area): string[] {
  return [TABLES.filter((t) => t.area === a && t.name !== 'app_settings').map(tableDdl).join('\n')];
}
/** Migrações comuns: preferências sincronizadas e tabelas só locais. */
export const CORE_MIGRATIONS = [`${tableDdl(TABLE.app_settings)}\n${LOCAL_DDL}`];

/** UUID v4 em texto. */
export function newId(): string {
  const b = new Uint8Array(16);
  const g = (globalThis as any).crypto;
  if (g?.getRandomValues) g.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------------------------------------------------------------------------
// Diferenças entre listas: o que mudou desde a última escrita
// ---------------------------------------------------------------------------

export type Diff<T> = { upserts: { item: T; pos: number }[]; deletes: string[] };

/** Compara duas versões de uma lista pelo id. Em listas ordenadas, mudar de posição também conta. */
export function diffById<T>(prev: T[], next: T[], idOf: (o: T) => string, ordered = false): Diff<T> {
  const before = new Map<string, { item: T; pos: number }>();
  prev.forEach((item, pos) => { const id = idOf(item); if (id) before.set(id, { item, pos }); });
  const seen = new Set<string>();
  const upserts: { item: T; pos: number }[] = [];
  next.forEach((item, pos) => {
    const id = idOf(item);
    if (!id || seen.has(id)) return;
    seen.add(id);
    const b = before.get(id);
    const moved = ordered && b != null && b.pos !== pos;
    if (!b || moved || (b.item !== item && JSON.stringify(b.item) !== JSON.stringify(item))) upserts.push({ item, pos });
  });
  const deletes = [...before.keys()].filter((id) => !seen.has(id));
  return { upserts, deletes };
}

// ---------------------------------------------------------------------------
// Conversões entre os formatos antigos (AsyncStorage) e as linhas das tabelas
// ---------------------------------------------------------------------------

export type BudgetRow = { id: string; amount: number };
export const budgetsToRows = (b: Record<string, number> | null | undefined): BudgetRow[] =>
  Object.entries(b && typeof b === 'object' ? b : {}).filter(([, v]) => typeof v === 'number' && v > 0).map(([id, amount]) => ({ id, amount }));
export const rowsToBudgets = (rows: BudgetRow[]) => Object.fromEntries(rows.map((r) => [r.id, r.amount])) as Record<string, number>;

export type CheckRow = { id: string; habit: string; day: string; value: number };
export function checksToRows(checks: Record<string, Record<string, number>> | null | undefined): CheckRow[] {
  const out: CheckRow[] = [];
  for (const [habit, days] of Object.entries(checks && typeof checks === 'object' ? checks : {})) {
    for (const [day, value] of Object.entries(days && typeof days === 'object' ? days : {})) {
      if (typeof value === 'number' && value !== 0) out.push({ id: `${habit}|${day}`, habit, day, value });
    }
  }
  return out;
}
export function rowsToChecks(rows: CheckRow[]) {
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.habit] ??= {})[r.day] = r.value;
  return out;
}

export type WaterRow = { id: string; day: string; amounts: number[] };
export const waterToRows = (log: Record<string, number[]> | null | undefined): WaterRow[] =>
  Object.entries(log && typeof log === 'object' ? log : {}).filter(([, a]) => Array.isArray(a) && a.length).map(([day, amounts]) => ({ id: day, day, amounts }));
export const rowsToWater = (rows: WaterRow[]) => Object.fromEntries(rows.map((r) => [r.day, r.amounts])) as Record<string, number[]>;

export type StepRow = { id: string; day: string; steps: number };
export const stepsToRows = (hist: Record<string, number> | null | undefined): StepRow[] =>
  Object.entries(hist && typeof hist === 'object' ? hist : {}).filter(([, v]) => typeof v === 'number' && v >= 0).map(([day, steps]) => ({ id: day, day, steps }));

type Body = { date: string; kg: number };
type Measure = { date: string; [k: string]: number | string | undefined };
export type MeasureRow = { id: string; kind: 'peso' | 'medidas'; date: string; [k: string]: unknown };
export function measuresToRows(body: Body[] | null | undefined, measures: Measure[] | null | undefined): MeasureRow[] {
  const b = (Array.isArray(body) ? body : []).filter((x) => x && x.date).map((x) => ({ id: `peso:${x.date}`, kind: 'peso' as const, date: x.date, kg: x.kg }));
  const m = (Array.isArray(measures) ? measures : []).filter((x) => x && x.date).map((x) => ({ ...x, id: `medidas:${x.date}`, kind: 'medidas' as const, date: x.date }));
  return [...b, ...m];
}
export function rowsToMeasures(rows: MeasureRow[]): { body: Body[]; measures: Measure[] } {
  const body: Body[] = [];
  const measures: Measure[] = [];
  for (const r of rows) {
    const { id: _id, kind, ...rest } = r;
    if (kind === 'peso') body.push({ date: r.date, kg: Number(r.kg) || 0 });
    else measures.push(rest as Measure);
  }
  const by = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  return { body: body.sort(by), measures: measures.sort(by) };
}

export type CircuitRow = { id: string; at: string; planId: string; minutes: number; partial?: boolean };
export const circuitsToRows = (list: Omit<CircuitRow, 'id'>[] | null | undefined): CircuitRow[] =>
  (Array.isArray(list) ? list : []).filter((x) => x && x.at).map((x) => ({ ...x, id: `${x.at}|${x.planId}` }));
export const rowsToCircuits = (rows: CircuitRow[]) => rows.map(({ id: _id, ...rest }) => rest);

export type SettingRow = { key: string; value: unknown };

/** Plano de migração de uma área: linhas por tabela, preferências e valores só locais. */
export type LegacyPlan = { tables: Record<string, unknown[]>; settings: SettingRow[]; local: SettingRow[] };

const arr = (x: unknown): any[] => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
const withIds = (x: unknown) => arr(x).filter((o) => typeof o.id === 'string' && o.id);

/** Converte os valores antigos de uma área (lidos das chaves do AsyncStorage) em linhas. */
export function legacyPlan(a: Area, v: Record<string, unknown>): LegacyPlan {
  const set = (key: string, value: unknown): SettingRow[] => (value != null && typeof value === 'object' ? [{ key, value }] : []);
  switch (a) {
    case 'wallet':
      return {
        tables: {
          wallet_accounts: withIds(v['wallet:accounts']), wallet_transactions: withIds(v['wallet:txs']),
          wallet_budgets: budgetsToRows(v['wallet:budgets'] as Record<string, number>), wallet_bills: withIds(v['wallet:bills']),
        },
        settings: set('wallet:prefs', v['wallet:prefs']),
        // Lembra se a Carteira já tinha sido usada, para não criar outra vez a conta inicial.
        local: v['wallet:accounts'] != null ? [{ key: 'wallet:seeded', value: { at: 0 } }] : [],
      };
    case 'tasks':
      return {
        tables: { tasks_items: withIds(v['tasks:items']), tasks_lists: withIds(v['tasks:lists']) },
        settings: [],
        local: v['tasks:lists'] != null ? [{ key: 'tasks:seeded', value: { at: 0 } }] : [],
      };
    case 'notes':
      return { tables: { notes_items: withIds(v['notes:items']), notes_folders: withIds(v['notes:folders']) }, settings: [], local: [] };
    case 'wellbeing':
      return {
        tables: {
          wellbeing_habits: withIds(v['wellbeing:habits']), wellbeing_checkins: checksToRows(v['wellbeing:checks'] as any),
          wellbeing_water: waterToRows(v['wellbeing:water'] as any), wellbeing_sleep: withIds(v['wellbeing:sleep']),
          wellbeing_breathing: withIds(v['wellbeing:breath']), wellbeing_diary: withIds(v['wellbeing:journal']),
        },
        settings: set('wellbeing:settings', v['wellbeing:settings']),
        local: [],
      };
    case 'workout':
      return {
        tables: {
          workout_routines: withIds(v['workout:routines']), workout_sessions: withIds(v['workout:sessions']),
          workout_exercises: withIds(v['workout:custom']), workout_measurements: measuresToRows(v['workout:body'] as any, v['workout:measures'] as any),
          workout_circuits: circuitsToRows(v['workout:history'] as any),
        },
        settings: [...set('workout:plan', v['workout:plan']), ...set('workout:prefs', v['workout:prefs'])],
        local: set('workout:active', v['workout:active']),
      };
  }
}

/** Chaves antigas de cada área. */
export const LEGACY_KEYS: Record<Area, string[]> = {
  wallet: ['wallet:accounts', 'wallet:txs', 'wallet:budgets', 'wallet:bills', 'wallet:prefs'],
  tasks: ['tasks:items', 'tasks:lists'],
  notes: ['notes:items', 'notes:folders'],
  wellbeing: ['wellbeing:habits', 'wellbeing:checks', 'wellbeing:water', 'wellbeing:sleep', 'wellbeing:breath', 'wellbeing:journal', 'wellbeing:settings'],
  workout: ['workout:routines', 'workout:plan', 'workout:sessions', 'workout:active', 'workout:body', 'workout:measures', 'workout:custom', 'workout:prefs', 'workout:history'],
};

// ---------------------------------------------------------------------------
// Sincronização: decisão por linha (a escrita mais recente ganha)
// ---------------------------------------------------------------------------

export type LocalMeta = { updated_at: number; dirty: number } | null;
export type RemoteRow = { tbl: string; id: string; data: unknown; updated_at: number; deleted_at: number | null; seq: number };

/**
 * remote: a versão da nuvem fica no telefone. local: fica a do telefone (e será enviada).
 * Empate: se o telefone tem a alteração por enviar, fica a do telefone (a nuvem aceita datas iguais),
 * senão fica a da nuvem. Assim os dois lados acabam iguais.
 */
export function decideMerge(local: LocalMeta, remote: { updated_at: number }): 'remote' | 'local' {
  if (!local) return 'remote';
  if (remote.updated_at > local.updated_at) return 'remote';
  if (remote.updated_at < local.updated_at) return 'local';
  return local.dirty ? 'local' : 'remote';
}

/** Cursor seguinte: o maior número de alteração recebido. */
export const nextCursor = (rows: { seq: number }[], prev: number) => rows.reduce((m, r) => (Number(r.seq) > m ? Number(r.seq) : m), prev);

/** Linha a enviar: tira os campos só deste telefone. */
export function toRemoteRow(t: TableSpec, row: { id: string; data: string; updated_at: number; deleted_at: number | null }) {
  let data: unknown = null;
  try { data = JSON.parse(row.data); } catch { data = null; }
  return { id: row.id, data: t.toRemote && data ? t.toRemote(data) : data, updated_at: row.updated_at, deleted_at: row.deleted_at ?? null };
}
