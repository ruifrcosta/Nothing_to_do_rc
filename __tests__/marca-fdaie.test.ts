import fs from 'fs';
import path from 'path';
import { LETRA_PROPRIA } from '@nothing/core/temas/letraPropria';
import { FICHEIROS_LETRA_PROPRIA } from '@nothing/core/temas/letraPropriaFicheiros';
import { temaPorId } from '@nothing/core/temas/catalogo';
import { contrast } from '@nothing/core/temas/cor';
import { REQUISITOS } from '@nothing/core/temas/modelo';
import { tokensDe, estiloLetra } from '@nothing/core/temas/tokens';
import { INCLINACAO_MARCA, espacoEtiqueta, medidasBarras, usaMarca } from '@nothing/ui/marca';

/*
 * Marca FDE/AI no FDAIE OS: a letra FDAIE (lugar da letra própria), as cores do tema de origem e os motivos.
 * docs/os/IDENTIDADE-FDAIE.md.
 */

const RAIZ = path.join(__dirname, '..');
const FONTES = path.join(RAIZ, 'assets', 'fonts');
const PAPEIS = ['Regular', 'Medium', 'Bold', 'Display', 'Italic', 'Mono'];

/** Registos da tabela name de um TTF (plataforma Windows, UTF-16). */
function nomes(buf: Buffer): Record<number, string> {
  const n = buf.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const rec = 12 + i * 16;
    if (buf.toString('latin1', rec, rec + 4) !== 'name') continue;
    const off = buf.readUInt32BE(rec + 8);
    const count = buf.readUInt16BE(off + 2), strings = off + buf.readUInt16BE(off + 4);
    const out: Record<number, string> = {};
    for (let j = 0; j < count; j++) {
      const r = off + 6 + j * 12;
      if (buf.readUInt16BE(r) !== 3) continue;
      const id = buf.readUInt16BE(r + 6), len = buf.readUInt16BE(r + 8), o = buf.readUInt16BE(r + 10);
      let s = '';
      for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(buf.readUInt16BE(strings + o + k));
      out[id] = s;
    }
    return out;
  }
  return {};
}

describe('Letra FDAIE no lugar da letra própria', () => {
  test('os seis papéis estão incluídos, registados e com o nome FDAIE', () => {
    expect(LETRA_PROPRIA).toEqual({ nome: 'FDAIE', regular: true, medio: true, negrito: true, display: true, italico: true, mono: true });
    expect(Object.keys(FICHEIROS_LETRA_PROPRIA).sort()).toEqual(PAPEIS.map((p) => `Propria-${p}`).sort());
  });

  test('cada ficheiro tem só nomes FDAIE nos campos de família e guarda o copyright de origem', () => {
    for (const p of PAPEIS) {
      const n = nomes(fs.readFileSync(path.join(FONTES, `Propria-${p}.ttf`)));
      expect(n[16]).toBe('FDAIE');
      for (const id of [1, 4, 6]) {
        expect(n[id]).toMatch(/^FDAIE/);
        expect(n[id]).not.toMatch(/Archivo|JetBrains/i);
      }
      expect(n[0]).toMatch(/Copyright 20\d\d The (Archivo|JetBrains Mono) Project Authors/);
      expect(n[13]).toMatch(/SIL Open Font License, Version 1\.1/);
    }
  });

  test('licença OFL com as duas origens, sem nome reservado, e FONTLOG com as alterações', () => {
    const lic = fs.readFileSync(path.join(FONTES, 'LICENCA-Propria.txt'), 'utf8');
    expect(lic).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
    expect(lic).toContain('The Archivo Project Authors');
    expect(lic).toContain('The JetBrains Mono Project Authors');
    for (const l of lic.split('\n').filter((x) => /^Copyright/.test(x))) expect(l).not.toMatch(/Reserved Font Name/i);
    const log = fs.readFileSync(path.join(FONTES, 'FONTLOG-Propria.txt'), 'utf8');
    for (const p of PAPEIS) expect(log).toContain(`Propria-${p}.ttf`);
    expect(log).toMatch(/Barra \(\/\) redesenhada/);
  });

  test('o expo-font põe os ficheiros no Android para o código nativo', () => {
    const app = JSON.parse(fs.readFileSync(path.join(RAIZ, 'app.json'), 'utf8'));
    const plugin = app.expo.plugins.find((x: unknown) => Array.isArray(x) && x[0] === 'expo-font');
    expect(plugin?.[1]?.fonts?.sort()).toEqual(PAPEIS.map((p) => `./assets/fonts/Propria-${p}.ttf`).sort());
    const centro = fs.readFileSync(path.join(RAIZ, 'modules/ponto/android/src/main/java/expo/modules/ponto/centro/CentroVistas.kt'), 'utf8');
    expect(centro).toContain('"Propria-Display"');
  });

  test('o peso médio usa o ficheiro Medium; 600 ou mais o Bold', () => {
    const tk = tokensDe(temaPorId('fdaie')!, 0.5);
    expect(estiloLetra(tk, '500')).toEqual({ fontFamily: 'Propria-Medium', fontWeight: 'normal' });
    expect(estiloLetra(tk, '700')).toEqual({ fontFamily: 'Propria-Bold', fontWeight: 'normal' });
    expect(estiloLetra(tk, undefined)).toEqual({ fontFamily: 'Propria-Regular' });
  });
});

