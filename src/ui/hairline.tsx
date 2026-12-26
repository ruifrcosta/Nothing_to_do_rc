import React from 'react';
import { Animated, View } from 'react-native';
import { usePlay } from './motion';

/*
 * Ícones de traço fino do NOTHING (estilo hairline): um só traço, sem preenchimento, desenhados com Views
 * numa grelha de 24 unidades. O único elemento cheio é um ponto pequeno na cor de destaque, o motivo do NOTHING.
 * Cada ícone tem uma animação curta (até 280 ms, ease-out) quando aparece ou quando o gatilho muda:
 * uma peça roda, acena, aparece, desliza ou abre. Com menos movimento, fica parado.
 */

type Prim =
  | { t: 'l'; x1: number; y1: number; x2: number; y2: number; acc?: boolean }
  | { t: 'c'; cx: number; cy: number; r: number; acc?: boolean }
  | { t: 'r'; x: number; y: number; w: number; h: number; rad: number }
  | { t: 'a'; cx: number; cy: number; r: number; start: number; quarters: 1 | 2 | 3 }
  | { t: 'd'; cx: number; cy: number; r: number };

type Anim = 'pulse' | 'rotate' | 'tick' | 'slide' | 'drop' | 'flip' | 'draw' | 'eq';

export type HairDef = { s: Prim[]; m?: Prim[]; anim: Anim; pivot?: [number, number]; amt?: number };

const L = (x1: number, y1: number, x2: number, y2: number, acc?: boolean): Prim => ({ t: 'l', x1, y1, x2, y2, acc });
const C = (cx: number, cy: number, r: number, acc?: boolean): Prim => ({ t: 'c', cx, cy, r, acc });
const R = (x: number, y: number, w: number, h: number, rad = 2): Prim => ({ t: 'r', x, y, w, h, rad });
const A = (cx: number, cy: number, r: number, start: number, quarters: 1 | 2 | 3): Prim => ({ t: 'a', cx, cy, r, start, quarters });
const D = (cx: number, cy: number, r = 1.4): Prim => ({ t: 'd', cx, cy, r });
/** Linha quebrada: liga os pontos dados em pares (x, y). */
const P = (...pts: number[]): Prim[] => {
  const out: Prim[] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) out.push(L(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]));
  return out;
};

const sliders: HairDef = {
  s: [L(4, 7, 7, 7), L(11, 7, 20, 7), L(4, 12, 13, 12), L(17, 12, 20, 12), L(4, 17, 6, 17), L(10, 17, 20, 17)],
  m: [C(9, 7, 2), C(15, 12, 2), C(8, 17, 2)], anim: 'pulse',
};

