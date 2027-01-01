/// <reference types="jest" />
// Modelos do Hugging Face (auditoria M4): só ficam no telefone com SHA-256 confirmado, descarregados de uma revisão fixa.
import fs from 'fs';
import path from 'path';
import { CATALOGO, confirmarFicheiro, fixado, hfResolve, lfsDe, planoDescarga, prepararDescarga } from '@nothing/core/modelosIntegridade';
import { MODELS } from '@nothing/core/llm';

const ROOT = path.join(__dirname, '..');
const H = (c: string) => c.repeat(64);
const REV = 'a'.repeat(40);
const REPO = 'Qwen/Qwen2.5-0.5B-Instruct-GGUF';
const FILE = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';
const tree = [{ type: 'file', path: FILE, size: 491400032, lfs: { oid: H('b'), size: 491400032 } }, { type: 'file', path: 'README.md', size: 10 }];

describe('integridade dos modelos', () => {
  test('SHA-256 LFS lido da árvore do Hugging Face', () => {
    expect(lfsDe(tree, FILE)).toEqual({ sha256: H('b'), size: 491400032 });
    expect(lfsDe(tree, 'README.md')).toBeNull();
    expect(lfsDe(null, FILE)).toBeNull();
  });

  test('sem catálogo: revisão e SHA-256 do Hugging Face, descarga dessa revisão exacta', () => {
    const p = planoDescarga(REPO, FILE, {}, { revision: REV, lfs: { sha256: H('b'), size: 5 } });
    expect(p).toEqual({ ok: true, url: hfResolve(REPO, REV, FILE), sha256: H('b'), size: 5, revision: REV });
    expect(hfResolve(REPO, REV, FILE)).toBe(`https://huggingface.co/${REPO}/resolve/${REV}/${FILE}`);
    expect(planoDescarga(REPO, FILE, {}, null).ok).toBe(false);
    expect(planoDescarga(REPO, FILE, {}, { revision: 'main', lfs: { sha256: H('b'), size: 5 } }).ok).toBe(false);
  });

  test('com catálogo: revisão fixa; se o Hugging Face discordar na mesma revisão, recusa', () => {
    const cat = { [`${REPO}/${FILE}`]: { revision: REV, sha256: H('c'), size: 7 } };
    expect(fixado(cat, REPO, FILE)).toEqual({ revision: REV, sha256: H('c'), size: 7 });
    expect(planoDescarga(REPO, FILE, cat, null)).toMatchObject({ ok: true, sha256: H('c'), url: hfResolve(REPO, REV, FILE) });
    expect(planoDescarga(REPO, FILE, cat, { revision: REV, lfs: { sha256: H('d'), size: 7 } }).ok).toBe(false);
    expect(fixado({ [`${REPO}/${FILE}`]: { revision: 'x', sha256: 'y' } }, REPO, FILE)).toBeNull();
  });

  test('prepararDescarga pede a revisão e a árvore; sem rede não descarrega', async () => {
    const get = jest.fn(async (url: string) => (url.endsWith('/revision/main') ? { sha: REV } : tree));
    expect(await prepararDescarga(REPO, FILE, get, {})).toMatchObject({ ok: true, sha256: H('b'), revision: REV });
    expect(get.mock.calls.map((c) => c[0])).toEqual([`https://huggingface.co/api/models/${REPO}/revision/main`, `https://huggingface.co/api/models/${REPO}/tree/${REV}`]);
    expect((await prepararDescarga(REPO, FILE, async () => { throw new Error('rede'); }, {})).ok).toBe(false);
  });

  test('confirmação do ficheiro pelo SHA-256 nativo', async () => {
    expect(await confirmarFicheiro('/f', H('e'), async () => H('e'))).toBe(true);
    expect(await confirmarFicheiro('/f', H('e'), async () => H('f'))).toBe(false);
    expect(await confirmarFicheiro('/f', H('e'), async () => null)).toBe(false);
    expect(await confirmarFicheiro('/f', H('e'), null)).toBe(false);
    expect(await confirmarFicheiro('/f', 'curto', async () => 'curto')).toBe(false);
  });

  test('o catálogo só tem entradas válidas de ficheiros que o código usa', () => {
    const usados = new Set(MODELS.map((m) => `${m.repo}/${m.file}`));
    const vis = fs.readFileSync(path.join(ROOT, 'packages/core/vision.ts'), 'utf8');
    for (const m of vis.matchAll(/repo: '([^']+)',\s*file: '([^']+)'[^\n]*\n\s*mmproj: '([^']+)'/g)) { usados.add(`${m[1]}/${m[2]}`); usados.add(`${m[1]}/${m[3]}`); }
    for (const [k, v] of Object.entries(CATALOGO)) {
      expect(usados.has(k)).toBe(true);
      expect(v.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(v.revision).toMatch(/^[0-9a-f]{40}$/);
    }
  });

  test('llm.ts e vision.ts descarregam do plano e confirmam antes de guardar e de carregar', () => {
    for (const f of ['packages/core/llm.ts', 'packages/core/vision.ts']) {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      expect(s).toMatch(/createDownloadResumable\(plano\.url/);
      expect(s).toMatch(/confirmarFicheiro\(part, plano\.sha256\)/);
      expect(s).toMatch(/throw new Error\('unverified'\)/);
      expect(s).not.toMatch(/createDownloadResumable\((m\.url|url),/);
    }
    expect(fs.readFileSync(path.join(ROOT, 'modules/ponto/android/src/main/java/expo/modules/ponto/PontoExtraModule.kt'), 'utf8')).toMatch(/AsyncFunction\("fileSha256"\)/);
  });
});