describe('Tema FDAIE com as cores FDE/AI', () => {
  test.each([['claro'], ['escuro']] as const)('%s: AA no texto, 3:1 no vermelho, branco sobre o vermelho', (m) => {
    const p = temaPorId('fdaie')![m];
    for (const k of ['ink', 'soft', 'muted'] as const) for (const b of [p.bg, p.card]) expect(contrast(p[k], b)).toBeGreaterThanOrEqual(REQUISITOS.texto);
    expect(contrast(p.accent, p.bg)).toBeGreaterThanOrEqual(3.9);
    expect(contrast(p.accent, p.card)).toBeGreaterThanOrEqual(REQUISITOS.destaque);
    expect(p.accentInk).toBe('#FFFFFF');
    expect(contrast(p.onInvert, p.invert)).toBeGreaterThanOrEqual(7);
  });
});

describe('Motivos da marca', () => {
  test('três barras: proporções estáveis e inclinação de 22 graus', () => {
    expect(INCLINACAO_MARCA).toBe(22);
    expect(medidasBarras(12)).toEqual({ largura: 3, passo: 6, total: 20, desvio: 5 });
    expect(medidasBarras(2).largura).toBeGreaterThanOrEqual(2);
    const m = medidasBarras(26);
    expect(m.desvio / 26).toBeCloseTo(Math.tan((22 * Math.PI) / 180), 1);
  });
  test('só os temas da família FDAIE usam os motivos e as etiquetas largas', () => {
    expect(usaMarca({ family: 'fdaie' })).toBe(true);
    expect(usaMarca({ family: 'nothing' })).toBe(false);
    expect(espacoEtiqueta({ family: 'fdaie' }, 11)).toBe(2.2);
    expect(espacoEtiqueta({ family: 'tonal' }, 11)).toBe(1.2);
  });
  test('o ecrã inicial, os títulos de secção, os separadores e a abertura usam os motivos', () => {
    const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
    expect(ler('launcher/screens.tsx')).toContain('<TresBarras');
    expect(ler('launcher/screens.tsx')).toContain('<Enquadrar');
    expect(ler('packages/ui/componentes/Seccao.tsx')).toContain('<TresBarras');
    expect(ler('packages/ui/componentes/Separadores.tsx')).toContain('<BarraActiva');
    const intro = ler('packages/ui/intro.tsx');
    expect(intro).toContain("'FDAIE'.split('')");
    expect(intro).not.toContain("'NOTHING'");
  });
});

describe('README', () => {
  const readme = fs.readFileSync(path.join(RAIZ, 'README.md'), 'utf8');
  test('imagens e documentos referidos existem; o número de apps bate certo com apps/', () => {
    for (const m of readme.matchAll(/(?:src|srcset)="([^"]+\.svg)"/g)) expect(fs.existsSync(path.join(RAIZ, m[1]))).toBe(true);
    for (const m of readme.matchAll(/\]\(((?:docs|fastlane|assets)\/[^)#]+|[A-Z]+\.md|LICENSE)\)/g)) expect(fs.existsSync(path.join(RAIZ, m[1]))).toBe(true);
    const apps = fs.readdirSync(path.join(RAIZ, 'apps')).filter((d) => fs.existsSync(path.join(RAIZ, 'apps', d, 'package.json')));
    expect(readme).toContain(`${apps.length} apps`);
  });
  test('escrita: sem travessões, ponto médio nem aspas angulares', () => {
    expect(readme).not.toMatch(/[\u2013\u2014\u00B7\u00AB\u00BB]/);
  });
});