/** Ícones por id de módulo do NOTHING, mais alguns de interface. */
export const HAIRLINE: Record<string, HairDef> = {
  assistant: { s: [C(12, 12, 8.5), D(18, 6, 1.4)], m: [L(12, 8, 12, 16), L(8, 12, 16, 12)], anim: 'rotate', pivot: [12, 12], amt: 90 },
  music: { s: [], m: [C(7.5, 17, 2.5), L(10, 17, 10, 5.5), L(10, 5.5, 18, 4), L(18, 4, 18, 15), C(15.5, 15, 2.5), D(14, 4.8, 1.1)], anim: 'tick', pivot: [12, 12], amt: -10 },
  audio: { s: [R(3, 9, 18, 11, 3), L(6.5, 12.5, 10, 12.5), L(6.5, 16.5, 10, 16.5), L(7, 9, 15, 4), D(15, 4, 1.2)], m: [C(15.5, 14.5, 2.8)], anim: 'pulse', pivot: [15.5, 14.5] },
  streaming: { s: [R(3, 5, 18, 13, 3), L(9, 21, 15, 21)], m: [L(10.5, 8.8, 10.5, 14.2), L(10.5, 8.8, 15, 11.5), L(10.5, 14.2, 15, 11.5)], anim: 'slide', pivot: [12, 11.5], amt: 2.5 },
  reading: { s: P(12, 6.5, 4, 5, 4, 18, 12, 19.5).concat([L(12, 6.5, 12, 19.5)]), m: P(12, 6.5, 20, 5, 20, 18, 12, 19.5), anim: 'flip', pivot: [12, 12] },
  bible: { s: [R(5, 3, 14, 18, 2), L(8, 21, 8, 18.5)], m: [L(12, 7, 12, 15), L(9, 10, 15, 10)], anim: 'draw', pivot: [12, 11] },
  news: { s: [R(3, 4, 18, 16, 2.5), L(6.5, 12, 17.5, 12), L(6.5, 15.5, 17.5, 15.5), D(16.5, 8.3, 1.2)], m: [L(6.5, 8.3, 13, 8.3)], anim: 'slide', pivot: [12, 8], amt: -2.5 },
  motivation: { s: [L(3, 19.5, 21, 19.5), ...P(3, 19.5, 10, 8, 14, 14, 16.5, 10.5, 21, 19.5), L(10, 8, 10, 3)], m: [L(10, 3, 14.5, 4.5), L(14.5, 4.5, 10, 6), D(14.5, 4.5, 0.9)], anim: 'tick', pivot: [10, 4.5], amt: 14 },
  workout: { s: [], m: [L(7, 12, 17, 12), R(4, 8, 3, 8, 1), R(17, 8, 3, 8, 1), L(2.5, 10.5, 2.5, 13.5), L(21.5, 10.5, 21.5, 13.5)], anim: 'tick', pivot: [12, 12], amt: -12 },
  maps: { s: [L(8, 21.5, 16, 21.5)], m: [A(12, 9.5, 6, 225, 3), L(7.76, 13.74, 12, 20), L(16.24, 13.74, 12, 20), D(12, 9.5, 1.6)], anim: 'drop', pivot: [12, 12], amt: 3.5 },
  calendar: { s: [R(3.5, 5, 17, 15.5, 3), L(3.5, 10, 20.5, 10), L(8, 3, 8, 7), L(16, 3, 16, 7)], m: [D(12, 15, 1.7)], anim: 'pulse', pivot: [12, 15] },
  mail: { s: [R(3, 5.5, 18, 13, 2.5)], m: [L(3.8, 7.2, 12, 13), L(12, 13, 20.2, 7.2)], anim: 'drop', pivot: [12, 10], amt: 2 },
  browser: { s: [C(12, 12, 8.5), L(3.5, 12, 20.5, 12)], m: [R(8, 3.5, 8, 17, 4)], anim: 'flip', pivot: [12, 12] },
  ponto: { s: [], m: [C(9, 10, 4.5), C(15, 10, 4.5), C(12, 15, 4.5), D(12, 11.7, 1.1)], anim: 'rotate', pivot: [12, 11.7], amt: 120 },
  chat: { s: [R(3, 4.5, 18, 12.5, 4), L(7, 17, 6.5, 20.5), L(6.5, 20.5, 11, 17)], m: [D(8, 10.75, 1.1), D(12, 10.75, 1.1), D(16, 10.75, 1.1)], anim: 'pulse', pivot: [12, 10.75] },
  catalog: { s: [...P(8, 7, 3.5, 12, 8, 17), ...P(16, 7, 20.5, 12, 16, 17)], m: [L(13.5, 6, 10.5, 18)], anim: 'tick', pivot: [12, 12], amt: 18 },
  tasks: { s: [R(4, 4, 16, 16, 4)], m: [L(8, 12.2, 11, 15), L(11, 15, 16.5, 9)], anim: 'draw', pivot: [12, 12] },
  notes: { s: [R(5, 3, 14, 18, 2.5), D(8.5, 6.5, 0.9)], m: [L(8.5, 10, 15.5, 10), L(8.5, 13.5, 15.5, 13.5), L(8.5, 17, 12.5, 17)], anim: 'slide', pivot: [12, 13.5], amt: -2.5 },
  wallet: { s: [R(3, 6, 18, 13, 3), L(6, 6, 16, 3), L(16, 3, 17, 6)], m: [R(14, 10.5, 7, 5, 2.5), D(16.5, 13, 1)], anim: 'slide', pivot: [17, 13], amt: 2.5 },
  pdf: { s: [L(6, 3, 14, 3), L(14, 3, 18, 7), L(18, 7, 18, 21), L(18, 21, 6, 21), L(6, 21, 6, 3), L(14, 3, 14, 7), L(14, 7, 18, 7), D(9, 8, 1)], m: [L(9, 12, 15, 12), L(9, 15.5, 15, 15.5)], anim: 'draw', pivot: [12, 14] },
  sound: { s: [L(4, 20, 20, 20)], m: [L(6, 10, 6, 17), L(10, 5, 10, 17), L(14, 8, 14, 17), L(18, 11.5, 18, 17), D(10, 3, 1)], anim: 'eq', pivot: [12, 12] },
  settings: sliders,
  central: { ...sliders, s: [R(3, 3, 18, 18, 5), L(6.5, 9, 8, 9), L(12, 9, 17.5, 9), L(6.5, 15, 13, 15), L(17, 15, 17.5, 15)], m: [C(10, 9, 2), C(15, 15, 2)] },
  // Interface
  search: { s: [L(15.2, 15.2, 20, 20)], m: [C(10.5, 10.5, 6.2)], anim: 'pulse', pivot: [10.5, 10.5] },
  add: { s: [], m: [L(12, 5, 12, 19), L(5, 12, 19, 12)], anim: 'rotate', pivot: [12, 12], amt: 90 },
  close: { s: [], m: [L(6, 6, 18, 18), L(18, 6, 6, 18)], anim: 'rotate', pivot: [12, 12], amt: 90 },
  play: { s: [], m: [L(8, 5, 8, 19), L(8, 5, 19, 12), L(8, 19, 19, 12)], anim: 'slide', pivot: [12, 12], amt: 2 },
  pause: { s: [], m: [L(9, 5, 9, 19), L(15, 5, 15, 19)], anim: 'eq', pivot: [12, 12] },
  share: { s: [...P(8, 10, 5, 10, 5, 20, 19, 20, 19, 10, 16, 10)], m: [L(12, 3.5, 12, 14), L(8.5, 7, 12, 3.5), L(12, 3.5, 15.5, 7)], anim: 'drop', pivot: [12, 9], amt: -2.5 },
  heart: { s: [], m: [A(8.5, 9, 4, 270, 2), A(15.5, 9, 4, 270, 2), L(4.5, 9, 12, 19), L(19.5, 9, 12, 19)], anim: 'pulse', pivot: [12, 12] },
  more: { s: [], m: [D(6, 12, 1.5), D(12, 12, 1.5), D(18, 12, 1.5)], anim: 'slide', pivot: [12, 12], amt: -2 },
  check: { s: [], m: [L(5, 12.5, 10, 17.5), L(10, 17.5, 19, 7)], anim: 'draw', pivot: [12, 12] },
  back: { s: [], m: [L(15, 5, 8, 12), L(8, 12, 15, 19)], anim: 'slide', pivot: [12, 12], amt: 2.5 },
  eye: { s: [A(12, 19, 10, 315, 1), A(12, 5, 10, 135, 1)], m: [C(12, 12, 2.6)], anim: 'pulse', pivot: [12, 12] },
  keyboard: { s: [R(2.5, 6, 19, 12, 2.5), L(8, 15, 16, 15)], m: [D(6, 9.5, 0.9), D(9.3, 9.5, 0.9), D(12.6, 9.5, 0.9), D(15.9, 9.5, 0.9), D(19, 9.5, 0.9)], anim: 'slide', pivot: [12, 9.5], amt: -2 },
};

