import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';

/**
 * Lembretes da app Bem-estar: eventos repetidos no calendário do telefone com alerta à hora certa.
 * O alerta chega pela app de calendário, por isso funciona com o NOTHING fechado.
 */
export type ReminderResult = { ids: string[]; error?: string };

async function writableCalendar(): Promise<{ id: string | null; error?: string }> {
  if (Platform.OS === 'web') return { id: null, error: 'Os lembretes só funcionam no telefone.' };
  try {
    const perm = await Calendar.requestCalendarPermissionsAsync();
    if (perm.status !== 'granted') return { id: null, error: 'Sem acesso ao calendário. Dê a permissão nas definições do Android para receber lembretes.' };
    const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const c = cals.find((x) => x.allowsModifications && x.isPrimary) ?? cals.find((x) => x.allowsModifications);
    return c ? { id: c.id } : { id: null, error: 'Não há nenhum calendário onde se possa escrever. Adicione uma conta com calendário ao telefone.' };
  } catch {
    return { id: null, error: 'Não foi possível abrir o calendário do telefone. Tente de novo.' };
  }
}

/** Próximo momento à hora dada, a partir de hoje, no dia da semana pedido (ou em qualquer dia). */
function nextAt(hour: number, minute: number, weekday?: number) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  if (weekday === undefined) { if (d <= now) d.setDate(d.getDate() + 1); return d; }
  let diff = (weekday - d.getDay() + 7) % 7;
  if (diff === 0 && d <= now) diff = 7;
  d.setDate(d.getDate() + diff);
  return d;
}

/**
 * Cria lembretes repetidos. Sem dias: um evento diário. Com dias (0 domingo a 6 sábado): um evento
 * semanal por dia, porque o Android não aceita vários dias numa só regra.
 */
export async function createReminder(title: string, hour: number, minute: number, days?: number[]): Promise<ReminderResult> {
  const cal = await writableCalendar();
  if (!cal.id) return { ids: [], error: cal.error };
  const notes = 'Lembrete da app Bem-estar do NOTHING.';
  const ids: string[] = [];
  try {
    const list = days && days.length && days.length < 7 ? days : [undefined];
    for (const wd of list) {
      const start = nextAt(hour, minute, wd);
      const id = await Calendar.createEventAsync(cal.id, {
        title, notes, startDate: start, endDate: new Date(start.getTime() + 5 * 60000),
        alarms: [{ relativeOffset: 0 }],
        recurrenceRule: { frequency: wd === undefined ? Calendar.Frequency.DAILY : Calendar.Frequency.WEEKLY },
      });
      ids.push(id);
    }
    return { ids };
  } catch {
    await removeReminder(ids);
    return { ids: [], error: 'O calendário recusou o lembrete. Tente de novo ou escolha outra conta de calendário no telefone.' };
  }
}

export async function removeReminder(ids: string[] | null | undefined) {
  for (const id of ids ?? []) {
    try { await Calendar.deleteEventAsync(id); } catch {}
  }
}
