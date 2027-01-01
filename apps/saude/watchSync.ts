import { AppState } from 'react-native';
import { Ponto } from '@nothing/native';
import { Watch, type WatchCommand } from '@nothing/native/watch';
import * as FastingLogic from './fasting/logic';
import { tSaude } from './i18n';

/*
 * FDAIE Watch (pasta watch/): envia ao relógio o estado da família Saúde e aplica os pedidos que vêm dele.
 *  telefone para relógio: jejum (início, meta, fases), água de hoje, calorias de hoje, passos do telefone e
 *  música a tocar; o relógio calcula o tempo decorrido sozinho, por isso o estado só muda com acções reais.
 *  relógio para telefone: mais um copo de água, começar ou terminar o jejum, pedir estado novo.
 * Só arranca na app Android com o módulo PontoWatch e os serviços Google Play; noutros casos não faz nada.
 * Os dados de saúde vão só para o relógio emparelhado, pela Data Layer do Wear OS; não passam pela rede do FDAIE.
 */

export type WatchStage = { from: number; title: string; text: string };
export type WatchState = {
  v: 1;
  t: number;
  fast: { allowed: boolean; active: boolean; start: number | null; targetH: number; plan: string; streak: number };
  stages: WatchStage[];
  water: { day: string; ml: number; goal: number; glass: number };
  kcal: { day: string; total: number; reference: number | null; hidden: boolean };
  steps: { day: string; phone: number | null };
  media: { active: boolean; playing: boolean; title: string; artist: string; app: string };
};

type FastLike = { start: number; end: number; targetH: number };
export type FastingInput = {
  checked?: boolean;
  flags?: unknown;
  plan?: string;
  customH?: number;
  active?: { start: number; targetH: number; plan?: string } | null;
  history?: FastLike[];
};
export type MediaInput = { active?: boolean; playing?: boolean; title?: string; artist?: string; app?: string } | null;
export type WatchInput = {
  now: number;
  fasting: FastingInput | null;
  /** Registo de água do Bem-estar: dia (aaaa-mm-dd) para a lista de copos em ml. */
  waterLog: Record<string, number[]> | null;
  waterGoal: number;
  kcalToday: number | null;
  kcalReference: number | null;
  hideNumbers: boolean;
  phoneSteps: number | null;
  media: MediaInput;
};

/** Funções da app Jejum usadas aqui. A app está a mudar, por isso cada uma é opcional. */
type Logic = {
  STAGES?: { from: number; title: string; text: string }[];
  planOf?: (id: string, customH?: number) => { fastHours: number; id: string };
  mayOfferPlans?: (f: unknown) => boolean;
  streak?: (history: FastLike[], now: number) => number;
};
const L = FastingLogic as unknown as Logic;

const GLASS_ML = 250;
const FALLBACK_STAGES: WatchStage[] = [
  { from: 0, get title() { return tSaude('watchsync.digestao'); }, text: '' },
  { from: 4, get title() { return tSaude('watchsync.glicemia_estabilizar'); }, text: '' },
  { from: 12, get title() { return tSaude('watchsync.mais_gordura_como_energia'); }, text: '' },
  { from: 16, get title() { return tSaude('watchsync.cetose_ligeira'); }, text: '' },
  { from: 24, get title() { return tSaude('watchsync.jejum_prolongado'); }, text: '' },
];

export const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const safe = <T,>(f: () => T, fallback: T): T => { try { return f(); } catch { return fallback; } };

