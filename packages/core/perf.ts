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
/** Arranques acima disto não são arranques (o processo já existia, por exemplo para um serviço): não se reportam. */
export const STARTUP_MAX_MS = 60_000;

/**
 * Tempo de arranque a partir do tempo de vida do processo e do tempo desde que o JavaScript carregou.
 * Se o processo já existia muito antes do JavaScript (serviço de teclado, VPN ou acessibilidade), o tempo
 * do processo não é um arranque: conta só o do JavaScript. Função pura, testada.
 */
export function startupFrom(processUpMs: number | null | undefined, jsUpMs: number): { ms: number; source: 'processo' | 'javascript' } {
  const up = typeof processUpMs === 'number' && processUpMs > 0 ? processUpMs : null;
  if (up != null && up < 10 * 60_000 && up - jsUpMs < 5000) return { ms: Math.round(up), source: 'processo' };
  return { ms: Math.max(0, Math.round(jsUpMs)), source: 'javascript' };
}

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

/**
 * Bloqueio medido com dois relógios: o de parede (Date.now) continua a contar com o telefone adormecido e o
 * monotónico (performance.now, que no Android pára em suspensão) não. Um intervalo que só o relógio de parede
 * viu foi sono do telefone com o ecrã apagado, não JavaScript parado: conta só o que o relógio monotónico mediu.
 * Sem relógio monotónico, usa o de parede. Função pura, testada.
 */
export function stallFromClocks(wallGapMs: number, monoGapMs: number | null, tickMs = TICK_MS, limit = STALL_MS) {
  const gap = monoGapMs != null && Number.isFinite(monoGapMs) && monoGapMs >= 0 ? Math.min(wallGapMs, monoGapMs) : wallGapMs;
  return stallFrom(gap, tickMs, limit);
}

// ---------------------------------------------------------------- arranque

let startupDone = false;
/** Chamado quando a moldura do NOTHING aparece pela primeira vez. */
export function markStartup() {
  if (startupDone) return;
  startupDone = true;
  requestAnimationFrame(() => {
    let up: number | null = null;
    try { up = (Ponto as any)?.processUptimeMs?.() ?? null; } catch {}
    const { ms, source } = startupFrom(up, Date.now() - JS_START);
    snap.startupMs = ms;
    emit();
    // Um ecrã inicial que voltou depois de horas em segundo plano não é um arranque lento.
    if (ms <= STARTUP_MAX_MS) { try { sink.startup?.(ms, source); } catch {} }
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
/**
 * Parte de um ecrã aberta sem navegação própria (uma secção das Definições). Fica como último ecrã do
 * diagnóstico ("inicio:settings/assistente"), para um fecho dizer onde a pessoa estava de facto.
 */
export function markSubScreen(moduleId: string | null | undefined, screen: string, part: string) {
  const clean = part.replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
  if (!clean) return;
  lastScreenListener?.(`${screenKey(moduleId, screen)}/${clean}`);
}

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
let lastMono = 0;
let started = false;
const mono = (): number | null => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : null);

function tick() {
  const now = Date.now();
  const m = mono();
  const blocked = last ? stallFromClocks(now - last, m != null && lastMono ? m - lastMono : null) : 0;
  last = now;
  lastMono = m ?? 0;
  if (!blocked) return;
  snap.stalls += 1;
  snap.worstStallMs = Math.max(snap.worstStallMs, blocked);
  emit();
  try { sink.stall?.(blocked, snap.screen); } catch {}
}
function run(on: boolean) {
  if (on && !timer) { last = 0; lastMono = 0; timer = setInterval(tick, TICK_MS); }
  if (!on && timer) { clearInterval(timer); timer = null; last = 0; lastMono = 0; }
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
