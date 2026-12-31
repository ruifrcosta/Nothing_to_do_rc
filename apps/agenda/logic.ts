// Calendário: regras puras da vista Lista e do filtro de calendários (testadas em __tests__/apps-b.test.ts).
import { feriadosEntre, isoLocal, type Feriado } from '@nothing/services/agenda/feriados';

type EvLike = { start: Date; end: Date; calendarId?: string };
const DIA = 86400000;
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const somarDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** O evento ocupa alguma parte deste dia? */
export function cobre(e: EvLike, dia: Date) {
  const a = inicioDia(dia).getTime();
  const b = somarDias(dia, 1).getTime();
  const s = e.start.getTime();
  const en = Math.max(e.end.getTime(), s + 1);
  return s < b && en > a;
}

/** Tira os eventos dos calendários escondidos. */
export function filtrarCalendarios<E extends EvLike>(eventos: E[], escondidos: string[]): E[] {
  if (!escondidos.length) return eventos;
  const fora = new Set(escondidos);
  return eventos.filter((e) => !e.calendarId || !fora.has(e.calendarId));
}

/** Liga ou desliga um calendário na lista dos escondidos. */
export const alternarCalendario = (escondidos: string[], id: string) => (escondidos.includes(id) ? escondidos.filter((x) => x !== id) : [...escondidos, id]);

export type DiaAgenda<E> = { dia: Date; chave: string; eventos: E[]; feriado: Feriado | null };

/**
 * Vista Lista: um grupo por dia, de hoje até daqui a n dias, só com os dias que têm eventos ou feriado.
 * Um evento de vários dias aparece em cada dia que ocupa.
 */
export function agenda<E extends EvLike>(eventos: E[], desde: Date, dias = 30): DiaAgenda<E>[] {
  const d0 = inicioDia(desde);
  const fer = feriadosEntre(isoLocal(d0), isoLocal(somarDias(d0, dias - 1)));
  const porData = new Map(fer.map((f) => [f.data, f]));
  const out: DiaAgenda<E>[] = [];
  for (let i = 0; i < dias; i++) {
    const dia = somarDias(d0, i);
    const chave = isoLocal(dia);
    const evs = eventos.filter((e) => cobre(e, dia)).sort((a, b) => a.start.getTime() - b.start.getTime());
    const feriado = porData.get(chave) ?? null;
    if (evs.length || feriado) out.push({ dia, chave, eventos: evs, feriado });
  }
  return out;
}

/** Título do grupo: Hoje, Amanhã ou o dia da semana com a data. */
export function tituloDia(dia: Date, hoje: Date) {
  const diff = Math.round((inicioDia(dia).getTime() - inicioDia(hoje).getTime()) / DIA);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  const s = dia.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
