// Ferramentas do FDAIE na Agenda: eventos de hoje, de amanhã ou da semana, e lembretes novos.
// Lê o calendário do aparelho com readEvents (só consulta a autorização; nunca abre o pedido fora da Agenda).
import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { readEvents } from './index';
import { registarFonte } from '@nothing/services/agente/indice';

const APP = 'calendar';
const DAY = 86400000;
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string, data?: unknown): ToolResult => ({ ok: false, text, ...(data !== undefined ? { data } : {}) });
const OPEN = { open: { module: APP, screen: 'index', params: {} } };

const p2 = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const dayName = (d: Date) => `${DIAS[d.getDay()]}, ${d.getDate()}/${p2(d.getMonth() + 1)}`;

function deniedText(status: string) {
  if (status === 'denied') return 'A Agenda ainda não tem autorização para ler o calendário. Abra a Agenda e toque em Autorizar.';
  if (status === 'unsupported') return 'O calendário só funciona na app instalada no telefone.';
  return 'O calendário do telefone não respondeu. Tente de novo.';
}

registerTool({
  name: 'agenda.eventos.listar',
  app: APP,
  description: 'Eventos do calendário do telefone para hoje, amanhã ou os próximos sete dias.',
  params: {
    periodo: { type: 'string', description: 'Que dias ver (por omissão hoje).', enum: ['hoje', 'amanha', 'semana'] },
  },
  risk: 'read',
  run: async (a) => {
    const period = (a.periodo as string) || 'hoje';
    const today = startOfDay(new Date());
    const from = period === 'amanha' ? new Date(today.getTime() + DAY) : today;
    const to = new Date(from.getTime() + (period === 'semana' ? 7 : 1) * DAY);
    let s: Awaited<ReturnType<typeof readEvents>>;
    try { s = await readEvents({ from, to }); } catch { return fail(deniedText('error')); }
    if (s.status !== 'ready') return fail(deniedText(s.status), s.status === 'denied' ? OPEN : undefined);
    const label = period === 'amanha' ? 'amanhã' : period === 'semana' ? 'nos próximos sete dias' : 'hoje';
    const list = s.events.slice(0, 40).map((e) => ({
      id: e.id, titulo: e.title, inicio: e.start.toISOString(), fim: e.end.toISOString(), todoODia: e.allDay, local: e.location ?? null,
    }));
    if (!list.length) return ok(`Sem eventos ${label}.`, { eventos: [] });
    const lines = s.events.slice(0, 12).map((e) => `${period === 'semana' ? `${dayName(e.start)} ` : ''}${e.allDay ? 'todo o dia' : hhmm(e.start)} ${e.title}`);
    return ok(`${s.events.length} evento${s.events.length === 1 ? '' : 's'} ${label}: ${lines.join('; ')}.`, { eventos: list });
  },
});

registerTool({
  name: 'agenda.lembrete.criar',
  app: APP,
  description: 'Cria um lembrete no calendário do telefone, com aviso à hora marcada.',
  params: {
    titulo: { type: 'string', description: 'Texto do lembrete.', required: true },
    data: { type: 'string', description: 'Dia no formato AAAA-MM-DD (por omissão hoje).' },
    hora: { type: 'string', description: 'Hora no formato HH:MM.', required: true },
    minutosAntes: { type: 'number', description: 'Avisar quantos minutos antes (0 a 1440, por omissão 0).' },
  },
  risk: 'write',
  run: async (a) => {
    if (Platform.OS === 'web') return fail(deniedText('unsupported'));
    const title = String(a.titulo ?? '').trim().slice(0, 200);
    if (!title) return fail('O lembrete precisa de um texto.');
    const hm = /^(\d{1,2})[:h](\d{2})$/.exec(String(a.hora ?? '').trim());
    if (!hm || +hm[1] > 23 || +hm[2] > 59) return fail('A hora tem de estar no formato HH:MM.');
    let day = startOfDay(new Date());
    if (a.data !== undefined) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(a.data));
      if (!m) return fail('A data tem de estar no formato AAAA-MM-DD.');
      day = new Date(+m[1], +m[2] - 1, +m[3]);
      if (Number.isNaN(day.getTime())) return fail('A data não é válida.');
    }
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), +hm[1], +hm[2]);
    if (start.getTime() < Date.now() - 60000) return fail('Essa hora já passou. Indique uma hora futura.');
    const before = Math.max(0, Math.min(1440, Math.round(Number(a.minutosAntes) || 0)));
    let s: Awaited<ReturnType<typeof readEvents>>;
    try { s = await readEvents(1); } catch { return fail(deniedText('error')); }
    if (s.status !== 'ready') return fail(deniedText(s.status), s.status === 'denied' ? OPEN : undefined);
    if (!s.writable) return fail('Não há nenhum calendário onde se possa escrever. Abra a Agenda para criar o calendário do NOTHING.', OPEN);
    let id: string;
    try {
      id = await Calendar.createEventAsync(s.writable, {
        title, startDate: start, endDate: new Date(start.getTime() + 15 * 60000),
        alarms: [{ relativeOffset: -before, method: Calendar.AlarmMethod.ALERT }],
        notes: 'Lembrete criado pelo FDAIE do NOTHING.',
      });
    } catch { return fail('Não foi possível criar o lembrete no calendário.'); }
    return ok(`Lembrete "${title}" marcado para ${dayName(start)} às ${hhmm(start)}.`, { id, inicio: start.toISOString() }, async () => {
      try { await Calendar.deleteEventAsync(id); } catch {}
    });
  },
});

// Fonte do índice local do FDAIE: eventos dos últimos 30 dias e dos próximos 60 (só com a autorização já dada).
registarFonte({
  id: 'agenda', nome: 'Agenda', app: APP,
  ler: async () => {
    const from = new Date(Date.now() - 30 * DAY), to = new Date(Date.now() + 60 * DAY);
    const s = await readEvents({ from, to }).catch(() => null);
    if (!s || s.status !== 'ready') return [];
    return s.events.slice(0, 500).map((e) => ({ id: e.id, titulo: e.title, texto: [e.allDay ? 'todo o dia' : hhmm(e.start), e.location].filter(Boolean).join(', '), t: e.start.getTime(), abrir: OPEN.open }));
  },
});
