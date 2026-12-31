import { contrast, ensureContrast, hexToHsl, normHex } from '../temas/cor';
import { REQUISITOS, type Paleta } from '../temas/modelo';

/*
 * Verificação de contraste do separador Cores: o texto sobre o fundo e os cartões, o destaque sobre o fundo e o
 * texto por cima do destaque. E as cores sugeridas a partir do fundo, já ajustadas para se lerem.
 */

export type NivelContraste = 'optimo' | 'bom' | 'fraco';
export type Avaliacao = { texto: number; destaque: number; sobreDestaque: number; nivel: NivelContraste; frase: string };

const r1 = (n: number) => Math.round(n * 10) / 10;
const virgula = (n: number) => String(r1(n)).replace('.', ',');

export function avaliarContraste(p: Paleta): Avaliacao {
  const texto = Math.min(contrast(p.ink, p.bg), contrast(p.ink, p.card), contrast(p.muted, p.bg));
  const destaque = Math.min(contrast(p.accent, p.bg), contrast(p.accent, p.card));
  const sobreDestaque = contrast(p.accentInk, p.accent);
  const cumpre = texto >= REQUISITOS.texto && destaque >= REQUISITOS.destaque && sobreDestaque >= REQUISITOS.sobreDestaque;
  const nivel: NivelContraste = !cumpre ? 'fraco' : texto >= 7 && destaque >= 4.5 ? 'optimo' : 'bom';
  const frase = nivel === 'fraco'
    ? `Contraste fraco: destaque ${virgula(destaque)} para 1. Escolha outra cor ou o modo oposto.`
    : `Texto ${virgula(texto)} para 1, destaque ${virgula(destaque)} para 1. ${nivel === 'optimo' ? 'Lê-se muito bem.' : 'Lê-se bem.'}`;
  return { texto, destaque, sobreDestaque, nivel, frase };
}

/** Distância entre matizes, de 0 a 180. */
const distMatiz = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/**
 * Cores de destaque tiradas do fundo (viva, segunda e dominante), ajustadas a 3 para 1 sobre o fundo do tema e
 * sem repetir matizes próximas. Cores quase cinzentas ficam de fora (não servem de destaque).
 */
export function destaquesDoFundo(analise: { vivid?: string; secondary?: string; dominant?: string } | null | undefined, fundos: string[], max = 4): string[] {
  if (!analise) return [];
  const out: string[] = [];
  for (const c of [analise.vivid, analise.secondary, analise.dominant]) {
    const h = normHex(c ?? '');
    if (!h) continue;
    const [m, s] = hexToHsl(h);
    if (s < 0.18) continue;
    const ok = ensureContrast(h, fundos, REQUISITOS.destaque);
    if (out.some((x) => distMatiz(hexToHsl(x)[0], m) < 18)) continue;
    out.push(ok);
    if (out.length >= max) break;
  }
  return out;
}
