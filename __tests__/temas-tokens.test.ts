/// <reference types="jest" />
import { contrast } from '@nothing/core/temas/cor';
import { TEMAS, temaPorId } from '@nothing/core/temas/catalogo';
import { ESTILO_BASE } from '@nothing/core/temas/modelo';
import { estiloLetra, FONTE_PONTOS, FONTES, tokensDe } from '@nothing/core/temas/tokens';
import { coresTeclado, juntarCoresTeclado } from '@nothing/core/temas/teclado';
import fs from 'fs';
import path from 'path';

describe('valores dos ecrãs', () => {
  test('o tema de origem mantém as medidas antigas', () => {
    const tk = tokensDe(ESTILO_BASE, 0.5);
    expect(tk.r.l).toBe(28);
    expect(tk.r.m).toBe(16);
    expect(tk.r.pill).toBe(999);
    expect(tk.sp(20)).toBe(20);
    expect(tk.touch(46)).toBe(46);
    expect(tk.stroke).toBe(1);
    expect(tk.dot).toBe(FONTE_PONTOS);
    expect(tk.font).toBeUndefined();
  });

  test('forma, densidade e traço mudam cantos, espaços e linhas', () => {
    const recto = tokensDe({ ...ESTILO_BASE, raio: 'recto', densidade: 'compacta', traco: 'fino' }, 0.5);
    expect(recto.r.l).toBeLessThan(10);
    expect(recto.r.pill).toBeLessThan(999);
    expect(recto.sp(20)).toBeLessThan(20);
    expect(recto.touch(30)).toBeGreaterThanOrEqual(44);
    expect(recto.stroke).toBe(0.5);
    const amplo = tokensDe({ ...ESTILO_BASE, raio: 'amplo', densidade: 'espacosa', traco: 'forte' }, 0.5);
    expect(amplo.r.l).toBeGreaterThan(28);
    expect(amplo.sp(20)).toBeGreaterThan(20);
    expect(amplo.stroke).toBe(2);
  });

  test('letras incluídas usam o ficheiro negrito em vez de engrossar', () => {
    const tk = tokensDe({ ...ESTILO_BASE, fonte: 'grotesca', titulos: 'corpo' }, 0.5);
    expect(estiloLetra(tk, '700')).toEqual({ fontFamily: 'SpaceGrotesk-Bold', fontWeight: 'normal' });
    expect(estiloLetra(tk, undefined)).toEqual({ fontFamily: 'SpaceGrotesk' });
    expect(tk.dot).toBe('SpaceGrotesk-Bold');
    expect(estiloLetra(tokensDe(ESTILO_BASE, 0.5), '600')).toEqual({ fontWeight: '600' });
  });

  test('cada letra incluída tem o ficheiro e a licença em assets/fonts', () => {
    const dir = path.join(__dirname, '..', 'assets', 'fonts');
    const app = fs.readFileSync(path.join(__dirname, '..', 'App.tsx'), 'utf8');
    const propria = fs.readFileSync(path.join(__dirname, '..', 'packages', 'core', 'temas', 'letraPropriaFicheiros.ts'), 'utf8');
    for (const f of Object.values(FONTES)) {
      for (const fam of [f.regular, f.negrito, f.medio].filter(Boolean) as string[]) {
        // A letra FDAIE (Propria-*) regista-se em App.tsx por letraPropriaFicheiros.ts.
        if (fam.startsWith('Propria-')) expect(propria).toContain(`'${fam}':`);
        else expect(app).toContain(fam.includes('-') ? `'${fam}':` : `${fam}:`);
      }
    }
    for (const lic of ['OFL-DotoRedondo.txt', 'OFL-SpaceGrotesk.txt', 'OFL-Outfit.txt', 'OFL-IBMPlexSans.txt', 'OFL-JetBrainsMono.txt', 'LICENCA-Propria.txt']) {
      expect(fs.readFileSync(path.join(dir, lic), 'utf8')).toMatch(/SIL Open Font License/);
    }
    for (const m of app.matchAll(/require\('\.\/assets\/fonts\/([^']+)'\)/g)) expect(fs.existsSync(path.join(dir, m[1]))).toBe(true);
  });
});

describe('cores do teclado', () => {
  test.each(TEMAS.map((t) => [t.id, t] as const))('%s: teclas legíveis nos dois modos', (_id, t) => {
    for (const modo of ['light', 'dark'] as const) {
      const c = coresTeclado(t, modo);
      expect(contrast(c.keyText, c.key)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.specialText, c.special)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.accentText, c.accent)).toBeGreaterThanOrEqual(4.5);
      for (const k of ['bg', 'key', 'keyPressed', 'keyText', 'special', 'specialText', 'accent', 'accentText'] as const) expect(c[k]).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  test('só muda o teclado em "Seguir o NOTHING"', () => {
    const c = coresTeclado(temaPorId('fosforo-verde')!, 'dark');
    const segue = juntarCoresTeclado({ themeMode: 'nothing', haptic: true }, c);
    expect(segue.themeMode).toBe('tema');
    expect(segue.bg).toBe(c.bg);
    expect(segue.haptic).toBe(true);
    expect(segue.font).toBe('ponto');
    const proprio = { themeMode: 'tema', bg: '#123456' };
    expect(juntarCoresTeclado(proprio, c)).toBe(proprio);
    expect(juntarCoresTeclado({ themeMode: 'sistema' }, c).themeMode).toBe('sistema');
  });
});

describe('tema activo fora dos componentes', () => {
  test('juntarTemaActual usa as cores do tema activo e avisa quem ouve', () => {
    const { definirTemaActual, juntarTemaActual, aoMudarTema, coresTecladoActuais } = require('@nothing/core/temas/estado');
    const vistos: string[] = [];
    const parar = aoMudarTema((a: { tema: { id: string } }) => vistos.push(a.tema.id));
    definirTemaActual(temaPorId('oceano')!, 'dark');
    expect(vistos).toEqual(['oceano']);
    expect(coresTecladoActuais().accent).toBe(temaPorId('oceano')!.escuro.accent);
    expect(juntarTemaActual({ themeMode: 'nothing' }).themeMode).toBe('tema');
    parar();
    definirTemaActual(temaPorId('papel')!, 'light');
    expect(vistos).toEqual(['oceano']);
  });
});
