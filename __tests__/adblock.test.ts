/**
 * Bloqueio de anúncios: leitura das listas, procura com domínios pai, permitidos, actualização das listas
 * (com o módulo nativo simulado), bloqueio nas WebViews e regras do manifesto para a Play Store e apps autónomas.
 */
import {
  BUILTIN, DomainMatcher, LISTS, cleanDomain, compact, hostOfUrl, isStale, normaliseHost, parents, parseLine, parseList, parseListAsync,
  validateList, REFRESH_MS,
} from '../packages/services/adblock/lists';

const mockNative = {
  network: jest.fn(() => ({ connected: true, unmetered: true, wifi: true })),
  writeList: jest.fn(async (_id: string, text: string) => text.split('\n').filter(Boolean).length),
  setLists: jest.fn(async (ids: string[]) => ids.length * 100),
  setAllowlist: jest.fn(async (d: string[]) => d.length),
  setUpstream: jest.fn((k: string) => k),
  isBlocked: jest.fn((h: string) => h === 'lista-descarregada.com'),
  supported: jest.fn(() => true),
  status: jest.fn(() => ({ domains: 0 })),
};
jest.mock('@nothing/native/adblock', () => ({ PontoAdBlock: mockNative }));
const mockGetText = jest.fn();
jest.mock('@nothing/core/http', () => ({ getText: (...a: unknown[]) => mockGetText(...a) }));

const HOSTS = [
  '# Title: teste',
  '127.0.0.1 localhost',
  '255.255.255.255 broadcasthost',
  '::1 ip6-localhost',
  'fe80::1%lo0 localhost',
  '0.0.0.0 0.0.0.0',
  '0.0.0.0 ads.exemplo.com',
  '0.0.0.0 Tracker.Example.NET # rastreio',
  '127.0.0.1 x.ads.exemplo.com',
  '0.0.0.0 1.2.3.4',
  '',
  'doubleclick.net',
  '*.popups.io',
  '||adserver.org^',
  '||adserver.org/caminho^',
  '! comentário adblock',
  'linha com várias palavras',
].join('\n');

