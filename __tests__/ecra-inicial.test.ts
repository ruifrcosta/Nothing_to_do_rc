/// <reference types="jest" />
import {
  defaultSpan, limitsOf, listWidgetDefs, migratePages, migratePlaced, parseSize, presetsFor, registerWidget, searchWidgets, validPagesShape, getWidgetDef,
  type Placed,
} from '../launcher/home/widgetRegistry';
import { describeBox, emptyHistory, firstFree, gridOf, moveBy, normalize, record, redo, resizeBy, resizeTo, resolve, snapCell, spanOf, undo } from '../launcher/home/ecra/grelha';
import { createFontes } from '../launcher/home/ecra/fontes';
import { evaluate, fmtCalc, press } from '../launcher/home/ecra/calculo';
import { daysToFullMoon, dayProgress, moonPhase, sunTimes } from '../launcher/home/ecra/astro';

const R = () => null;

// Os treze widgets de origem, com os limites que tinham antes do registo (widgets.tsx, versão anterior).
const LEGACY: [string, [number, number], [number, number]][] = [
  ['clock', [1, 1], [4, 4]], ['digital', [2, 1], [4, 2]], ['date', [1, 1], [4, 2]], ['weather', [1, 1], [4, 2]], ['battery', [1, 1], [2, 2]],
  ['torch', [1, 1], [2, 1]], ['music', [2, 1], [4, 2]], ['event', [2, 1], [4, 3]], ['holiday', [1, 1], [4, 1]], ['quote', [2, 1], [4, 3]],
  ['fdaie', [1, 1], [4, 1]], ['aprende', [2, 1], [4, 2]], ['search', [2, 1], [4, 1]],
];
beforeAll(() => {
  for (const [type, min, max] of LEGACY) registerWidget({ type, label: type, family: 'ferramentas', sizes: ['1x1', '2x2'], defaultSize: '2x2', render: R as any, min, max, legacyPresets: true });
  registerWidget({ type: 'novo-teste', label: 'Água de teste', family: 'saude', sizes: ['1x1', '2x1', '4x2'], defaultSize: '4x2', render: R as any, keywords: ['copos'] });
});

/** Cópia exacta do algoritmo de colocação anterior ao registo, para provar que os ecrãs gravados ficam iguais. */
function oldResolve(items: Placed[], cols: number) {
  const LIM = new Map(LEGACY.map(([t, mi, ma]) => [t, { mi, ma }]));
  const LS: Record<string, [number, number]> = { s: [1, 1], m: [2, 1], l: [2, 2] };
  const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const span = (p: Placed): [number, number] => { const d = LIM.get(p.type)!; const [lw, lh] = LS[p.size]; const maxW = Math.min(d.ma[0], cols); return [cl(p.w ?? lw, Math.min(d.mi[0], maxW), maxW), cl(p.h ?? lh, d.mi[1], d.ma[1])]; };
  const occ: boolean[][] = [];
  const fits = (x: number, y: number, w: number, h: number) => { if (x < 0 || y < 0 || x + w > cols) return false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occ[j]?.[i]) return false; return true; };
  const mark = (x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) { occ[j] = occ[j] ?? []; for (let i = x; i < x + w; i++) occ[j][i] = true; } };
  const has = (p: Placed) => typeof p.x === 'number' && typeof p.y === 'number';
  const rest = items.map((it, idx) => ({ it, idx })).sort((a, b) => { const ap = has(a.it), bp = has(b.it); if (ap !== bp) return ap ? -1 : 1; if (ap) return a.it.y! - b.it.y! || a.it.x! - b.it.x! || a.idx - b.idx; return a.idx - b.idx; });
  const out: { id: string; x: number; y: number; w: number; h: number }[] = [];
  for (const { it } of rest) {
    const [w, h] = span(it);
    if (has(it)) { const x = cl(it.x!, 0, cols - w); if (fits(x, it.y!, w, h)) { mark(x, it.y!, w, h); out.push({ id: it.id, x, y: it.y!, w, h }); continue; } }
    let done = false;
    for (let y = has(it) ? it.y! : 0; y < 400 && !done; y++) for (let x = 0; x <= cols - w; x++) if (fits(x, y, w, h)) { mark(x, y, w, h); out.push({ id: it.id, x, y, w, h }); done = true; break; }
  }
  return out;
}
const DEFAULT_LAYOUT: Placed[] = [
  { id: 'w1', type: 'clock', size: 'l' }, { id: 'w2', type: 'weather', size: 'm' }, { id: 'w3', type: 'date', size: 's' }, { id: 'w4', type: 'torch', size: 's' },
  { id: 'w5', type: 'music', size: 'm' }, { id: 'w6', type: 'battery', size: 's' }, { id: 'w7', type: 'holiday', size: 's' }, { id: 'w8', type: 'event', size: 'm' },
  { id: 'w9', type: 'fdaie', size: 'm' }, { id: 'w10', type: 'quote', size: 'm' },
];
const boxes = (items: Placed[], cols: number) => resolve(items, cols).map((b) => ({ id: b.item.id, x: b.x, y: b.y, w: b.w, h: b.h }));

