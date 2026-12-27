import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  aliasLink, antiLabel, categoryCounts, categoryLabel, featured, fileUrl, formatSize, htmlToText, inCategory, installMessage, isStale,
  licenceLabel, mergeRepos, newest, parseDetails, parseList, recentlyUpdated, search, statusOf, updatesFor, visible, OTHER_CATEGORY,
  type StoreApp,
} from '@nothing/app-store/logic';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const plugin = require('../plugins/withModuleIcons.js');

const SHA = 'a'.repeat(64);
function app(p: Partial<StoreApp> & { p: string }): StoreApp {
  return {
    n: p.p, s: '', sl: 'en-US', i: '/x/icon.png', c: [], l: 'GPL-3.0-or-later', a: 0, u: 0, v: '1.0', vc: 1, z: 1000, h: SHA, f: `/${p.p}_1.apk`,
    g: 'abc', m: 21, x: [], ok: true, o: 0, ol: 10, repo: 'fdroid', ...p,
  };
}

describe('Store: lista e detalhes', () => {
  it('lê a lista leve e rejeita entradas inválidas', () => {
    const json = JSON.stringify({ apps: [
      { p: 'org.ok', n: 'Ok', h: SHA.toUpperCase(), f: '/org.ok.apk', vc: 3, x: ['Ads'], ok: true },
      { p: 'bad pkg', h: SHA, f: '/x.apk' },
      { p: 'org.nohash', h: 'abc', f: '/x.apk' },
    ], timestamp: 1 });
    const list = parseList(json, 'izzy');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ p: 'org.ok', h: SHA, repo: 'izzy', vc: 3, x: ['Ads'] });
    expect(parseList('não é json', 'fdroid')).toEqual([]);
  });

  it('lê os detalhes e tolera erros', () => {
    expect(parseDetails('{"d":"<p>Olá</p>","dl":"pt-PT","sh":["/a.png"]}')).toMatchObject({ d: '<p>Olá</p>', dl: 'pt-PT', sh: ['/a.png'] });
    expect(parseDetails(null)).toBeNull();
    expect(parseDetails('{')).toBeNull();
  });

  it('constrói endereços só dentro do repositório', () => {
    expect(fileUrl('fdroid', '/org.ok/en-US/icon.png')).toBe('https://f-droid.org/repo/org.ok/en-US/icon.png');
    expect(fileUrl('izzy', 'org.ok_2.apk')).toBe('https://apt.izzysoft.de/fdroid/repo/org.ok_2.apk');
    expect(fileUrl('fdroid', '/../segredo')).toBeNull();
    expect(fileUrl('fdroid', '')).toBeNull();
  });

  it('junta repositórios com o F-Droid primeiro', () => {
    const { apps, alternatives } = mergeRepos([[app({ p: 'a', repo: 'izzy', vc: 9 })], [app({ p: 'a', repo: 'fdroid', vc: 5 }), app({ p: 'b' })]]);
    expect(apps.map((a) => `${a.p}:${a.repo}`).sort()).toEqual(['a:fdroid', 'b:fdroid']);
    expect(alternatives.get('a')!.map((a) => a.repo)).toEqual(['fdroid', 'izzy']);
  });
});

describe('Store: texto', () => {
  it('converte a descrição em texto com parágrafos e sem travessões', () => {
    const t = htmlToText('<p>Uma app &amp; mais &#8212; livre.</p><ul><li>Rápida</li><li>Leve</li></ul>Fim<br/>linha');
    expect(t).toBe('Uma app & mais, livre.\n\nRápida\nLeve\n\nFim\nlinha');
    expect(t).not.toMatch(/[\u2014\u2013]/);
  });

  it('formata licença, tamanho e categorias em português', () => {
    expect(licenceLabel('GPL-3.0-or-later')).toBe('GPL-3.0 ou posterior');
    expect(licenceLabel('Apache-2.0 OR MIT')).toBe('Apache-2.0 ou MIT');
    expect(licenceLabel('')).toBe('Licença não indicada');
    expect(formatSize(2.5 * 1024 * 1024)).toBe('2,5 MB');
    expect(formatSize(300 * 1024)).toBe('300 KB');
    expect(categoryLabel('Navigation')).toBe('Navegação');
    expect(categoryLabel('Something New')).toBe(OTHER_CATEGORY);
    expect(antiLabel('Tracking')).toBe('Rastreio');
  });
});

describe('Store: listas e pesquisa', () => {
  const apps = [
    app({ p: 'app.organicmaps', n: 'Organic Maps', c: ['Navigation'], a: 10, u: 50 }),
    app({ p: 'org.notes', n: 'Notas Simples', c: ['Note'], a: 30, u: 20, s: 'Notas rápidas', sl: 'pt-PT' }),
    app({ p: 'org.old', n: 'Old', c: ['Weird'], a: 20, u: 40, ok: false }),
    app({ p: 'org.adult', n: 'Adult', x: ['NSFW'], a: 5, u: 5 }),
  ];

  it('filtra incompatíveis e conteúdo para adultos', () => {
    expect(visible(apps, { showIncompatible: false, hideAdult: true }).map((a) => a.p)).toEqual(['app.organicmaps', 'org.notes']);
    expect(visible(apps, { showIncompatible: true, hideAdult: false })).toHaveLength(4);
  });

  it('ordena destaque, novas e actualizadas', () => {
    expect(featured(apps).map((a) => a.p)).toEqual(['app.organicmaps']);
    expect(newest(apps, 2).map((a) => a.p)).toEqual(['org.notes', 'org.old']);
    expect(recentlyUpdated(apps, 2, new Set(['app.organicmaps'])).map((a) => a.p)).toEqual(['org.old', 'org.notes']);
  });

  it('conta categorias com Outras no fim', () => {
    const cats = categoryCounts(apps);
    expect(cats[cats.length - 1].label).toBe(OTHER_CATEGORY);
    expect(inCategory(apps[2], OTHER_CATEGORY)).toBe(true);
    expect(inCategory(apps[0], 'Navegação')).toBe(true);
  });

  it('pesquisa sem acentos e por categoria', () => {
    expect(search(apps, 'organic')[0].p).toBe('app.organicmaps');
    expect(search(apps, 'notas rapidas')[0].p).toBe('org.notes');
    expect(search(apps, 'navegação').map((a) => a.p)).toContain('app.organicmaps');
    expect(search(apps, '   ')).toEqual([]);
  });
});