/** Estado a enviar ao relógio. Função pura: os testes estão em __tests__/relogio.test.ts. */
export function buildWatchState(i: WatchInput): WatchState {
  const today = dayOf(i.now);
  const f = i.fasting;

  const stages = (Array.isArray(L.STAGES) && L.STAGES.length ? L.STAGES : FALLBACK_STAGES)
    .filter((s) => s && typeof s.title === 'string' && Number.isFinite(s.from))
    .map((s) => ({ from: s.from, title: str(s.title, 60), text: str(s.text, 400) }))
    .sort((a, b) => a.from - b.from);

  const safeToFast = !!f?.checked && (typeof L.mayOfferPlans === 'function' ? safe(() => L.mayOfferPlans!(f.flags), false) : true);
  const active = f?.active && Number.isFinite(f.active.start) && f.active.start > 0 ? f.active : null;
  const planned = f && typeof L.planOf === 'function' ? safe(() => L.planOf!(f.plan ?? '16:8', f.customH), null) : null;
  const targetH = Math.min(72, Math.max(1, num(active?.targetH, num(planned?.fastHours, 16))));
  const history = Array.isArray(f?.history) ? f!.history! : [];
  const streak = typeof L.streak === 'function' ? safe(() => L.streak!(history, i.now), 0) : 0;

  const cups = i.waterLog && Array.isArray(i.waterLog[today]) ? i.waterLog[today] : [];
  const ml = Math.max(0, Math.round(cups.reduce((a, b) => a + num(b), 0)));

  const ref = num(i.kcalReference, 0);
  const steps = num(i.phoneSteps, -1);
  const m = i.media;
  const hasMedia = !!m?.active && !!str(m?.title, 1);

  return {
    v: 1,
    t: i.now,
    fast: {
      allowed: safeToFast,
      active: !!active,
      start: active ? active.start : null,
      targetH,
      plan: str(active?.plan ?? planned?.id ?? f?.plan ?? '', 16),
      streak: Math.max(0, Math.floor(num(streak))),
    },
    stages: stages.length ? stages : FALLBACK_STAGES,
    water: { day: today, ml, goal: Math.max(500, Math.round(num(i.waterGoal, 2000))), glass: GLASS_ML },
    kcal: {
      day: today,
      total: i.hideNumbers ? 0 : Math.max(0, Math.round(num(i.kcalToday))),
      reference: !i.hideNumbers && ref > 0 ? Math.round(ref) : null,
      hidden: !!i.hideNumbers,
    },
    steps: { day: today, phone: steps >= 0 ? Math.round(steps) : null },
    media: {
      active: hasMedia,
      playing: hasMedia && !!m?.playing,
      title: hasMedia ? str(m?.title, 120) : '',
      artist: hasMedia ? str(m?.artist, 120) : '',
      app: hasMedia ? str(m?.app, 60) : '',
    },
  };
}

/** Assinatura sem a hora: o estado só se reenvia quando muda de facto. */
export const signatureOf = (s: WatchState) => JSON.stringify({ ...s, t: 0 });

// ---------------------------------------------------------------- execução no telefone

type FastingStoreLike = {
  getFasting?: () => Promise<FastingInput & { active?: FastingInput['active'] }>;
  startFast?: (start?: number) => unknown;
  endFast?: (end?: number) => unknown;
};
type WellbeingStoreLike = {
  read?: <T>(key: string, fallback: T) => Promise<T>;
  write?: <T>(key: string, value: T) => void;
  KEYS?: { water?: string; settings?: string };
  DEFAULT_SETTINGS?: Record<string, unknown>;
  waterGoalOf?: (s: any) => number;
};

const fastingStore = async () => (await import('./fasting/store')) as unknown as FastingStoreLike;
const wellbeingStore = async () => (await import('./wellbeing/store')) as unknown as WellbeingStoreLike;

