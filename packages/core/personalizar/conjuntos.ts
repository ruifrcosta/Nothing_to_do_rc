import { LETRA_BASE, normalizarLetra, type Letra } from '../temas/letra';
import { normalizarFundo, normalizarInicio, type FundoRascunho, type Rascunho, type WidgetRascunho } from './rascunho';

/*
 * Estilos completos (separador Estilo do Personalizar): num toque, tema, letra, disposição, posições, widgets,
 * ícones, bloqueio e fundo. Os dados são as predefinições do ecrã inicial (launcher/home/ecra/disposicoes.ts),
 * que já agrupam Mínimo, Lista, Mosaico, Widgets e Tipográfico; aqui só a regra de as juntar ao rascunho.
 */

type W = [type: string, w: number, h: number, opts?: Record<string, unknown>];

export type Conjunto = {
  id: string;
  style: string;
  prefs: Record<string, unknown>;
  pages: W[][];
  theme: { estilo: string; destaque: string | null } | null;
  letra?: Partial<Letra>;
  icones?: Partial<Rascunho['icones']>;
  bloqueio?: Rascunho['bloqueio']['estilo'];
  fundo?: { tipo: FundoRascunho['tipo']; gerado?: FundoRascunho['gerado']['tipo']; animado?: FundoRascunho['animado']['tipo'] };
};

/** Widgets de um estilo, com ids únicos dentro do carimbo dado. */
export function paginasDoConjunto(c: Pick<Conjunto, 'id' | 'pages'>, carimbo: string): WidgetRascunho[][] {
  const p = c.pages.map((page, pi) => page.map(([type, w, h, opts], i) => ({
    id: `${c.id}-${carimbo}-${pi}-${i}`, type, size: w >= 2 && h >= 2 ? 'l' : w >= 2 ? 'm' : 's', w, h, ...(opts ? { opts: { ...opts } } : {}),
  })));
  return p.length ? p : [[]];
}

/**
 * Rascunho com um estilo completo por cima: tema e letra do estilo (ou os de origem), ajustes e cor livres
 * repostos, disposição e posições do estilo por cima das actuais, widgets novos, e ícones, bloqueio e fundo só
 * quando o estilo os define.
 */
export function aplicarConjunto(r: Rascunho, c: Conjunto, carimbo: string): Rascunho {
  const fundo = c.fundo
    ? normalizarFundo({
      ...r.fundo, tipo: c.fundo.tipo,
      gerado: { ...r.fundo.gerado, ...(c.fundo.gerado ? { tipo: c.fundo.gerado } : {}) },
      animado: { ...r.fundo.animado, ...(c.fundo.animado ? { tipo: c.fundo.animado } : {}) },
    })
    : r.fundo;
  return {
    ...r,
    tema: c.theme?.estilo ?? r.tema,
    destaque: c.theme ? c.theme.destaque : r.destaque,
    ajustes: c.theme ? {} : r.ajustes,
    letra: c.letra ? normalizarLetra({ ...LETRA_BASE, ...c.letra }) : c.theme ? LETRA_BASE : r.letra,
    inicio: normalizarInicio({ ...r.inicio, ...c.prefs, style: c.style }, r.inicio),
    paginas: paginasDoConjunto(c, carimbo),
    icones: c.icones ? { ...r.icones, ...c.icones } : r.icones,
    bloqueio: c.bloqueio ? { estilo: c.bloqueio } : r.bloqueio,
    fundo,
  };
}

/** Estilo que corresponde ao rascunho (mesmo tema e mesma disposição), para o marcar como escolhido. */
export function conjuntoDoRascunho(r: Rascunho, lista: Conjunto[]): string | null {
  return lista.find((c) => c.style === r.inicio.style && (c.theme?.estilo ?? r.tema) === r.tema)?.id ?? null;
}
