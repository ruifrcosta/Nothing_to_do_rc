import * as SQLite from 'expo-sqlite';

/*
 * Base de dados local do NOTHING (SQLite no telefone, ficheiro nothing.db).
 * Cada área regista as suas migrações com defineMigrations(área, [sql...]); a versão de cada área
 * fica na tabela _migrations, por isso as áreas evoluem de forma independente.
 * Uso: const d = await db(); await d.runAsync('insert ...', [a, b]); await d.getAllAsync<T>('select ...');
 */

type Migrations = { area: string; steps: string[] };

const registry: Migrations[] = [];
let opening: Promise<SQLite.SQLiteDatabase> | null = null;

/** Regista as migrações de uma área. Chame ao carregar o módulo, antes de usar db(). */
export function defineMigrations(area: string, steps: string[]) {
  const i = registry.findIndex((m) => m.area === area);
  if (i >= 0) registry[i] = { area, steps };
  else registry.push({ area, steps });
  // Se a base já estiver aberta, aplica logo as migrações novas.
  if (opening) opening.then((d) => migrateArea(d, { area, steps })).catch(() => {});
}

async function migrateArea(d: SQLite.SQLiteDatabase, m: Migrations) {
  const row = await d.getFirstAsync<{ version: number }>('select version from _migrations where area = ?', [m.area]);
  const from = row?.version ?? 0;
  for (let v = from; v < m.steps.length; v++) {
    await d.withTransactionAsync(async () => {
      await d.execAsync(m.steps[v]);
      await d.runAsync(
        'insert into _migrations(area, version) values (?, ?) on conflict(area) do update set version = excluded.version',
        [m.area, v + 1],
      );
    });
  }
}

async function open(): Promise<SQLite.SQLiteDatabase> {
  const d = await SQLite.openDatabaseAsync('nothing.db');
  await d.execAsync('pragma journal_mode = wal; pragma foreign_keys = on;');
  await d.execAsync('create table if not exists _migrations (area text primary key, version integer not null)');
  for (const m of registry) await migrateArea(d, m);
  return d;
}

/** Abre a base (uma só vez) e devolve-a com todas as migrações aplicadas. */
export function db(): Promise<SQLite.SQLiteDatabase> {
  if (!opening) opening = open().catch((e) => { opening = null; throw e; });
  return opening;
}

/** Executa uma escrita sem deixar um erro de base de dados fechar a app. Devolve false se falhar. */
export async function safeRun(sql: string, params: SQLite.SQLiteBindParams = []): Promise<boolean> {
  try { await (await db()).runAsync(sql, params); return true; } catch { return false; }
}

/** Leitura protegida: devolve [] se a base não estiver disponível. */
export async function safeAll<T>(sql: string, params: SQLite.SQLiteBindParams = []): Promise<T[]> {
  try { return await (await db()).getAllAsync<T>(sql, params); } catch { return []; }
}

// ===========================================================================
// Dados das apps (Carteira, Tarefas, Notas, Bem-estar, Treino): tabelas em src/core/schema.ts.
// Escritas em fila (uma de cada vez), apagar marca deleted_at, e cada alteração fica com dirty = 1
// até a sincronização opcional (src/core/sync.ts) a enviar. Sem sincronização, nada sai do telefone.
// ===========================================================================

import * as FileSystem from 'expo-file-system/legacy';
import { load as loadKey } from './storage';
import {
  AREAS, CORE_MIGRATIONS, LEGACY_KEYS, TABLE, TABLES, areaMigrations, diffById, legacyPlan,
  type Area, type Diff, type SettingRow, type TableSpec,
} from './schema';

defineMigrations('core', CORE_MIGRATIONS);
for (const a of AREAS) defineMigrations(a, areaMigrations(a));

/** Último erro da base de dados, para mostrar nas Definições. */
export let lastDbError: string | null = null;
const fail = (e: unknown) => { lastDbError = e instanceof Error ? e.message : String(e); };

// ---- fila de escritas

