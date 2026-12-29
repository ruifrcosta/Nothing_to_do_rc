/** Launcher: painel do telefone, tema aplicado ao sistema, pedidos com novas tentativas, diagnóstico e modo seguro. */
import { backoffMs, getJson, hostCoolingDown, hostFromUrl, parseRetryAfter, MAX_WAIT_MS } from '@nothing/core/http';
import { addApiFailure, crashesWithin, dueApi, pushCrash, topStatus, type ApiAgg, API_WINDOW_MS } from '@nothing/core/telemetry';
import { startupFrom } from '@nothing/core/perf';
import { colorDistance, isMuted, nearestAccent, phoneSeed, saturation } from '../launcher/systemColors';
import { openNotificationShade, openQuickSettings, shadeFor, systemShadeSupported } from '../launcher/shade';
import { shouldEnterSafeMode } from '../launcher/safeMode';
import { installerPollMs } from '../launcher/system';

type FakeRes = { status: number; ok: boolean; headers: { get: (k: string) => string | null }; json: () => Promise<unknown>; text: () => Promise<string> };
const res = (status: number, body: unknown = {}, headers: Record<string, string> = {}): FakeRes => ({
  status, ok: status >= 200 && status < 300,
  headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
  json: async () => body, text: async () => JSON.stringify(body),
});

describe('pedidos: Retry-After e espera entre tentativas', () => {
  test('lê segundos e datas HTTP', () => {
    expect(parseRetryAfter('120')).toBe(120000);
    expect(parseRetryAfter('1.5')).toBe(1500);
    const now = Date.parse('2026-12-29T10:00:00Z');
    expect(parseRetryAfter('Tue, 29 Dec 2026 10:00:30 GMT', now)).toBe(30000);
    expect(parseRetryAfter('')).toBeNull();
    expect(parseRetryAfter('amanhã')).toBeNull();
  });
  test('a espera dobra, tem tecto e respeita o servidor', () => {
    expect(backoffMs(0, null, () => 0)).toBe(600);
    expect(backoffMs(1, null, () => 0)).toBe(1200);
    expect(backoffMs(10, null, () => 0)).toBe(MAX_WAIT_MS);
    expect(backoffMs(0, 2000)).toBe(2000);
    expect(backoffMs(0, 60000)).toBe(MAX_WAIT_MS);
  });
  test('servidor de um endereço', () => {
    expect(hostFromUrl('https://api.openalex.org/works?x=1')).toBe('api.openalex.org');
    expect(hostFromUrl('sem esquema')).toBeNull();
  });
});