/** Outros nomes para os mesmos ícones (ids de apps novas ou nomes em português). */
const ALIAS: Record<string, string> = {
  fdaie: 'assistant', radio: 'audio', filmes: 'streaming', video: 'streaming', livros: 'reading', books: 'reading',
  biblia: 'bible', noticias: 'news', treino: 'workout', gym: 'workout', mapa: 'maps', agenda: 'calendar', correio: 'mail',
  navegador: 'browser', temas: 'ponto', themes: 'ponto', conversas: 'chat', apis: 'catalog', tarefas: 'tasks', taskme: 'tasks',
  todo: 'tasks', notas: 'notes', carteira: 'wallet', finance: 'wallet', financas: 'wallet', som: 'sound', soundcenter: 'sound',
  audiocenter: 'sound', equalizer: 'sound', definicoes: 'settings', pdfme: 'pdf', teclado: 'keyboard',
};

export const hairlineFor = (id?: string | null): HairDef | undefined => (id ? HAIRLINE[id] ?? HAIRLINE[ALIAS[id] ?? ''] : undefined);
export const hasHairline = (id?: string | null) => !!hairlineFor(id);

type Ctx = { k: number; sw: number; color: string; accent: string; ox: number; oy: number };

function draw(p: Prim, i: number, c: Ctx, extra?: object): React.ReactElement {
  const { k, sw, ox, oy } = c;
  if (p.t === 'l') {
    const dx = (p.x2 - p.x1) * k, dy = (p.y2 - p.y1) * k;
    const len = Math.hypot(dx, dy) + sw;
    const mx = ((p.x1 + p.x2) / 2) * k + ox, my = ((p.y1 + p.y2) / 2) * k + oy;
    const ang = Math.atan2(dy, dx);
    const style = { position: 'absolute' as const, left: mx - len / 2, top: my - sw / 2, width: len, height: sw, borderRadius: sw / 2, backgroundColor: p.acc ? c.accent : c.color };
    if (extra) return <Animated.View key={i} style={[style, { transform: [{ rotate: `${ang}rad` }, extra] }]} />;
    return <View key={i} style={[style, { transform: [{ rotate: `${ang}rad` }] }]} />;
  }
  if (p.t === 'c' || p.t === 'a') {
    const rr = p.r * k + sw / 2;
    const base = { position: 'absolute' as const, left: p.cx * k + ox - rr, top: p.cy * k + oy - rr, width: rr * 2, height: rr * 2, borderRadius: rr, borderWidth: sw };
    if (p.t === 'c') return <View key={i} style={{ ...base, borderColor: p.acc ? c.accent : c.color }} />;
    const on = (n: number) => (p.quarters > n ? c.color : 'transparent');
    // Cada lado da borda cobre 90 graus centrados no topo, direita, baixo e esquerda; roda para começar em start.
    return <View key={i} style={{ ...base, borderTopColor: on(0), borderRightColor: on(1), borderBottomColor: on(2), borderLeftColor: 'transparent', transform: [{ rotate: `${p.start + 45}deg` }] }} />;
  }
  if (p.t === 'r') {
    return <View key={i} style={{ position: 'absolute', left: p.x * k + ox - sw / 2, top: p.y * k + oy - sw / 2, width: p.w * k + sw, height: p.h * k + sw, borderRadius: p.rad * k + sw / 2, borderWidth: sw, borderColor: c.color }} />;
  }
  const r = Math.max(p.r * k, sw * 0.9);
  return <View key={i} style={{ position: 'absolute', left: p.cx * k + ox - r, top: p.cy * k + oy - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: c.accent }} />;
}