describe('listas: leitura', () => {
  it('lê hosts, domínios simples, *.domínio e ||domínio^, sem localhost nem IPs', () => {
    expect(parseList(HOSTS).sort()).toEqual(['adserver.org', 'ads.exemplo.com', 'doubleclick.net', 'popups.io', 'tracker.example.net', 'x.ads.exemplo.com'].sort());
  });

  it('versão assíncrona dá o mesmo resultado', async () => {
    expect((await parseListAsync(HOSTS, 3)).sort()).toEqual(parseList(HOSTS).sort());
  });

  it('cleanDomain normaliza e recusa nomes inválidos', () => {
    expect(cleanDomain('  Ads.Exemplo.COM. ')).toBe('ads.exemplo.com');
    expect(cleanDomain('*.x.com')).toBe('x.com');
    expect(cleanDomain('com')).toBeNull();
    expect(cleanDomain('a..b.com')).toBeNull();
    expect(cleanDomain('-a.com')).toBeNull();
    expect(cleanDomain('192.168.1.1')).toBeNull();
    expect(cleanDomain('sítio.ao')).toBeNull();
    expect(cleanDomain('a_b.example.com')).toBe('a_b.example.com');
  });

  it('parseLine ignora comentários e linhas de cabeçalho', () => {
    expect(parseLine('# 0.0.0.0 x.com')).toBeNull();
    expect(parseLine('[Adblock Plus 2.0]')).toBeNull();
    expect(parseLine('0.0.0.0\tx.com')).toBe('x.com');
  });

  it('validateList recusa ficheiros vazios, páginas HTML e listas curtas', () => {
    const big = 'x'.repeat(2000);
    expect(validateList('curto', [], 1)).toMatch(/vazio/);
    expect(validateList(`<!DOCTYPE html>${big}`, ['a.com'], 1)).toMatch(/página web/);
    expect(validateList(big, ['a.com'], 10)).toMatch(/só 1 domínios/);
    expect(validateList(big, Array.from({ length: 10 }, (_, i) => `d${i}.com`), 10)).toBeNull();
  });

  it('compact retira subdomínios já cobertos pelo pai', () => {
    expect(compact(['exemplo.com', 'ads.exemplo.com', 'a.b.exemplo.com', 'outro.com', 'ads.outro.net'])).toEqual(['exemplo.com', 'outro.com', 'ads.outro.net']);
    expect(parents('a.b.exemplo.com')).toEqual(['b.exemplo.com', 'exemplo.com']);
  });

  it('catálogo: URLs https, licenças e a StevenBlack ligada por defeito', () => {
    for (const l of LISTS) {
      expect(l.url).toMatch(/^https:\/\//);
      expect(l.licence).toBeTruthy();
    }
    expect(LISTS.filter((l) => l.defaultOn).map((l) => l.id)).toEqual(['stevenblack']);
  });

  it('lista mínima: só domínios válidos e sem repetidos', () => {
    expect(BUILTIN.every((d) => cleanDomain(d) === d)).toBe(true);
    expect(new Set(BUILTIN).size).toBe(BUILTIN.length);
    expect(BUILTIN.length).toBeGreaterThan(80);
  });
});

describe('procura', () => {
  const m = new DomainMatcher(['doubleclick.net', 'ads.exemplo.com', 'ao'], ['ok.doubleclick.net']);
  it('bloqueia o domínio e os subdomínios', () => {
    expect(m.blocks('doubleclick.net')).toBe(true);
    expect(m.blocks('stats.g.doubleclick.net')).toBe(true);
    expect(m.blocks('ADS.exemplo.com')).toBe(true);
  });
  it('não bloqueia o pai nem nomes parecidos', () => {
    expect(m.blocks('exemplo.com')).toBe(false);
    expect(m.blocks('notdoubleclick.net')).toBe(false);
  });
  it('permitidos ganham, com subdomínios', () => {
    expect(m.blocks('ok.doubleclick.net')).toBe(false);
    expect(m.blocks('a.ok.doubleclick.net')).toBe(false);
  });
  it('domínio de topo sozinho é ignorado', () => {
    expect(m.size).toBe(2);
    expect(m.blocks('governo.ao')).toBe(false);
  });
  it('normaliseHost aceita endereços completos', () => {
    expect(normaliseHost('https://User@WWW.Exemplo.com:8443/caminho?x=1')).toBe('www.exemplo.com');
    expect(normaliseHost('exemplo.com/abc')).toBe('exemplo.com');
    expect(normaliseHost('não é um domínio')).toBeNull();
    expect(hostOfUrl('https://ads.x.com/a')).toBe('ads.x.com');
    expect(hostOfUrl('about:blank')).toBeNull();
  });
  it('listas ficam velhas ao fim de uma semana', () => {
    const now = 1_800_000_000_000;
    expect(isStale(undefined, now)).toBe(true);
    expect(isStale(now - REFRESH_MS + 1000, now)).toBe(false);
    expect(isStale(now - REFRESH_MS - 1000, now)).toBe(true);
  });
});

/** Lista grande o bastante para passar na validação da StevenBlack (20 000 domínios). */
const bigHosts = () => ['# StevenBlack', ...Array.from({ length: 20050 }, (_, i) => `0.0.0.0 d${i}.anuncios.com`), '0.0.0.0 anuncios.com', '0.0.0.0 x.y.anuncios.com'].join('\n');

describe('actualização das listas', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const store = require('../packages/services/adblock/store') as typeof import('../packages/services/adblock/store');

  beforeEach(() => { mockGetText.mockReset(); });

  it('só em Wi-Fi por defeito: sem rede sem custo não descarrega', async () => {
    mockNative.network.mockReturnValueOnce({ connected: true, unmetered: false, wifi: false });
    const r = await store.refreshLists();
    expect(r.skipped).toBe('rede');
    expect(mockGetText).not.toHaveBeenCalled();
    // A lista mínima foi escrita na mesma.
    expect(mockNative.writeList).toHaveBeenCalledWith('base', expect.stringContaining('doubleclick.net'));
  });

  it('descarrega, valida, compacta e activa a lista', async () => {
    mockGetText.mockResolvedValueOnce(bigHosts());
    mockNative.writeList.mockClear(); mockNative.setLists.mockClear();
    const r = await store.refreshLists({ force: true });
    expect(r.ok).toEqual(['stevenblack']);
    const call = mockNative.writeList.mock.calls.find((c) => c[0] === 'stevenblack');
    // anuncios.com cobre todos os subdomínios: fica uma linha.
    expect(call?.[1]).toBe('anuncios.com');
    expect(mockNative.setLists).toHaveBeenLastCalledWith(['base', 'stevenblack']);
    expect(store.getMeta().stevenblack.domains).toBe(1);
    expect(store.getMeta().stevenblack.error).toBeNull();
  });

  it('lista inválida fica registada com o erro e não substitui a anterior', async () => {
    mockGetText.mockResolvedValueOnce('<!doctype html><html>' + 'x'.repeat(2000));
    mockNative.writeList.mockClear();
    const r = await store.refreshLists({ force: true });
    expect(r.failed[0].id).toBe('stevenblack');
    expect(mockNative.writeList.mock.calls.find((c) => c[0] === 'stevenblack')).toBeUndefined();
    expect(store.getMeta().stevenblack.error).toMatch(/página web/);
    expect(store.getMeta().stevenblack.domains).toBe(1);
  });

  it('permitidos: normaliza, junta e retira, e passa ao módulo nativo', async () => {
    expect(await store.addAllowed('https://Loja.Exemplo.ao/produto')).toBe('loja.exemplo.ao');
    expect(await store.addAllowed('inválido')).toBeNull();
    expect(store.getPrefs().allow).toEqual(['loja.exemplo.ao']);
    expect(mockNative.setAllowlist).toHaveBeenLastCalledWith(['loja.exemplo.ao']);
    await store.removeAllowed('loja.exemplo.ao');
    expect(store.getPrefs().allow).toEqual([]);
  });

  it('o bloqueio de todo o telefone existe fora da Play Store', () => {
    expect(store.systemWideAvailable()).toBe(true);
  });
});

