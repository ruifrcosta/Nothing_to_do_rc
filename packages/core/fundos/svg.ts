import type { Forma, Gradiente, Plano } from './plano';

/*
 * O mesmo plano em SVG, para a web e para as miniaturas fora do Android. As unidades são as do plano; o SVG
 * escala-se sozinho (preserveAspectRatio slice, como um fundo que cobre o ecrã).
 */

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const esc = (s: string) => s.replace(/[^#0-9a-fA-F]/g, '');

function grad(g: Gradiente, id: string): string {
  const stops = g.paragens.map((p) => `<stop offset="${n(p.pos)}" stop-color="${esc(p.cor)}" stop-opacity="${n(p.a)}"/>`).join('');
  return g.k === 'linear'
    ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(g.x0)}" y1="${n(g.y0)}" x2="${n(g.x1)}" y2="${n(g.y1)}">${stops}</linearGradient>`
    : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(g.cx)}" cy="${n(g.cy)}" r="${n(g.r)}">${stops}</radialGradient>`;
}

/** Ponto da circunferência ao ângulo `g` em graus (0 às 3 horas, sentido dos ponteiros, como no Android). */
const ponto = (x: number, y: number, r: number, g: number) => [x + r * Math.cos((g * Math.PI) / 180), y + r * Math.sin((g * Math.PI) / 180)];

function forma(f: Forma, i: number, p: Plano, defs: string[]): string {
  switch (f.k) {
    case 'c': return `<circle cx="${n(f.x)}" cy="${n(f.y)}" r="${n(f.r)}" fill="${esc(f.cor)}" fill-opacity="${n(f.a)}"/>`;
    case 'r': return `<rect x="${n(f.x)}" y="${n(f.y)}" width="${n(f.w)}" height="${n(f.h)}" rx="${n(f.raio)}" fill="${esc(f.cor)}" fill-opacity="${n(f.a)}"/>`;
    case 'anel': return `<circle cx="${n(f.x)}" cy="${n(f.y)}" r="${n(f.r)}" fill="none" stroke="${esc(f.cor)}" stroke-opacity="${n(f.a)}" stroke-width="${n(f.espessura)}"/>`;
    case 'linha': return `<line x1="${n(f.x0)}" y1="${n(f.y0)}" x2="${n(f.x1)}" y2="${n(f.y1)}" stroke="${esc(f.cor)}" stroke-opacity="${n(f.a)}" stroke-width="${n(f.espessura)}"/>`;
    case 'arco': {
      const dash = f.tracejado > 0 ? ` stroke-dasharray="${n(f.tracejado)} ${n(f.tracejado)}"` : '';
      const tr = `stroke="${esc(f.cor)}" stroke-opacity="${n(f.a)}" stroke-width="${n(f.espessura)}" fill="none"${dash}`;
      if (Math.abs(f.ate - f.de) >= 360) return `<circle cx="${n(f.x)}" cy="${n(f.y)}" r="${n(f.r)}" ${tr}/>`;
      const p0 = ponto(f.x, f.y, f.r, f.de), p1 = ponto(f.x, f.y, f.r, f.ate);
      const grande = ((f.ate - f.de) % 360 + 360) % 360 > 180 ? 1 : 0;
      return `<path d="M${n(p0[0])} ${n(p0[1])} A${n(f.r)} ${n(f.r)} 0 ${grande} 1 ${n(p1[0])} ${n(p1[1])}" ${tr}/>`;
    }
    case 'poli': {
      const pts: string[] = [];
      for (let k = 0; k + 1 < f.pts.length; k += 2) pts.push(`${n(f.pts[k])},${n(f.pts[k + 1])}`);
      return `<polygon points="${pts.join(' ')}" fill="${esc(f.cor)}" fill-opacity="${n(f.a)}"/>`;
    }
    case 'matriz': {
      const pts: string[] = [];
      for (let ry = 0; ry < f.rows; ry++) for (let cx = 0; cx < f.cols; cx++) pts.push(`<circle cx="${n(f.x + cx * f.passo)}" cy="${n(f.y + ry * f.passo)}" r="${n(f.raio)}"/>`);
      return `<g fill="${esc(f.cor)}" fill-opacity="${n(f.a)}">${pts.join('')}</g>`;
    }
    case 'grelha': {
      const pid = `p${i}`, mid = `m${i}`, gid = `g${i}`;
      defs.push(`<pattern id="${pid}" width="${n(f.passo)}" height="${n(f.passo)}" patternUnits="userSpaceOnUse"><circle cx="${n(f.passo / 2)}" cy="${n(f.passo / 2)}" r="${n(f.raio)}" fill="${esc(f.cor)}"/></pattern>`);
      defs.push(`<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(f.y0)}" x2="0" y2="${n(f.y1)}"><stop offset="0" stop-color="#fff" stop-opacity="${n(f.aTopo)}"/><stop offset="1" stop-color="#fff" stop-opacity="${n(f.aFundo)}"/></linearGradient>`);
      defs.push(`<mask id="${mid}"><rect x="0" y="${n(f.y0)}" width="${n(p.w)}" height="${n(f.y1 - f.y0)}" fill="url(#${gid})"/></mask>`);
      return `<rect x="0" y="${n(f.y0)}" width="${n(p.w)}" height="${n(f.y1 - f.y0)}" fill="url(#${pid})" mask="url(#${mid})"/>`;
    }
  }
}

export function svgDoPlano(p: Plano): string {
  const defs: string[] = [];
  const corpo: string[] = [`<rect width="${p.w}" height="${p.h}" fill="${esc(p.fundo)}"/>`];
  p.gradientes.forEach((g, i) => { defs.push(grad(g, `f${i}`)); corpo.push(`<rect width="${p.w}" height="${p.h}" fill="url(#f${i})"/>`); });
  p.formas.forEach((f, i) => corpo.push(forma(f, i, p, defs)));
  if (p.grao) {
    defs.push(`<filter id="grao" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${p.grao.semente % 1000}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`);
    corpo.push(`<rect width="${p.w}" height="${p.h}" filter="url(#grao)" opacity="${n(p.grao.alfa)}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.w}" height="${p.h}" viewBox="0 0 ${p.w} ${p.h}" preserveAspectRatio="xMidYMid slice"><defs>${defs.join('')}</defs>${corpo.join('')}</svg>`;
}

/**
 * Endereço data: para usar numa Image na web. O SVG vai sem codificar: o react-native-web reconhece o prefixo
 * "data:image/svg+xml;utf8," e codifica-o ele próprio (codificado aqui ficava duas vezes e não aparecia).
 */
export const uriDoPlano = (p: Plano) => `data:image/svg+xml;utf8,${svgDoPlano(p)}`;
