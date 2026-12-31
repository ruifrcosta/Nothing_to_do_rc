import { mix } from '../temas/cor';
import { aleatorio } from '../temas/personalizado';
import type { Receita } from './modelo';

/*
 * Plano de um fundo gerado: formas simples em unidades (largura 1000, altura pela proporção do ecrã). O Android
 * escala-o para os píxeis reais; o SVG usa as mesmas unidades. Lógica pura e determinista.
 */

export const LARGURA_PLANO = 1000;

export type Paragem = { pos: number; cor: string; a: number };
export type Gradiente =
  | { k: 'linear'; x0: number; y0: number; x1: number; y1: number; paragens: Paragem[] }
  | { k: 'radial'; cx: number; cy: number; r: number; paragens: Paragem[] };

export type Forma =
  | { k: 'c'; x: number; y: number; r: number; cor: string; a: number }
  | { k: 'r'; x: number; y: number; w: number; h: number; raio: number; cor: string; a: number }
  /** Anel (só contorno). */
  | { k: 'anel'; x: number; y: number; r: number; espessura: number; cor: string; a: number }
  /** Grelha regular de pontos com opacidade de aTopo (em y0) até aFundo (em y1). */
  | { k: 'grelha'; passo: number; raio: number; y0: number; y1: number; aTopo: number; aFundo: number; cor: string }
  /** Segmento de recta (só traço). */
  | { k: 'linha'; x0: number; y0: number; x1: number; y1: number; espessura: number; cor: string; a: number }
  /** Arco de circunferência, de `de` a `ate` graus (0 é às 3 horas, sentido dos ponteiros), contínuo ou tracejado. */
  | { k: 'arco'; x: number; y: number; r: number; de: number; ate: number; espessura: number; tracejado: number; cor: string; a: number }
  /** Polígono cheio: pontos x, y seguidos. */
  | { k: 'poli'; pts: number[]; cor: string; a: number }
  /** Bloco de pontos (matriz pequena), com o canto superior esquerdo em x, y. */
  | { k: 'matriz'; x: number; y: number; cols: number; rows: number; passo: number; raio: number; cor: string; a: number };

export type Plano = { w: number; h: number; fundo: string; gradientes: Gradiente[]; formas: Forma[]; grao: { alfa: number; semente: number } | null };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const r2 = (v: number) => Math.round(v * 100) / 100;

/* ---------------------------------------------------------------- motivos da marca FDE/AI */

/** Mira (+): dois traços que se cruzam em x, y. */
function mira(x: number, y: number, t: number, e: number, cor: string, a: number): Forma[] {
  return [
    { k: 'linha', x0: r2(x - t), y0: r2(y), x1: r2(x + t), y1: r2(y), espessura: e, cor, a },
    { k: 'linha', x0: r2(x), y0: r2(y - t), x1: r2(x), y1: r2(y + t), espessura: e, cor, a },
  ];
}

/** Canto de enquadramento em L: `dx` e `dy` dizem para onde abrem as pernas (1 ou -1). */
function canto(x: number, y: number, t: number, e: number, dx: number, dy: number, cor: string, a: number): Forma[] {
  return [
    { k: 'linha', x0: r2(x), y0: r2(y), x1: r2(x + dx * t), y1: r2(y), espessura: e, cor, a },
    { k: 'linha', x0: r2(x), y0: r2(y), x1: r2(x), y1: r2(y + dy * t), espessura: e, cor, a },
  ];
}

/** Uma barra inclinada (paralelogramo de cortes horizontais) com a base em x, y, como a barra de FDE/AI. */
export const INCLINACAO_BARRA = Math.tan((22 * Math.PI) / 180);
function barra(x: number, y: number, largura: number, altura: number, cor: string, a: number): Forma {
  const d = altura * INCLINACAO_BARRA;
  return { k: 'poli', pts: [x, y, x + largura, y, x + largura + d, y - altura, x + d, y - altura].map(r2), cor, a };
}

/** Três barras (///) com a base em x, y. Devolve as formas e a largura ocupada. */
export function tresBarras(x: number, y: number, altura: number, cor: string, a: number): { formas: Forma[]; largura: number } {
  const l = altura * 0.26, passo = l * 1.9;
  return { formas: [0, 1, 2].map((i) => barra(x + i * passo, y, l, altura, cor, a)), largura: r2(2 * passo + l + altura * INCLINACAO_BARRA) };
}

/** Linhas da grelha técnica (verticais e horizontais) com este passo. */
function linhasGrelha(w: number, h: number, passo: number, e: number, cor: string, a: number, x0 = 0, y0 = 0): Forma[] {
  const out: Forma[] = [];
  for (let x = x0; x <= w; x += passo) out.push({ k: 'linha', x0: r2(x), y0: 0, x1: r2(x), y1: h, espessura: e, cor, a });
  for (let y = y0; y <= h; y += passo) out.push({ k: 'linha', x0: 0, y0: r2(y), x1: w, y1: r2(y), espessura: e, cor, a });
  return out;
}

