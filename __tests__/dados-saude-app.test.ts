/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CRASHES_FOR_SAFE_MODE, clearModuleCaches, errorSignature, eventFromError, eventFromTelemetry, getSafeMode, moduleCacheKey, moduleHealth,
  overallScore, planRemediation, registerCacheCleaner, screenStats, setSafeMode, stabilityScore, topErrors, versionStats, type AppEvent,
} from '@nothing/services/dados/saude-app';

const H = 3600000, DAY = 24 * H;
const NOW = new Date(2026, 11, 29, 12).getTime();
const ev = (o: Partial<AppEvent> & Pick<AppEvent, 'kind' | 'module'>, hoursAgo = 1): AppEvent => ({ at: NOW - hoursAgo * H, screen: null, version: '1.0.30', ms: null, sig: null, ...o });

describe('assinatura dos erros', () => {
  it('erros iguais com linhas, colunas e números diferentes ficam com a mesma assinatura', () => {
    const a = errorSignature('Cannot read property x of undefined (id 123)', 'at render (index.bundle:1234:56)\nat Player (app.js:10:2)\nat more');
    const b = errorSignature('Cannot read property x of undefined (id 987)', 'at render (index.bundle:99:1)\nat Player (app.js:77:3)\nat other');
    expect(a).toBe(b);
    expect(a).toBe('Cannot read property x of undefined (id #) | at render (index.bundle) | at Player (app.js)');
  });
  it('sem pilha usa só a mensagem; tira endereços', () => {
    expect(errorSignature('Falhou https://api.x.pt/a?b=1 com 0xdeadbeef', null)).toBe('Falhou com #');
    expect(errorSignature(null, null)).toBe('');
  });
});

describe('eventos', () => {
  it('erro da fronteira de uma app conta como falha dessa app', () => {
    const e = eventFromError({ message: 'x', module: 'musica', fatal: false, at: NOW }, '1.0.30', null);
    expect(e.kind).toBe('falha');
    expect(e.module).toBe('musica');
  });
  it('erro fatal global é atribuído ao ecrã aberto; não fatal fica no sistema', () => {
    expect(eventFromError({ message: 'x', module: 'global', fatal: true, at: NOW }, null, 'radio:index')).toMatchObject({ kind: 'fatal', module: 'radio', screen: 'radio:index' });
    expect(eventFromError({ message: 'x', module: 'global', fatal: true, at: NOW }, null, 'inicio:home')).toMatchObject({ kind: 'fatal', module: 'global' });
    expect(eventFromError({ message: 'x', module: 'promessa', fatal: false, at: NOW }, null, null)).toMatchObject({ kind: 'erro', module: 'promessa' });
  });
  it('eventos da telemetria: nativo, ANR, ecrã lento, memória e bloqueios', () => {
    expect(eventFromTelemetry({ kind: 'native_crash', module: 'pdf', message: 'SIGSEGV', at: NOW, data: { screen: 'pdf:ver' } }, 'v')).toMatchObject({ kind: 'nativo', module: 'pdf', screen: 'pdf:ver' });
    expect(eventFromTelemetry({ kind: 'anr', module: 'nativo', at: NOW }, 'v')).toMatchObject({ kind: 'anr' });
    expect(eventFromTelemetry({ kind: 'screen_slow', module: 'mapas', at: NOW, data: { screen: 'mapas:index', ms: 2400 } }, 'v')).toMatchObject({ kind: 'lento', ms: 2400 });
    expect(eventFromTelemetry({ kind: 'perf', module: 'nativo', at: NOW, data: { exit: 'low_memory' } }, 'v')).toMatchObject({ kind: 'memoria', sig: 'low_memory' });
    expect(eventFromTelemetry({ kind: 'perf', module: 'musica', at: NOW, data: { stalls: 3, worstMs: 900, worstScreen: 'musica:index' } }, 'v')).toMatchObject({ kind: 'bloqueio', ms: 900 });
    expect(eventFromTelemetry({ kind: 'js_error', at: NOW }, 'v')).toBeNull();
    expect(eventFromTelemetry({ kind: 'anr' } as any, 'v')).toBeNull();
  });
});

describe('estabilidade', () => {
  it('índice: 100 sem falhas, desce com a penalização, sobe com o uso', () => {
    expect(stabilityScore(0, 0)).toBe(100);
    expect(stabilityScore(20, 5)).toBe(50);
    expect(stabilityScore(20, 100)).toBe(83);
  });
  it('por app: falhas em 24 h e 7 dias, lentidão, aberturas', () => {
    const events = [
      ev({ kind: 'falha', module: 'musica' }, 2), ev({ kind: 'falha', module: 'musica' }, 30), ev({ kind: 'lento', module: 'mapas', ms: 2000 }, 5),
      ev({ kind: 'lento', module: 'mapas', ms: 3000 }, 6), ev({ kind: 'falha', module: 'velha' }, 24 * 9),
    ];
    const h = moduleHealth(events, NOW, { musica: 10, notas: 4 });
    expect(h[0].module).toBe('musica');
    expect(h[0]).toMatchObject({ crashes24h: 1, crashes7d: 2, label: 'instável' });
    const mapas = h.find((x) => x.module === 'mapas')!;
    expect(mapas).toMatchObject({ slow7d: 2, slowestMs: 3000, label: 'atenção' });
    expect(h.find((x) => x.module === 'notas')!.score).toBe(100);
    expect(h.find((x) => x.module === 'velha')).toBeUndefined();
  });
  it('ecrãs, versões e erros principais', () => {
    const events = [
      ev({ kind: 'lento', module: 'mapas', screen: 'mapas:index', ms: 1600 }), ev({ kind: 'lento', module: 'mapas', screen: 'mapas:index', ms: 3200 }),
      ev({ kind: 'falha', module: 'pdf', screen: 'pdf:ver', sig: 'A' }), ev({ kind: 'falha', module: 'pdf', screen: 'pdf:ver', sig: 'A', version: '1.0.29' }, 3),
      ev({ kind: 'arranque', module: 'inicio', ms: 900 }), ev({ kind: 'arranque', module: 'inicio', ms: 1100 }),
    ];
    const s = screenStats(events, NOW);
    expect(s[0]).toMatchObject({ screen: 'pdf:ver', crashes: 2 });
    expect(s[1]).toMatchObject({ screen: 'mapas:index', slow: 2, medianMs: 2400 });
    const v = versionStats(events);
    expect(v.map((x) => x.version)).toEqual(['1.0.30', '1.0.29']);
    expect(v[0]).toMatchObject({ crashes: 1, slow: 2, startupMs: 1000 });
    expect(topErrors(events, NOW)).toEqual([{ sig: 'A', module: 'pdf', count: 2, last: NOW - H }]);
  });
  it('estado geral desce com falhas do sistema', () => {
    const h = moduleHealth([], NOW, { a: 10 });
    expect(overallScore(h, [], NOW)).toBe(100);
    expect(overallScore(h, [ev({ kind: 'fatal', module: 'global' }), ev({ kind: 'fatal', module: 'global' }, 2)], NOW)).toBe(67);
  });
});