describe('registo de widgets', () => {
  it('regista, lê os limites dos tamanhos e propõe só os tamanhos do tipo', () => {
    expect(getWidgetDef('novo-teste')?.label).toBe('Água de teste');
    expect(limitsOf('novo-teste')).toEqual({ min: [1, 1], max: [4, 2] });
    expect(presetsFor('novo-teste', 4)).toEqual([[1, 1], [2, 1], [4, 2]]);
    expect(presetsFor('novo-teste', 3)).toEqual([[1, 1], [2, 1]]);
    expect(parseSize('4x2')).toEqual([4, 2]);
  });
  it('os de origem mantêm os limites e os tamanhos intermédios', () => {
    expect(limitsOf('event')).toEqual({ min: [2, 1], max: [4, 3] });
    expect(presetsFor('battery', 4)).toEqual([[1, 1], [1, 2], [2, 1], [2, 2]]);
  });
  it('um tipo desconhecido aceita de 1 x 1 a 4 x 4 e não rebenta', () => {
    expect(limitsOf('ainda-nao-existe')).toEqual({ min: [1, 1], max: [4, 4] });
    expect(defaultSpan('ainda-nao-existe')).toEqual([2, 2]);
  });
  it('recusa tipos inválidos e permite retirar', () => {
    expect(() => registerWidget({ type: 'com espaço', label: 'x', family: 'saude', sizes: ['1x1'], defaultSize: '1x1', render: R as any })).toThrow();
    const off = registerWidget({ type: 'temporario', label: 'T', family: 'saude', sizes: ['2x2'], defaultSize: '4x4' as any, render: R as any });
    expect(getWidgetDef('temporario')?.defaultSize).toBe('2x2');
    off();
    expect(getWidgetDef('temporario')).toBeUndefined();
  });
  it('tamanho de omissão cabe nas colunas', () => {
    expect(defaultSpan('novo-teste', 4)).toEqual([4, 2]);
    expect(defaultSpan('novo-teste', 3)).toEqual([2, 1]);
  });
  it('pesquisa pelo nome, palavras e família, sem acentos', () => {
    expect(searchWidgets('copos').map((d) => d.type)).toContain('novo-teste');
    expect(searchWidgets('agua').map((d) => d.type)).toContain('novo-teste');
    expect(searchWidgets('', 'saude').every((d) => d.family === 'saude')).toBe(true);
    expect(listWidgetDefs().length).toBeGreaterThan(13);
  });
});

describe('migração das páginas gravadas', () => {
  it('mantém ids, tipos e tamanhos antigos; as caixas ficam exactamente como antes', () => {
    const saved = JSON.parse(JSON.stringify([DEFAULT_LAYOUT]));
    const pages = migratePages(saved)!;
    expect(pages[0].map((p) => [p.id, p.type, p.size])).toEqual(DEFAULT_LAYOUT.map((p) => [p.id, p.type, p.size]));
    for (const cols of [3, 4, 5, 6]) expect(boxes(pages[0], cols)).toEqual(oldResolve(DEFAULT_LAYOUT, cols));
  });
  it('páginas com posições e tamanhos gravados resolvem como antes', () => {
    const page: Placed[] = [
      { id: 'a', type: 'clock', size: 'l', w: 3, h: 3, x: 0, y: 0 }, { id: 'b', type: 'event', size: 'm', w: 4, h: 3, x: 0, y: 1 },
      { id: 'c', type: 'battery', size: 's', w: 2, h: 2, x: 3, y: 0 }, { id: 'd', type: 'quote', size: 'm', w: 9, h: 9 },
    ];
    expect(boxes(migratePages([page])![0], 4)).toEqual(oldResolve(page, 4));
  });
  it('aceita a página única antiga (home:widgets)', () => {
    const pages = migratePages(DEFAULT_LAYOUT)!;
    expect(pages).toHaveLength(1);
    expect(pages[0]).toHaveLength(10);
  });
  it('guarda tipos desconhecidos, descarta entradas estragadas e ids repetidos', () => {
    const pages = migratePages([[{ id: 'x', type: 'gerado:clima', size: 'l' }, { id: 'x', type: 'clock', size: 's' }, { type: 'clock' }, null, 7, { id: 'y', type: 'date', size: 'zz', w: 'a', opts: { stack: [1, 2] } }]])!;
    expect(pages[0].map((p) => p.id)).toEqual(['x', 'y']);
    expect(pages[0][0].type).toBe('gerado:clima');
    expect(pages[0][1].size).toBe('s');
    expect(pages[0][1].w).toBeUndefined();
    expect(pages[0][1].opts?.stack).toBeUndefined();
    expect(migratePlaced({ id: 'z', type: 'clock', size: 'm', w: 2.6, x: -3 })).toEqual({ id: 'z', type: 'clock', size: 'm', w: 3, x: 0 });
    expect(migratePages('lixo')).toBeNull();
    expect(validPagesShape([[{ id: 'a', type: 'qualquer' }]])).toBe(true);
    expect(validPagesShape([[{ id: 1, type: 'x' }]])).toBe(false);
  });
});

