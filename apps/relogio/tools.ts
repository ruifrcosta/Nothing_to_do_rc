// Ferramentas do FDAIE no Relógio do NOTHING: criar, ver, ligar e desligar alarmes, e o temporizador.
// Usam @nothing/services/relogio/clock (o mesmo que a app e o executor da API do FDAIE), sem abrir ecrãs
// nem outra app de relógio.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import {
  NO_NATIVE, cancelTimer, clockNative, createAlarm, getTimer, listAlarms, nextAlarmText, removeAlarm, saveAlarm, setAlarmEnabled,
  startTimer, startTimerWithText,
} from '@nothing/services/relogio/clock';
import { foldTrim as fold } from '@nothing/core/texto';
import {
  byTime, daysLabel, fmtLeft, hhmm, nextTrigger, parseDays, parseDuration, parseTime, timeOf, timerLeft, timerPaused, timerRunning,
  untilText, type Alarm,
} from '@nothing/services/relogio/logic';
import { napAt, shortDuration } from './logic';

const APP = 'clock';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const brief = (a: Alarm, now: number) => ({ id: a.id, hora: hhmm(a.hour, a.minute), dias: daysLabel(a.days), nome: a.label || null, ligado: a.enabled, toca: nextTrigger(a, now) });

async function alarmsOrNull(): Promise<Alarm[] | null> { try { return await listAlarms(); } catch { return null; } }

/** Alarme pelo identificador, pela hora (07:30) ou pelo nome. */
function findAlarm(list: Alarm[], id?: unknown, hora?: unknown, nome?: unknown): Alarm | null {
  if (typeof id === 'string' && id) { const a = list.find((x) => x.id === id); if (a) return a; }
  if (typeof hora === 'string' && hora.trim()) {
    const m = parseTime(hora);
    if (m !== null) { const a = list.find((x) => x.hour * 60 + x.minute === m); if (a) return a; }
  }
  const n = typeof nome === 'string' ? fold(nome) : '';
  if (n) return list.find((x) => fold(x.label) === n) ?? list.find((x) => fold(x.label).includes(n)) ?? null;
  return null;
}

const ALARM_RE = /^(?:cria(?:r)? (?:um )?alarme|marca(?:r)? (?:um )?alarme|alarme|despertador|acorda-me|acordar-me|desperta-me)(?: para)?(?: as| a| ao)? (.+?)(?: (?:todos os dias|nos dias uteis|aos dias uteis|ao fim de semana|nos fins de semana|(?:a |as |aos |na |nas )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo).*))?$/;

registerTool({
  name: 'relogio.alarme.criar',
  app: APP,
  description: 'Cria um alarme no Relógio do FDAIE, que toca à hora marcada mesmo com o ecrã bloqueado.',
  params: {
    hora: { type: 'string', description: 'Hora do alarme, por exemplo 07:30 ou 7 da tarde.', required: true },
    dias: { type: 'string', description: 'Repetição: todos os dias, dias úteis, fim de semana ou dias da semana (vazio: uma vez).' },
    nome: { type: 'string', description: 'Nome do alarme (opcional).' },
  },
  risk: 'write',
  examples: ['acorda-me às 6:30', 'alarme para as 7 nos dias úteis', 'cria um alarme às 22:00 chamado medicamento'],
  match: (text) => {
    const f = fold(text).replace(/[?!.]+$/, '');
    const m = ALARM_RE.exec(f);
    if (!m) return null;
    const timePart = m[1].replace(/\s+(?:da|de) (manha|tarde|noite|madrugada)\b.*$/, ' da $1').replace(/\s+chamado .*$/, '').trim();
    if (parseTime(timePart) === null) return null;
    const days = parseDays(f);
    const name = /chamado (.+)$/.exec(f)?.[1];
    return { hora: timePart, ...(days ? { dias: f } : {}), ...(name ? { nome: name } : {}) };
  },
  run: async (a) => {
    const m = parseTime(String(a.hora ?? ''));
    if (m === null) return fail('Não percebi a hora. Diga, por exemplo, 07:30 ou 7 da tarde.');
    const days = a.dias !== undefined ? parseDays(String(a.dias)) : 0;
    const r = await createAlarm({ hour: Math.floor(m / 60), minute: m % 60, days, label: typeof a.nome === 'string' ? a.nome : '' });
    if (!r.ok) return fail(r.text);
    return ok(r.text, r.alarm ? brief(r.alarm, Date.now()) : undefined, r.undo);
  },
});