async function collect(now: number): Promise<WatchInput> {
  let fasting: FastingInput | null = null;
  try { const fs = await fastingStore(); fasting = fs.getFasting ? await fs.getFasting() : null; } catch {}

  let waterLog: Record<string, number[]> | null = null;
  let waterGoal = 2000;
  try {
    const wb = await wellbeingStore();
    if (wb.read && wb.KEYS?.water) waterLog = await wb.read<Record<string, number[]>>(wb.KEYS.water, {});
    if (wb.read && wb.KEYS?.settings && wb.waterGoalOf) {
      const s = await wb.read<Record<string, unknown>>(wb.KEYS.settings, wb.DEFAULT_SETTINGS ?? {});
      waterGoal = wb.waterGoalOf({ ...(wb.DEFAULT_SETTINGS ?? {}), ...(s ?? {}) });
    }
  } catch {}

  // Calorias: total do dia lido do diário (tabela calorie_meals da app Calorias) e preferências guardadas.
  let kcalToday: number | null = null;
  let kcalReference: number | null = null;
  let hideNumbers = false;
  try {
    await import('./calorias/store');
    const { safeAll } = await import('@nothing/core/db');
    const rows = await safeAll<{ kcal: number }>('select coalesce(sum(kcal), 0) as kcal from calorie_meals where day = ?', [dayOf(now)]);
    kcalToday = rows.length ? num(rows[0].kcal) : 0;
    const { load } = await import('@nothing/core/storage');
    const cs = await load<{ reference?: number | null; hideNumbers?: boolean } | null>('calorias:settings', null);
    kcalReference = cs && num(cs.reference) > 0 ? num(cs.reference) : null;
    hideNumbers = !!cs?.hideNumbers;
  } catch {}

  let phoneSteps: number | null = null;
  try {
    const r = await Ponto?.stepsToday();
    if (r && (r.mode === 'counter' || r.mode === 'detector') && r.steps >= 0) phoneSteps = r.steps;
  } catch {}

  let media: MediaInput = null;
  try { media = Ponto?.media() ?? null; } catch {}

  return { now, fasting, waterLog, waterGoal, kcalToday, kcalReference, hideNumbers, phoneSteps, media };
}

let lastSig = '';
let lastSent = 0;
let queue: Promise<void> = Promise.resolve();
const KEEPALIVE_MS = 15 * 60000;

/** Corre uma tarefa de cada vez, para não misturar leituras e escritas. */
function serial(task: () => Promise<void>) {
  queue = queue.then(task, task).catch(() => {});
  return queue;
}

async function push(force: boolean) {
  if (!Watch) return;
  const now = Date.now();
  const state = buildWatchState(await collect(now));
  const sig = signatureOf(state);
  if (!force && sig === lastSig && now - lastSent < KEEPALIVE_MS) return;
  if (await Watch.sendState(JSON.stringify(state))) { lastSig = sig; lastSent = now; }
}

async function apply(cmds: WatchCommand[]) {
  let refresh = false;
  for (const c of cmds) {
    const at = Math.min(Date.now(), c.at);
    try {
      if (c.cmd === 'water') {
        const wb = await wellbeingStore();
        if (!wb.read || !wb.write || !wb.KEYS?.water) continue;
        const key = wb.KEYS.water;
        const log = await wb.read<Record<string, number[]>>(key, {});
        const day = dayOf(at);
        wb.write(key, { ...log, [day]: [...(log[day] ?? []), c.ml ?? GLASS_ML] });
      } else if (c.cmd === 'fast_start') {
        const fs = await fastingStore();
        const s = fs.getFasting ? await fs.getFasting() : null;
        const allowed = !!s?.checked && (typeof L.mayOfferPlans === 'function' ? safe(() => L.mayOfferPlans!(s.flags), false) : true);
        // Só começa se as perguntas de segurança estiverem respondidas e sem impedimentos, como na app.
        if (s && allowed && !s.active) fs.startFast?.(at);
      } else if (c.cmd === 'fast_end') {
        const fs = await fastingStore();
        const s = fs.getFasting ? await fs.getFasting() : null;
        if (s?.active) fs.endFast?.(Math.max(at, s.active.start));
      }
    } catch {}
    refresh = true;
  }
  return refresh;
}

async function drain(force: boolean) {
  if (!Watch) return;
  const cmds = Watch.takePending();
  const changed = cmds.length ? await apply(cmds) : false;
  await push(force || changed);
}

let started = false;
/** Liga a sincronização com o relógio. Chamada uma vez quando o módulo nativo existe. */
export function startWatchSync() {
  if (started || !Watch) return;
  started = true;
  serial(() => drain(true));
  Watch.onCommand(() => { serial(() => drain(true)); });
  setInterval(() => { if (AppState.currentState === 'active') serial(() => drain(false)); }, 60000);
  AppState.addEventListener('change', (s) => {
    if (s === 'active') serial(() => drain(true));
    else if (s === 'background') serial(() => push(false));
  });
}

if (Watch && Watch.isSupported()) {
  // Arranca depois do primeiro ecrã, para não atrasar a abertura da app.
  setTimeout(startWatchSync, 4000);
}
