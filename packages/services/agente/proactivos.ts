import { load, save } from '@nothing/core/storage';

/*
 * Agentes proactivos: pequenos agentes que correm sozinhos, a horas certas ou em intervalos, enquanto o NOTHING
 * está aberto. Começam todos desligados. Só usam ferramentas de leitura e de escrita; o que chega a outra pessoa
 * ou a outra app passa a sugestão no cartão que deixam no FDAIE. Aqui ficam o horário, a configuração, o registo
 * das execuções e a caixa de cartões; as definições de cada agente estão no launcher (launcher/agentes).
 */

/** diario: todos os dias (ou só nos dias indicados, 0 domingo) a esse minuto do dia. intervalo: a cada every minutos entre from e to (minutos do dia). */
export type Schedule =
  | { kind: 'diario'; minute: number; days?: number[] }
  | { kind: 'intervalo'; every: number; from: number; to: number };

export type ProactiveConfig = { on: boolean; schedule: Schedule };
export type ProactiveRun = { at: number; ok: boolean; text: string; cards: number };
export type CardSuggestion = { label: string; tool: string; args: Record<string, unknown> };
export type AgentCard = { id: string; agent: string; title: string; text: string; at: number; suggestions: CardSuggestion[]; outside?: boolean; seen?: boolean };

const DAY = 86400000;
/** Um agente diário que perdeu a hora (telefone fechado) ainda corre até 3 horas depois. */
export const LATE_WINDOW_MIN = 180;

const p2 = (n: number) => String(n).padStart(2, '0');
export const minuteLabel = (m: number) => `${p2(Math.floor(m / 60) % 24)}:${p2(Math.round(m % 60))}`;

function startOfDay(t: number) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

/** O agente deve correr agora? */
export function isDue(s: Schedule, last: number | null, now: number): boolean {
  const d = new Date(now);
  const minute = d.getHours() * 60 + d.getMinutes();
  if (s.kind === 'diario') {
    if (s.days && s.days.length && !s.days.includes(d.getDay())) return false;
    const target = startOfDay(now) + s.minute * 60000;
    if (now < target || minute - s.minute > LATE_WINDOW_MIN) return false;
    return last === null || last < target;
  }
  if (minute < s.from || minute > s.to) return false;
  return last === null || now - last >= Math.max(15, s.every) * 60000;
}

/** Horário em português: "Todos os dias às 07:30", "A cada 90 min, das 08:00 às 22:00". */
export function scheduleText(s: Schedule): string {
  if (s.kind === 'diario') {
    const days = s.days && s.days.length && s.days.length < 7
      ? (s.days.length === 5 && [1, 2, 3, 4, 5].every((x) => s.days!.includes(x)) ? 'Nos dias úteis' : `Em ${s.days.length} dias da semana`)
      : 'Todos os dias';
    return `${days} às ${minuteLabel(s.minute)}`;
  }
  return `A cada ${s.every} min, das ${minuteLabel(s.from)} às ${minuteLabel(s.to)}`;
}

/** Valida um horário editado; devolve o horário corrigido dentro dos limites. */
export function cleanSchedule(s: Schedule): Schedule {
  const m = (x: number) => Math.max(0, Math.min(1439, Math.round(Number.isFinite(x) ? x : 0)));
  if (s.kind === 'diario') return { kind: 'diario', minute: m(s.minute), ...(s.days ? { days: [...new Set(s.days.filter((x) => x >= 0 && x <= 6))].sort() } : {}) };
  const from = m(s.from), to = m(s.to);
  return { kind: 'intervalo', every: Math.max(15, Math.min(720, Math.round(s.every || 60))), from: Math.min(from, to), to: Math.max(from, to) };
}

// ------------------------------------------------------------------ configuração e registo

const CFG = 'agente:proactivos';
const RUNS = 'agente:proactivos:execucoes';
const CARDS = 'agente:cartoes';
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function onProactiveChange(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }

export async function getConfigs(): Promise<Record<string, ProactiveConfig>> {
  const c = await load<Record<string, ProactiveConfig>>(CFG, {});
  return c && typeof c === 'object' ? c : {};
}
/** Configuração de um agente, com o horário de origem quando não há nada guardado (desligado por omissão). */
export function configOf(all: Record<string, ProactiveConfig>, id: string, fallback: Schedule): ProactiveConfig {
  const c = all[id];
  return { on: c?.on === true, schedule: c?.schedule ? cleanSchedule(c.schedule) : fallback };
}
export async function setConfig(id: string, c: ProactiveConfig) {
  const all = await getConfigs();
  await save(CFG, { ...all, [id]: { on: c.on, schedule: cleanSchedule(c.schedule) } });
  emit();
}

export async function getRuns(): Promise<Record<string, ProactiveRun[]>> {
  const r = await load<Record<string, ProactiveRun[]>>(RUNS, {});
  return r && typeof r === 'object' ? r : {};
}
export async function recordRun(id: string, run: ProactiveRun) {
  const all = await getRuns();
  await save(RUNS, { ...all, [id]: [...(all[id] ?? []), run].slice(-10) });
  emit();
}
export const lastRunAt = (runs: Record<string, ProactiveRun[]>, id: string) => { const l = runs[id]; return l && l.length ? l[l.length - 1].at : null; };

// ------------------------------------------------------------------ caixa de cartões para o FDAIE

export async function getCards(): Promise<AgentCard[]> {
  const c = await load<AgentCard[]>(CARDS, []);
  return Array.isArray(c) ? c : [];
}
export async function pushCard(c: Omit<AgentCard, 'id' | 'at'> & { at?: number }) {
  const at = c.at ?? Date.now();
  const card: AgentCard = { ...c, at, id: `k${at.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, seen: false };
  // Guarda os últimos 30 e não repete o mesmo texto do mesmo agente no mesmo dia.
  const all = (await getCards()).filter((x) => !(x.agent === card.agent && x.text === card.text && at - x.at < DAY));
  await save(CARDS, [...all, card].slice(-30));
  emit();
  return card;
}
/** Cartões ainda não mostrados no chat; ficam marcados como vistos. */
export async function takeNewCards(): Promise<AgentCard[]> {
  const all = await getCards();
  const fresh = all.filter((c) => !c.seen);
  if (fresh.length) { await save(CARDS, all.map((c) => ({ ...c, seen: true }))); emit(); }
  return fresh;
}

// ------------------------------------------------------------------ registo das execuções do agente no chat

const TRACES = 'agente:registo';
export async function getTraces<T>(): Promise<T[]> {
  const t = await load<T[]>(TRACES, []);
  return Array.isArray(t) ? t : [];
}
export async function saveTrace<T>(t: T) {
  await save(TRACES, [...(await getTraces<T>()), t].slice(-15));
  emit();
}
export async function clearTraces() { await save(TRACES, []); emit(); }