registerTool({
  name: 'relogio.alarme.listar',
  app: APP,
  description: 'Alarmes guardados no Relógio do NOTHING, com a hora, os dias e quando tocam.',
  params: {},
  risk: 'read',
  examples: ['que alarmes tenho', 'mostrar os alarmes'],
  match: (text) => (/^(?:que alarmes tenho|quais sao os meus alarmes|mostra(?:r)? (?:os )?alarmes|ver (?:os )?alarmes|abrir (?:os )?alarmes|lista de alarmes)$/.test(fold(text).replace(/[?!.]+$/, '')) ? {} : null),
  run: async () => {
    const list = await alarmsOrNull();
    if (!list) return fail('O Relógio não respondeu. Tente de novo.');
    const now = Date.now();
    if (!list.length) return ok(`Não tem alarmes.${clockNative() ? '' : ` ${NO_NATIVE}`}`, { alarmes: [] });
    const lines = byTime(list).slice(0, 12).map((x) => `${hhmm(x.hour, x.minute)} ${x.label ? `${x.label} ` : ''}(${daysLabel(x.days).toLowerCase()}${x.enabled ? '' : ', desligado'})`);
    return ok(`${list.length} alarme${list.length === 1 ? '' : 's'}: ${lines.join('; ')}.`, { alarmes: byTime(list).map((x) => brief(x, now)) });
  },
});

registerTool({
  name: 'relogio.proximo.ver',
  app: APP,
  description: 'Diz a que horas toca o próximo alarme ligado.',
  params: {},
  risk: 'read',
  examples: ['a que horas toca o despertador', 'qual é o próximo alarme'],
  match: (text) => (/^(?:a que horas toca o (?:despertador|alarme)|qual (?:e )?o proximo alarme|proximo alarme)$/.test(fold(text).replace(/[?!.]+$/, '')) ? {} : null),
  run: async () => {
    try { return ok(await nextAlarmText()); } catch { return fail('O Relógio não respondeu. Tente de novo.'); }
  },
});

registerTool({
  name: 'relogio.alarme.ligar',
  app: APP,
  description: 'Liga ou desliga um alarme existente, pela hora ou pelo nome.',
  params: {
    hora: { type: 'string', description: 'Hora do alarme, por exemplo 07:30.' },
    nome: { type: 'string', description: 'Nome do alarme.' },
    id: { type: 'string', description: 'Identificador do alarme.' },
    ligado: { type: 'boolean', description: 'Verdadeiro para ligar, falso para desligar.', required: true },
  },
  risk: 'write',
  examples: ['desliga o alarme das 7', 'liga o alarme do treino'],
  match: (text) => {
    const m = /^(liga|ligar|ativa|activa|desliga|desligar|desativa|desactiva) o alarme (?:das |da |de |do )?(.+)$/.exec(fold(text).replace(/[?!.]+$/, ''));
    if (!m) return null;
    const on = !/^des/.test(m[1]);
    return parseTime(m[2]) !== null ? { hora: m[2], ligado: on } : { nome: m[2], ligado: on };
  },
  run: async (a) => {
    const list = await alarmsOrNull();
    if (!list) return fail('O Relógio não respondeu. Tente de novo.');
    const al = findAlarm(list, a.id, a.hora, a.nome);
    if (!al) return fail('Não encontrei esse alarme. Diga a hora, por exemplo 07:30.');
    const on = a.ligado === true;
    if (al.enabled === on) return ok(`O alarme das ${hhmm(al.hour, al.minute)} já estava ${on ? 'ligado' : 'desligado'}.`, brief(al, Date.now()));
    const out = await setAlarmEnabled(al.id, on);
    const now = Date.now();
    const at = nextTrigger(out.find((x) => x.id === al.id) ?? al, now);
    return ok(`Alarme das ${hhmm(al.hour, al.minute)} ${on ? `ligado${at ? `, toca ${untilText(at, now)}` : ''}` : 'desligado'}.`, brief(al, now), async () => { await setAlarmEnabled(al.id, al.enabled); });
  },
});

registerTool({
  name: 'relogio.alarme.remover',
  app: APP,
  description: 'Apaga um alarme, pela hora ou pelo nome. Pode desfazer-se.',
  params: {
    hora: { type: 'string', description: 'Hora do alarme, por exemplo 07:30.' },
    nome: { type: 'string', description: 'Nome do alarme.' },
    id: { type: 'string', description: 'Identificador do alarme.' },
  },
  risk: 'write',
  examples: ['apaga o alarme das 6'],
  match: (text) => {
    const m = /^(?:apaga|apagar|remove|remover|elimina|eliminar) o alarme (?:das |da |de |do )?(.+)$/.exec(fold(text).replace(/[?!.]+$/, ''));
    if (!m) return null;
    return parseTime(m[1]) !== null ? { hora: m[1] } : { nome: m[1] };
  },
  run: async (a) => {
    const list = await alarmsOrNull();
    if (!list) return fail('O Relógio não respondeu. Tente de novo.');
    const al = findAlarm(list, a.id, a.hora, a.nome);
    if (!al) return fail('Não encontrei esse alarme. Diga a hora, por exemplo 07:30.');
    await removeAlarm(al.id);
    return ok(`Alarme das ${hhmm(al.hour, al.minute)} apagado.`, { id: al.id }, async () => { await saveAlarm(al); });
  },
});