describe('grelha: colocação, colisões, encaixe, botões e histórico', () => {
  const page: Placed[] = [
    { id: 'a', type: 'novo-teste', size: 'l', w: 2, h: 1, x: 0, y: 0 },
    { id: 'b', type: 'novo-teste', size: 'l', w: 2, h: 1, x: 2, y: 0 },
    { id: 'c', type: 'novo-teste', size: 'l', w: 4, h: 2, x: 0, y: 1 },
  ];
  it('o widget mexido fica onde foi posto e os outros são empurrados para baixo', () => {
    const r = resolve(page, 4, { id: 'c', x: 0, y: 0, w: 4, h: 2 });
    const pos = Object.fromEntries(r.map((b) => [b.item.id, [b.x, b.y]]));
    expect(pos.c).toEqual([0, 0]);
    expect(pos.a[1]).toBeGreaterThanOrEqual(2);
    expect(pos.b[1]).toBeGreaterThanOrEqual(2);
  });
  it('nunca sobrepõe caixas', () => {
    const r = resolve([...page, { id: 'd', type: 'novo-teste', size: 's', w: 1, h: 1, x: 1, y: 0 }], 4);
    const cells = new Set<string>();
    for (const b of r) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const k = `${x},${y}`; expect(cells.has(k)).toBe(false); cells.add(k); }
  });
  it('encaixa na célula mais próxima, dentro das colunas', () => {
    expect(snapCell(130, 70, 90, 90, 2, 4)).toEqual({ x: 1, y: 1 });
    expect(snapCell(1000, -40, 90, 90, 2, 4)).toEqual({ x: 2, y: 0 });
  });
  it('move e muda o tamanho com botões, dentro dos limites', () => {
    const moved = moveBy(page, 'a', 0, 1, 4);
    expect(moved.find((p) => p.id === 'a')!.y).toBe(1);
    const grown = resizeBy(page, 'a', 5, 5, 4);
    const a = grown.find((p) => p.id === 'a')!;
    expect([a.w, a.h]).toEqual([4, 2]);
    const shrunk = resizeTo(page, 'c', 1, 1, 4);
    expect(shrunk.find((p) => p.id === 'c')!.w).toBe(1);
    expect(spanOf({ id: 'q', type: 'novo-teste', size: 'l', w: 9, h: 9 }, 4)).toEqual([4, 2]);
  });
  it('encontra o primeiro espaço livre e descreve a posição', () => {
    expect(firstFree(page, 4, 2, 1)).toEqual({ x: 0, y: 3 });
    expect(firstFree([], 4, 4, 2)).toEqual({ x: 0, y: 0 });
    expect(describeBox({ x: 1, y: 2, w: 2, h: 1 }, 4)).toBe('Coluna 2 de 4, linha 3, 2 por 1 células');
  });
  it('normaliza pela ordem de leitura e grava o tamanho antigo', () => {
    const n = normalize(resolve(page, 4));
    expect(n.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(n[2].size).toBe('l');
  });
  it('desfaz e refaz, e uma mudança nova apaga o que se podia refazer', () => {
    let h = emptyHistory<number>(3);
    h = record(h, 1); h = record(h, 2); h = record(h, 3); h = record(h, 4);
    expect(h.past).toEqual([2, 3, 4]);
    const u = undo(h, 5)!;
    expect(u.value).toBe(4);
    const r = redo(u.h, 4)!;
    expect(r.value).toBe(5);
    expect(record(u.h, 9).future).toEqual([]);
    expect(undo(emptyHistory<number>(), 1)).toBeNull();
  });
  it('reconhece as grelhas propostas', () => {
    expect(gridOf(4, 6)).toBe('4x6');
    expect(gridOf(6, 8)).toBe('6x8');
    expect(gridOf(0, 0)).toBe('auto');
    expect(gridOf(3, 5)).toBe('auto');
  });
});

