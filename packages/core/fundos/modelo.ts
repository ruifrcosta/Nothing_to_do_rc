import { contrast, hexToHsl, hsl, luminance, mix, normHex } from '../temas/cor';
import type { Modo, Paleta } from '../temas/modelo';

/*
 * Fundos gerados do FDAIE. Uma receita pequena (tipo, cores, densidade, grão e semente) dá sempre o mesmo
 * desenho. O desenho é calculado aqui, em JavaScript puro (plano.ts), e pintado pelo Android (Fundos.kt) ou,
 * na web e nas pré-visualizações sem Android, por SVG (svg.ts). Nada de imagens de terceiros.
 */

export type TipoFundo = 'grelha' | 'faixa' | 'desenho' | 'barras' | 'cursor' | 'pontos' | 'linhas' | 'gradiente' | 'disco' | 'amoled';

export const TIPOS_FUNDO: { id: TipoFundo; nome: string; nota: string }[] = [
  // Marca FDE/AI: grelha técnica, miras, o círculo e a faixa vermelhos, o desenho de construção e as três barras.
  { id: 'grelha', nome: 'Grelha', nota: 'Grelha técnica fina com miras e um círculo na cor de destaque.' },
  { id: 'faixa', nome: 'Faixa', nota: 'Grelha fina e uma faixa horizontal na cor de destaque, com cantos de enquadramento.' },
  { id: 'desenho', nome: 'Desenho', nota: 'Desenho técnico: arcos, linhas de construção e uma matriz de pontos.' },
  { id: 'barras', nome: 'Barras', nota: 'O padrão das três barras inclinadas, um grupo na cor de destaque.' },
  { id: 'cursor', nome: 'Cursor', nota: 'A linha de escrita do FDAIE: traços finos e um cursor na cor de destaque.' },
  { id: 'gradiente', nome: 'Gradiente', nota: 'Luz suave da cor de destaque, com grão fino.' },
  { id: 'pontos', nome: 'Pontos', nota: 'Grelha de pontos que se apaga para baixo, para os widgets se lerem bem.' },
  { id: 'linhas', nome: 'Linhas', nota: 'Pautas horizontais finas, com uma linha de destaque.' },
  { id: 'disco', nome: 'Disco', nota: 'Um disco grande na cor de destaque. É o que melhor passa a cor ao Android.' },
  { id: 'amoled', nome: 'Preto', nota: 'Preto puro e fixo. Poupa bateria nos ecrãs AMOLED.' },
];

