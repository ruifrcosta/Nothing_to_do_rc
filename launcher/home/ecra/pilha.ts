import { getWidgetDef, type RelevanceCtx } from '../widgetRegistry';

/*
 * Pilhas inteligentes: um lugar da grelha com vários widgets. A pilha mostra o que mais interessa agora (hora do
 * dia, jejum em curso, música a tocar, evento próximo, mensagens por ler), a não ser que a pessoa tenha fixado
 * um. Deslizar muda de widget. Lógica pura, testada em __tests__/ecra-inicial-pilhas.test.ts.
 */

export const STACK_TYPE = 'pilha';

/** Pilha de origem quando a pessoa cria uma: cobre o dia inteiro. */
export const DEFAULT_STACK = ['agenda-contagem', 'jejum', 'musica-agora', 'tarefas-hoje', 'tempo-horas', 'saude-hoje'];

export const emptyCtx = (now: number): RelevanceCtx => ({
  now, fastActive: false, musicPlaying: false, eventMinutes: null, unread: 0, battery: null, charging: false, tasksToday: 0, timerRunning: false,
});

/** Relevância de origem pelo tipo, quando o widget não traz a sua: algo de manhã, à tarde e à noite. */
export function baseRelevance(type: string, ctx: RelevanceCtx): number {
  const h = new Date(ctx.now).getHours();
  switch (type) {
    case 'agenda-contagem': case 'event': return ctx.eventMinutes === null ? 0.1 : ctx.eventMinutes <= 60 && ctx.eventMinutes >= -10 ? 0.95 : ctx.eventMinutes <= 240 ? 0.6 : 0.3;
    case 'jejum': return ctx.fastActive ? 0.85 : 0.15;
    case 'musica-agora': case 'music': return ctx.musicPlaying ? 0.9 : 0.1;
    case 'tarefas-hoje': return ctx.tasksToday > 0 ? (h >= 8 && h < 18 ? 0.7 : 0.45) : 0.1;
    case 'temporizador': return ctx.timerRunning ? 0.92 : 0.05;
    case 'por-ler': return ctx.unread > 0 ? 0.65 + Math.min(0.2, ctx.unread / 50) : 0.05;
    case 'bateria-glifo': case 'battery': return ctx.battery !== null && ctx.battery <= 20 && !ctx.charging ? 0.88 : ctx.charging ? 0.4 : 0.1;
    case 'tempo-horas': case 'weather': return h >= 6 && h < 10 ? 0.6 : 0.3;
    case 'saude-hoje': return h >= 19 && h < 23 ? 0.55 : 0.35;
    case 'sono': return h >= 6 && h < 10 ? 0.5 : h >= 22 ? 0.45 : 0.15;
    case 'citacao': case 'quote': case 'intencao': return h >= 6 && h < 9 ? 0.5 : 0.2;
    case 'sol-lua': return (h >= 17 && h < 20) || (h >= 5 && h < 7) ? 0.45 : 0.15;
    default: return 0.2;
  }
}

/** Relevância de um tipo: a do registo, se o widget a define, senão a de origem. Sempre entre 0 e 1. */
export function relevanceOf(type: string, ctx: RelevanceCtx): number {
  const d = getWidgetDef(type);
  let v: number;
  try { v = d?.relevance ? d.relevance(ctx) : baseRelevance(type, ctx); } catch { v = 0; }
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

/**
 * Ordem da pilha para agora. Com um widget fixado, esse fica primeiro e os outros seguem pela ordem escolhida.
 * Sem fixar, o mais relevante vai primeiro; empates mantêm a ordem escolhida pela pessoa.
 */
export function rankStack(children: string[], ctx: RelevanceCtx, pin?: string | null): string[] {
  const list = children.filter((t, i) => typeof t === 'string' && t !== STACK_TYPE && children.indexOf(t) === i);
  if (pin && list.includes(pin)) return [pin, ...list.filter((t) => t !== pin)];
  return list
    .map((t, i) => ({ t, i, r: relevanceOf(t, ctx) }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .map((x) => x.t);
}

/** Índice seguinte ou anterior ao deslizar, sempre dentro da pilha (dá a volta). */
export const stepIndex = (i: number, n: number, dir: 1 | -1) => (n <= 0 ? 0 : (i + dir + n) % n);

/** Sinais da pilha a partir dos sinais do ecrã inicial. */
export function ctxFromSignals(s: {
  now: number; battery: number | null; charging: boolean; fast: { active: boolean } | null; music: { playing: boolean } | null;
  unread: number; tasksToday: number; event: { minutes: number } | null;
}, timerRunning = false): RelevanceCtx {
  return {
    now: s.now, fastActive: !!s.fast?.active, musicPlaying: !!s.music?.playing, eventMinutes: s.event ? s.event.minutes : null,
    unread: s.unread, battery: s.battery, charging: s.charging, tasksToday: s.tasksToday, timerRunning,
  };
}
