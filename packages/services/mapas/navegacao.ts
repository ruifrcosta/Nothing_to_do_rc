/*
 * Navegação curva a curva: instruções em português, frases para a voz, progresso na rota, saída da rota
 * (para recalcular) e mensagem de hora de chegada para partilhar. Lógica pura; o ecrã lê a posição e fala.
 */
import { difRumo, fmtDistancia, haversineM, projectar, rumo, type LatLon, type Par } from './geo';
import type { Faixa, Manobra, Rota } from './rotas';

const LADO: Record<string, string> = {
  right: 'à direita', left: 'à esquerda', 'slight right': 'ligeiramente à direita', 'slight left': 'ligeiramente à esquerda',
  'sharp right': 'apertado à direita', 'sharp left': 'apertado à esquerda', straight: 'em frente', uturn: 'meia volta',
};

const naVia = (via: string) => (via ? ` para ${via}` : '');

/** Instrução curta de uma manobra ("Vire à direita para a Rua Amílcar Cabral"). */
export function instrucao(m: Manobra): string {
  if (m.texto) return m.texto;
  const lado = LADO[m.modificador] ?? '';
  switch (m.tipo) {
    case 'depart': return `Siga${m.via ? ` por ${m.via}` : ''}`;
    case 'arrive': return m.modificador === 'right' ? 'Chegou. O destino fica à direita' : m.modificador === 'left' ? 'Chegou. O destino fica à esquerda' : 'Chegou ao destino';
    case 'turn':
    case 'end of road':
      if (m.modificador === 'uturn') return `Faça inversão de marcha${naVia(m.via)}`;
      if (m.modificador === 'straight') return `Siga em frente${naVia(m.via)}`;
      return `Vire ${lado}${naVia(m.via)}`;
    case 'continue':
    case 'new name':
      return m.modificador && m.modificador !== 'straight' ? `Continue ${lado}${naVia(m.via)}` : `Continue${m.via ? ` por ${m.via}` : ' em frente'}`;
    case 'merge': return `Entre na via${m.via ? ` ${m.via}` : ''}${lado && m.modificador !== 'straight' ? `, ${lado}` : ''}`;
    case 'on ramp': return `Entre no acesso ${lado}${naVia(m.via)}`;
    case 'off ramp': return `Saia ${lado}${naVia(m.via)}`;
    case 'fork': return m.modificador === 'straight' ? `Na bifurcação, siga em frente${naVia(m.via)}` : `Na bifurcação, mantenha-se ${lado}${naVia(m.via)}`;
    case 'roundabout':
    case 'rotary':
      return m.saida ? `Na rotunda, saia na ${m.saida}.ª saída${naVia(m.via)}` : `Entre na rotunda${naVia(m.via)}`;
    case 'exit roundabout':
    case 'exit rotary':
      return `Saia da rotunda${naVia(m.via)}`;
    case 'roundabout turn': return `Na rotunda, vire ${lado}${naVia(m.via)}`;
    case 'ferry': return `Apanhe o ferry${m.via ? ` ${m.via}` : ''}`;
    default: return lado ? `Siga ${lado}${naVia(m.via)}` : `Siga${m.via ? ` por ${m.via}` : ''}`;
  }
}

/** Frase para a voz: "Daqui a 300 metros, vire à direita para a Rua X". */
export function fraseVoz(m: Manobra, metrosAte: number): string {
  const txt = instrucao(m);
  if (m.tipo === 'arrive') return metrosAte > 40 ? `Daqui a ${falarDistancia(metrosAte)}, ${txt.charAt(0).toLowerCase()}${txt.slice(1)}` : txt;
  if (metrosAte <= 40) return txt;
  return `Daqui a ${falarDistancia(metrosAte)}, ${txt.charAt(0).toLowerCase()}${txt.slice(1)}`;
}

/** Distância dita em voz: "300 metros", "1 quilómetro", "2,5 quilómetros". */
export function falarDistancia(m: number): string {
  if (m < 1000) { const r = m < 200 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50; return `${r} metros`; }
  const km = Math.round(m / 100) / 10;
  if (km === 1) return '1 quilómetro';
  return `${String(km).replace('.', ',')} quilómetros`;
}

/** Símbolo da faixa (para desenhar setas): esquerda, frente, direita, meia volta. */
export function setaFaixa(f: Faixa): ('esquerda' | 'frente' | 'direita' | 'volta')[] {
  return f.direccoes.map((d) => (/uturn/.test(d) ? 'volta' : /left/.test(d) ? 'esquerda' : /right/.test(d) ? 'direita' : 'frente'));
}

