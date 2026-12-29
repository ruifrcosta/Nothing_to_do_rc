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
  | { k: 'grelha'; passo: number; raio: number; y0: number; y1: number; aTopo: number; aFundo: number; cor: string };

export type Plano = { w: number; h: number; fundo: string; gradientes: Gradiente[]; formas: Forma[]; grao: { alfa: number; semente: number } | null };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const r2 = (v: number) => Math.round(v * 100) / 100;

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
    else n += 1;
  }
  return n;
}