let queue: Promise<unknown> = Promise.resolve();
/** Corre uma escrita depois das anteriores. Um erro não pára a fila. */
export function enqueue<T>(fn: (d: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = queue.then(async () => fn(await db()));
  queue = run.catch(fail);
  return run;
}
/** Espera que as escritas pendentes terminem. */
export const writesIdle = () => queue.then(() => undefined, () => undefined);

// ---- avisos de alterações vindas de fora (sincronização, restauro)

const areaSubs = new Map<Area, Set<() => void>>();
export function onAreaChange(a: Area, fn: () => void) {
  if (!areaSubs.has(a)) areaSubs.set(a, new Set());
  areaSubs.get(a)!.add(fn);
  return () => { areaSubs.get(a)?.delete(fn); };
}
export function notifyAreas(list: Iterable<Area>) {
  for (const a of list) areaSubs.get(a)?.forEach((f) => { try { f(); } catch {} });
}

// ---- linhas

type Raw = { id: string; data: string; updated_at: number; deleted_at: number | null; dirty: number };
const parse = <T,>(s: string): T | null => { try { return JSON.parse(s) as T; } catch { return null; } };

/** Lê as linhas vivas de uma tabela, já convertidas em objectos. */
export async function loadRows<T>(table: string): Promise<T[]> {
  const t = TABLE[table];
  const d = await db();
  const rows = await d.getAllAsync<{ data: string }>(`select data from ${t.name} where deleted_at is null order by ${t.orderBy}`);
  return rows.map((r) => parse<T>(r.data)).filter((x): x is T => x != null);
}

/** Escreve uma linha (com as colunas soltas) dentro de uma escrita já aberta. */
export async function writeRow(d: SQLite.SQLiteDatabase, t: TableSpec, item: unknown, pos: number, opts: { updatedAt?: number; deletedAt?: number | null; dirty?: 0 | 1; force?: boolean } = {}) {
  const id = t.idOf(item);
  if (!id) return;
  const now = opts.updatedAt ?? Date.now();
  const cols = t.cols.map((c) => c.name);
  const vals = t.cols.map((c) => { try { return c.of(item ?? {}); } catch { return null; } });
  const names = ['id', 'data', 'updated_at', 'deleted_at', 'dirty', 'pos', ...cols];
  // Vindo da nuvem (force) a data fica como veio; numa edição local nunca anda para trás.
  const upd = opts.force ? 'excluded.updated_at' : `max(excluded.updated_at, ${t.name}.updated_at + 1)`;
  await d.runAsync(
    `insert into ${t.name} (${names.join(', ')}) values (${names.map(() => '?').join(', ')})
     on conflict(id) do update set data = excluded.data, updated_at = ${upd}, deleted_at = excluded.deleted_at,
     dirty = excluded.dirty, pos = excluded.pos${cols.map((c) => `, ${c} = excluded.${c}`).join('')}`,
    [id, JSON.stringify(item), now, opts.deletedAt ?? null, opts.dirty ?? 1, t.ordered ? pos : 0, ...vals],
  );
}

/** Marca uma linha como apagada (fica a marca para a nuvem saber). */
export async function tombstone(d: SQLite.SQLiteDatabase, t: TableSpec, id: string, at = Date.now()) {
  await d.runAsync(`update ${t.name} set deleted_at = ?, updated_at = max(?, updated_at + 1), dirty = 1 where id = ? and deleted_at is null`, [at, at, id]);
}

/** Séries de treino: índice local derivado das sessões, refeito sempre que uma sessão muda. */
export async function writeDerived(d: SQLite.SQLiteDatabase, table: string, items: unknown[], deleted: string[]) {
  if (table !== 'workout_sessions') return;
  for (const id of deleted) await d.runAsync('delete from workout_sets where session_id = ?', [id]);
  for (const s of items as any[]) {
    if (!s?.id) continue;
    await d.runAsync('delete from workout_sets where session_id = ?', [s.id]);
    let i = 0;
    for (const e of Array.isArray(s.exercises) ? s.exercises : []) {
      for (const st of Array.isArray(e?.sets) ? e.sets : []) {
        await d.runAsync(
          'insert into workout_sets (id, session_id, exercise_id, position, reps, kg, seconds, km, done, started_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [`${s.id}|${i}`, s.id, String(e?.ex?.id ?? ''), i, Number(st?.reps) || 0, Number(st?.kg) || 0, Number(st?.seconds) || 0, Number(st?.km) || 0, st?.done ? 1 : 0, Number(s.startedAt) || 0],
        );
        i++;
      }
    }
  }
}

/** Aplica uma diferença numa tabela (na fila). */
export function persistDiff<T>(table: string, diff: Diff<T>) {
  if (!diff.upserts.length && !diff.deletes.length) return Promise.resolve();
  const t = TABLE[table];
  return enqueue(async (d) => {
    await d.withTransactionAsync(async () => {
      const now = Date.now();
      for (const u of diff.upserts) await writeRow(d, t, u.item, u.pos, { updatedAt: now });
      for (const id of diff.deletes) await tombstone(d, t, id, now);
      await writeDerived(d, table, diff.upserts.map((u) => u.item), diff.deletes);
    });
  }).catch(fail);
}

/** Guarda a nova versão de uma lista: só as linhas que mudaram. */
export function persistList<T>(table: string, prev: T[], next: T[]) {
  const t = TABLE[table];
  return persistDiff(table, diffById(prev ?? [], next ?? [], t.idOf, t.ordered));
}

// ---- preferências (sincronizadas) e valores só deste telefone

export async function getSetting<T>(key: string): Promise<T | undefined> {
  const r = await (await db()).getFirstAsync<{ data: string }>('select data from app_settings where id = ? and deleted_at is null', [key]);
  return r ? (parse<SettingRow>(r.data)?.value as T | undefined) : undefined;
}
export function putSetting(key: string, value: unknown) {
  return enqueue((d) => writeRow(d, TABLE.app_settings, { key, value }, 0)).catch(fail);
}
export async function getLocal<T>(key: string): Promise<T | undefined> {
  const r = await (await db()).getFirstAsync<{ data: string }>('select data from app_local where key = ?', [key]);
  return r ? (parse<{ v: T }>(r.data)?.v as T | undefined) : undefined;
}
export function putLocal(key: string, value: unknown) {
  return enqueue((d) => d.runAsync(
    'insert into app_local (key, data, updated_at) values (?, ?, ?) on conflict(key) do update set data = excluded.data, updated_at = excluded.updated_at',
    [key, JSON.stringify({ v: value }), Date.now()],
  )).catch(fail);
}

// ---- ligação de um estado em memória às tabelas

type BindItem<V> =
  | { table: string; toRows?: (v: V) => any[]; fromRows?: (rows: any[]) => V }
  | { setting: string }
  | { local: string };
export type Binding<S> = { [K in keyof S]?: BindItem<S[K]> };

/** Lê o estado de uma área a partir das tabelas. Campos sem linhas ficam undefined. */
export async function loadBound<S>(b: Binding<S>): Promise<Partial<S>> {
  const out: Partial<S> = {};
  for (const k of Object.keys(b) as (keyof S)[]) {
    const it = b[k] as BindItem<any>;
    if ('table' in it) { const rows = await loadRows<any>(it.table); out[k] = (it.fromRows ? it.fromRows(rows) : rows) as S[keyof S]; }
    else if ('setting' in it) { const v = await getSetting<any>(it.setting); if (v !== undefined) out[k] = v; }
    else { const v = await getLocal<any>(it.local); if (v !== undefined) out[k] = v; }
  }
  return out;
}

/** Guarda os campos que mudaram entre prev e next. */
export function persistBound<S>(b: Binding<S>, prev: S, next: Partial<S>) {
  for (const k of Object.keys(next) as (keyof S)[]) {
    const it = b[k] as BindItem<any> | undefined;
    if (!it || next[k] === prev[k]) continue;
    if ('table' in it) {
      const conv = it.toRows ?? ((v: any) => (Array.isArray(v) ? v : []));
      persistList(it.table, conv(prev[k]), conv(next[k]));
    } else if ('setting' in it) putSetting(it.setting, next[k]);
    else putLocal(it.local, next[k] ?? null);
  }
}

// ---- migração única do AsyncStorage para o SQLite

const prepared = new Map<Area, Promise<boolean>>();

/** Lê as chaves antigas de uma área. */
async function readLegacy(a: Area) {
  const vals = await Promise.all(LEGACY_KEYS[a].map((k) => loadKey<unknown>(k, null)));
  return Object.fromEntries(LEGACY_KEYS[a].map((k, i) => [k, vals[i]]));
}

/**
 * Prepara a área: abre a base e, na primeira vez, copia os dados antigos do AsyncStorage.
 * A cópia é idempotente (não substitui linhas que já existam) e só fica marcada como feita depois
 * de confirmar que todas as linhas estão na base. Os dados antigos ficam no AsyncStorage.
 * Devolve false se a base falhar: a app continua com o armazenamento antigo nesta sessão.
 */
export function prepareArea(a: Area): Promise<boolean> {
  if (!prepared.has(a)) {
    prepared.set(a, (async () => {
      try {
        const d = await db();
        const done = await getLocal<{ at: number }>(`migrated:${a}`);
        if (!done) {
          const plan = legacyPlan(a, await readLegacy(a));
          await enqueue(async (dd) => {
            await dd.withTransactionAsync(async () => {
              for (const [table, items] of Object.entries(plan.tables)) {
                const t = TABLE[table];
                const now = Date.now();
                for (let i = 0; i < items.length; i++) {
                  const id = t.idOf(items[i]);
                  if (!id) continue;
                  const exists = await dd.getFirstAsync('select 1 as x from ' + t.name + ' where id = ?', [id]);
                  if (!exists) await writeRow(dd, t, items[i], i, { updatedAt: now });
                }
                await writeDerived(dd, table, items, []);
              }
              for (const s of plan.settings) {
                const exists = await dd.getFirstAsync('select 1 as x from app_settings where id = ?', [s.key]);
                if (!exists) await writeRow(dd, TABLE.app_settings, s, 0);
              }
              for (const l of plan.local) {
                await dd.runAsync('insert into app_local (key, data, updated_at) values (?, ?, ?) on conflict(key) do nothing', [l.key, JSON.stringify({ v: l.value }), Date.now()]);
              }
            });
          });
          // Confirmação: cada id migrado tem de estar na base.
          const counts: Record<string, number> = {};
          for (const [table, items] of Object.entries(plan.tables)) {
            const t = TABLE[table];
            const have = new Set((await d.getAllAsync<{ id: string }>(`select id from ${t.name}`)).map((r) => r.id));
            const ids = new Set(items.map((x) => t.idOf(x)).filter(Boolean));
            for (const id of ids) if (!have.has(id)) throw new Error(`Migração incompleta em ${table}`);
            counts[table] = ids.size;
          }
          await putLocal(`migrated:${a}`, { at: Date.now(), counts });
        }
        // Marcas de apagado antigas que já chegaram à nuvem deixam de ser precisas.
        const cut = Date.now() - 90 * 86400000;
        enqueue(async (dd) => { for (const t of TABLES.filter((x) => x.area === a)) await dd.runAsync(`delete from ${t.name} where deleted_at is not null and dirty = 0 and deleted_at < ?`, [cut]); }).catch(fail);
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    })());
  }
  return prepared.get(a)!;
}

/** Quantas linhas (vivas) há em cada tabela. Para as Definições. */
export async function tableCounts(): Promise<Record<string, number>> {
  const d = await db();
  const out: Record<string, number> = {};
  for (const t of TABLES) {
    const r = await d.getFirstAsync<{ n: number }>(`select count(*) as n from ${t.name} where deleted_at is null`);
    out[t.name] = r?.n ?? 0;
  }
  return out;
}

/** Marca todas as linhas como por enviar (nova conta na nuvem, nuvem apagada, cópia restaurada). */
export function markAllDirty(touch = false) {
  return enqueue(async (d) => {
    const now = Date.now();
    for (const t of TABLES) {
      await d.runAsync(touch ? `update ${t.name} set dirty = 1, updated_at = max(?, updated_at + 1)` : `update ${t.name} set dirty = 1 where ? > 0`, [now]);
    }
  });
}

// ---- cópias de segurança (ficheiros .db na pasta de documentos da app)

const BACKUP_DIR = 'copias';
const docDir = () => (FileSystem.documentDirectory ?? '').replace(/^file:\/\//, '').replace(/\/+$/, '');
const backupPath = () => `${docDir()}/${BACKUP_DIR}`;
const backupUri = (name?: string) => `file://${backupPath()}${name ? `/${name}` : ''}`;

export type Backup = { name: string; size: number; at: number };

export async function listBackups(): Promise<Backup[]> {
  try {
    const info = await FileSystem.getInfoAsync(backupUri());
    if (!info.exists) return [];
    const names = (await FileSystem.readDirectoryAsync(backupUri())).filter((n) => n.endsWith('.db'));
    const out: Backup[] = [];
    for (const name of names) {
      const i = await FileSystem.getInfoAsync(backupUri(name));
      if (i.exists) out.push({ name, size: (i as any).size ?? 0, at: ((i as any).modificationTime ?? 0) * 1000 });
    }
    return out.sort((x, y) => y.at - x.at);
  } catch { return []; }
}

const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** Cria uma cópia da base. Guarda as 5 mais recentes. Devolve o nome do ficheiro. */
export async function createBackup(prefix = 'nothing'): Promise<string> {
  await writesIdle();
  const src = await db();
  await FileSystem.makeDirectoryAsync(backupUri(), { intermediates: true }).catch(() => {});
  const name = `${prefix}-${stamp()}.db`;
  const dest = await SQLite.openDatabaseAsync(name, undefined, backupPath());
  try { await SQLite.backupDatabaseAsync({ sourceDatabase: src, destDatabase: dest }); }
  finally { await dest.closeAsync().catch(() => {}); }
  const all = await listBackups();
  for (const old of all.slice(5)) await FileSystem.deleteAsync(backupUri(old.name), { idempotent: true }).catch(() => {});
  return name;
}

/** Copia um ficheiro de cópia para uma pasta escolhida pela pessoa (Transferências, cartão, etc.). */
export async function exportBackup(name: string): Promise<'ok' | 'cancelled'> {
  const saf = FileSystem.StorageAccessFramework;
  const perm = await saf.requestDirectoryPermissionsAsync();
  if (!perm.granted) return 'cancelled';
  const b64 = await FileSystem.readAsStringAsync(backupUri(name), { encoding: FileSystem.EncodingType.Base64 });
  const uri = await saf.createFileAsync(perm.directoryUri, name, 'application/octet-stream');
  await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
  return 'ok';
}

export async function deleteBackup(name: string) {
  await FileSystem.deleteAsync(backupUri(name), { idempotent: true });
}

/**
 * Repõe uma cópia por cima da base actual. Antes, guarda uma cópia do estado actual.
 * As linhas repostas ficam por enviar, para a nuvem (se estiver ligada) ficar igual ao telefone.
 */
export async function restoreBackup(name: string): Promise<void> {
  await createBackup('antes-de-repor');
  await writesIdle();
  const main = await db();
  const src = await SQLite.openDatabaseAsync(name, undefined, backupPath());
  try { await SQLite.backupDatabaseAsync({ sourceDatabase: src, destDatabase: main }); }
  finally { await src.closeAsync().catch(() => {}); }
  // A cópia pode ser de uma versão anterior: aplica as migrações em falta.
  for (const m of registry) await migrateArea(main, m);
  await markAllDirty(true);
  notifyAreas(AREAS);
}
