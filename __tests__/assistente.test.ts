/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';

// O agente lê tempo, agenda e localização; nos testes essas fontes não existem.
jest.mock('expo-calendar/legacy', () => ({ getCalendarPermissionsAsync: jest.fn(async () => ({ status: 'denied' })) }));
jest.mock('@nothing/services/geo/location', () => ({ getPlace: jest.fn(async () => { throw new Error('sem localização'); }) }));
jest.mock('@nothing/services/geo/weather', () => ({ describe: jest.fn(() => ''), getWeather: jest.fn() }));
jest.mock('@nothing/app-agenda', () => ({ readEvents: jest.fn(async () => ({ events: [] })) }));

import { contextAnswer, memory, memoryCommand, routineCommand, routines, splitCommands, suggestions } from '../launcher/apps/assistant/agent';
import { isStopPhrase, parseYesNo, shortForSpeech, speechText, voiceErrorText, wakeMatch } from '../launcher/apps/assistant/voice';
import { isRisky, resultText, screenSummary } from '../launcher/apps/assistant/control';
import { contextLine, LOOKS_LIKE_ACTION } from '../launcher/apps/assistant/prompt';
import { fold } from '@nothing/core/launcher';

beforeEach(async () => { await AsyncStorage.clear(); });

describe('splitCommands', () => {
  test('divide por "e depois", "depois disso", "e a seguir" e ponto e vírgula', () => {
    expect(splitCommands('volume 30 e depois tocar rádio nacional')).toEqual(['volume 30', 'tocar rádio nacional']);
    expect(splitCommands('lanterna; bateria;  tempo')).toEqual(['lanterna', 'bateria', 'tempo']);
    expect(splitCommands('abrir notas depois disso tema oceano e a seguir bateria')).toEqual(['abrir notas', 'tema oceano', 'bateria']);
    expect(splitCommands('E DEPOIS volume 10')).toEqual(['volume 10']);
  });
  test('uma frase simples fica inteira e vazios saem', () => {
    expect(splitCommands('ligar a lanterna')).toEqual(['ligar a lanterna']);
    expect(splitCommands(' ; ')).toEqual([]);
  });
  test('não corta palavras que contêm "depois"', () => {
    expect(splitCommands('lembra-me depoisdeamanhã')).toEqual(['lembra-me depoisdeamanhã']);
  });
});

describe('memória do FDAIE', () => {
  test('guarda, lista e esquece por número', async () => {
    expect(await memoryCommand('lembra-te que gosto de judo')).toContain('Fica guardado: gosto de judo');
    expect(await memoryCommand('chamo-me Rui')).toContain('chama-se Rui');
    expect((await memory()).map((f) => f.text)).toEqual(['gosto de judo', 'O nome da pessoa é Rui']);
    expect(await memoryCommand('o que sabes de mim?')).toBe('Sei isto: 1. gosto de judo; 2. O nome da pessoa é Rui.');
    expect(await memoryCommand('esquece 1')).toBe('Esqueci: gosto de judo.');
    expect(await memoryCommand('esquece 9')).toBe('Não encontrei esse número na memória.');
    expect(await memoryCommand('esquece tudo')).toBe('Apaguei tudo o que tinha guardado.');
    expect(await memory()).toEqual([]);
  });
  test('o mesmo facto não se repete', async () => {
    await memoryCommand('vivo em Luanda');
    await memoryCommand('vivo em Luanda');
    expect(await memory()).toHaveLength(1);
  });
  test('frases que não são sobre memória devolvem null', async () => {
    expect(await memoryCommand('volume 40')).toBeNull();
  });
});

describe('rotinas', () => {
  test('incluídas não se alteram, criadas pela pessoa sim', async () => {
    expect((await routineCommand('rotina bom dia: bateria'))?.reply).toContain('não pode ser alterada');
    expect((await routineCommand('criar rotina treino: volume 80, tocar rádio nacional; lanterna'))?.reply).toBe('Rotina treino criada com 3 passos. Diga "treino" para a correr.');
    expect((await routines()).find((r) => r.name === 'treino')?.steps).toEqual(['volume 80', 'tocar rádio nacional', 'lanterna']);
    expect((await routineCommand('treino'))?.run?.name).toBe('treino');
    expect((await routineCommand('correr bom dia'))?.run?.builtIn).toBe(true);
    expect((await routineCommand('apagar rotina bom dia'))?.reply).toBe('Não encontrei essa rotina criada por si.');
    expect((await routineCommand('apagar rotina treino'))?.reply).toBe('Apaguei a rotina treino.');
    expect(await routineCommand('treino')).toBeNull();
  });
  test('lista as rotinas', async () => {
    expect((await routineCommand('as minhas rotinas'))?.reply).toContain('bom dia: bateria, tempo, agenda, frase do dia');
  });
});

