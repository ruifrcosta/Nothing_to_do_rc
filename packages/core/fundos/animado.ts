import type { Modo, Paleta } from '../temas/modelo';
import { coresDoTema } from './modelo';

/*
 * Fundos animados do FDAIE: a cena (tipo, cores do tema, densidade, velocidade, limite de fotogramas, toque).
 * O desenho corre no Android (modules/ponto/.../fundoanimado: Cena.kt, CenaMotor.kt), no serviço de fundo animado
 * do sistema e na vista do ecrã inicial. Este ficheiro guarda o modelo e espelha a matemática pura de Cena.kt
 * (mesmas constantes) para os testes e para a imagem parada da web.
 */

export type TipoCena = 'pontos' | 'particulas' | 'cursor' | 'fluxo';

export const CENAS: { id: TipoCena; nome: string; nota: string }[] = [
  { id: 'pontos', nome: 'Pontos vivos', nota: 'Grelha de pontos que ondula onde toca. Parada, não gasta bateria.' },
  { id: 'particulas', nome: 'Partículas', nota: 'Partículas finas que seguem o dedo e derivam devagar.' },
  { id: 'cursor', nome: 'Cursor', nota: 'A assinatura do FDAIE a respirar devagar. Segue o dedo e pisca ao tocar.' },
  { id: 'fluxo', nome: 'Fluxo', nota: 'Luz da cor de destaque a correr devagar, com grão de película.' },
];

export const FPS_CENA = [15, 30, 60] as const;
export type FpsCena = (typeof FPS_CENA)[number];

export type Cena = {
  v: 1;
  tipo: TipoCena;
  fundo: string;
  fundo2: string;
  tinta: string;
  destaque: string;
  /** 0 a 1: quantos pontos ou partículas. */
  densidade: number;
  /** 0,25 a 2. */
  velocidade: number;
  fps: FpsCena;
  /** Reage ao toque. */
  toque: boolean;
  /** As cores acompanham o tema. */
  segueTema: boolean;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const HEX = /^#[0-9a-fA-F]{6}$/;
const cor = (c: unknown, f: string) => (typeof c === 'string' && HEX.test(c) ? c.toUpperCase() : f);

/** Mesmas regras de CenaParams.criar (Kotlin): valores estranhos voltam aos de origem. */
export function normalizarCena(c: Partial<Cena> | null | undefined): Cena {
  const tipo = CENAS.some((x) => x.id === c?.tipo) ? (c!.tipo as TipoCena) : 'pontos';
  const fpsIn = Number.isFinite(c?.fps) ? Number(c!.fps) : 30;
  const fps = FPS_CENA.reduce((a, b) => (Math.abs(b - fpsIn) < Math.abs(a - fpsIn) ? b : a), 30 as FpsCena);
  return {
    v: 1, tipo,
    fundo: cor(c?.fundo, '#0E0E0F'), fundo2: cor(c?.fundo2, '#1A1918'), tinta: cor(c?.tinta, '#3A3936'), destaque: cor(c?.destaque, '#F25C2A'),
    densidade: clamp(Number.isFinite(c?.densidade) ? Number(c!.densidade) : 0.5, 0, 1),
    velocidade: clamp(Number.isFinite(c?.velocidade) ? Number(c!.velocidade) : 1, 0.25, 2),
    fps, toque: c?.toque !== false, segueTema: c?.segueTema !== false,
  };
}

/** Cena com as cores do tema activo (as mesmas regras dos fundos parados). */
export function cenaDoTema(p: Paleta, modo: Modo, tipo: TipoCena, extra: Partial<Omit<Cena, 'v' | 'tipo'>> = {}): Cena {
  const { fundo, fundo2, tinta, destaque } = coresDoTema(p, modo, 'pontos');
  return normalizarCena({ v: 1, tipo, fundo, fundo2, tinta, destaque, densidade: 0.5, velocidade: 1, fps: 30, toque: true, segueTema: true, ...extra });
}

/** O fundo segue o tema: troca só as cores. */
export function cenaSegueTema(c: Cena, p: Paleta, modo: Modo): Cena {
  const { fundo, fundo2, tinta, destaque } = coresDoTema(p, modo, 'pontos');
  return { ...c, fundo, fundo2, tinta, destaque };
}

export const mesmaCena = (a: Cena | null | undefined, b: Cena | null | undefined) =>
  !!a && !!b && JSON.stringify(normalizarCena(a)) === JSON.stringify(normalizarCena(b));

/** O que vai para o Android (CenaStore.gravar). */
export const cenaParaNativo = (c: Cena) => {
  const n = normalizarCena(c);
  return { tipo: n.tipo, fundo: n.fundo, fundo2: n.fundo2, tinta: n.tinta, destaque: n.destaque, densidade: n.densidade, velocidade: n.velocidade, fps: n.fps, toque: n.toque };
};

// ---------------------------------------------------------------- espelho da matemática de Cena.kt

export const ONDA = { VELOCIDADE: 0.55, LARGURA: 0.07, DECAIMENTO: 1.6, EPS: 0.02, MAX: 8 } as const;

/** Amplitude de uma onda com esta idade, em segundos (Ondas.amplitude). */
export const amplitudeOnda = (idade: number) => (idade < 0 ? 0 : Math.exp(-ONDA.DECAIMENTO * idade));

/** Quanto tempo uma onda de força 1 se vê (Ondas.duracao). */
export const duracaoOnda = () => Math.log(1 / ONDA.EPS) / ONDA.DECAIMENTO;

/** Anel gaussiano que se afasta e se apaga (Ondas.onda). */
export function onda(dist: number, idade: number, unidade: number): number {
  if (idade < 0) return 0;
  const raio = ONDA.VELOCIDADE * idade * unidade;
  const d = (dist - raio) / (ONDA.LARGURA * unidade);
  if (d > 4 || d < -4) return 0;
  return amplitudeOnda(idade) * Math.exp(-d * d);
}

/** Respiração do Cursor, 0 a 1 (Respiracao.valor). */
export function respiracao(t: number, vel = 1): number {
  const p = 5.6 / clamp(vel, 0.25, 2);
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * (t % p)) / p);
}

