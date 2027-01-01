/// <reference types="jest" />
/**
 * Relógio do NOTHING (apps/relogio): regras dos alarmes e do temporizador (@nothing/services/relogio/logic, as mesmas
 * de relogio/AlarmMath.kt), cronómetro, relógio mundial, a reserva sem módulo nativo e as ferramentas do FDAIE.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ALL_DAYS, WEEKDAYS, WEEKEND, addTimerState, alarmSubtitle, byTime, daysLabel, duplicateOf, durationText, fmtLeft, newAlarm, nextTrigger,
  parseDays, parseDuration, parseTime, pauseTimerState, resumeTimerState, sanitize, soonest, startTimerState, timerLeft, toggleDay, untilText,
} from '@nothing/services/relogio/logic';
import { clockNative, createAlarm, getTimer, listAlarms, nextAlarmText, removeAlarm, startTimerWithText, cancelTimer } from '@nothing/services/relogio/clock';
import {
  CITIES, cleanStopwatch, diffLabel, elapsed, findCities, fmtStopwatch, lapRows, lapSw, parseTimerInput, pauseSw, resetSw, startSw, zoneOffset,
} from '@nothing/app-relogio/logic';
import { getTool, runTool } from '@nothing/services/agente/tools';
import '@nothing/app-relogio/tools';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

beforeEach(async () => { await AsyncStorage.clear(); });

describe('relógio: próxima vez de cada alarme', () => {
  it('uma vez: hoje se ainda não passou, senão amanhã', () => {
    const a = newAlarm({ hour: 7, minute: 30 });
    expect(nextTrigger(a, at(2026, 12, 29, 6))).toBe(at(2026, 12, 29, 7, 30));
    expect(nextTrigger(a, at(2026, 12, 29, 8))).toBe(at(2026, 12, 30, 7, 30));
    expect(nextTrigger(a, at(2026, 12, 29, 7, 30))).toBe(at(2026, 12, 30, 7, 30));
    expect(nextTrigger({ ...a, enabled: false }, at(2026, 12, 29, 6))).toBeNull();
  });

  it('dias úteis saltam o fim de semana; domingo só ao domingo', () => {
    const w = newAlarm({ hour: 6, minute: 45, days: WEEKDAYS });
    expect(nextTrigger(w, at(2027, 1, 1, 7))).toBe(at(2027, 1, 4, 6, 45)); // sexta depois da hora: segunda
    const sun = newAlarm({ hour: 8, minute: 0, days: 1 << 6 });
    expect(nextTrigger(sun, at(2027, 1, 3, 8, 1))).toBe(at(2027, 1, 10, 8, 0));
  });

  it('adiado vem primeiro; saltar a próxima vez', () => {
    const w = newAlarm({ hour: 6, minute: 45, days: WEEKDAYS });
    const now = at(2026, 12, 29, 0);
    expect(nextTrigger({ ...w, snoozedUntil: now + 600000 }, now)).toBe(now + 600000);
    const first = nextTrigger(w, now)!;
    expect(nextTrigger({ ...w, skipAt: first }, now)).toBe(at(2026, 12, 30, 6, 45));
  });

  it('o primeiro a tocar, a lista por hora e os repetidos', () => {
    const a = newAlarm({ hour: 9, minute: 0 });
    const b = newAlarm({ hour: 6, minute: 0, days: ALL_DAYS });
    expect(soonest([a, b], at(2026, 12, 29, 5))?.alarm.id).toBe(b.id);
    expect(byTime([a, b]).map((x) => x.hour)).toEqual([6, 9]);
    expect(duplicateOf([a, b], { hour: 9, minute: 0, days: 0 })?.id).toBe(a.id);
    expect(duplicateOf([a, b], { hour: 9, minute: 0, days: WEEKEND })).toBeNull();
  });

  it('dados estragados ficam dentro dos limites', () => {
    const s = sanitize({ id: 'x', hour: 30, minute: -5, days: 0xff, label: ' a\nb ', snoozeMin: 99 } as never);
    expect(s).toMatchObject({ hour: 23, minute: 0, days: ALL_DAYS, label: 'a b', snoozeMin: 30, enabled: true, vibrate: true, gradual: true });
  });
});

describe('relógio: textos', () => {
  it('dias de repetição', () => {
    expect(daysLabel(0)).toBe('Uma vez');
    expect(daysLabel(ALL_DAYS)).toBe('Todos os dias');
    expect(daysLabel(WEEKDAYS)).toBe('Dias úteis');
    expect(daysLabel(WEEKEND)).toBe('Fim de semana');
    expect(daysLabel(0b0010101)).toBe('seg, qua, sex');
    expect(toggleDay(0, 6)).toBe(64);
    expect(toggleDay(64, 6)).toBe(0);
  });

  it('quanto falta', () => {
    const now = at(2026, 12, 29, 22);
    expect(untilText(now + 30000, now)).toBe('daqui a menos de um minuto');
    expect(untilText(now + 3 * 60000, now)).toBe('daqui a 3 min');
    expect(untilText(now + (7 * 60 + 5) * 60000, now)).toBe('daqui a 7 h e 5 min');
    expect(untilText(now + 2 * 86400000 + 3600000, now)).toBe('daqui a 2 dias e 1 h');
  });

  it('linha de cada alarme', () => {
    const now = at(2026, 12, 29, 6);
    expect(alarmSubtitle(newAlarm({ hour: 7, minute: 0, label: 'Treino' }), now)).toBe('Treino, uma vez. Toca daqui a 1 h');
    expect(alarmSubtitle({ ...newAlarm({ hour: 7, minute: 0 }), enabled: false }, now)).toBe('Uma vez');
  });

  it('horas escritas de várias formas', () => {
    expect(parseTime('7')).toBe(420);
    expect(parseTime('07:30')).toBe(450);
    expect(parseTime('7h30')).toBe(450);
    expect(parseTime('19.05')).toBe(19 * 60 + 5);
    expect(parseTime('7 e meia')).toBe(450);
    expect(parseTime('7 e um quarto')).toBe(435);
    expect(parseTime('7 da tarde')).toBe(19 * 60);
    expect(parseTime('12 da manhã')).toBe(0);
    expect(parseTime('meio-dia')).toBe(720);
    expect(parseTime('meia-noite')).toBe(0);
    expect(parseTime('25:00')).toBeNull();
    expect(parseTime('amanhã')).toBeNull();
  });

  it('dias escritos', () => {
    expect(parseDays('todos os dias')).toBe(ALL_DAYS);
    expect(parseDays('nos dias úteis')).toBe(WEEKDAYS);
    expect(parseDays('ao fim de semana')).toBe(WEEKEND);
    expect(parseDays('segunda e quarta')).toBe(0b101);
    expect(parseDays('sábado')).toBe(1 << 5);
    expect(parseDays('amanhã')).toBe(0);
  });

  it('durações escritas', () => {
    expect(parseDuration('10 minutos')).toBe(600);
    expect(parseDuration('10 min')).toBe(600);
    expect(parseDuration('1h30')).toBe(5400);
    expect(parseDuration('90 segundos')).toBe(90);
    expect(parseDuration('1 hora e meia')).toBe(5400);
    expect(parseDuration('2 horas e 15 minutos')).toBe(8100);
    expect(parseDuration('30 horas')).toBeNull();
    expect(parseDuration('muito')).toBeNull();
    expect(durationText(600)).toBe('10 minutos');
    expect(durationText(5400)).toBe('1 hora e 30 minutos');
    expect(durationText(3661)).toBe('1 hora, 1 minuto e 1 segundo');
  });
});

describe('relógio: temporizador', () => {
  it('contar, pausa, retomar e mais um minuto', () => {
    const t0 = 1_000_000;
    const t = startTimerState(90, ' Massa ', t0);
    expect(t).toMatchObject({ totalMs: 90000, endAt: t0 + 90000, label: 'Massa' });
    expect(timerLeft(t, t0 + 30000)).toBe(60000);
    const p = pauseTimerState(t, t0 + 30000);
    expect(timerLeft(p, t0 + 99999)).toBe(60000);
    const r = resumeTimerState(p, t0 + 100000);
    expect(r.endAt).toBe(t0 + 160000);
    expect(timerLeft(addTimerState(r, 60000, t0 + 100000), t0 + 100000)).toBe(120000);
    expect(startTimerState(0, '', t0).totalMs).toBe(1000);
  });

  it('formato do tempo que falta, sem mostrar 0:00 antes do fim', () => {
    expect(fmtLeft(0)).toBe('0:00');
    expect(fmtLeft(1)).toBe('0:01');
    expect(fmtLeft(247000)).toBe('4:07');
    expect(fmtLeft(3909000)).toBe('1:05:09');
  });
});

describe('relógio: cronómetro', () => {
  it('começar, pausa, continuar e voltas', () => {
    let s = startSw(resetSw(), 1000);
    expect(elapsed(s, 4000)).toBe(3000);
    s = lapSw(s, 4000);
    s = lapSw(s, 9000);
    s = lapSw(s, 11000);
    s = pauseSw(s, 12000);
    expect(elapsed(s, 99999)).toBe(11000);
    expect(lapSw(s, 13000).laps.length).toBe(3); // em pausa não marca volta
    const rows = lapRows(s.laps);
    expect(rows.map((r) => r.n)).toEqual([3, 2, 1]);
    expect(rows.find((r) => r.best)?.n).toBe(3);
    expect(rows.find((r) => r.worst)?.n).toBe(2);
    expect(startSw(s, 20000).accumulated).toBe(11000);
  });

  it('formato e dados estragados', () => {
    expect(fmtStopwatch(4270)).toBe('0:04,27');
    expect(fmtStopwatch(724270)).toBe('12:04,27');
    expect(fmtStopwatch(3724270)).toBe('1:02:04,2');
    expect(cleanStopwatch({ running: true, startedAt: -1, laps: [1, 'x', 3] })).toEqual({ running: false, startedAt: 0, accumulated: 0, laps: [1, 3] });
  });

  it('tempo escrito no temporizador', () => {
    expect(parseTimerInput('10')).toBe(600);
    expect(parseTimerInput('4:30')).toBe(270);
    expect(parseTimerInput('1:15:00')).toBe(4500);
    expect(parseTimerInput('4:75')).toBeNull();
    expect(parseTimerInput('0')).toBeNull();
    expect(parseTimerInput('abc')).toBeNull();
  });
});

describe('relógio: relógio mundial', () => {
  it('fusos com e sem hora de Verão', () => {
    expect(zoneOffset(Date.UTC(2026, 6, 1, 12), 'Europe/Lisbon')).toBe(60);
    expect(zoneOffset(Date.UTC(2026, 0, 1, 12), 'Europe/Lisbon')).toBe(0);
    expect(zoneOffset(Date.UTC(2026, 0, 1, 12), 'Africa/Luanda')).toBe(60);
    expect(zoneOffset(Date.UTC(2026, 0, 1, 12), 'Asia/Kolkata')).toBe(330);
    expect(zoneOffset(Date.UTC(2026, 0, 1, 12), 'Fuso/Inexistente')).toBeNull();
  });

  it('diferença em relação à hora local e pesquisa de cidades', () => {
    expect(diffLabel(0)).toBe('Mesma hora');
    expect(diffLabel(60)).toBe('+1 h');
    expect(diffLabel(-180)).toBe('-3 h');
    expect(diffLabel(270)).toBe('+4 h 30 min');
    expect(findCities('sao').map((c) => c.id)).toEqual(expect.arrayContaining(['saopaulo', 'saotome']));
    expect(findCities('angola').map((c) => c.id)).toEqual(['luanda']);
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length);
    for (const c of CITIES) expect(zoneOffset(Date.now(), c.zone)).not.toBeNull();
  });
});

describe('relógio: sem o módulo nativo (pré-visualização e versões antigas)', () => {
  it('guarda no telefone, não repete alarmes iguais e desfaz', async () => {
    expect(clockNative()).toBe(false);
    const r = await createAlarm({ hour: 6, minute: 30 }, at(2026, 12, 29, 5));
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/Alarme marcado para as 06:30, toca daqui a 1 h e 30 min\./);
    expect(r.text).toMatch(/só tocam na app instalada/);
    expect((await listAlarms()).length).toBe(1);
    const again = await createAlarm({ hour: 6, minute: 30 }, at(2026, 12, 29, 5));
    expect(again.text).toBe('Já tem um alarme às 06:30.');
    expect((await listAlarms()).length).toBe(1);
    await r.undo!();
    expect(await listAlarms()).toEqual([]);
    expect(await nextAlarmText()).toBe('Não tem alarmes ligados.');
  });

  it('temporizador guardado e desfeito', async () => {
    const r = await startTimerWithText(600, 'Chá');
    expect(r.text).toMatch(/^Temporizador de 10 minutos iniciado \(Chá\)\./);
    expect((await getTimer()).totalMs).toBe(600000);
    await r.undo!();
    expect((await getTimer()).endAt).toBe(0);
    await cancelTimer();
  });

  it('remover um alarme que não existe não falha', async () => {
    expect(await removeAlarm('nada')).toEqual([]);
  });
});

describe('relógio: ferramentas do FDAIE', () => {
  const m = (name: string, text: string) => getTool(name)!.match!(text);

  it('lê as frases sem modelo', () => {
    expect(m('relogio.alarme.criar', 'acorda-me às 6:30')).toEqual({ hora: '6:30' });
    expect(m('relogio.alarme.criar', 'alarme para as 7 nos dias úteis')).toMatchObject({ hora: '7', dias: expect.stringContaining('dias uteis') });
    expect(m('relogio.alarme.criar', 'alarme às 7 da tarde')).toEqual({ hora: '7 da tarde' });
    expect(m('relogio.alarme.criar', 'alarme 25:00')).toBeNull();
    expect(m('relogio.temporizador.iniciar', 'temporizador de 10 minutos')).toEqual({ duracao: '10 minutos' });
    expect(m('relogio.temporizador.iniciar', 'conta 3 minutos para o chá')).toEqual({ duracao: '3 minutos', nome: 'cha' });
    expect(m('relogio.alarme.ligar', 'desliga o alarme das 7')).toEqual({ hora: '7', ligado: false });
    expect(m('relogio.alarme.listar', 'que alarmes tenho?')).toEqual({});
  });

  it('cria, lista, desliga e remove, com desfazer', async () => {
    const c = await runTool('relogio.alarme.criar', { hora: '6:15', dias: 'dias úteis', nome: 'Judo' });
    expect(c.ok).toBe(true);
    const list = await runTool('relogio.alarme.listar', {});
    expect(list.text).toMatch(/06:15 Judo \(dias úteis\)/);
    const off = await runTool('relogio.alarme.ligar', { nome: 'judo', ligado: false });
    expect(off.text).toBe('Alarme das 06:15 desligado.');
    await off.undo!();
    expect((await listAlarms())[0].enabled).toBe(true);
    const rm = await runTool('relogio.alarme.remover', { hora: '06:15' });
    expect(rm.ok).toBe(true);
    expect(await listAlarms()).toEqual([]);
    await rm.undo!();
    expect((await listAlarms()).length).toBe(1);
    await c.undo!();
    expect(await listAlarms()).toEqual([]);
  });

  it('respostas claras quando falta alguma coisa', async () => {
    expect((await runTool('relogio.alarme.criar', { hora: 'amanhã' })).text).toMatch(/Não percebi a hora/);
    expect((await runTool('relogio.alarme.ligar', { hora: '9:00', ligado: true })).text).toMatch(/Não encontrei esse alarme/);
    expect((await runTool('relogio.temporizador.ver', {})).text).toBe('Não há nenhum temporizador a contar.');
    expect((await runTool('relogio.temporizador.cancelar', {})).text).toBe('Não havia nenhum temporizador a contar.');
  });
});

describe('relógio: configuração inicial', () => {
  const { NO_FACTS, needsForApp, itemsFor, stateOf, EMPTY_MEMORY } = require('@nothing/services/setup/logic');
  const base = { ...NO_FACTS, android: true, sdk: 34, exactDeclared: true, soloApp: 'relogio' };
  it('a app autónoma pede notificações, alarmes exactos, ecrã completo e bateria', () => {
    expect(needsForApp('relogio', { ...base, providers: ['ecra_completo'] })).toEqual(['notificacoes', 'bateria', 'alarmes', 'ecra_completo']);
    // Antes do Android 14 não há autorização de ecrã completo; sem o relógio nativo o passo não aparece.
    expect(needsForApp('relogio', { ...base, sdk: 33, providers: ['ecra_completo'] })).not.toContain('ecra_completo');
    expect(needsForApp('relogio', { ...base, providers: [] })).not.toContain('ecra_completo');
  });
  it('o launcher só mostra o passo quando o Relógio o traz', () => {
    expect(itemsFor('launcher', { ...base, soloApp: null, providers: [] })).not.toContain('ecra_completo');
    expect(itemsFor('launcher', { ...base, soloApp: null, providers: ['ecra_completo'] })).toContain('ecra_completo');
    expect(stateOf('ecra_completo', { fullScreen: true } as never, base, EMPTY_MEMORY)).toBe('ok');
    expect(stateOf('ecra_completo', {} as never, base, EMPTY_MEMORY)).toBe('falta');
  });
});

describe('apps autónomas: componentes nativos só onde são precisos (plugins/withSolo.js)', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { soloManifest } = require('../plugins/withSolo');
  const mk = () => ({
    manifest: {
      $: {},
      'uses-permission': ['CAMERA', 'READ_MEDIA_IMAGES', 'USE_FULL_SCREEN_INTENT', 'SCHEDULE_EXACT_ALARM'].map((p) => ({ $: { 'android:name': `android.permission.${p}` } })),
      application: [{
        activity: [{ $: { 'android:name': 'expo.modules.ponto.relogio.AlarmActivity' } }, { $: { 'android:name': 'expo.modules.ponto.camara.CamaraActivity' } }],
        service: [{ $: { 'android:name': 'expo.modules.ponto.relogio.AlarmService' } }], receiver: [{ $: { 'android:name': 'expo.modules.ponto.relogio.ClockBootReceiver' } }],
      }],
    },
  });
  const kept = (m: any) => m.manifest['uses-permission'].filter((p: any) => !p.$['tools:node']).map((p: any) => p.$['android:name'].replace('android.permission.', '')).sort();
  const removed = (m: any, tag: string, name: string) => m.manifest.application[0][tag].some((x: any) => x.$['android:name'] === `expo.modules.ponto.${name}` && x.$['tools:node'] === 'remove');

  it('Relógio mantém o ecrã do alarme, o serviço e o arranque; as outras apps retiram-nos', () => {
    const r = soloManifest(mk(), { usesHealth: false, app: 'relogio' });
    expect(kept(r)).toEqual(['SCHEDULE_EXACT_ALARM', 'USE_FULL_SCREEN_INTENT']);
    expect(removed(r, 'activity', 'relogio.AlarmActivity')).toBe(false);
    expect(removed(r, 'activity', 'camara.CamaraActivity')).toBe(true);
    const b = soloManifest(mk(), { usesHealth: false, app: 'biblia' });
    expect(kept(b)).toEqual([]);
    expect(removed(b, 'service', 'relogio.AlarmService')).toBe(true);
    expect(removed(b, 'receiver', 'relogio.ClockBootReceiver')).toBe(true);
  });

  it('câmara nas Notas, na Saúde, nas Conversas e nos Mapas; fotografias e vídeos só nos Ficheiros', () => {
    for (const app of ['notas', 'saude', 'chat', 'mapas']) {
      const m = soloManifest(mk(), { app });
      expect(kept(m)).toContain('CAMERA');
      expect(removed(m, 'activity', 'camara.CamaraActivity')).toBe(false);
    }
    expect(kept(soloManifest(mk(), { usesHealth: false, app: 'ficheiros' }))).toEqual(['READ_MEDIA_IMAGES']);
  });
});