describe('pedidos: novas tentativas reais', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  test('um 502 seguido de 200 devolve os dados', async () => {
    const calls: string[] = [];
    global.fetch = jest.fn(async (u: string) => { calls.push(u); return calls.length === 1 ? res(502, {}, { 'retry-after': '0' }) : res(200, { ok: 1 }); }) as any;
    await expect(getJson('https://fonte-a.test/x', { ttlMs: 0 })).resolves.toEqual({ ok: 1 });
    expect(calls).toHaveLength(2);
  });

  test('um 429 com espera longa põe o servidor em pausa e não insiste', async () => {
    const fetchMock = jest.fn(async () => res(429, {}, { 'retry-after': '3600' }));
    global.fetch = fetchMock as any;
    await expect(getJson('https://fonte-b.test/x', { ttlMs: 0 })).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(hostCoolingDown('fonte-b.test')).toBe(true);
    await expect(getJson('https://fonte-b.test/y', { ttlMs: 0 })).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('pedidos iguais em curso partilham a resposta', async () => {
    const fetchMock = jest.fn(async () => res(200, { n: 1 }));
    global.fetch = fetchMock as any;
    const [a, b] = await Promise.all([getJson('https://fonte-c.test/x', { ttlMs: 0 }), getJson('https://fonte-c.test/x', { ttlMs: 0 })]);
    expect(a).toEqual({ n: 1 });
    expect(b).toEqual({ n: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('um 404 não é repetido', async () => {
    const fetchMock = jest.fn(async () => res(404));
    global.fetch = fetchMock as any;
    await expect(getJson('https://fonte-d.test/x', { ttlMs: 0 })).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('diagnóstico: erros de rede por servidor e por hora', () => {
  test('conta por servidor e só sai com a hora completa', () => {
    const agg = new Map<string, ApiAgg>();
    const t0 = 1_000_000;
    addApiFailure(agg, 'ccmixter.org', 502, 'http', t0);
    addApiFailure(agg, 'ccmixter.org', 502, 'http', t0 + 1000);
    addApiFailure(agg, 'ccmixter.org', null, 'network', t0 + 2000);
    addApiFailure(agg, 'gutendex.com', null, 'network', t0 + 3000);
    expect(agg.size).toBe(2);
    expect(agg.get('ccmixter.org')!.count).toBe(3);
    expect(topStatus(agg.get('ccmixter.org')!)).toBe('502');
    expect(dueApi(agg, t0 + 30 * 60_000)).toHaveLength(0);
    expect(dueApi(agg, t0 + API_WINDOW_MS).map((a) => a.host)).toEqual(['ccmixter.org']);
  });
});

describe('diagnóstico: arranque e fechos', () => {
  test('um processo antigo não conta como arranque lento', () => {
    expect(startupFrom(900, 700)).toEqual({ ms: 900, source: 'processo' });
    // O processo existia há 7 minutos (serviço), o JavaScript carregou há 1,2 s.
    expect(startupFrom(424_000, 1200)).toEqual({ ms: 1200, source: 'javascript' });
    expect(startupFrom(null, 800)).toEqual({ ms: 800, source: 'javascript' });
  });
  test('lista de fechos sem repetidos e janela de 24 horas', () => {
    let list = pushCrash([], { at: 10, screen: 'inicio:settings/inicio', source: 'nativo' });
    list = pushCrash(list, { at: 10, screen: 'inicio:settings/inicio', source: 'nativo' });
    list = pushCrash(list, { at: 20, screen: null, source: 'java' });
    expect(list).toHaveLength(2);
    const now = 90_000_000;
    expect(crashesWithin([{ at: now - 1000, screen: null, source: 'nativo' }, { at: now - 90_000_000, screen: null, source: 'nativo' }], now)).toHaveLength(1);
  });
  test('modo seguro só com dois fechos novos nas últimas 24 horas', () => {
    const now = 100_000_000;
    const two = [{ at: now - 5000, screen: null, source: 'nativo' as const }, { at: now - 1000, screen: null, source: 'nativo' as const }];
    expect(shouldEnterSafeMode(two, now, 0)).toBe(true);
    expect(shouldEnterSafeMode(two, now, now - 2000)).toBe(false);
    expect(shouldEnterSafeMode(two.slice(0, 1), now, 0)).toBe(false);
  });
});

describe('painel do telefone', () => {
  test('dois dedos abrem as definições rápidas', () => {
    expect(shadeFor(1)).toBe('notificacoes');
    expect(shadeFor(2)).toBe('definicoes');
    expect(shadeFor(3)).toBe('definicoes');
  });
  test('fora do Android não abre nada e não rebenta', () => {
    expect(systemShadeSupported()).toBe(false);
    expect(openNotificationShade()).toBe(false);
    expect(openQuickSettings()).toBe(false);
  });
});

describe('cores do telefone e do NOTHING', () => {
  test('cor de destaque mais próxima', () => {
    expect(nearestAccent('#2F6BEA')).toBe('azul');
    expect(nearestAccent('#3572F0')).toBe('azul');
    expect(nearestAccent('#E0342E')).toBe('vermelho');
    expect(nearestAccent('#1FA05C')).toBe('verde');
  });
  test('cores pouco vivas são assinaladas', () => {
    expect(isMuted('#9CA3AF')).toBe(true);
    expect(isMuted('#E5322D')).toBe(false);
    expect(saturation('#808080')).toBe(0);
    expect(colorDistance('#000000', '#000000')).toBe(0);
    expect(colorDistance('#zzz', '#000000')).toBe(Number.POSITIVE_INFINITY);
  });
  test('cor de partida: dinâmica primeiro, depois a do fundo', () => {
    expect(phoneSeed({ a1_500: '#123456' }, { vivid: '#FF0000' })).toBe('#123456');
    expect(phoneSeed(null, { vivid: '#FF0000' })).toBe('#FF0000');
    expect(phoneSeed(null, null)).toBeNull();
  });
});

describe('actualizações: leitura do estado', () => {
  test('rápida a descarregar, lenta em espera', () => {
    expect(installerPollMs('downloading')).toBe(700);
    expect(installerPollMs('idle')).toBe(5000);
    expect(installerPollMs('confirm')).toBe(5000);
  });
});