/** Fotogramas por segundo pedidos (Ritmo.fps). */
export function fpsPedidos(tipo: TipoCena, fpsMax: number, poupanca: boolean, reduzido: boolean, toque: boolean, ondas: boolean, energia: number): number {
  const cap = poupanca ? Math.min(fpsMax, 15) : fpsMax;
  if (toque || ondas) return reduzido ? Math.min(cap, 15) : cap;
  if (reduzido) return 0;
  switch (tipo) {
    case 'pontos': return 0;
    case 'particulas': return poupanca ? (energia > 0.0004 ? Math.min(cap, 15) : 0) : Math.min(cap, 30);
    case 'cursor': return poupanca ? 0 : Math.min(cap, 20);
    case 'fluxo': return poupanca ? 0 : Math.min(cap, 24);
  }
}

/** Passo da grelha em píxeis (Grelha.passo). */
export const passoGrelha = (densidade: number, densidadeEcra: number) => (30 - 16 * clamp(densidade, 0, 1)) * Math.max(0.5, densidadeEcra);

/**
 * Imagem parada da cena em SVG (web e miniaturas sem Android): o primeiro fotograma, sem ondas.
 * largura e altura em unidades do SVG.
 */
export function svgCena(c: Cena, largura = 360, altura = 760): string {
  const n = normalizarCena(c);
  const parts: string[] = [];
  parts.push(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${n.fundo}"/><stop offset="1" stop-color="${n.fundo2}"/></linearGradient>`);
  parts.push(`<radialGradient id="l"><stop offset="0" stop-color="${n.destaque}" stop-opacity="0.5"/><stop offset="1" stop-color="${n.destaque}" stop-opacity="0"/></radialGradient></defs>`);
  parts.push(`<rect width="${largura}" height="${altura}" fill="url(#g)"/>`);
  const u = Math.min(largura, altura);
  if (n.tipo === 'fluxo') {
    parts.push(`<circle cx="${largura * 0.3}" cy="${altura * 0.3}" r="${u * 0.9}" fill="url(#l)"/>`);
    parts.push(`<circle cx="${largura * 0.75}" cy="${altura * 0.62}" r="${u * 0.8}" fill="url(#l)" opacity="0.7"/>`);
  }
  const passo = passoGrelha(n.tipo === 'pontos' ? n.densidade : 0.5, 1) * (largura / 360);
  const cols = Math.max(1, Math.floor(largura / passo)) + 1;
  const rows = Math.max(1, Math.floor(altura / passo)) + 1;
  const ox = (largura - (cols - 1) * passo) / 2;
  const oy = (altura - (rows - 1) * passo) / 2;
  const r = Math.max(0.8, passo * (n.tipo === 'pontos' ? 0.085 : 0.05));
  const op = n.tipo === 'pontos' ? 0.9 : 0.4;
  for (let j = 0; j < rows; j++) {
    const y = oy + j * passo;
    const a = (op * (1 - 0.5 * Math.min(1, Math.max(0, y / altura)))).toFixed(2);
    for (let i = 0; i < cols; i++) parts.push(`<circle cx="${(ox + i * passo).toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="${n.tinta}" fill-opacity="${a}"/>`);
  }
  if (n.tipo === 'cursor') {
    const h = u * 0.26; const w = Math.max(3, h * 0.09);
    parts.push(`<circle cx="${largura / 2}" cy="${altura * 0.42}" r="${h * 1.2}" fill="url(#l)"/>`);
    parts.push(`<rect x="${largura / 2 - w / 2}" y="${altura * 0.42 - h / 2}" width="${w}" height="${h}" rx="${w / 2}" fill="${n.destaque}"/>`);
  }
  if (n.tipo === 'particulas') {
    let s = 7;
    const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 70; i++) parts.push(`<circle cx="${(rnd() * largura).toFixed(1)}" cy="${(rnd() * altura).toFixed(1)}" r="${(1 + rnd() * 1.4).toFixed(2)}" fill="${i % 9 === 0 ? n.destaque : n.tinta}" fill-opacity="0.9"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">${parts.join('')}</svg>`;
}

export const uriSvgCena = (c: Cena, largura?: number, altura?: number) => `data:image/svg+xml;utf8,${encodeURIComponent(svgCena(c, largura, altura))}`;
