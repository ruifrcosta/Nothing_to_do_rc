/// <reference types="jest" />
/** Agent fast path in English (packages/services/agente/ingles.ts): times, durations, core intents and phone actions. */
import { registerApiTools, okText } from '@nothing/services/agente/apiTools';
import { registerDataTools } from '@nothing/services/agente/dadosTools';
import { encaminhar } from '@nothing/services/agente/intencao';
import { durationOf, englishText, timeOf } from '@nothing/services/agente/ingles';
import { agentSystem } from '@nothing/services/agente/prompt';
import { listTools } from '@nothing/services/agente/tools';
import { actionPrefix, systemPrompt, voiceSystemPrompt, LOOKS_LIKE_ACTION } from '../launcher/apps/assistant/prompt';
import { fold } from '@nothing/core/texto';
import { carregarApps } from './avaliacao/apps';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('@neon/realtime/client', () => ({ createRealtimeClient: jest.fn(() => ({ close: jest.fn() })) }));

carregarApps();
registerApiTools();
registerDataTools();

const rota = (q: string) => { const r = encaminhar(q, listTools()); return r ? { tool: r.tool.name, args: r.args, falta: r.falta ?? null } : null; };

describe('English slots', () => {
  test('times', () => {
    expect(['7', 'at 7:30', '7.30pm', '7 am', '19:15', 'half past seven', 'quarter to eight', 'noon', 'midnight', 'at 7 in the evening', 'half seven', '12 am', 'at 25'].map(timeOf))
      .toEqual(['07:00', '07:30', '19:30', '07:00', '19:15', '07:30', '07:45', '12:00', '00:00', '19:00', '07:30', '00:00', null]);
  });
  test('durations', () => {
    expect(['10 minutes', 'an hour', 'half an hour', '1 hour 30', '90 seconds', 'an hour and a half', '2 hours and 15 minutes', '5 mins', 'nothing'].map(durationOf))
      .toEqual([600, 3600, 1800, 5400, 90, 5400, 8100, 300, null]);
  });
  test('courtesy is taken off', () => {
    expect(englishText('hey fdaie, could you set an alarm for 7, please')).toBe('set an alarm for 7');
    expect(englishText('please add task buy bread thanks')).toBe('add task buy bread');
  });
});