/**
 * Ícone de traço fino. Anima ao aparecer (autoPlay) e sempre que play muda, por exemplo um contador de toques.
 * Sem ícone para o id dado, devolve null, para o chamador mostrar o ícone antigo.
 */
export function HairIcon({ id, size = 28, color, accent, play, autoPlay = true, stroke }: { id: string; size?: number; color: string; accent: string; play?: unknown; autoPlay?: boolean; stroke?: number }) {
  const def = hairlineFor(id);
  const p = usePlay(play, 280, autoPlay);
  if (!def) return null;
  const k = size / 24;
  const sw = stroke ?? Math.min(2.2, Math.max(1, 1.3 * k));
  const base: Ctx = { k, sw, color, accent, ox: 0, oy: 0 };
  const [px, py] = def.pivot ?? [12, 12];
  const S = size;
  const group: Ctx = { ...base, ox: S - px * k, oy: S - py * k };
  const amt = def.amt ?? 0;
  let gstyle: any = {};
  let staticStyle: any = undefined;
  const eqFrom = [0.35, 0.75, 0.5, 0.9, 0.6];
  switch (def.anim) {
    case 'pulse': gstyle = { opacity: p, transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }; break;
    case 'rotate': gstyle = { transform: [{ rotate: p.interpolate({ inputRange: [0, 1], outputRange: [`${-amt}deg`, '0deg'] }) }] }; break;
    case 'tick': gstyle = { transform: [{ rotate: p.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', `${amt}deg`, '0deg'] }) }] }; break;
    case 'slide': gstyle = { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }), transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [-amt * k, 0] }) }] }; break;
    case 'drop': gstyle = { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }), transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-amt * k, 0] }) }] }; break;
    case 'flip': gstyle = { transform: [{ scaleX: p.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }] }; break;
    case 'draw':
      gstyle = { opacity: p, transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] };
      staticStyle = { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) };
      break;
    case 'eq': break;
  }
  const moving = def.m ?? [];
  return (
    <View style={{ width: size, height: size }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, staticStyle]}>
        {def.s.map((x, i) => draw(x, i, base))}
      </Animated.View>
      {moving.length > 0 && (
        <Animated.View style={[{ position: 'absolute', left: px * k - S, top: py * k - S, width: S * 2, height: S * 2 }, gstyle]}>
          {moving.map((x, i) => def.anim === 'eq' && x.t === 'l'
            ? draw(x, i, group, { scaleX: p.interpolate({ inputRange: [0, 1], outputRange: [eqFrom[i % eqFrom.length], 1] }) })
            : draw(x, i, group))}
        </Animated.View>
      )}
    </View>
  );
}