describe('bloqueio nas WebViews', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const web = require('../packages/services/adblock/web') as typeof import('../packages/services/adblock/web');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const store = require('../packages/services/adblock/store') as typeof import('../packages/services/adblock/store');

  it('recusa domínios da lista mínima e das listas descarregadas', async () => {
    await store.ready;
    expect(web.webBlocked('https://securepubads.g.doubleclick.net/tag/js/gpt.js')).toBe(true);
    expect(web.webBlocked('https://lista-descarregada.com/')).toBe(true);
    expect(web.webBlocked('https://pt.wikipedia.org/wiki/Angola')).toBe(false);
    expect(web.webBlocked('about:blank')).toBe(false);
  });

  it('respeita os permitidos e o interruptor', async () => {
    await store.addAllowed('doubleclick.net');
    expect(web.webBlocked('https://ad.doubleclick.net/x')).toBe(false);
    await store.removeAllowed('doubleclick.net');
    await store.setPrefs({ inApp: false });
    expect(web.webBlocked('https://ad.doubleclick.net/x')).toBe(false);
    expect(web.adblockPageScript()).toBe('');
    await store.setPrefs({ inApp: true });
    expect(web.adblockPageScript()).toBe(web.ADBLOCK_PAGE);
  });

  it('o filtro visual é JavaScript válido e sem ligações externas', () => {
    // eslint-disable-next-line no-new-func
    expect(() => new Function(web.ADBLOCK_PAGE)).not.toThrow();
    expect(web.ADBLOCK_PAGE).not.toMatch(/https?:\/\//);
    expect(web.ADBLOCK_PAGE).toContain('ins.adsbygoogle');
  });
});

describe('manifesto: Play Store e apps autónomas', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { playManifest } = require('../plugins/withPlayPolicy');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { soloManifest } = require('../plugins/withSolo');
  const mk = () => ({
    manifest: {
      $: {},
      'uses-permission': [{ $: { 'android:name': 'android.permission.FOREGROUND_SERVICE' } }, { $: { 'android:name': 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE' } }],
      application: [{ receiver: [], activity: [], service: [{ $: { 'android:name': 'expo.modules.ponto.AdBlockVpnService' } }, { $: { 'android:name': 'expo.modules.ponto.AdBlockTile' } }] }],
    },
  });
  const removed = (m: any, name: string) => m.manifest.application[0].service.some((s: any) => s.$['android:name'] === name && s.$['tools:node'] === 'remove');
  const permRemoved = (m: any, name: string) => m.manifest['uses-permission'].some((p: any) => p.$['android:name'] === name && p.$['tools:node'] === 'remove');

  it('Play Store: sem serviço VPN, sem mosaico e sem a permissão specialUse', () => {
    const m = playManifest(mk());
    expect(removed(m, 'expo.modules.ponto.AdBlockVpnService')).toBe(true);
    expect(removed(m, 'expo.modules.ponto.AdBlockTile')).toBe(true);
    expect(permRemoved(m, 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE')).toBe(true);
    expect(permRemoved(m, 'android.permission.FOREGROUND_SERVICE')).toBe(false);
  });

  it('apps autónomas: retiram o bloqueio, excepto o Navegador', () => {
    const solo = soloManifest(mk(), { usesHealth: false });
    expect(removed(solo, 'expo.modules.ponto.AdBlockVpnService')).toBe(true);
    expect(permRemoved(solo, 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE')).toBe(true);
    const nav = soloManifest(mk(), { usesHealth: false, adBlock: true });
    expect(removed(nav, 'expo.modules.ponto.AdBlockVpnService')).toBe(false);
    expect(permRemoved(nav, 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE')).toBe(false);
  });
});
