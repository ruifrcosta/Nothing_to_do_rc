/**
 * Fundos animados do FDAIE: modelo da cena, espelho da matemática de Cena.kt (as mesmas constantes), imagem parada
 * da web, manifesto (bloco próprio, fora das apps autónomas) e código nativo sem rede nem registo.
 * A lógica do próprio Kotlin verifica-se com scripts/kotlin/check-fundo-animado.sh.
 */
import fs from 'fs';
import path from 'path';
import { TEMAS } from '@nothing/core/temas/catalogo';
import { paletaDe } from '@nothing/core/temas/tokens';
import {
  CENAS, FPS_CENA, ONDA, amplitudeOnda, cenaDoTema, cenaParaNativo, cenaSegueTema, duracaoOnda, fpsPedidos, mesmaCena,
  normalizarCena, onda, passoGrelha, respiracao, svgCena,
} from '@nothing/core/fundos/animado';

const ROOT = path.resolve(__dirname, '..');
const KT = path.join(ROOT, 'modules/ponto/android/src/main/java/expo/modules/ponto/fundoanimado');
const cenaKt = fs.readFileSync(path.join(KT, 'Cena.kt'), 'utf8');
const ktConst = (nome: string) => {
  const m = new RegExp(`const val ${nome} = ([0-9.]+)f?`).exec(cenaKt);
  if (!m) throw new Error(`constante ${nome} em falta`);
  return Number(m[1]);
};

