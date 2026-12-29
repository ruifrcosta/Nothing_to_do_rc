import { useEffect, useState } from 'react';
import * as FS from 'expo-file-system/legacy';
import { db, defineMigrations } from '@nothing/core/db';
import { load, save } from '@nothing/core/storage';
import { mealKindAt, mealTotals, type Meal, type MealItem, type MealKind } from './logic';

/*
 * Dados da app Calorias. O diário fica em SQLite (tabela calorie_meals), só neste telefone, e não entra na
 * sincronização opcional do NOTHING: são dados de saúde. As fotografias guardadas ficam na pasta da app.
 */

defineMigrations('calorias', [
  `create table if not exists calorie_meals (
     id text primary key,
     at integer not null,
     day text not null,
     kind text not null,
     items text not null,
     kcal real not null default 0,
     protein real not null default 0,
     carbs real not null default 0,
     fat real not null default 0,
     fibre real not null default 0,
     photo text,
     by_model integer not null default 0
   );`,
  'create index if not exists calorie_meals_day on calorie_meals (day, at);',
]);

/* ---------- diário ---------- */

export type MealsState = { ready: boolean; error: string | null; meals: Meal[] };

let state: MealsState = { ready: false, error: null, meals: [] };
const subs = new Set<(s: MealsState) => void>();
let loading: Promise<void> | null = null;
const emit = (p: Partial<MealsState>) => { state = { ...state, ...p }; subs.forEach((f) => f(state)); };

type Row = { id: string; at: number; day: string; kind: string; items: string; photo: string | null; by_model: number };

function rowToMeal(r: Row): Meal | null {
  try {
    const items = JSON.parse(r.items) as MealItem[];
    if (!Array.isArray(items)) return null;
    return { id: r.id, at: Number(r.at), day: r.day, kind: (r.kind as MealKind) || 'outro', items, photo: r.photo || null, byModel: !!r.by_model };
  } catch { return null; }
}

/** Lê o diário do último ano. */
export function ensureMeals(force = false) {
  if (!loading || force) {
    loading = (async () => {
      try {
        const d = await db();
        const since = Date.now() - 366 * 86400000;
        const rows = await d.getAllAsync<Row>('select id, at, day, kind, items, photo, by_model from calorie_meals where at >= ? order by at desc', [since]);
        emit({ ready: true, error: null, meals: rows.map(rowToMeal).filter((m): m is Meal => !!m) });
      } catch {
        emit({ ready: true, error: 'Não consegui abrir o diário neste telefone. Tente de novo.' });
        loading = null;
      }
    })();
  }
  return loading;
}

/** O diário sem React (para as ferramentas do FDAIE): espera pela primeira leitura. */
export const getMeals = async () => { await ensureMeals(); return state; };

export function useMeals() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); ensureMeals(); setS(state); return () => { subs.delete(setS); }; }, []);
  return s;
}

const PHOTO_DIR = (FS.documentDirectory ?? '') + 'calorias/';

/** Guarda uma cópia da fotografia na pasta da app (a câmara deixa-a numa pasta temporária). */
export async function keepPhoto(uri: string | null, id: string): Promise<string | null> {
  if (!uri || !FS.documentDirectory) return null;
  try {
    await FS.makeDirectoryAsync(PHOTO_DIR, { intermediates: true }).catch(() => {});
    const to = `${PHOTO_DIR}${id}.jpg`;
    await FS.copyAsync({ from: uri, to });
    return to;
  } catch { return null; }
}

/** Guarda uma refeição nova ou alterada. Devolve false se a base falhar. */
export async function saveMeal(m: Meal): Promise<boolean> {
  const t = mealTotals(m.items);
  try {
    const d = await db();
    await d.runAsync(
      `insert into calorie_meals (id, at, day, kind, items, kcal, protein, carbs, fat, fibre, photo, by_model) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict(id) do update set at = excluded.at, day = excluded.day, kind = excluded.kind, items = excluded.items, kcal = excluded.kcal,
       protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat, fibre = excluded.fibre, photo = excluded.photo, by_model = excluded.by_model`,
      [m.id, m.at, m.day, m.kind, JSON.stringify(m.items), t.kcal, t.protein, t.carbs, t.fat, t.fibre, m.photo, m.byModel ? 1 : 0],
    );
    emit({ meals: [m, ...state.meals.filter((x) => x.id !== m.id)].sort((a, b) => b.at - a.at) });
    return true;
  } catch { return false; }
}