describe('English core intents', () => {
  test('clock', () => {
    expect(rota('Set an alarm for 7:30')).toMatchObject({ tool: 'relogio.alarme.criar', args: { hora: '07:30' } });
    expect(rota('wake me up at half past six')).toMatchObject({ tool: 'relogio.alarme.criar', args: { hora: '06:30' } });
    expect(rota('set an alarm for 7 every weekday')).toMatchObject({ args: { hora: '07:00', dias: 'dias úteis' } });
    expect(rota('show my alarms')?.tool).toBe('relogio.alarme.listar');
    expect(rota('set a timer for 10 minutes')).toMatchObject({ tool: 'relogio.temporizador.iniciar', args: { duracao: '10 minutos' } });
    expect(rota('cancel the timer')?.tool).toBe('relogio.temporizador.cancelar');
  });
  test('messages, tasks, notes, reminders', () => {
    expect(rota('send a message to Ana saying I will be late')).toMatchObject({ tool: 'conversas.mensagem.enviar', args: { conversa: 'ana', texto: 'i will be late' } });
    expect(rota('text Pedro: see you at 8')).toMatchObject({ tool: 'conversas.mensagem.enviar', args: { conversa: 'pedro' } });
    expect(rota('send a message to Ana')).toMatchObject({ tool: 'conversas.mensagem.enviar', falta: ['texto'] });
    expect(rota('add task buy bread')).toMatchObject({ tool: 'tarefas.tarefa.criar', args: { titulo: 'buy bread' } });
    expect(rota('what are my tasks')?.tool).toBe('tarefas.tarefa.listar');
    expect(rota('take a note the wifi code is 1234')).toMatchObject({ tool: 'notas.nota.criar' });
    expect(rota('remind me to call mum tomorrow at 10')).toMatchObject({ tool: 'agenda.lembrete.criar', args: { titulo: 'Call mum', hora: '10:00' } });
    expect(rota("what's on my calendar today")?.tool).toMatch(/agenda\.eventos\.listar|fdaie\.agenda/);
  });
  test('health, wallet, maps, music, news', () => {
    expect(rota('I drank 2 glasses of water')).toMatchObject({ tool: 'saude.agua.adicionar', args: { ml: 500 } });
    expect(rota('start my fast')?.tool).toBe('saude.jejum.comecar');
    expect(rota('I spent 3000 kz on fuel')).toMatchObject({ tool: 'carteira.despesa.registar', args: { valor: 3000, nota: 'fuel' } });
    expect(rota('how do I get to the airport')).toMatchObject({ tool: 'mapas.rota.calcular', args: { destino: 'airport' } });
    expect(rota('pharmacy near me')).toMatchObject({ tool: 'mapas.local.procurar', args: { pesquisa: 'pharmacy' } });
    expect(rota('play the radio')?.tool).toBe('radio.estacao.tocar');
    expect(rota('news about Angola')).toMatchObject({ tool: 'noticias.noticia.procurar', args: { pesquisa: 'angola' } });
    expect(rota('latest news')?.tool).toBe('noticias.principais.listar');
  });
  test('phone actions in English', () => {
    expect(rota('set the volume to 30')).toMatchObject({ tool: 'telefone.volume', args: { value: 30 } });
    expect(rota('brightness to max')).toMatchObject({ tool: 'telefone.brightness', args: { value: 100 } });
    expect(rota('turn on the torch')).toMatchObject({ tool: 'telefone.torch', args: { on: true } });
    expect(rota('switch off do not disturb')).toMatchObject({ tool: 'telefone.dnd', args: { on: false } });
    expect(rota('how much battery do I have')?.tool).toBe('telefone.battery');
  });
  test('Portuguese keeps working and wins when both read', () => {
    expect(rota('acorda-me às 7 e meia')).toMatchObject({ tool: 'relogio.alarme.criar', args: { hora: '07:30' } });
    expect(rota('põe o volume a 30')).toMatchObject({ tool: 'telefone.volume', args: { value: 30 } });
    expect(rota('manda mensagem à Ana a dizer chego às 8')).toMatchObject({ tool: 'conversas.mensagem.enviar' });
  });
  test('English failures are failures', () => {
    expect(okText('I couldn’t open that panel.')).toBe(false);
    expect(okText('I didn’t find Spotify.')).toBe(false);
    expect(okText('Volume at 30%.')).toBe(true);
    expect(okText('Não consegui abrir o marcador.')).toBe(false);
  });
});

describe('prompts in the chosen language', () => {
  test('answers in British English with the same instructions', () => {
    expect(systemPrompt('pt')).toMatch(/português europeu ou de Angola/);
    expect(systemPrompt('en')).toMatch(/inglês britânico/);
    expect(systemPrompt('en')).not.toMatch(/Em português europeu/);
    expect(voiceSystemPrompt('en')).toMatch(/inglês britânico/);
    expect(actionPrefix('en')[1].content).toBe('set the volume to 30');
    expect(actionPrefix('pt')[1].content).toBe('põe o volume a 30');
    expect(agentSystem('en')).toMatch(/British English/);
    expect(agentSystem('pt')).not.toMatch(/British/);
    expect(agentSystem('en').length).toBeLessThan(1300);
  });
  test('English requests count as actions for the model route', () => {
    expect(LOOKS_LIKE_ACTION.test(fold('turn on bluetooth'))).toBe(true);
    expect(LOOKS_LIKE_ACTION.test(fold('abre o whatsapp'))).toBe(true);
    expect(LOOKS_LIKE_ACTION.test(fold('tell me a story about lions'))).toBe(false);
  });
});
