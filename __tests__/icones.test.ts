/**
 * Família de ícones do FDAIE (docs/ICONES.md): cada app do NOTHING tem desenho de traço fino, todos na grelha de 24,
 * no máximo um ponto de destaque, ícones do telefone gerados para todas as apps (camada adaptativa, monocromática
 * para os ícones temáticos e quadrada antiga) e formas da placa coerentes.
 */
import fs from 'fs';
import path from 'path';
import { HAIRLINE, appGlyphFor, hairlineFor, type HairDef } from '@nothing/ui/hairline';
import { ICON_SHAPES, iconPlate } from '@nothing/ui/themedIcons';

const ROOT = path.resolve(__dirname, '..');

/** Ids das apps registadas (o mesmo critério de scripts/icones-modulos.py). */
function modulos(): { id: string; hidden: boolean }[] {
  const out: { id: string; hidden: boolean }[] = [];
  const dirs = [path.join(ROOT, 'apps'), path.join(ROOT, 'launcher', 'apps')];
  for (const base of dirs) {
    for (const d of fs.readdirSync(base)) {
      const cands = [path.join(base, d, 'index.tsx'), ...((fs.statSync(path.join(base, d)).isDirectory() ? fs.readdirSync(path.join(base, d)) : []).map((x) => path.join(base, d, x, 'index.tsx')))];
      for (const f of cands) {
        if (!fs.existsSync(f)) continue;
        const t = fs.readFileSync(f, 'utf8');
        const m = /^registerModule\(\{([\s\S]*?)^\}\);/m.exec(t);
        if (!m) continue;
        const id = /^\s{2}id:\s*'([a-z0-9]+)'/m.exec(m[1]);
        if (id) out.push({ id: id[1], hidden: /^\s{2}hidden:\s*true/m.test(m[1]) });
      }
    }
  }
  return out;
}

type P = HairDef['s'][number];
const prims = (d: HairDef): P[] => [...d.s, ...(d.m ?? [])];

describe('desenhos de traço fino', () => {
  it('todas as apps do NOTHING têm desenho', () => {
    const sem = modulos().filter((m) => !hairlineFor(m.id)).map((m) => m.id);
    expect(sem).toEqual([]);
  });

  it('ficam na grelha de 24, com margem para o traço (arcos: o centro)', () => {
    for (const [id, d] of Object.entries(HAIRLINE)) {
      for (const p of prims(d)) {
        const pts: [number, number, number][] = p.t === 'l' ? [[p.x1, p.y1, 0], [p.x2, p.y2, 0]]
          : p.t === 'r' ? [[p.x, p.y, 0], [p.x + p.w, p.y + p.h, 0]]
          // Arcos: só um quarto ou meia volta se desenha; basta o centro estar na grelha.
          : p.t === 'a' ? [[p.cx, p.cy, 0]]
          : [[p.cx, p.cy, p.r]];
        for (const [x, y, r] of pts) {
          const msg = `${id}: (${x}, ${y}, r ${r})`;
          expect([msg, x - r >= 0.5 && x + r <= 23.5 && y - r >= 0.5 && y + r <= 23.5]).toEqual([msg, true]);
        }
      }
    }
  });

  it('no máximo um ponto de destaque por desenho', () => {
    for (const [id, d] of Object.entries(HAIRLINE)) {
      const acc = prims(d).filter((p) => (p.t === 'd' && !p.ink) || ((p.t === 'l' || p.t === 'c') && p.acc)).length;
      expect([id, acc <= 1]).toEqual([id, true]);
    }
  });

  it('a Música mostra uma nota e o Rádio um rádio', () => {
    const temNota = (d: HairDef) => prims(d).some((p) => p.t === 'c') && prims(d).every((p) => p.t !== 'r');
    expect(temNota(hairlineFor('audio')!)).toBe(true);
    expect(prims(hairlineFor('music')!).some((p) => p.t === 'r')).toBe(true);
  });

  it('apps instaladas comuns têm desenho pela função', () => {
    expect(appGlyphFor('com.whatsapp')).toBe('bubble');
    expect(appGlyphFor('com.android.contacts', 'com.android.contacts.DialtactsActivity')).toBe('phone');
    expect(appGlyphFor('ao.co.bfa.mobile', null, 'BFA Net Banco')).toBe('bank');
    expect(appGlyphFor('pacote.desconhecido')).toBeUndefined();
    expect(hairlineFor('familia')).toBe(HAIRLINE.family);
  });
});

describe('ícones das apps no telefone', () => {
  const dir = path.join(ROOT, 'assets', 'module-icons');
  const lista: { id: string; label: string }[] = JSON.parse(fs.readFileSync(path.join(dir, 'modules.json'), 'utf8'));

  it('todas as apps visíveis estão na lista do plugin, com as três camadas', () => {
    const visiveis = modulos().filter((m) => !m.hidden && m.id !== 'catalog').map((m) => m.id).sort();
    expect(lista.map((m) => m.id).sort()).toEqual(visiveis);
    for (const m of lista) for (const s of ['', '-mono', '-legacy']) expect([m.id + s, fs.existsSync(path.join(dir, `${m.id}${s}.png`))]).toEqual([m.id + s, true]);
  });

  it('os ícones adaptativos levam a camada monocromática (Android 13 ou superior)', () => {
    /* eslint-disable-next-line @typescript-eslint/no-var-requires */
    const { adaptiveXml } = require('../plugins/withModuleIcons');
    expect(adaptiveXml('music')).toContain('<monochrome android:drawable="@drawable/ic_m_music_mono" />');
  });
});

describe('formas da placa', () => {
  it('quatro formas, do círculo ao sem forma', () => {
    expect(ICON_SHAPES.map((s) => s.id)).toEqual(['circulo', 'squircle', 'arredondado', 'nenhuma']);
    expect(iconPlate('circulo', 60).radius).toBe(30);
    expect(iconPlate('squircle', 60).radius).toBeLessThan(30);
    expect(iconPlate('arredondado', 60).radius).toBeLessThan(iconPlate('squircle', 60).radius);
    expect(iconPlate('nenhuma', 60)).toEqual({ radius: 0, bare: true, glyphScale: 1.25 });
    expect(iconPlate('estranha' as any, 60).radius).toBe(30);
  });

  it('textos sem travessões', () => {
    for (const f of ['packages/ui/hairline.tsx', 'packages/ui/themedIcons.ts', 'launcher/personalizar/separadores.tsx']) {
      expect(fs.readFileSync(path.join(ROOT, f), 'utf8')).not.toMatch(/[\u2013\u2014\u00B7\u00AB\u00BB]/);
    }
  });
});