/** Apaga uma refeição (e a fotografia guardada). Devolve a refeição apagada, para desfazer. */
export async function deleteMeal(id: string, keepFile = false): Promise<Meal | null> {
  const m = state.meals.find((x) => x.id === id) ?? null;
  try {
    await (await db()).runAsync('delete from calorie_meals where id = ?', [id]);
    emit({ meals: state.meals.filter((x) => x.id !== id) });
    if (m?.photo && !keepFile) await FS.deleteAsync(m.photo, { idempotent: true }).catch(() => {});
    return m;
  } catch { return null; }
}

/** Apaga todo o diário e as fotografias guardadas. */
export async function wipeCalories(): Promise<boolean> {
  try {
    await (await db()).runAsync('delete from calorie_meals');
    await FS.deleteAsync(PHOTO_DIR, { idempotent: true }).catch(() => {});
    emit({ meals: [] });
    await save(SETTINGS_KEY, DEFAULT_SETTINGS);
    settings = DEFAULT_SETTINGS; setSubs.forEach((f) => f(settings));
    return true;
  } catch { return false; }
}

/* ---------- preferências ---------- */

export type CalSettings = {
  /** Valor de referência diário, só se a pessoa o definir. */
  reference: number | null;
  /** Nota inicial já lida. */
  introSeen: boolean;
  /** Registar só os alimentos, sem mostrar calorias nem macronutrientes. */
  hideNumbers: boolean;
};
const SETTINGS_KEY = 'calorias:settings';
const DEFAULT_SETTINGS: CalSettings = { reference: null, introSeen: false, hideNumbers: false };
let settings: CalSettings = DEFAULT_SETTINGS;
let settingsLoaded = false;
const setSubs = new Set<(s: CalSettings) => void>();

async function loadSettings() {
  if (settingsLoaded) return settings;
  const v = await load<Partial<CalSettings> | null>(SETTINGS_KEY, null);
  settings = { ...DEFAULT_SETTINGS, ...(v && typeof v === 'object' ? v : {}) };
  if (settings.reference != null && !(Number(settings.reference) > 0)) settings.reference = null;
  settingsLoaded = true;
  setSubs.forEach((f) => f(settings));
  return settings;
}

export function useCalSettings(): [CalSettings, (p: Partial<CalSettings>) => void, boolean] {
  const [s, setS] = useState(settings);
  const [ready, setReady] = useState(settingsLoaded);
  useEffect(() => { setSubs.add(setS); loadSettings().then((v) => { setS(v); setReady(true); }); return () => { setSubs.delete(setS); }; }, []);
  const update = (p: Partial<CalSettings>) => { settings = { ...settings, ...p }; setSubs.forEach((f) => f(settings)); save(SETTINGS_KEY, settings); };
  return [s, update, ready];
}

/* ---------- rascunho da refeição em edição (partilhado entre o editor e o ecrã de adicionar) ---------- */

export type Draft = {
  /** Refeição que se está a editar (null numa nova). */
  editing: string | null;
  at: number;
  kind: MealKind;
  items: MealItem[];
  /** Fotografia tirada agora (pasta temporária) ou já guardada. */
  photo: string | null;
  byModel: boolean;
};

const newDraft = (photo: string | null = null): Draft => ({ editing: null, at: Date.now(), kind: mealKindAt(new Date().getHours()), items: [], photo, byModel: false });
let draft: Draft = newDraft();
const draftSubs = new Set<(d: Draft) => void>();
const emitDraft = (d: Draft) => { draft = d; draftSubs.forEach((f) => f(draft)); };

export const getDraft = () => draft;
export function startDraft(photo: string | null = null, items: MealItem[] = []) { emitDraft({ ...newDraft(photo), items }); }
export function editMealDraft(m: Meal) { emitDraft({ editing: m.id, at: m.at, kind: m.kind, items: m.items.map((i) => ({ ...i })), photo: m.photo, byModel: m.byModel }); }
export const patchDraft = (p: Partial<Draft>) => emitDraft({ ...draft, ...p });
export const addToDraft = (it: MealItem) => emitDraft({ ...draft, items: [...draft.items, it] });
export const updateDraftItem = (id: string, p: Partial<MealItem>) => emitDraft({ ...draft, items: draft.items.map((i) => (i.id === id ? { ...i, ...p } : i)) });
export const removeDraftItem = (id: string) => emitDraft({ ...draft, items: draft.items.filter((i) => i.id !== id) });

export function useDraft() {
  const [d, setD] = useState(draft);
  useEffect(() => { draftSubs.add(setD); setD(draft); return () => { draftSubs.delete(setD); }; }, []);
  return d;
}