describe('Store: instaladas e actualizações', () => {
  const a = app({ p: 'org.ok', vc: 10, v: '2.0', g: 'sig1' });
  it('detecta actualização só com a mesma assinatura', () => {
    expect(statusOf([a], undefined).kind).toBe('not-installed');
    expect(statusOf([a], { vc: 5, v: '1.0', signers: ['SIG1'], installer: null })).toMatchObject({ kind: 'update', from: '1.0', to: '2.0' });
    expect(statusOf([a], { vc: 5, v: '1.0', signers: ['outra'], installer: null }).kind).toBe('other-signer');
    expect(statusOf([a], { vc: 10, v: '2.0', signers: ['sig1'], installer: null }).kind).toBe('installed');
    expect(statusOf([a], { vc: 12, v: '2.1', signers: ['sig1'], installer: null }).kind).toBe('newer');
  });

  it('procura a assinatura em todos os repositórios', () => {
    const izzy = app({ p: 'org.ok', vc: 11, v: '2.1', g: 'dev', repo: 'izzy' });
    const alt = new Map([['org.ok', [a, izzy]]]);
    const ups = updatesFor([a], alt, { 'org.ok': { vc: 5, v: '1.0', signers: ['dev'], installer: null } });
    expect(ups).toHaveLength(1);
    expect(ups[0].status.entry.repo).toBe('izzy');
  });

  it('explica os estados da instalação', () => {
    expect(installMessage('error', 'verificacao')).toMatch(/não corresponde/);
    expect(installMessage('confirm', null)).toMatch(/Confirme/);
    expect(installMessage('idle', null)).toBe('');
  });

  it('actualiza a lista uma vez por dia', () => {
    const now = 1_000_000_000_000;
    expect(isStale(0, now)).toBe(true);
    expect(isStale(now - 3600_000, now)).toBe(false);
    expect(isStale(now - 25 * 3600_000, now)).toBe(true);
  });
});

describe('Ícones próprios das apps do NOTHING', () => {
  it('converte o alias em ligação interna', () => {
    expect(aliasLink('audio')).toBe('nothingapp://m/audio');
    expect(aliasLink('../x')).toBeNull();
    expect(aliasLink(null)).toBeNull();
  });

  it('lê a lista de apps e ignora entradas inválidas', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'icones-'));
    fs.writeFileSync(path.join(dir, 'modules.json'), JSON.stringify([
      { id: 'audio', label: 'Música' }, { id: 'audio', label: 'Repetida' }, { id: 'Mau-Id', label: 'X' }, { id: 'notes', label: ' ' },
    ]));
    expect(plugin.readModules(dir)).toEqual([{ id: 'audio', label: 'Música' }]);
    expect(plugin.readModules(path.join(dir, 'nada'))).toEqual([]);
  });

  it('gera alias desligados que abrem a MainActivity e mantém outros alias', () => {
    const manifest = { manifest: { application: [{ $: { 'android:name': '.MainApplication' }, activity: [{ $: { 'android:name': '.MainActivity' } }], 'activity-alias': [{ $: { 'android:name': '.Outro' } }, { $: { 'android:name': '.m.velho' } }] }] } };
    plugin.applyAliases(manifest, [{ id: 'audio', label: 'Música' }, { id: 'notes', label: 'Notas' }], new Set(['audio']));
    const aliases = manifest.manifest.application[0]['activity-alias'] as any[];
    expect(aliases.map((a) => a.$['android:name'])).toEqual(['.Outro', '.m.audio', '.m.notes']);
    const audio = aliases[1];
    expect(audio.$).toMatchObject({ 'android:targetActivity': '.MainActivity', 'android:enabled': 'false', 'android:exported': 'true', 'android:label': 'Música', 'android:icon': '@mipmap/ic_m_audio' });
    expect(audio['intent-filter'][0].category[0].$['android:name']).toBe('android.intent.category.LAUNCHER');
    expect(aliases[2].$['android:icon']).toBe('@mipmap/ic_launcher');
    expect(plugin.adaptiveXml('audio')).toContain('@drawable/ic_m_audio_mono');
  });

  it('tem ícone gerado para cada app da lista do repositório', () => {
    const dir = path.join(__dirname, '..', 'assets', 'module-icons');
    const mods = plugin.readModules(dir) as { id: string }[];
    expect(mods.length).toBeGreaterThan(10);
    for (const m of mods) {
      for (const suffix of ['', '-mono', '-legacy']) expect(fs.existsSync(path.join(dir, `${m.id}${suffix}.png`))).toBe(true);
    }
  });
});