/** Plano de uma receita para um ecrã com esta proporção (altura a dividir pela largura). */
export function planoFundo(r: Receita, proporcao = 2.1667): Plano {
  const w = LARGURA_PLANO;
  const h = Math.round(w * Math.max(1, Math.min(3, proporcao || 2.1667)));
  const rnd = aleatorio(r.semente + 1);
  const d = r.densidade;
  const plano: Plano = { w, h, fundo: r.fundo, gradientes: [], formas: [], grao: null };
  const grao = (base: number) => { const a = r2(base + r.grao * 0.08); if (a > 0.005) plano.grao = { alfa: a, semente: r.semente }; };

  switch (r.tipo) {
    case 'amoled':
      plano.fundo = '#000000';
      return plano;

    case 'grelha': {
      // Grelha técnica: linhas finas, miras nalgumas intersecções, um círculo na cor de destaque com um anel
      // tracejado à volta e uma matriz de pontos pequena em baixo.
      const passo = r2(lerp(200, 110, d));
      const ox = r2(rnd() * passo), oy = r2(rnd() * passo);
      plano.formas.push(...linhasGrelha(w, h, passo, 1.4, r.tinta, 0.55, ox, oy));
      const cx = r2(lerp(0.55, 0.72, rnd()) * w), cy = r2(lerp(0.28, 0.38, rnd()) * h), rr = r2(w * lerp(0.17, 0.22, rnd()));
      plano.formas.push({ k: 'arco', x: cx, y: cy, r: r2(rr * 1.75), de: 0, ate: 360, espessura: 1.6, tracejado: 10, cor: r.tinta, a: 1 });
      plano.formas.push({ k: 'c', x: cx, y: cy, r: rr, cor: r.destaque, a: 1 });
      plano.formas.push(...mira(r2(cx - rr * 1.75), cy, 26, 3, r.destaque, 1));
      const nx = Math.floor((w - ox) / passo), ny = Math.floor((h - oy) / passo);
      for (let i = 0; i < 4; i++) {
        const gx = ox + (1 + Math.floor(rnd() * Math.max(1, nx - 1))) * passo, gy = oy + (1 + Math.floor(rnd() * Math.max(1, ny - 1))) * passo;
        plano.formas.push(...mira(r2(gx), r2(gy), 22, 3, r.tinta, 1));
      }
      plano.formas.push({ k: 'matriz', x: r2(w * 0.08), y: r2(h * 0.78), cols: 6, rows: 4, passo: 22, raio: 3, cor: r.tinta, a: 1 });
      grao(0);
      return plano;
    }

    case 'faixa': {
      // Grelha fina e uma faixa horizontal na cor de destaque, como a barra que atravessa os olhos nas peças da
      // marca; cantos de enquadramento e três barras pequenas.
      const passo = r2(lerp(160, 80, d));
      plano.gradientes.push({ k: 'linear', x0: 0, y0: 0, x1: 0, y1: h, paragens: [{ pos: 0, cor: r.fundo2, a: 0.7 }, { pos: 0.5, cor: r.fundo, a: 0 }] });
      plano.formas.push(...linhasGrelha(w, h, passo, 1, r.tinta, 0.4));
      const fy = r2(h * lerp(0.3, 0.42, rnd())), fh = r2(h * 0.045), fx = r2(w * lerp(0.06, 0.24, rnd()));
      plano.formas.push({ k: 'r', x: fx, y: fy, w: r2(w - fx), h: fh, raio: 0, cor: r.destaque, a: 1 });
      plano.formas.push({ k: 'r', x: r2(fx - w * 0.05), y: fy, w: r2(w * 0.025), h: fh, raio: 0, cor: r.destaque, a: 0.55 });
      const m = r2(w * 0.07), t = r2(w * 0.08);
      plano.formas.push(...canto(m, r2(h * 0.08), t, 4, 1, 1, r.destaque, 1));
      plano.formas.push(...canto(r2(w - m), r2(h * 0.66), t, 4, -1, -1, r.destaque, 1));
      plano.formas.push(...mira(r2(w * 0.82), r2(h * 0.16), 26, 2.4, r.tinta, 1), ...mira(r2(w * 0.18), r2(h * 0.56), 26, 2.4, r.tinta, 1));
      const b = tresBarras(m, r2(h * 0.9), r2(h * 0.022), r.destaque, 1);
      plano.formas.push(...b.formas);
      grao(0.01);
      return plano;
    }

    case 'desenho': {
      // Desenho técnico: arcos concêntricos de um centro fora do ecrã, linhas de construção, uma matriz de pontos,
      // miras de cota e um ponto na cor de destaque onde as linhas se cruzam.
      const cx = r2(w * lerp(0.85, 1.05, rnd())), cy = r2(h * lerp(0.3, 0.42, rnd()));
      const n = Math.round(lerp(3, 6, d));
      for (let i = 0; i < n; i++) {
        const raio = r2(w * (0.32 + i * 0.16));
        plano.formas.push({ k: 'arco', x: cx, y: cy, r: raio, de: 90, ate: 270, espessura: i === 1 ? 2.2 : 1.4, tracejado: i % 2 ? 0 : 8, cor: r.tinta, a: 1 });
      }
      plano.formas.push({ k: 'linha', x0: 0, y0: cy, x1: w, y1: cy, espessura: 1.4, cor: r.tinta, a: 0.9 });
      plano.formas.push({ k: 'linha', x0: r2(cx - w * 0.32), y0: 0, x1: r2(cx - w * 0.32), y1: h, espessura: 1.4, cor: r.tinta, a: 0.9 });
      plano.formas.push({ k: 'linha', x0: r2(w * 0.05), y0: r2(cy + w * 0.9), x1: cx, y1: cy, espessura: 1.4, cor: r.tinta, a: 0.9 });
      plano.formas.push({ k: 'c', x: r2(cx - w * 0.32), y: cy, r: r2(w * 0.022), cor: r.destaque, a: 1 });
      plano.formas.push({ k: 'arco', x: r2(cx - w * 0.32), y: cy, r: r2(w * 0.05), de: 0, ate: 360, espessura: 2, tracejado: 0, cor: r.destaque, a: 1 });
      plano.formas.push({ k: 'matriz', x: r2(w * 0.1), y: r2(h * 0.12), cols: 7, rows: 9, passo: 24, raio: 3, cor: r.tinta, a: 1 });
      plano.formas.push(...mira(r2(w * 0.18), r2(h * 0.62), 24, 2, r.tinta, 1), ...mira(r2(w * 0.7), r2(h * 0.8), 24, 2, r.tinta, 1));
      plano.formas.push({ k: 'r', x: r2(w * 0.1), y: r2(h * 0.86), w: r2(w * 0.12), h: 5, raio: 0, cor: r.destaque, a: 1 });
      grao(0);
      return plano;
    }

    case 'barras': {
      // As três barras (///) em fila, discretas, e um grupo na cor de destaque.
      const alt = r2(lerp(110, 60, d));
      const g = tresBarras(0, 0, alt, r.tinta, 1);
      const px = r2(g.largura + alt * 0.9), py = r2(alt * 2.1);
      const cols = Math.ceil(w / px) + 1, rows = Math.ceil(h / py) + 1;
      const destaque = { c: Math.floor(lerp(0.2, 0.7, rnd()) * (cols - 1)), l: Math.floor(lerp(0.15, 0.4, rnd()) * rows) };
      for (let l = 0; l < rows; l++) {
        const desvio = l % 2 ? px / 2 : 0;
        for (let c = -1; c < cols; c++) {
          const on = l === destaque.l && c === destaque.c;
          // Mais apagadas para baixo, onde ficam a barra de apps e os widgets.
          plano.formas.push(...tresBarras(r2(c * px + desvio), r2(alt + l * py), alt, on ? r.destaque : r.tinta, on ? 1 : r2(0.9 - (l / rows) * 0.6)).formas);
        }
      }
      grao(0);
      return plano;
    }

    case 'gradiente': {
      const cx = r2(lerp(0.2, 0.8, rnd()) * w), cy = r2(lerp(0.12, 0.38, rnd()) * h);
      plano.gradientes.push({ k: 'radial', cx, cy, r: r2(h * 0.75), paragens: [{ pos: 0, cor: r.destaque, a: 0.55 }, { pos: 0.55, cor: r.destaque, a: 0.12 }, { pos: 1, cor: r.destaque, a: 0 }] });
      plano.gradientes.push({ k: 'radial', cx: r2(w - cx), cy: r2(h * lerp(0.7, 0.95, rnd())), r: r2(h * 0.6), paragens: [{ pos: 0, cor: r.fundo2, a: 0.9 }, { pos: 1, cor: r.fundo2, a: 0 }] });
      // Escurece a parte de baixo, onde ficam a barra de apps e os widgets.
      plano.gradientes.push({ k: 'linear', x0: 0, y0: r2(h * 0.55), x1: 0, y1: h, paragens: [{ pos: 0, cor: r.fundo, a: 0 }, { pos: 1, cor: r.fundo, a: 0.6 }] });
      grao(0.05);
      return plano;
    }

    case 'pontos': {
      const passo = r2(lerp(64, 26, d));
      plano.gradientes.push({ k: 'linear', x0: 0, y0: 0, x1: 0, y1: r2(h * 0.5), paragens: [{ pos: 0, cor: r.fundo2, a: 1 }, { pos: 1, cor: r.fundo2, a: 0 }] });
      plano.formas.push({ k: 'grelha', passo, raio: r2(passo * 0.11), y0: 0, y1: h, aTopo: 1, aFundo: 0.15, cor: r.tinta });
      // Alguns pontos de destaque alinhados com a grelha, na metade de cima.
      const cols = Math.floor(w / passo), rows = Math.floor((h * 0.5) / passo);
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const cx = Math.floor(rnd() * cols), cy = 2 + Math.floor(rnd() * Math.max(1, rows - 2));
        plano.formas.push({ k: 'c', x: r2(passo / 2 + cx * passo), y: r2(passo / 2 + cy * passo), r: r2(passo * (i === 0 ? 0.26 : 0.16)), cor: r.destaque, a: 1 });
      }
      grao(0);
      return plano;
    }

    case 'linhas': {
      const passo = r2(lerp(96, 38, d));
      const n = Math.floor(h / passo);
      const destaque = Math.floor(n * lerp(0.25, 0.45, rnd()));
      for (let i = 1; i < n; i++) {
        const y = r2(i * passo);
        const x0 = r2(rnd() * w * 0.3);
        const fade = 1 - (i / n) * 0.7;
        plano.formas.push({ k: 'r', x: x0, y, w: r2(w - x0), h: 1.6, raio: 0, cor: r.tinta, a: r2(0.9 * fade) });
        if (i === destaque) plano.formas.push({ k: 'r', x: x0, y: r2(y - 1.2), w: r2(w * 0.34), h: 4, raio: 2, cor: r.destaque, a: 1 });
      }
      grao(0);
      return plano;
    }

    case 'disco': {
      plano.formas.push({ k: 'grelha', passo: r2(w / 26), raio: r2((w / 26) * 0.12), y0: 0, y1: h, aTopo: 0.9, aFundo: 0.9, cor: r.tinta });
      const cx = w * 0.8, cy = h * 0.8;
      plano.formas.push({ k: 'anel', x: r2(cx), y: r2(cy), r: r2(w * 0.62), espessura: r2(w * 0.05), cor: mix(r.destaque, r.fundo, 0.45), a: 1 });
      plano.formas.push({ k: 'c', x: r2(cx), y: r2(cy), r: r2(w * 0.48), cor: r.destaque, a: 1 });
      plano.formas.push({ k: 'c', x: r2(w * 0.16), y: r2(h * 0.22), r: r2(w * 0.035), cor: r.destaque, a: 1 });
      return plano;
    }

    case 'cursor':
    default: {
      // A linha de escrita: traços verticais de alturas variadas assentes numa linha, e o cursor no fim.
      plano.gradientes.push({ k: 'linear', x0: 0, y0: 0, x1: 0, y1: h, paragens: [{ pos: 0, cor: r.fundo2, a: 1 }, { pos: 0.6, cor: r.fundo, a: 1 }, { pos: 1, cor: r.fundo, a: 1 }] });
      const base = r2(h * 0.62);
      const n = Math.round(lerp(8, 22, d));
      const x0 = w * 0.1, x1 = w * 0.86;
      const passo = (x1 - x0) / n;
      const largura = r2(Math.max(5, passo * 0.28));
      for (let i = 0; i < n; i++) {
        const alt = r2(h * lerp(0.012, 0.06, rnd()) * (rnd() < 0.18 ? 0.35 : 1));
        plano.formas.push({ k: 'r', x: r2(x0 + i * passo), y: r2(base - alt), w: largura, h: alt, raio: r2(largura / 2), cor: r.tinta, a: 0.9 });
      }
      const cw = r2(largura * 1.5), ch = r2(h * 0.085);
      plano.formas.push({ k: 'r', x: r2(x1 + passo * 0.2), y: r2(base - ch), w: cw, h: ch, raio: r2(cw / 2), cor: r.destaque, a: 1 });
      plano.formas.push({ k: 'r', x: r2(x0), y: r2(base + h * 0.012), w: r2(x1 - x0 + passo * 0.2 + cw), h: 1.6, raio: 0, cor: r.tinta, a: 0.5 });
      grao(0.02);
      return plano;
    }
  }
}

/** Plano em JSON compacto, para o Android (PontoFundos.apply e preview). */
export const planoJson = (p: Plano) => JSON.stringify(p);

/** Quantas formas desenha a grelha (para limites de desempenho nos testes). */
export function contarPontos(p: Plano): number {
  let n = 0;
  for (const f of p.formas) {
    if (f.k === 'grelha') n += Math.ceil(p.w / f.passo) * Math.ceil((f.y1 - f.y0) / f.passo);
    else if (f.k === 'matriz') n += f.cols * f.rows;
    else n += 1;
  }
  return n;
}