export type Receita = {
  v: 1;
  tipo: TipoFundo;
  /** Cor do fundo, segundo tom, tinta do padrão e destaque (#RRGGBB). */
  fundo: string;
  fundo2: string;
  tinta: string;
  destaque: string;
  /** 0 a 1: quantos traços, pontos ou linhas. */
  densidade: number;
  /** 0 a 1: grão por cima do desenho. */
  grao: number;
  /** Inteiro não negativo: a mesma semente dá o mesmo desenho. */
  semente: number;
  /** As cores acompanham o tema quando este muda. */
  segueTema: boolean;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hex = (c: string, f: string) => normHex(c ?? '') ?? f;

/** Normaliza uma receita vinda do armazenamento ou de outra versão. Valores estranhos voltam aos de origem. */
export function normalizarReceita(r: Partial<Receita> | null | undefined): Receita {
  const tipo = TIPOS_FUNDO.some((t) => t.id === r?.tipo) ? (r!.tipo as TipoFundo) : 'cursor';
  const semente = Number.isFinite(r?.semente) ? Math.floor(Math.abs(r!.semente!)) % 2147483647 : 1;
  return {
    v: 1, tipo,
    fundo: hex(r?.fundo ?? '', '#0E0E0F'), fundo2: hex(r?.fundo2 ?? '', '#1A1918'),
    tinta: hex(r?.tinta ?? '', '#3A3936'), destaque: hex(r?.destaque ?? '', '#F25C2A'),
    densidade: clamp(Number.isFinite(r?.densidade) ? r!.densidade! : 0.5, 0, 1),
    grao: clamp(Number.isFinite(r?.grao) ? r!.grao! : 0.3, 0, 1),
    semente, segueTema: r?.segueTema !== false,
  };
}

/**
 * Cores de uma receita a partir da paleta do tema. O padrão fica discreto (perto do fundo) para não competir com
 * os widgets; o destaque é o do tema. O preto AMOLED ignora o tema.
 */
export function coresDoTema(p: Paleta, modo: Modo, tipo: TipoFundo): Pick<Receita, 'fundo' | 'fundo2' | 'tinta' | 'destaque'> {
  if (tipo === 'amoled') return { fundo: '#000000', fundo2: '#000000', tinta: '#000000', destaque: '#000000' };
  const dark = modo === 'dark';
  const fundo = p.bg;
  const fundo2 = mix(p.bg, p.accent, dark ? 0.16 : 0.12);
  const tinta = mix(p.bg, p.ink, dark ? 0.22 : 0.16);
  return { fundo, fundo2, tinta, destaque: p.accent };
}

/** Receita a partir do tema activo. */
export function receitaDoTema(p: Paleta, modo: Modo, tipo: TipoFundo, extra: Partial<Pick<Receita, 'densidade' | 'grao' | 'semente' | 'segueTema'>> = {}): Receita {
  return normalizarReceita({ v: 1, tipo, ...coresDoTema(p, modo, tipo), densidade: 0.5, grao: tipo === 'gradiente' ? 0.45 : 0.2, semente: 7, segueTema: true, ...extra });
}

/** O fundo segue o tema: mantém tipo, densidade, grão e semente e troca só as cores. */
export function seguirTema(r: Receita, p: Paleta, modo: Modo): Receita {
  return { ...r, ...coresDoTema(p, modo, r.tipo) };
}

/** Mesma receita com outra semente (Outra variação). Determinista: a semente seguinte é sempre a mesma. */
export function outraVariacao(r: Receita): Receita {
  return { ...r, semente: (Math.imul(r.semente + 1, 2654435761) >>> 0) % 2147483647 };
}

/** As duas receitas desenham o mesmo (para não voltar a aplicar o mesmo fundo). */
export const mesmaReceita = (a: Receita | null | undefined, b: Receita | null | undefined) => !!a && !!b && JSON.stringify(normalizarReceita(a)) === JSON.stringify(normalizarReceita(b));

/* ---------------------------------------------------------------- tamanho real */

export type Tamanho = { w: number; h: number };

/**
 * Tamanho do bitmap em píxeis reais, na vertical, a partir do ecrã inteiro (com as barras do sistema).
 * Fica dentro do limite de memória sem deformar e nunca abaixo de 360 x 640.
 */
export function tamanhoFundo(larguraPx: number, alturaPx: number, limite: Tamanho = { w: 1600, h: 3600 }): Tamanho {
  const a = Math.max(1, Math.round(Math.abs(larguraPx) || 1080));
  const b = Math.max(1, Math.round(Math.abs(alturaPx) || 2340));
  const w = Math.min(a, b), h = Math.max(a, b);
  const f = Math.min(1, limite.w / w, limite.h / h);
  return { w: Math.max(360, Math.round(w * f)), h: Math.max(640, Math.round(h * f)) };
}

/** Tamanho em píxeis a partir dos pontos e da densidade do ecrã (o que o React Native dá). */
export const tamanhoDeEcra = (pontosL: number, pontosA: number, escala: number, limite?: Tamanho) => tamanhoFundo(pontosL * escala, pontosA * escala, limite);

/* ---------------------------------------------------------------- análise sem ler píxeis */

export type AnaliseFundo = { ok: true; dominant: string; secondary: string; vivid: string; luminance: number; darkText: boolean; bands: { lum: number; busy: number }[] };

/** Ocupação de cada faixa horizontal (de cima para baixo) por tipo: onde o desenho tem mais detalhe. */
const OCUPACAO: Record<TipoFundo, number[]> = {
  grelha: [0.3, 0.45, 0.3, 0.2, 0.2],
  faixa: [0.2, 0.25, 0.5, 0.2, 0.2],
  desenho: [0.25, 0.35, 0.3, 0.2, 0.15],
  barras: [0.45, 0.45, 0.4, 0.35, 0.3],
  cursor: [0.05, 0.05, 0.1, 0.35, 0.1],
  gradiente: [0.08, 0.06, 0.04, 0.04, 0.04],
  pontos: [0.4, 0.32, 0.24, 0.16, 0.08],
  linhas: [0.3, 0.3, 0.3, 0.3, 0.3],
  disco: [0.1, 0.08, 0.1, 0.45, 0.55],
  amoled: [0, 0, 0, 0, 0],
};

/**
 * Análise de um fundo gerado, igual à que o Android faz de uma imagem (cores, luz e faixas), mas calculada a
 * partir da receita: os widgets adaptam-se logo, sem ler a imagem.
 */
export function analiseDaReceita(r: Receita): AnaliseFundo {
  const lum = luminance(r.fundo);
  const lum2 = luminance(r.fundo2);
  const busy = OCUPACAO[r.tipo] ?? OCUPACAO.cursor;
  const bands = busy.map((b, i) => ({ lum: Math.round((lum + (lum2 - lum) * (i === 0 ? 0.6 : 0.2)) * 1000) / 1000, busy: Math.min(1, b * (0.6 + r.densidade * 0.8)) }));
  return { ok: true, dominant: r.fundo, secondary: r.fundo2, vivid: r.destaque, luminance: lum, darkText: lum > 0.5, bands };
}

/* ---------------------------------------------------------------- ligação entre tema e fundo */

export type Ligacao = 'fundo-segue-tema' | 'tema-segue-fundo' | 'independentes';

/**
 * Cor de destaque tirada do fundo: a cor viva, se for viva o bastante e se ler sobre o fundo do tema
 * (3:1, como os elementos grandes). Devolve null quando o fundo não tem uma cor que sirva.
 */
export function destaqueDoFundo(a: { vivid?: string; secondary?: string; dominant?: string } | null | undefined, fundoTema: string): string | null {
  const cands = [a?.vivid, a?.secondary, a?.dominant].map((c) => normHex(c ?? '')).filter((c): c is string => !!c);
  for (const c of cands) {
    const [h, s, l] = hexToHsl(c);
    if (s < 0.3 || l < 0.12 || l > 0.9) continue;
    let out = c;
    // Ajusta só a luz até ler sobre o fundo do tema.
    for (let i = 0; i < 20 && contrast(out, fundoTema) < 3; i++) out = hsl(h, s, luminance(fundoTema) > 0.5 ? l - 0.03 * (i + 1) : l + 0.03 * (i + 1));
    if (contrast(out, fundoTema) >= 3) return out;
  }
  return null;
}

/** As duas ligações ao mesmo tempo dariam voltas sem fim: só uma fica activa. */
export function ligacaoDe(segueTema: boolean, temaSegueFundo: boolean): Ligacao {
  if (temaSegueFundo) return 'tema-segue-fundo';
  return segueTema ? 'fundo-segue-tema' : 'independentes';
}

/* ---------------------------------------------------------------- resultado de aplicar */

export type AlvoFundo = 'home' | 'lock' | 'both';
export type ResultadoNativo = {
  ok: boolean;
  /** null: não foi pedido. */
  home: boolean | null;
  lock: boolean | null;
  reason: 'permissao' | 'memoria' | 'nao-suportado' | 'bloqueado' | 'imagem' | 'falha' | null;
  manufacturer?: string;
  sdk?: number;
};

/** Frase curta para a pessoa, conforme o que o Android aceitou. Lógica pura, testada. */
export function mensagemResultado(r: ResultadoNativo | null, alvo: AlvoFundo): { ok: boolean; texto: string } {
  if (!r) return { ok: false, texto: 'Esta versão instalada ainda não muda o fundo do Android. O fundo fica só no ecrã inicial do NOTHING.' };
  const huawei = /huawei|honor/i.test(r.manufacturer ?? '');
  const samsung = /samsung/i.test(r.manufacturer ?? '');
  if (!r.ok) {
    const porque = r.reason === 'permissao' ? 'O Android recusou a autorização para mudar o fundo.'
      : r.reason === 'memoria' ? 'Faltou memória para desenhar o fundo. Feche outras apps e tente de novo.'
      : r.reason === 'nao-suportado' ? 'Este telefone não deixa as apps mudar o fundo.'
      : r.reason === 'bloqueado' ? 'Uma política do telefone (trabalho ou controlo parental) impede mudar o fundo.'
      : r.reason === 'imagem' ? 'Não foi possível ler esta imagem. Escolha outra.'
      : 'O Android não aceitou o fundo.';
    return { ok: false, texto: `${porque} O fundo fica só no ecrã inicial do NOTHING.` };
  }
  const partes: string[] = [];
  if (alvo === 'both' && r.home && r.lock === false) partes.push('Fundo aplicado ao início. O bloqueio não aceitou.');
  else if (alvo === 'both' && r.home === false && r.lock) partes.push('Fundo aplicado ao bloqueio. O início não aceitou.');
  else partes.push(alvo === 'lock' ? 'Fundo aplicado ao bloqueio.' : alvo === 'home' ? 'Fundo aplicado ao início.' : 'Fundo aplicado ao início e ao bloqueio.');
  if (alvo !== 'home' && huawei) partes.push('Na Huawei, desligue o Desbloqueio com revista para ver o fundo no bloqueio.');
  if (alvo !== 'home' && samsung) partes.push('Na Samsung, se o bloqueio não mudar, desligue o bloqueio dinâmico em Fundo e estilo.');
  return { ok: true, texto: partes.join(' ') };
}