describe('cena', () => {
  it('normaliza valores estranhos como o Kotlin', () => {
    const c = normalizarCena({ tipo: 'espiral' as any, densidade: 9, velocidade: -3, fps: 47 as any, fundo: 'azul' });
    expect(c.tipo).toBe('pontos');
    expect(c.densidade).toBe(1);
    expect(c.velocidade).toBe(0.25);
    expect(c.fps).toBe(60);
    expect(c.fundo).toBe('#0E0E0F');
    expect(c.toque).toBe(true);
    expect(normalizarCena({ fps: 20 as any }).fps).toBe(15);
    expect(normalizarCena(null)).toEqual(normalizarCena({}));
  });

  it('as cores vêm do tema, em todos os temas e modos', () => {
    for (const t of TEMAS) {
      for (const modo of ['light', 'dark'] as const) {
        const p = paletaDe(t, modo);
        for (const tipo of CENAS.map((x) => x.id)) {
          const c = cenaDoTema(p, modo, tipo);
          expect(c.destaque.toUpperCase()).toBe(p.accent.toUpperCase());
          expect(c.fundo).toMatch(/^#[0-9A-F]{6}$/);
          expect(c.tipo).toBe(tipo);
        }
      }
    }
  });

  it('seguir o tema troca só as cores', () => {
    const [a, b] = [TEMAS[0], TEMAS[TEMAS.length - 1]];
    const c = cenaDoTema(paletaDe(a, 'dark'), 'dark', 'fluxo', { densidade: 0.8, fps: 60 });
    const d = cenaSegueTema(c, paletaDe(b, 'light'), 'light');
    expect(d.tipo).toBe('fluxo');
    expect(d.densidade).toBe(0.8);
    expect(d.fps).toBe(60);
    expect(mesmaCena(c, c)).toBe(true);
    expect(mesmaCena(c, { ...c, tipo: 'pontos' })).toBe(false);
  });

  it('o que vai para o Android tem os campos que CenaStore lê', () => {
    const n = cenaParaNativo(cenaDoTema(paletaDe(TEMAS[0], 'dark'), 'dark', 'cursor'));
    const store = fs.readFileSync(path.join(KT, 'CenaStore.kt'), 'utf8');
    for (const k of Object.keys(n)) expect(store).toContain(`m["${k}"]`);
    expect(FPS_CENA).toEqual([15, 30, 60]);
    expect(cenaKt).toContain('intArrayOf(15, 30, 60)');
  });
});

describe('espelho de Cena.kt', () => {
  it('as constantes das ondas são as mesmas', () => {
    expect(ONDA.VELOCIDADE).toBe(ktConst('VELOCIDADE'));
    expect(ONDA.LARGURA).toBe(ktConst('LARGURA'));
    expect(ONDA.DECAIMENTO).toBe(ktConst('DECAIMENTO'));
    expect(ONDA.EPS).toBe(ktConst('EPS'));
    expect(ONDA.MAX).toBe(ktConst('MAX'));
    expect(ktConst('PERIODO')).toBe(5.6);
    expect(ktConst('ENERGIA_PARADA')).toBe(0.0004);
  });

  it('a onda é um anel que se afasta e se apaga', () => {
    expect(amplitudeOnda(0)).toBe(1);
    expect(amplitudeOnda(-1)).toBe(0);
    expect(amplitudeOnda(duracaoOnda() + 0.01)).toBeLessThan(ONDA.EPS);
    const u = 1080; const idade = 0.8; const raio = ONDA.VELOCIDADE * idade * u;
    expect(onda(raio, idade, u)).toBeCloseTo(amplitudeOnda(idade), 5);
    expect(onda(raio + 40, idade, u)).toBeLessThan(onda(raio, idade, u));
    expect(onda(raio + ONDA.LARGURA * u * 5, idade, u)).toBe(0);
  });

  it('respiração e ritmo', () => {
    expect(respiracao(0)).toBeCloseTo(0, 5);
    expect(respiracao(2.8)).toBeCloseTo(1, 5);
    expect(fpsPedidos('pontos', 60, false, false, false, false, 0)).toBe(0);
    expect(fpsPedidos('pontos', 60, false, false, false, true, 0)).toBe(60);
    expect(fpsPedidos('cursor', 60, true, false, false, false, 0)).toBe(0);
    expect(fpsPedidos('fluxo', 60, false, false, false, false, 0)).toBe(24);
    expect(fpsPedidos('particulas', 60, true, false, false, false, 1)).toBe(15);
    expect(fpsPedidos('fluxo', 60, false, true, false, false, 1)).toBe(0);
    expect(passoGrelha(1, 1)).toBe(14);
    expect(passoGrelha(0, 1)).toBe(30);
  });

  it('a imagem parada da web é um SVG com as cores da cena', () => {
    const c = cenaDoTema(paletaDe(TEMAS[0], 'dark'), 'dark', 'cursor');
    const s = svgCena(c);
    expect(s.startsWith('<svg')).toBe(true);
    expect(s).toContain(c.destaque);
    expect(s).toContain(c.fundo);
  });
});

describe('manifesto e plugins', () => {
  const man = fs.readFileSync(path.join(ROOT, 'modules/ponto/android/src/main/AndroidManifest.xml'), 'utf8');
  const NOME = 'expo.modules.ponto.fundoanimado.FundoAnimadoService';

  it('o serviço está num bloco próprio, só com a permissão de fundo', () => {
    const inicio = man.indexOf('Fundo animado do FDAIE (início do bloco)');
    const fim = man.indexOf('Fundo animado do FDAIE (fim do bloco)');
    expect(inicio).toBeGreaterThan(0);
    expect(fim).toBeGreaterThan(inicio);
    const bloco = man.slice(inicio, fim);
    expect(bloco).toContain(NOME);
    expect(bloco).toContain('android.permission.BIND_WALLPAPER');
    expect(bloco).toContain('android.service.wallpaper.WallpaperService');
    expect(bloco).toContain('@xml/fdaie_fundo_animado');
    expect(man.split(NOME).length).toBe(2);
    expect(fs.existsSync(path.join(ROOT, 'modules/ponto/android/src/main/res/xml/fdaie_fundo_animado.xml'))).toBe(true);
  });

  it('as apps autónomas não levam o fundo animado', () => {
    /* eslint-disable-next-line @typescript-eslint/no-var-requires */
    const { soloManifest } = require('../plugins/withSolo');
    const m = { manifest: { $: {}, 'uses-permission': [], application: [{ receiver: [], activity: [], service: [{ $: { 'android:name': NOME } }] }] } };
    const out = soloManifest(m, { usesHealth: false });
    expect(out.manifest.application[0].service.some((x: any) => x.$['android:name'] === NOME && x.$['tools:node'] === 'remove')).toBe(true);
    expect(out.manifest.application[0].service.some((x: any) => x.$['android:name'] === NOME && !x.$['tools:node'])).toBe(false);
  });

  it('o código do fundo animado não usa a rede nem regista nada', () => {
    for (const f of fs.readdirSync(KT)) {
      const src = fs.readFileSync(path.join(KT, f), 'utf8');
      expect(src).not.toMatch(/java\.net|okhttp|HttpURLConnection|android\.util\.Log|println\(/);
    }
  });

  it('textos sem travessões', () => {
    const textos = [
      fs.readFileSync(path.join(ROOT, 'packages/core/fundos/animado.ts'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'modules/ponto/android/src/main/res/values/fdaie_fundo_strings.xml'), 'utf8'),
      ...fs.readdirSync(KT).map((f) => fs.readFileSync(path.join(KT, f), 'utf8')),
    ];
    for (const t of textos) expect(t).not.toMatch(/[\u2013\u2014\u00B7\u00AB\u00BB]/);
  });
});