describe('correcção segura', () => {
  it(`liga o modo seguro com ${CRASHES_FOR_SAFE_MODE} falhas em 24 horas, nunca em módulos do sistema`, () => {
    const events = [ev({ kind: 'falha', module: 'radio' }, 1), ev({ kind: 'nativo', module: 'radio' }, 20), ev({ kind: 'fatal', module: 'global' }, 1), ev({ kind: 'fatal', module: 'global' }, 2)];
    expect(planRemediation(events, {}, {}, NOW)).toEqual([{ action: 'ligar_modo_seguro', module: 'radio', reason: '2 falhas nas últimas 24 horas' }]);
  });
  it('uma falha, ou falhas com mais de 24 horas, não chegam', () => {
    expect(planRemediation([ev({ kind: 'falha', module: 'radio' }, 1)], {}, {}, NOW)).toEqual([]);
    expect(planRemediation([ev({ kind: 'falha', module: 'radio' }, 1), ev({ kind: 'falha', module: 'radio' }, 30)], {}, {}, NOW)).toEqual([]);
  });
  it('ANR, erros e lentidão não ligam o modo seguro', () => {
    expect(planRemediation([ev({ kind: 'anr', module: 'radio' }), ev({ kind: 'anr', module: 'radio' }, 2), ev({ kind: 'lento', module: 'radio' })], {}, {}, NOW)).toEqual([]);
  });
  it('depois de a pessoa desfazer, só contam falhas novas', () => {
    const events = [ev({ kind: 'falha', module: 'radio' }, 5), ev({ kind: 'falha', module: 'radio' }, 4)];
    expect(planRemediation(events, {}, { radio: NOW - 3 * H }, NOW)).toEqual([]);
    expect(planRemediation([...events, ev({ kind: 'falha', module: 'radio' }, 2), ev({ kind: 'falha', module: 'radio' }, 1)], {}, { radio: NOW - 3 * H }, NOW)).toHaveLength(1);
  });
  it('não volta a ligar o que já está ligado; desliga o automático ao fim de 7 dias sem falhas; nunca o manual', () => {
    const events = [ev({ kind: 'falha', module: 'radio' }, 1), ev({ kind: 'falha', module: 'radio' }, 2)];
    expect(planRemediation(events, { radio: { on: true, at: NOW - H, auto: true, reason: '' } }, {}, NOW)).toEqual([]);
    const old = { on: true, at: NOW - 8 * DAY, auto: true, reason: '' };
    expect(planRemediation([], { radio: old }, {}, NOW)).toEqual([{ action: 'desligar_modo_seguro', module: 'radio', reason: '7 dias sem falhas' }]);
    expect(planRemediation([ev({ kind: 'falha', module: 'radio' }, 24 * 3)], { radio: old }, {}, NOW)).toEqual([]);
    expect(planRemediation([], { radio: { ...old, auto: false } }, {}, NOW)).toEqual([]);
  });
  it('modo seguro: ligar, ler e desligar', async () => {
    expect(getSafeMode('teste')).toBe(false);
    await setSafeMode('teste', true, { auto: true, reason: 'x' });
    expect(getSafeMode('teste')).toBe(true);
    await setSafeMode('teste', false);
    expect(getSafeMode('teste')).toBe(false);
  });
  it('limpar a cache de uma app apaga só as chaves de cache dela e guarda cópia para desfazer', async () => {
    await AsyncStorage.multiSet([[`nothing:${moduleCacheKey('radio', 'lista')}`, '"a"'], ['nothing:radio:favoritos', '"b"'], [`nothing:${moduleCacheKey('musica', 'x')}`, '"c"']]);
    const cleaner = jest.fn();
    registerCacheCleaner('radio', cleaner);
    const r = await clearModuleCaches('radio');
    expect(r.removed).toBe(1);
    expect(r.backup).toEqual([[`nothing:cache:radio:lista`, '"a"']]);
    expect(cleaner).toHaveBeenCalled();
    expect(await AsyncStorage.getItem('nothing:radio:favoritos')).toBe('"b"');
    expect(await AsyncStorage.getItem('nothing:cache:musica:x')).toBe('"c"');
    expect(await AsyncStorage.getItem('nothing:cache:radio:lista')).toBeNull();
  });
});