describe('respostas do telefone', () => {
  test('frase do dia vem dos dados offline', async () => {
    expect(typeof (await contextAnswer('frase do dia'))).toBe('string');
  });
  test('tempo sem localização dá mensagem clara', async () => {
    expect(await contextAnswer('que tempo faz?')).toBe('Não consegui ler o tempo agora.');
  });
  test('agenda sem autorização', async () => {
    expect(await contextAnswer('agenda')).toContain('Não encontrei eventos');
  });
  test('outras frases devolvem null', async () => {
    expect(await contextAnswer('abrir rádio')).toBeNull();
  });
  test('sugestões terminam sempre nas mesmas três', () => {
    expect(suggestions().slice(-3)).toEqual(['Volume 40', 'Adicionar widget tempo', 'O que sabes de mim']);
  });
});

describe('voz', () => {
  test('sim e não', () => {
    expect(parseYesNo('Sim, pode')).toBe(true);
    expect(parseYesNo('está bem')).toBe(true);
    expect(parseYesNo('Não!')).toBe(false);
    expect(parseYesNo('espera')).toBe(false);
    expect(parseYesNo('talvez amanhã')).toBeNull();
  });
  test('palavra de activação devolve o resto do pedido', () => {
    expect(wakeMatch('Olá Nothing, abre o rádio')).toEqual({ rest: 'abre o rádio' });
    expect(wakeMatch('ok no thing volume 20')).toEqual({ rest: 'volume 20' });
    expect(wakeMatch('olá Ana')).toBeNull();
  });
  test('frases de fim de conversa', () => {
    expect(isStopPhrase('Obrigado!')).toBe(true);
    expect(isStopPhrase('até logo')).toBe(true);
    expect(isStopPhrase('obrigado pela ajuda com o tempo')).toBe(false);
  });
  test('texto falado sem marcas nem ligações', () => {
    expect(speechText('**Olá** veja https://x.org/a [1] agora')).toBe('Olá veja agora');
    const longo = 'Primeira frase. Segunda frase. ' + 'palavra '.repeat(80);
    expect(shortForSpeech(longo)).toBe('Primeira frase. Segunda frase. O resto está no ecrã.');
    expect(shortForSpeech('Curto.')).toBe('Curto.');
  });
  test('cada erro de escuta tem texto próprio', () => {
    expect(voiceErrorText('empty')).toBe('Não ouvi nada.');
    expect(voiceErrorText('outro')).toBe('Não consegui ouvir agora. Tente de novo.');
  });
});

describe('controlo do telefone', () => {
  test('botões arriscados pedem confirmação', () => {
    for (const t of ['Enviar', 'Apagar conversa', 'Pagar agora', 'Aceitar', 'Transferência']) expect(isRisky(t)).toBe(true);
    for (const t of ['Conversas', 'Fotos', 'Definições', '']) expect(isRisky(t)).toBe(false);
  });
  test('resumo do ecrã tira repetidos e vazios', () => {
    const node = (text: string, p: Record<string, boolean> = {}) => ({ text, edit: false, click: false, scroll: false, focused: false, ...p });
    const read = { ok: true, nodes: [node('Pedro', { click: true }), node('pedro', { click: true }), node(''), node('', { edit: true, focused: true }), node('Lista', { scroll: true })] } as any;
    const s = screenSummary(read);
    expect(s.nodes).toHaveLength(3);
    expect(s.lines).toBe('[1] Pedro (botão)\n[2] (vazio) (campo com cursor)\n[3] Lista (lista)');
  });
  test('resultados do serviço têm texto', () => {
    expect(resultText('ok')).toBe('Feito.');
    expect(resultText('password')).toBe('Não escrevo em campos de palavra-passe.');
    expect(resultText('xyz')).toBe('O Android não aceitou a acção.');
  });
});

describe('prompt', () => {
  test('reconhece frases de acção', () => {
    expect(LOOKS_LIKE_ACTION.test(fold('Liga a lanterna'))).toBe(true);
    expect(LOOKS_LIKE_ACTION.test(fold('quem escreveu os lusíadas'))).toBe(false);
  });
  test('linha de contexto', () => {
    const l = contextLine({ facts: [], battery: 80, charging: true, nextEvent: null, tasks: [] });
    expect(l).toContain('Bateria: 80%, a carregar');
    expect(l).toContain('Tarefas: nenhuma');
    expect(l).toContain('Sobre a pessoa: nada guardado');
  });
});
