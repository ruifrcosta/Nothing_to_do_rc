/**
 * Ficha das lojas (scripts/lojas/gerar-metadados.mjs): textos, novidades por versionCode, ícones, Obtainium e
 * ficha F-Droid, gerados de apps/*\/package.json e fastlane/textos/. Corre o gerador para uma pasta temporária,
 * por isso não depende de a ficha do repositório estar em dia (isso é verificado no workflow Ficha das lojas).
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const GERADOR = path.join(ROOT, 'scripts', 'lojas', 'gerar-metadados.mjs');
type Relatorio = { apps: { id: string; pacote: string; versao: string | null; versionCode: number | null }[]; ficheiros: number; problemas: string[]; avisos: string[] };

function correr(extra: string[]): { codigo: number; rel: Relatorio } {
  try {
    const out = execFileSync(process.execPath, [GERADOR, '--json', ...extra], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { codigo: 0, rel: JSON.parse(out) };
  } catch (e: any) {
    return { codigo: e.status ?? 1, rel: JSON.parse(String(e.stdout)) };
  }
}

const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'lojas-'));
const { codigo, rel } = correr(['--saida', saida]);
const ler = (rel: string) => fs.readFileSync(path.join(saida, rel), 'utf8');
const publicadas = fs
  .readdirSync(path.join(ROOT, 'apps'))
  .filter((a) => fs.existsSync(path.join(ROOT, 'apps', a, 'package.json')))
  .map((a) => ({ id: a, pj: JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', a, 'package.json'), 'utf8')) }))
  .filter(({ pj }) => pj.nothing?.publicar === true);

afterAll(() => fs.rmSync(saida, { recursive: true, force: true }));

describe('ficha das lojas', () => {
  it('gera sem problemas para o launcher e todas as apps publicadas', () => {
    expect(rel.problemas).toEqual([]);
    expect(codigo).toBe(0);
    expect(rel.apps.map((a) => a.id).sort()).toEqual(['launcher', ...publicadas.map((a) => a.id)].sort());
  });

  it('cada app tem título, descrições, novidades da versão actual e ícone nas duas línguas', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { codeOf } = require('../app.config.js');
    for (const { id, pj } of publicadas) {
      for (const lingua of ['pt-PT', 'en-US']) {
        const dir = `fastlane/apps/${id}/metadata/android/${lingua}`;
        const titulo = ler(`${dir}/title.txt`).trim();
        expect(/\b(NOTHING|FDAIE)\b/.test(titulo)).toBe(true);
        expect([...titulo].length).toBeLessThanOrEqual(30);
        expect([...ler(`${dir}/short_description.txt`).trim()].length).toBeLessThanOrEqual(80);
        expect([...ler(`${dir}/full_description.txt`).trim()].length).toBeLessThanOrEqual(4000);
        const novidades = ler(`${dir}/changelogs/${codeOf(pj.version)}.txt`).trim();
        expect(novidades.length).toBeGreaterThan(0);
        expect([...novidades].length).toBeLessThanOrEqual(500);
        expect(fs.statSync(path.join(saida, dir, 'images', 'icon.png')).size).toBeGreaterThan(0);
      }
      expect(ler(`fastlane/apps/${id}/metadata/android/pt-PT/title.txt`).trim()).toBe(
        /\b(NOTHING|FDAIE)\b/.test(pj.nothing.nome) ? pj.nothing.nome : `NOTHING ${pj.nothing.nome}`,
      );
    }
    expect(ler('fastlane/metadata/android/pt-PT/title.txt').trim()).toBe('NOTHING');
    expect(fs.existsSync(path.join(saida, 'fastlane/metadata/android/en-US/changelogs/default.txt'))).toBe(true);
  });

  it('nenhum texto gerado tem travessões, ponto médio ou aspas angulares', () => {
    const proibidos = /[\u2014\u2013\u00B7\u00AB\u00BB]/;
    const andar = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? andar(path.join(d, e.name)) : e.name.endsWith('.txt') ? [path.join(d, e.name)] : []));
    const textos = andar(path.join(saida, 'fastlane'));
    expect(textos.length).toBeGreaterThan(100);
    for (const f of textos) expect([f, proibidos.test(fs.readFileSync(f, 'utf8'))]).toEqual([f, false]);
  });

  it('Obtainium escolhe só os lançamentos e o APK de cada app', () => {
    const todas = JSON.parse(ler('fastlane/obtainium/todas.json')).apps as { id: string; name: string; additionalSettings: string }[];
    expect(todas).toHaveLength(publicadas.length + 1);
    const titulos = ['NOTHING 1.0.38', ...publicadas.map(({ pj }) => `NOTHING ${pj.nothing.nome} ${pj.version}`)];
    const apks = ['nothing.apk', ...publicadas.map(({ id }) => `nothing-${id}.apk`)];
    for (const app of todas) {
      const s = JSON.parse(app.additionalSettings);
      expect(s.fallbackToOlderReleases).toBe(true);
      const titulo = new RegExp(s.filterReleaseTitlesByRegEx);
      const apk = new RegExp(s.apkFilterRegEx);
      // Cada configuração aceita exactamente um título de lançamento e um APK.
      expect([app.id, titulos.filter((t) => titulo.test(t)).length]).toEqual([app.id, 1]);
      expect([app.id, apks.filter((a) => apk.test(a)).length]).toEqual([app.id, 1]);
      expect(new RegExp(s.versionExtractionRegEx).exec('notas-v1.0.2')?.[0]).toBe('1.0.2');
    }
    const ligacoes = ler('fastlane/obtainium/ligacoes.txt');
    expect(ligacoes.match(/^https:\/\/apps\.obtainium\.imranr\.dev\/redirect\?r=obtainium:\/\/app\//gm)).toHaveLength(publicadas.length + 1);
  });

  it('ficha F-Droid por pacote, com licença e código-fonte', () => {
    for (const { pj } of publicadas) {
      const yml = ler(`fastlane/fdroid/metadata/${pj.nothing.android}.yml`);
      expect(yml).toContain('License: MIT');
      expect(yml).toContain('SourceCode: https://github.com/ruifrcosta/Nothing_to_do_rc');
      expect(yml).toMatch(/Categories:\n {2}- "/);
    }
  });

  it('recusa travessões, grafias do Acordo de 1990, textos longos e apps sem textos', () => {
    const textos = fs.mkdtempSync(path.join(os.tmpdir(), 'lojas-textos-'));
    try {
      for (const f of fs.readdirSync(path.join(ROOT, 'fastlane', 'textos'))) fs.copyFileSync(path.join(ROOT, 'fastlane', 'textos', f), path.join(textos, f));
      const notas = JSON.parse(fs.readFileSync(path.join(textos, 'notas.json'), 'utf8'));
      notas['pt-PT'].curta = 'Notas \u2014 com ação e atualização automática.';
      notas['en-US'].completa = 'x'.repeat(4001);
      fs.writeFileSync(path.join(textos, 'notas.json'), JSON.stringify(notas));
      fs.rmSync(path.join(textos, 'pdf.json'));
      fs.writeFileSync(path.join(textos, 'inexistente.json'), '{}');
      const r = correr(['--saida', saida, '--textos', textos, '--verificar']);
      expect(r.codigo).toBe(1);
      const p = r.rel.problemas.join('\n');
      expect(p).toContain('descrição curta (pt-PT) tem travessão');
      expect(p).toContain('Acordo de 1990');
      expect(p).toMatch(/descrição completa \(en-US\) tem 4001 caracteres/);
      expect(p).toContain('fastlane/textos/pdf.json em falta');
      expect(p).toContain('inexistente.json não corresponde');
    } finally {
      fs.rmSync(textos, { recursive: true, force: true });
    }
  });

  it('o repositório F-Droid escolhe a versão mais recente de cada app', () => {
    const codigoJs = `
      import { escolher } from ${JSON.stringify(path.join(ROOT, 'scripts', 'lojas', 'preparar-fdroid.mjs'))};
      const l = [
        { tag_name: 'v1.0.37', assets: [{ name: 'nothing.apk' }] },
        { tag_name: 'v1.0.38', assets: [{ name: 'nothing.apk' }] },
        { tag_name: 'notas-v1.0.2', assets: [{ name: 'nothing-notas.apk' }] },
        { tag_name: 'notas-v1.0.10', assets: [{ name: 'nothing-notas.apk' }] },
        { tag_name: 'notas-v2.0.0', assets: [{ name: 'outro.apk' }] },
        { tag_name: 'repo', assets: [{ name: 'com.osam.nothing.notas_1.0.2.apk' }] },
      ];
      console.log(JSON.stringify(escolher(l, [{ id: 'launcher' }, { id: 'notas' }, { id: 'pdf' }]).map((e) => e.id + '@' + e.versao)));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', codigoJs], { cwd: ROOT, encoding: 'utf8' });
    expect(JSON.parse(out)).toEqual(['launcher@1.0.38', 'notas@1.0.10']);
  });
});