/** Avisos de voz por distância: longe, perto e já. Em auto-estrada avisa mais cedo. */
export function limiaresAviso(velocidadeMs: number): number[] {
  return velocidadeMs > 22 ? [2000, 800, 250] : velocidadeMs > 11 ? [1000, 400, 120] : [400, 150, 30];
}

export type Progresso = {
  /** Índice da próxima manobra em rota.manobras. */
  proxima: number;
  metrosAteManobra: number;
  metrosRestantes: number;
  segundosRestantes: number;
  foraDaRota: boolean;
  desvioM: number;
  /** Ponto da rota onde a pessoa está (para desenhar o cursor colado à estrada). */
  naRota: LatLon | null;
};

export type Fix = { lat: number; lon: number; precisaoM?: number; rumo?: number | null; velocidadeMs?: number | null };

/** Distâncias acumuladas ao longo da linha (metros desde o início até cada vértice). */
export function acumulados(linha: Par[]): number[] {
  const out = [0];
  for (let i = 1; i < linha.length; i++) out.push(out[i - 1] + haversineM({ lat: linha[i - 1][0], lon: linha[i - 1][1] }, { lat: linha[i][0], lon: linha[i][1] }));
  return out;
}

/** Metros desde o início da linha até ao vértice mais próximo de cada manobra. */
export function posicoesManobras(rota: Rota, acc: number[]): number[] {
  let desde = 0;
  return rota.manobras.map((m) => {
    let melhor = desde, dm = Infinity;
    for (let i = desde; i < rota.linha.length; i++) {
      const d = haversineM(m.local, { lat: rota.linha[i][0], lon: rota.linha[i][1] });
      if (d < dm) { dm = d; melhor = i; }
      if (dm < 2 && d > 200) break;
    }
    desde = melhor;
    return acc[melhor] ?? 0;
  });
}

/**
 * Progresso a partir de uma leitura do GPS. Fora da rota quando o desvio passa o limiar (30 m ou 1,5 vezes a
 * precisão, até 80 m) e, com rumo fiável, quando a direcção da marcha contraria a da estrada.
 */
export function progresso(rota: Rota, fix: Fix, acc: number[], posM: number[]): Progresso {
  const pr = projectar(fix, rota.linha);
  const total = acc[acc.length - 1] ?? 0;
  if (!pr) return { proxima: 0, metrosAteManobra: 0, metrosRestantes: 0, segundosRestantes: 0, foraDaRota: true, desvioM: Infinity, naRota: null };
  const feito = (acc[pr.indice] ?? 0) + pr.t * ((acc[pr.indice + 1] ?? acc[pr.indice]) - (acc[pr.indice] ?? 0));
  let proxima = posM.findIndex((p) => p > feito + 5);
  if (proxima < 0) proxima = rota.manobras.length - 1;
  const limiar = Math.min(80, Math.max(30, (fix.precisaoM ?? 10) * 1.5));
  let contraMao = false;
  if (fix.rumo != null && (fix.velocidadeMs ?? 0) > 3 && pr.indice < rota.linha.length - 1) {
    const a = rota.linha[pr.indice], b = rota.linha[pr.indice + 1];
    contraMao = difRumo(fix.rumo, rumo({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] })) > 120;
  }
  const restantes = Math.max(0, total - feito);
  return {
    proxima, metrosAteManobra: Math.max(0, (posM[proxima] ?? total) - feito), metrosRestantes: restantes,
    segundosRestantes: total > 0 ? rota.segundos * (restantes / total) : 0,
    foraDaRota: pr.distM > limiar || contraMao, desvioM: pr.distM, naRota: pr.ponto,
  };
}

/**
 * Decide se recalcula: precisa de várias leituras seguidas fora da rota (o GPS salta nas ruas estreitas) e
 * de pelo menos 10 s desde o último cálculo.
 */
export function deveRecalcular(foraSeguidas: number, msDesdeUltimo: number): boolean {
  return foraSeguidas >= 3 && msDesdeUltimo >= 10_000;
}

/** Chegou: a menos de 25 m do fim ou com menos de 15 m por fazer. */
export const chegou = (p: Progresso, fix: Fix, destino: LatLon) => p.metrosRestantes < 15 || haversineM(fix, destino) < 25;

/** Texto para partilhar a hora de chegada pela folha de partilha do sistema. */
export function mensagemChegada(destino: string, chegadaHora: string, restanteM: number, link?: string): string {
  return `Vou a caminho de ${destino}. Chegada prevista às ${chegadaHora}, faltam ${fmtDistancia(restanteM)}.${link ? `\n${link}` : ''}`;
}
