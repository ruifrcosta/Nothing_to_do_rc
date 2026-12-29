/// <reference types="jest" />
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_PREFS } from '@nothing/core/launcher';
import { BENTO, LAYOUTS, NEW_LAYOUTS, PRESETS, bentoSpan, dayTimeline, isNewLayout, positionsOf, presetPages, presetSetup, presetTypes, twoColumns } from '../launcher/home/ecra/disposicoes';
import { DEFAULT_STACK } from '../launcher/home/ecra/pilha';

const ROOT = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
/** Tipos registados pelos widgets do ecrã inicial, lidos do código (sem carregar módulos nativos). */
function registeredTypes(): Set<string> {
  const dir = path.join(ROOT, 'launcher/home/ecra/widgets');
  const out = new Set<string>();
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/registerWidget\(\{[^}]*?type: '([a-z0-9-]+)'/g)) out.add(m[1]);
  }
  out.add('pilha');
  return out;
}

describe('disposições e posições', () => {
  it('há oito disposições novas, todas distintas e descritas', () => {
    expect(NEW_LAYOUTS).toEqual(['lista', 'mosaico', 'colunas', 'foco', 'periferico', 'editorial', 'matriz', 'linha', 'laterais']);
    expect(new Set(LAYOUTS.map((l) => l.id)).size).toBe(LAYOUTS.length);
    for (const l of LAYOUTS) { expect(l.desc.length).toBeGreaterThan(10); expect(l.umaMao.length).toBeGreaterThan(10); }
    expect(isNewLayout('foco')).toBe(true);
    expect(isNewLayout('widgets')).toBe(false);
  });
  it('posições de origem para cópias antigas', () => {
    expect(positionsOf({})).toEqual({ clock: 'topo', bar: 'topo', dock: 'fundo' });
    expect(positionsOf({ clockPos: 'lado', dockPos: 'escondida' })).toEqual({ clock: 'lado', bar: 'topo', dock: 'escondida' });
  });
  it('o mosaico repete o molde e as colunas ficam equilibradas', () => {
    expect(bentoSpan(0)).toEqual([4, 2]);
    expect(bentoSpan(BENTO.length)).toEqual([4, 2]);
    const [a, b] = twoColumns([2, 1, 1, 2, 1], (x) => x);
    const sum = (l: number[]) => l.reduce((s, v) => s + v, 0);
    expect(Math.abs(sum(a) - sum(b))).toBeLessThanOrEqual(1);
  });
});

describe('predefinições', () => {
  const types = registeredTypes();
  it('há mais de 30 widgets novos registados', () => {
    const origem = ['clock', 'digital', 'date', 'weather', 'battery', 'torch', 'music', 'event', 'holiday', 'quote', 'fdaie', 'aprende', 'search'];
    expect([...types].filter((t) => !origem.includes(t)).length).toBeGreaterThanOrEqual(30);
  });
  it('cada predefinição só usa widgets registados e cabe em 4 colunas', () => {
    for (const p of PRESETS) {
      for (const t of presetTypes(p)) expect(types.has(t)).toBe(true);
      for (const page of p.pages) for (const [, w, h] of page) { expect(w).toBeLessThanOrEqual(4); expect(h).toBeLessThanOrEqual(4); }
    }
    for (const t of DEFAULT_STACK) expect(types.has(t)).toBe(true);
  });
  it('aplicar junta disposição, posições e tema, com ids únicos e estáveis', () => {
    const p = PRESETS.find((x) => x.id === 'foco')!;
    const s = presetSetup(p, { ...DEFAULT_PREFS, hidden: ['x'] }, 'abc');
    expect(s.prefs.style).toBe('foco');
    expect(s.prefs.dockPos).toBe('escondida');
    expect(s.prefs.hidden).toEqual(['x']);
    expect(s.theme?.estilo).toBe('amoled');
    const ids = presetPages(PRESETS[0], 'abc').flat().map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(presetPages(PRESETS[0], 'abc')).toEqual(presetPages(PRESETS[0], 'abc'));
  });
  it('os temas das predefinições existem no catálogo', () => {
    const cat = read('packages/core/temas/catalogo.ts');
    for (const p of PRESETS) if (p.theme) expect(cat.includes(`id: '${p.theme.estilo}'`)).toBe(true);
  });
  it('os ambientes guardam e repõem o tema e a cor (tema:estilo e tema:destaque)', () => {
    const src = read('launcher/home/profiles.tsx');
    const cap = src.slice(src.indexOf('export async function captureSetup'), src.indexOf('async function exists'));
    expect(cap).toContain("'tema:estilo'");
    expect(cap).toContain("'tema:destaque'");
    const app = src.slice(src.indexOf('export async function applySetup'), src.indexOf('// ---- transição'));
    expect(app).toContain('setStyle');
    expect(app).toContain('setAccentHex');
  });
});

describe('linha do tempo do dia', () => {
  const day = (h: number, m = 0) => new Date(2026, 11, 29, h, m).getTime();
  it('junta tudo por hora, com o agora no sítio certo', () => {
    const items = dayTimeline({
      now: day(13),
      events: [{ title: 'Reunião', start: day(15), end: day(16) }, { title: 'Café', start: day(9), end: day(10) }, { title: 'Amanhã', start: day(33), end: day(34) }],
      tasks: [{ id: '1', title: 'Pagar a luz', dueAt: day(11) }, { id: '2', title: 'Sem hora', dueAt: null }, { id: '3', title: 'Feita', dueAt: day(8), done: true }],
      fastEnd: day(14), alarms: [{ id: 'a', at: day(6, 30) }], sunrise: day(5, 45), sunset: day(18, 15),
    });
    expect(items.map((i) => i.title)).toEqual(['Nascer do sol', 'Alarme', 'Café', 'Pagar a luz', 'Sem hora', 'Agora', 'Fim do jejum', 'Reunião', 'Pôr do sol']);
    expect(items.find((i) => i.title === 'Café')!.past).toBe(true);
    expect(items.find((i) => i.title === 'Reunião')!.past).toBe(false);
  });
  it('dia vazio mostra só o agora', () => {
    expect(dayTimeline({ now: day(10) }).map((i) => i.kind)).toEqual(['agora']);
  });
});
