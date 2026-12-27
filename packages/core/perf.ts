import { AppState, type AppStateStatus } from 'react-native';
import { Ponto } from '@nothing/native';

/*
 * Medições de desempenho do NOTHING, todas no telefone:
 * - arranque: do início do processo (ou, sem o nativo, do carregamento do JavaScript) até ao primeiro ecrã;
 * - ecrãs lentos: do toque que abre um ecrã até ele aparecer (markNav em nav.tsx, screenRendered no App);
 * - bloqueios do JavaScript: um relógio de 250 ms que chega atrasado mais de 700 ms conta como bloqueio;
 * - para a camada de programador: fotogramas por segundo por requestAnimationFrame, só enquanto está visível.
 * Os números só saem do telefone pelo telemetry.ts, e só com autorização.
 */

export const SLOW_SCREEN_MS = 1500;
export const STALL_MS = 700;
const TICK_MS = 250;

/** Momento em que este ficheiro carregou (o App importa-o logo no início). */
export const JS_START = Date.now();

export type PerfSink = {
  startup?: (ms: number, source: 'processo' | 'javascript') => void;
  slowScreen?: (screen: string, ms: number) => void;
  stall?: (ms: number, screen: string) => void;
};
let sink: PerfSink = {};
/** Quem recebe as medições (o telemetry.ts). */
export function setPerfSink(s: PerfSink) { sink = s; }

// ---------------------------------------------------------------- estado visível na camada de programador

export type PerfSnapshot = { fps: number | null; stalls: number; worstStallMs: number; screen: string; lastRenderMs: number | null; startupMs: number | null };
const snap: PerfSnapshot = { fps: null, stalls: 0, worstStallMs: 0, screen: 'inicio:home', lastRenderMs: null, startupMs: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => { try { f(); } catch {} });
export const perfSnapshot = (): PerfSnapshot => ({ ...snap });
export function onPerf(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

// ---------------------------------------------------------------- funções puras (testadas)

/** Nome estável de um ecrã: "app:ecrã", com "inicio" para os ecrãs do NOTHING. */
export function screenKey(moduleId: string | null | undefined, screen?: string | null) {
  return `${moduleId || 'inicio'}:${screen || 'index'}`;
}

/** Fotogramas por segundo a partir dos intervalos entre fotogramas (em ms). */
export function fpsFrom(gaps: number[]): number | null {
  const ok = gaps.filter((g) => g > 0 && g < 1000);
  if (ok.length < 5) return null;
  const avg = ok.reduce((a, b) => a + b, 0) / ok.length;
  return Math.min(120, Math.round(1000 / avg));
}

/** Atraso de um relógio periódico além do esperado; devolve o bloqueio em ms (0 se não houve). */
export function stallFrom(gapMs: number, tickMs = TICK_MS, limit = STALL_MS) {
  const blocked = gapMs - tickMs;
  return blocked > limit ? Math.round(blocked) : 0;
}

// ---------------------------------------------------------------- arranque

let startupDone = false;
/** Chamado quando a moldura do NOTHING aparece pela primeira vez. */
export function markStartup() {
  if (startupDone) return;
  startupDone = true;
  requestAnimationFrame(() => {
    let ms: number | null = null;
    let source: 'processo' | 'javascript' = 'javascript';
    try {
      const up = (Ponto as any)?.processUptimeMs?.();
      if (typeof up === 'number' && up > 0 && up < 10 * 60_000) { ms = Math.round(up); source = 'processo'; }
    } catch {}
    if (ms == null) ms = Date.now() - JS_START;
    snap.startupMs = ms;
    emit();
    try { sink.startup?.(ms, source); } catch {}
  });
}

// ---------------------------------------------------------------- ecrãs

let pending: { key: string; at: number } | null = null;
/** Navegação pedida (nav.tsx): começa a contar até o ecrã aparecer. */
export function markNav(moduleId: string | null | undefined, screen?: string | null) {
  pending = { key: screenKey(moduleId, screen), at: Date.now() };
  lastScreenListener?.(pending.key);
}
/** O diagnóstico guarda o último ecrã aberto, para saber onde estava a pessoa quando a app fechou. */
let lastScreenListener: ((key: string) => void) | null = null;
export function onScreenOpened(f: ((key: string) => void) | null) { lastScreenListener = f; }

/** O ecrã montou (App.tsx): mede depois do fotograma seguinte. */
export function screenRendered(moduleId: string | null | undefined, screen?: string | null) {
  const key = screenKey(moduleId, screen);
  snap.screen = key;
  const p = pending;
  if (!p || p.key !== key) { emit(); return; }
  pending = null;
  requestAnimationFrame(() => {
    const ms = Date.now() - p.at;
    if (ms > 30_000) return;
    snap.lastRenderMs = ms;
    emit();
    if (ms > SLOW_SCREEN_MS) { try { sink.slowScreen?.(key, ms); } catch {} }
  });
}

// ---------------------------------------------------------------- bloqueios do JavaScript

let timer: ReturnType<typeof setInterval> | null = null;
let last = 0;
let started = false;

function tick() {
  const now = Date.now();
  const blocked = last ? stallFrom(now - last) : 0;
  last = now;
  if (!blocked) return;
  snap.stalls += 1;
  snap.worstStallMs = Math.max(snap.worstStallMs, blocked);
  emit();
  try { sink.stall?.(blocked, snap.screen); } catch {}
}
function run(on: boolean) {
  if (on && !timer) { last = 0; timer = setInterval(tick, TICK_MS); }
  if (!on && timer) { clearInterval(timer); timer = null; last = 0; }
}

/** Liga a medição dos bloqueios; só corre com a app à frente (em segundo plano os relógios param). */
export function startPerf() {
  if (started) return;
  started = true;
  run(AppState.currentState === 'active' || AppState.currentState == null);
  AppState.addEventListener('change', (s: AppStateStatus) => run(s === 'active'));
}

// ---------------------------------------------------------------- fotogramas (só com a camada visível)

let fpsOn = 0;
/** Mede os fotogramas por segundo enquanto houver quem os mostre. Devolve a função que pára. */
export function watchFps(): () => void {
  fpsOn += 1;
  if (fpsOn === 1) {
    const gaps: number[] = [];
    let prev = 0;
    let lastEmit = 0;
    const frame = (t: number) => {
      if (fpsOn <= 0) return;
      if (prev) { gaps.push(t - prev); if (gaps.length > 60) gaps.shift(); }
      prev = t;
      if (t - lastEmit > 500) { lastEmit = t; snap.fps = fpsFrom(gaps); emit(); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  let stopped = false;
  return () => { if (stopped) return; stopped = true; fpsOn = Math.max(0, fpsOn - 1); if (!fpsOn) { snap.fps = null; emit(); } };
}