const flush = () => new Promise((r) => setTimeout(r, 0));
describe('fontes de dados partilhadas', () => {
  const clock = () => {
    let now = 1000;
    const timers = new Map<number, () => void>();
    let id = 0;
    return {
      t: { setInterval: (f: () => void) => { timers.set(++id, f); return id; }, clearInterval: (x: unknown) => { timers.delete(x as number); }, now: () => now },
      timers, advance: (ms: number) => { now += ms; timers.forEach((f) => f()); },
    };
  };
  it('um só temporizador e uma só leitura para vários widgets da mesma fonte', async () => {
    const c = clock();
    const f = createFontes(c.t);
    const read = jest.fn(async () => 42);
    const seen: (number | undefined)[] = [];
    const off1 = f.subscribe('agenda', read, 60000, (s) => seen.push(s.value as number));
    const off2 = f.subscribe('agenda', read, 60000, () => {});
    await flush();
    expect(read).toHaveBeenCalledTimes(1);
    expect(f.timers()).toBe(1);
    expect(seen).toContain(42);
    off1();
    expect(f.timers()).toBe(1);
    off2();
    expect(f.timers()).toBe(0);
  });
  it('pára em segundo plano e relê o que ficou velho ao voltar', async () => {
    const c = clock();
    const f = createFontes(c.t);
    const read = jest.fn(async () => 'ok');
    f.subscribe('tempo', read, 1000, () => {});
    await flush();
    f.setActive(false);
    expect(f.timers()).toBe(0);
    c.advance(5000);
    f.setActive(true);
    expect(f.timers()).toBe(1);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it('guarda o erro sem perder o último valor', async () => {
    const c = clock();
    const f = createFontes(c.t);
    let fail = false;
    f.subscribe('x', async () => { if (fail) throw new Error('sem rede'); return 1; }, 0, () => {});
    await flush();
    fail = true;
    await f.refresh('x');
    expect(f.peek('x')).toMatchObject({ value: 1, error: 'sem rede' });
  });
});

describe('calculadora do widget', () => {
  it('respeita a prioridade das operações, vírgula e percentagem', () => {
    expect(evaluate('2+3×4')).toBe(14);
    expect(evaluate('10÷4')).toBe(2.5);
    expect(evaluate('12,5−0,5')).toBe(12);
    expect(evaluate('200×10%')).toBe(20);
    expect(evaluate('−5+2')).toBe(-3);
    expect(evaluate('1÷0')).toBeNull();
    expect(evaluate('2+')).toBeNull();
  });
  it('formata em português e reage às teclas como uma calculadora de bolso', () => {
    expect(fmtCalc(1234567.5)).toBe('1 234 567,5');
    expect(fmtCalc(-3)).toBe('−3');
    let e = '';
    for (const k of ['1', '+', '×', '2', ',', ',', '5', '='] as const) e = press(e, k);
    expect(e).toBe('2,5');
    expect(press('', ',')).toBe('0,');
    expect(press('12', '⌫')).toBe('1');
    expect(press('12', 'C')).toBe('');
  });
});

describe('céu calculado no telefone', () => {
  it('fase da lua em datas conhecidas', () => {
    expect(moonPhase(Date.UTC(2024, 3, 8, 18, 20)).name).toBe('Lua nova');
    expect(moonPhase(Date.UTC(2024, 3, 23, 23, 49)).name).toBe('Lua cheia');
    expect(moonPhase(Date.UTC(2024, 3, 23, 23, 49)).illumination).toBeGreaterThan(0.97);
    const d = daysToFullMoon(Date.UTC(2024, 3, 20, 23, 49));
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThan(4);
  });
  it('nascer e pôr do sol em Luanda, em Dezembro', () => {
    const day = Date.UTC(2026, 11, 29, 12);
    const s = sunTimes(day, -8.8383, 13.2344);
    const utcMin = (t: number) => new Date(t).getUTCHours() * 60 + new Date(t).getUTCMinutes();
    // Luanda (UTC+1): nascer perto das 05:45 e pôr perto das 18:15, hora local.
    expect(Math.abs(utcMin(s.sunrise!) - (4 * 60 + 45))).toBeLessThan(15);
    expect(Math.abs(utcMin(s.sunset!) - (17 * 60 + 15))).toBeLessThan(15);
    expect(dayProgress(s.noon, s)).toBeCloseTo(0.5, 1);
    expect(dayProgress(s.sunrise! - 60000, s)).toBeNull();
  });
  it('dias e noites polares', () => {
    expect(sunTimes(Date.UTC(2026, 5, 21, 12), 78, 15).polar).toBe('dia');
    expect(sunTimes(Date.UTC(2026, 11, 21, 12), 78, 15).polar).toBe('noite');
  });
});
