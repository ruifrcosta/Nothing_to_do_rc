import { tChat } from './i18n';
// Conversas: mensagens agendadas e "Mensagem para depois" (lógica pura, testável).
//
// Uma mensagem agendada fica no telefone (cifrada no armazenamento local) até a condição se cumprir; só
// então é cifrada ponta a ponta e enviada. O servidor nunca sabe que havia uma mensagem à espera.
// Condições:
// * hora: a partir de uma data e hora;
// * activa: quando a outra pessoa estiver activa nas Conversas (leu esta conversa há menos de ACTIVE_MS);
// * perto: quando o telefone da outra pessoa estiver perto (Perto de mim reconhece a chave dela);
// Pode juntar-se uma hora mínima a "activa" e "perto" (por exemplo, "amanhã, quando estiver perto").
// Se a condição não se cumprir até ao prazo, a mensagem fica marcada como expirada e não é enviada sozinha.

export const ACTIVE_MS = 2 * 60_000;
export const DEFAULT_DEADLINE_MS = 7 * 86400_000;
export const MAX_PENDING = 100;

export type Condition =
  | { tipo: 'hora'; em: number }
  | { tipo: 'activa'; depoisDe?: number }
  | { tipo: 'perto'; depoisDe?: number };

export type Scheduled = {
  id: string;
  conversationId: string;
  /** Para "perto" e "activa" numa conversa a dois. */
  peerId?: string;
  text: string;
  cond: Condition;
  criada: number;
  prazo: number;
  estado: 'espera' | 'enviar' | 'enviada' | 'expirada' | 'cancelada';
};

export type Context = {
  now: number;
  online: boolean;
  /** Última leitura da outra pessoa nesta conversa (members.last_read_at), em ms. */
  peerActiveAt?: number | null;
  /** Chaves de identidade dos telefones que Perto de mim vê agora. */
  nearbyKeys?: string[];
  /** Chave de identidade fixada da outra pessoa. */
  peerKey?: string | null;
};

export function conditionMet(s: Scheduled, ctx: Context): boolean {
  const c = s.cond;
  if (c.tipo === 'hora') return ctx.now >= c.em;
  if (c.depoisDe && ctx.now < c.depoisDe) return false;
  if (c.tipo === 'activa') return !!ctx.peerActiveAt && ctx.now - ctx.peerActiveAt <= ACTIVE_MS && ctx.peerActiveAt <= ctx.now + 60_000;
  return !!ctx.peerKey && !!ctx.nearbyKeys?.includes(ctx.peerKey);
}

/** Avança o estado das mensagens à espera. "enviar" quer dizer: cumpriu-se a condição, enviar agora. */
export function evaluate(list: Scheduled[], ctx: (s: Scheduled) => Context): Scheduled[] {
  return list.map((s) => {
    if (s.estado !== 'espera') return s;
    const c = ctx(s);
    if (c.now > s.prazo) return { ...s, estado: 'expirada' };
    if (!conditionMet(s, c)) return s;
    // "perto" entrega mesmo sem internet (Perto de mim); as outras precisam de rede.
    if (!c.online && s.cond.tipo !== 'perto') return s;
    return { ...s, estado: 'enviar' };
  });
}

/** Próxima vez em que vale a pena verificar (ms desde agora), ou null se nada depender da hora. */
export function nextCheckIn(list: Scheduled[], now: number): number | null {
  let best: number | null = null;
  for (const s of list) {
    if (s.estado !== 'espera') continue;
    const t = s.cond.tipo === 'hora' ? s.cond.em : s.cond.depoisDe ?? now + 60_000;
    const wait = Math.max(0, Math.min(t, s.prazo) - now);
    best = best === null ? wait : Math.min(best, wait);
  }
  return best;
}

export function makeScheduled(input: { id: string; conversationId: string; peerId?: string; text: string; cond: Condition; now?: number; prazo?: number }): Scheduled {
  const now = input.now ?? Date.now();
  const text = input.text.trim();
  if (!text) throw new Error('mensagem vazia');
  if (input.cond.tipo === 'hora' && input.cond.em <= now) throw new Error('a hora já passou');
  if ((input.cond.tipo === 'activa' || input.cond.tipo === 'perto') && !input.peerId) throw new Error('só em conversas a dois');
  const base = input.cond.tipo === 'hora' ? input.cond.em : (input.cond.depoisDe ?? now);
  return { id: input.id, conversationId: input.conversationId, peerId: input.peerId, text, cond: input.cond, criada: now, prazo: input.prazo ?? base + DEFAULT_DEADLINE_MS, estado: 'espera' };
}

export function cleanScheduled(v: unknown): Scheduled[] {
  if (!Array.isArray(v)) return [];
  return v.filter((s: any) => s && typeof s.id === 'string' && typeof s.conversationId === 'string' && typeof s.text === 'string' && s.cond && ['hora', 'activa', 'perto'].includes(s.cond.tipo)
    && ['espera', 'enviar', 'enviada', 'expirada', 'cancelada'].includes(s.estado)).slice(-MAX_PENDING) as Scheduled[];
}

/** Texto da condição para mostrar. */
export function conditionText(c: Condition, fmt: (ms: number) => string): string {
  if (c.tipo === 'hora') return `Enviar ${fmt(c.em)}`;
  const after = c.depoisDe ? `, a partir de ${fmt(c.depoisDe)}` : '';
  return c.tipo === 'activa' ? `Quando a pessoa estiver activa${after}` : `Quando estiverem perto${after}`;
}

/** Atalhos de hora para o agendamento: hoje à noite, amanhã de manhã, daqui a uma hora. */
export function quickTimes(now: number): { label: string; at: number }[] {
  const d = new Date(now);
  const at = (days: number, h: number) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, 0, 0, 0); return x.getTime(); };
  const out = [{ get label() { return tChat('agenda.daqui_1_hora'); }, at: now + 3600_000 }];
  if (d.getHours() < 20) out.push({ get label() { return tChat('agenda.hoje_20_00'); }, at: at(0, 20) });
  out.push({ get label() { return tChat('agenda.amanha_08_00'); }, at: at(1, 8) });
  out.push({ get label() { return tChat('agenda.amanha_13_00'); }, at: at(1, 13) });
  return out;
}
