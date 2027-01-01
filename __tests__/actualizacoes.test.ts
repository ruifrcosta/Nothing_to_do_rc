/// <reference types="jest" />
// Actualizações (auditoria M9): SHA-256 sempre confirmado (digest do GitHub ou SHA256SUMS publicado pela compilação),
// todas as páginas de lançamentos e o repositório num só sítio (packages/core/repos.ts), com uma lista de origens.
import fs from 'fs';
import path from 'path';
import { downloadPrefixes, isProjectDownload, latestReleaseApi, PRIMARY_SOURCE, RELEASE_SOURCES, releasesApi, SUMS_ASSET } from '@nothing/core/repos';
import { hasNextPage, latestNothingApps, MAX_PAGES, parseSums, sumsToFetch, verifiedSha, withSums } from '@nothing/services/net/releases';
import { fetchAllReleases, releasesWithSums } from '@nothing/services/net/releasesRede';
import { launcherUpdateFrom } from '../launcher/system';

const ROOT = path.join(__dirname, '..');
const ler = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const H = (c: string) => c.repeat(64);
const DL = `https://github.com/${PRIMARY_SOURCE.owner}/${PRIMARY_SOURCE.repo}/releases/download`;

const rel = (app: string, v: string, o: { digest?: string | null; sums?: boolean; url?: string } = {}) => ({
  tag_name: `${app}-v${v}`, name: `NOTHING ${app} ${v}`, draft: false, prerelease: false, body: 'Notas', published_at: '2027-01-01T00:00:00Z',
  assets: [
    { name: `nothing-${app}.apk`, size: 10, browser_download_url: o.url ?? `${DL}/${app}-v${v}/nothing-${app}.apk`, ...(o.digest === null ? {} : { digest: `sha256:${o.digest ?? H('a')}` }) },
    ...(o.sums ? [{ name: SUMS_ASSET, browser_download_url: `${DL}/${app}-v${v}/SHA256SUMS` }] : []),
  ],
});