registerTool({
  name: 'relogio.temporizador.iniciar',
  app: APP,
  description: 'Inicia o temporizador do Relógio do NOTHING, que toca no fim mesmo com a app fechada.',
  params: {
    duracao: { type: 'string', description: 'Quanto tempo, por exemplo 10 minutos, 1h30 ou 90 segundos.', required: true },
    nome: { type: 'string', description: 'Nome do temporizador (opcional).' },
  },
  risk: 'write',
  examples: ['temporizador de 10 minutos', 'conta 3 minutos para o chá'],
  match: (text) => {
    const m = /^(?:temporizador|timer|contagem|conta|cronometra)(?: de)? (.+?)(?: para (?:o |a )?(.+))?$/.exec(fold(text).replace(/[?!.]+$/, ''));
    if (!m || parseDuration(m[1]) === null) return null;
    return { duracao: m[1], ...(m[2] ? { nome: m[2] } : {}) };
  },
  run: async (a) => {
    const s = parseDuration(String(a.duracao ?? ''));
    if (s === null) return fail('Não percebi quanto tempo. Diga, por exemplo, 10 minutos.');
    const r = await startTimerWithText(s, typeof a.nome === 'string' ? a.nome.slice(0, 60) : '');
    return r.ok ? ok(r.text, { segundos: s }, r.undo) : fail(r.text);
  },
});

registerTool({
  name: 'relogio.temporizador.ver',
  app: APP,
  description: 'Quanto falta no temporizador, ou se está parado.',
  params: {},
  risk: 'read',
  examples: ['quanto falta no temporizador'],
  match: (text) => (/^(?:quanto (?:tempo )?falta(?: no temporizador)?|como esta o temporizador|ver o temporizador)$/.test(fold(text).replace(/[?!.]+$/, '')) ? {} : null),
  run: async () => {
    try {
      const t = await getTimer();
      const now = Date.now();
      if (timerRunning(t)) return ok(`Faltam ${fmtLeft(timerLeft(t, now))}${t.label ? ` (${t.label})` : ''}, termina às ${timeOf(t.endAt)}.`, { faltaMs: timerLeft(t, now) });
      if (timerPaused(t)) return ok(`O temporizador está em pausa, faltam ${fmtLeft(t.pausedLeft)}.`, { faltaMs: t.pausedLeft });
      return ok('Não há nenhum temporizador a contar.');
    } catch { return fail('O Relógio não respondeu. Tente de novo.'); }
  },
});

registerTool({
  name: 'relogio.temporizador.cancelar',
  app: APP,
  description: 'Cancela o temporizador que está a contar. Pode desfazer-se.',
  params: {},
  risk: 'write',
  examples: ['cancela o temporizador'],
  match: (text) => (/^(?:cancela|cancelar|para|parar|desliga|desligar) o temporizador$/.test(fold(text).replace(/[?!.]+$/, '')) ? {} : null),
  run: async () => {
    try {
      const before = await getTimer();
      const now = Date.now();
      if (!timerRunning(before) && !timerPaused(before)) return ok('Não havia nenhum temporizador a contar.');
      const left = Math.max(1, Math.round(timerLeft(before, now) / 1000));
      await cancelTimer();
      return ok('Temporizador cancelado.', undefined, async () => { await startTimer(left, before.label); });
    } catch { return fail('O Relógio não respondeu. Tente de novo.'); }
  },
});

registerTool({
  name: 'relogio.sesta.criar',
  app: APP,
  description: 'Cria um alarme só para hoje daqui a alguns minutos (sesta ou pausa), com o nome Sesta.',
  params: {
    minutos: { type: 'number', description: 'Daqui a quantos minutos tocar (5 a 240, por omissão 20).' },
  },
  risk: 'write',
  examples: ['acorda-me daqui a 20 minutos', 'sesta de meia hora'],
  run: async (a) => {
    const min = Math.round(Number(a.minutos) || 20);
    if (min < 5 || min > 240) return fail('Escolha entre 5 e 240 minutos.');
    const { hour, minute } = napAt(Date.now(), min);
    const r = await createAlarm({ hour, minute, days: 0, label: 'Sesta' });
    if (!r.ok) return fail(r.text);
    return ok(`Alarme às ${hhmm(hour, minute)}, daqui a ${shortDuration(min * 60)}.`, r.alarm ? brief(r.alarm, Date.now()) : undefined, r.undo);
  },
});