describe('repositório num só sítio', () => {
  test('endereços derivados da origem principal', () => {
    expect(RELEASE_SOURCES[0]).toBe(PRIMARY_SOURCE);
    expect(releasesApi(3)).toBe(`https://api.github.com/repos/${PRIMARY_SOURCE.owner}/${PRIMARY_SOURCE.repo}/releases?per_page=100&page=3`);
    expect(latestReleaseApi()).toMatch(/\/releases\/latest$/);
    expect(isProjectDownload(`${DL}/v1/nothing.apk`)).toBe(true);
    expect(isProjectDownload('https://github.com/outra/conta/releases/download/v1/nothing.apk')).toBe(false);
    expect(isProjectDownload(`${DL}/../../outra/x.apk`)).toBe(false);
  });

  test('uma lista de origens: uma origem nova passa a ser aceite sem perder a antiga', () => {
    const novo = [{ owner: 'Nova', repo: 'fdaie' }, ...RELEASE_SOURCES];
    expect(isProjectDownload('https://github.com/Nova/fdaie/releases/download/v1/nothing.apk', novo)).toBe(true);
    expect(isProjectDownload(`${DL}/v1/nothing.apk`, novo)).toBe(true);
    expect(downloadPrefixes(novo)).toHaveLength(2);
  });

  test('o Kotlin (Updater.kt, Store.kt) tem a mesma lista de origens', () => {
    const up = ler('modules/ponto/android/src/main/java/expo/modules/ponto/Updater.kt');
    const m = /val SOURCES = listOf\(([^)]*)\)/.exec(up);
    const kt = [...(m?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    expect(kt).toEqual(RELEASE_SOURCES.map((s) => `${s.owner}/${s.repo}`));
    expect(ler('modules/ponto/android/src/main/java/expo/modules/ponto/Store.kt')).toMatch(/Updater\.SOURCES\.any/);
  });

  test('o código das actualizações não repete o dono nem o nome do repositório', () => {
    for (const f of ['launcher/system.ts', 'packages/services/net/releases.ts', 'packages/services/net/releasesRede.ts', 'modules/ponto/android/src/main/java/expo/modules/ponto/Store.kt']) {
      expect({ f, tem: ler(f).includes(`${PRIMARY_SOURCE.owner}/${PRIMARY_SOURCE.repo}`) }).toEqual({ f, tem: false });
    }
  });
});

describe('SHA-256 confirmado', () => {
  test('SHA256SUMS no formato do sha256sum', () => {
    expect(parseSums(`${H('A')}  nothing.apk\n${H('b')} *nothing-notas.apk\nlixo\n${H('c')}  ../fora.apk\n`)).toEqual({ 'nothing.apk': H('a'), 'nothing-notas.apk': H('b') });
  });

  test('digest primeiro, SHA256SUMS quando falta, nenhum quando discordam ou faltam os dois', () => {
    const a = { name: 'nothing.apk', digest: `sha256:${H('a')}` };
    expect(verifiedSha(a, null)).toBe(H('a'));
    expect(verifiedSha({ name: 'nothing.apk' }, { 'nothing.apk': H('b') })).toBe(H('b'));
    expect(verifiedSha(a, { 'nothing.apk': H('b') })).toBeNull();
    expect(verifiedSha({ name: 'nothing.apk' }, null)).toBeNull();
    expect(verifiedSha({ name: 'nothing.apk' }, { 'outro.apk': H('b') })).toBeNull();
  });

  test('a Store só oferece ficheiros confirmados; o SHA256SUMS completa os que o GitHub não resumiu', () => {
    const sem = rel('notas', '1.2.0', { digest: null, sums: true });
    expect(latestNothingApps([sem])).toEqual([]);
    expect(sumsToFetch([sem, rel('pdf', '1.0.0')])).toEqual([`${DL}/notas-v1.2.0/SHA256SUMS`]);
    const com = withSums([sem], { [`${DL}/notas-v1.2.0/SHA256SUMS`]: { 'nothing-notas.apk': H('d') } });
    expect(latestNothingApps(com)).toMatchObject([{ app: 'notas', sha256: H('d') }]);
    expect(sem.assets[0]).not.toHaveProperty('digest');
  });

  test('ficheiro fora das origens do projecto nunca aparece', () => {
    expect(latestNothingApps([rel('notas', '1.0.0', { url: 'https://github.com/outra/conta/releases/download/x/nothing-notas.apk' })])).toEqual([]);
  });

  test('launcher: versão nova com digest, com SHA256SUMS, ou sem resumo (aparece mas não instala)', () => {
    const r = (o: { digest?: boolean }) => ({ tag_name: 'v1.0.60', body: 'x', assets: [{ name: 'nothing.apk', browser_download_url: `${DL}/v1.0.60/nothing.apk`, ...(o.digest ? { digest: `sha256:${H('e')}` } : {}) }] });
    expect(launcherUpdateFrom(r({ digest: true }), 48, null)).toMatchObject({ code: 60, sha256: H('e') });
    expect(launcherUpdateFrom(r({}), 48, { 'nothing.apk': H('f') })).toMatchObject({ sha256: H('f') });
    expect(launcherUpdateFrom(r({}), 48, null)).toMatchObject({ code: 60, sha256: null });
    expect(launcherUpdateFrom(r({ digest: true }), 60, null)).toBeNull();
    const fora = { tag_name: 'v1.0.61', assets: [{ name: 'nothing.apk', browser_download_url: 'https://example.com/nothing.apk', digest: `sha256:${H('e')}` }] };
    expect(launcherUpdateFrom(fora, 48, null)).toBeNull();
  });

  test('sem resumo a instalação é recusada no JavaScript e no Kotlin', () => {
    expect(ler('launcher/system.ts')).toMatch(/if \(!u\.sha256\) return 'unverified'/);
    const up = ler('modules/ponto/android/src/main/java/expo/modules/ponto/Updater.kt');
    expect(up).toMatch(/if \(expected == null\) \{ state = "error"; error = "sem-resumo"/);
    expect(up).not.toMatch(/expected != null &&/);
    expect(ler('launcher/screens.tsx')).toMatch(/'sem-resumo': UNVERIFIED_UPDATE/);
  });
});

describe('todas as páginas de lançamentos', () => {
  const pages = (n: number) => Array.from({ length: n }, (_, i) => rel(`app${String.fromCharCode(97 + (i % 26))}`.replace(/\d/g, ''), `1.0.${i}`));
  test('210 lançamentos em 3 páginas: uma app só na terceira continua a aparecer', async () => {
    const all = [...pages(200), rel('treino', '2.1.0')].concat(pages(9));
    const get = jest.fn(async (url: string) => { const p = Number(/[?&]page=(\d+)/.exec(url)![1]); return all.slice((p - 1) * 100, p * 100); }) as any;
    const got = await fetchAllReleases(get);
    expect(get).toHaveBeenCalledTimes(3);
    expect(got).toHaveLength(210);
    expect(latestNothingApps(got).some((r) => r.app === 'treino')).toBe(true);
  });

  test('pára numa página curta, no limite de páginas, e devolve o que leu se uma página falhar', async () => {
    expect(hasNextPage(new Array(100), MAX_PAGES)).toBe(false);
    expect(hasNextPage(new Array(99), 1)).toBe(false);
    let n = 0;
    const falha = jest.fn(async () => { n++; if (n === 2) throw new Error('rede'); return pages(100); }) as any;
    expect(await fetchAllReleases(falha)).toHaveLength(100);
    const logo = jest.fn(async () => { throw new Error('rede'); }) as any;
    await expect(fetchAllReleases(logo)).rejects.toThrow('rede');
  });

  test('releasesWithSums lê só os SHA256SUMS precisos', async () => {
    const lista = [rel('notas', '1.2.0', { digest: null, sums: true }), rel('pdf', '1.0.0', { sums: true })];
    const get = jest.fn(async () => lista) as any;
    const text = jest.fn(async () => `${H('9')}  nothing-notas.apk\n`);
    const r = await releasesWithSums(get, text);
    expect(text).toHaveBeenCalledTimes(1);
    expect(latestNothingApps(r).map((x) => [x.app, x.sha256])).toEqual([['notas', H('9')], ['pdf', H('a')]]);
  });
});

describe('compilações publicam SHA256SUMS e avisam quando a chave é a de depuração (C1)', () => {
  test.each(['build.yml', 'apps-nothing.yml', 'watch.yml'])('%s', (f) => {
    const y = ler(`.github/workflows/${f}`);
    expect(y).toMatch(/sha256sum [^\n]*> SHA256SUMS/);
    expect(y).toMatch(/files: \|\n\s+[^\n]+\.apk\n\s+SHA256SUMS/);
    expect(y).toContain('Compilação de teste, assinada com a chave de depuração.');
    expect(y).toMatch(/>> "\$GITHUB_STEP_SUMMARY"/);
    expect(y).toMatch(/if: env\.TEM_CHAVE != 'true'/);
    expect(y).toMatch(/body_path: notas\.md/);
    // Sem chave a compilação continua: nenhum passo falha por falta dos segredos.
    expect(y).not.toMatch(/TEM_CHAVE[^\n]*\n[^\n]*exit 1/);
  });
  test('docs/DISTRIBUICAO.md tem os quatro segredos e os passos', () => {
    const d = ler('docs/DISTRIBUICAO.md');
    for (const s of ['NOTHING_KEYSTORE_BASE64', 'NOTHING_KEYSTORE_PASSWORD', 'NOTHING_KEY_ALIAS', 'NOTHING_KEY_PASSWORD', 'keytool -genkeypair', 'apksigner verify']) expect(d).toContain(s);
  });
});
