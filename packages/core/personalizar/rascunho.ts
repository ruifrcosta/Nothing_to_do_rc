import { normHex } from '../temas/cor';
import { OPCOES, type Estilo } from '../temas/modelo';
import { LETRA_BASE, normalizarLetra, type Letra } from '../temas/letra';
import { normalizarAjustes } from '../temas/personalizado';
import { TIPOS_FUNDO, type Ligacao, type TipoFundo } from '../fundos/modelo';
import { CENAS, FPS_CENA, type FpsCena, type TipoCena } from '../fundos/animado';

/*
 * Rascunho do Personalizar: tudo o que muda o aspecto do FDAIE num só objecto (tema, cor, modo, ajustes, letra,
 * ecrã inicial, widgets, ícones, fundo, bloqueio e teclado). A pré-visualização desenha o rascunho; só Aplicar
 * escreve no telefone, pelo plano de passos (planoAplicar), com reposição do estado anterior se um passo falhar.
 * Lógica pura, testada em __tests__/personalizar.test.ts.
 */

export type ModoRascunho = 'system' | 'light' | 'dark';

/** Mesmos valores de HomeStyle (packages/core/launcher.ts); o teste confirma com as disposições. */
export const ESTILOS_INICIO = ['widgets', 'lista', 'mosaico', 'colunas', 'foco', 'periferico', 'editorial', 'matriz', 'linha', 'laterais', 'inteligente', 'grelha', 'minimal', 'paginas', 'painel'] as const;
export const POSICOES_RELOGIO = ['topo', 'centro', 'fundo', 'lado', 'escondido'] as const;
export const POSICOES_BARRA = ['topo', 'fundo', 'flutuante'] as const;
export const POSICOES_DOCA = ['fundo', 'lado', 'escondida'] as const;
export const TAMANHOS_ICONE = ['mini', 'pequeno', 'medio', 'grande', 'enorme'] as const;
export const TAMANHOS_NOME = ['pequeno', 'medio', 'grande'] as const;
export const FUNDOS_BARRA = ['nenhum', 'vidro', 'cartao'] as const;
export const FORMAS_ICONE = ['circulo', 'squircle', 'arredondado', 'nenhuma'] as const;
export const ESTILOS_ICONE = ['mono', 'traco', 'original'] as const;
/** Mesmos valores de LOCK_STYLES (launcher/system.ts). */
export const ESTILOS_BLOQUEIO = ['semana', 'data', 'grelha', 'anel', 'linha', 'minimo', 'papel', 'foto'] as const;

export type InicioRascunho = {
  style: (typeof ESTILOS_INICIO)[number];
  homeCols: 0 | 3 | 4 | 5 | 6;
  homeRows: 0 | 4 | 5 | 6 | 7 | 8;
  columns: 0 | 4 | 5 | 6;
  iconSize: (typeof TAMANHOS_ICONE)[number];
  labels: boolean;
  labelSize: (typeof TAMANHOS_NOME)[number];
  dockCount: number;
  dockBg: (typeof FUNDOS_BARRA)[number];
  clockPos: (typeof POSICOES_RELOGIO)[number];
  barPos: (typeof POSICOES_BARRA)[number];
  dockPos: (typeof POSICOES_DOCA)[number];
  margin: number;
  widgetRadius: number;
  widgetTransparency: number | null;
  widgetBlur: boolean;
};

export type WidgetRascunho = { id: string; type: string; size: string; w?: number; h?: number; x?: number; y?: number; opts?: Record<string, unknown> };

export type FundoRascunho = {
  /** tema: sem imagem, a cor do tema; sistema: o fundo que o Android já tem. */
  tipo: 'tema' | 'gerado' | 'animado' | 'imagem' | 'sistema';
  gerado: { tipo: TipoFundo; densidade: number; grao: number; semente: number };
  animado: { tipo: TipoCena; densidade: number; velocidade: number; fps: FpsCena; toque: boolean };
  /** Imagem escolhida (file:// ou recurso da app). Nunca entra no código de partilha. */
  imagem: { uri: string | null; escurecer: number; desfocar: boolean };
  alvo: 'both' | 'home' | 'lock';
  ligacao: Ligacao;
  /** Desenhado só pelo FDAIE, sem mudar o fundo do Android. */
  local: boolean;
};

export type Rascunho = {
  tema: string;
  destaque: string | null;
  modo: ModoRascunho;
  ajustes: Partial<Estilo>;
  letra: Letra;
  inicio: InicioRascunho;
  paginas: WidgetRascunho[][];
  icones: { forma: (typeof FORMAS_ICONE)[number]; estilo: (typeof ESTILOS_ICONE)[number]; pacote: string | null; pacoteNome: string | null };
  fundo: FundoRascunho;
  bloqueio: { estilo: (typeof ESTILOS_BLOQUEIO)[number] };
  /** Tema do teclado: 'nothing' segue o FDAIE, 'sistema' usa as cores do Android, ou um tema próprio do teclado. */
  teclado: { tema: string };
};

export type Seccao = keyof Rascunho;
export const SECCOES: Seccao[] = ['tema', 'destaque', 'modo', 'ajustes', 'letra', 'inicio', 'paginas', 'icones', 'fundo', 'bloqueio', 'teclado'];

export const INICIO_BASE: InicioRascunho = {
  style: 'widgets', homeCols: 0, homeRows: 0, columns: 0, iconSize: 'medio', labels: true, labelSize: 'medio', dockCount: 5, dockBg: 'nenhum',
  clockPos: 'topo', barPos: 'topo', dockPos: 'fundo', margin: 20, widgetRadius: 0, widgetTransparency: null, widgetBlur: false,
};

export const FUNDO_BASE: FundoRascunho = {
  tipo: 'tema',
  gerado: { tipo: 'grelha', densidade: 0.5, grao: 0.35, semente: 1 },
  animado: { tipo: 'pontos', densidade: 0.5, velocidade: 1, fps: 30, toque: true },
  imagem: { uri: null, escurecer: 0, desfocar: false },
  alvo: 'both', ligacao: 'fundo-segue-tema', local: false,
};

export const RASCUNHO_BASE: Rascunho = {
  tema: 'fdaie', destaque: null, modo: 'system', ajustes: {}, letra: LETRA_BASE,
  inicio: INICIO_BASE, paginas: [[]],
  icones: { forma: 'circulo', estilo: 'traco', pacote: null, pacoteNome: null },
  fundo: FUNDO_BASE, bloqueio: { estilo: 'semana' }, teclado: { tema: 'nothing' },
};

/* ---------------------------------------------------------------- normalizar */

const um = <T extends readonly unknown[]>(lista: T, v: unknown, def: T[number]): T[number] => (lista.includes(v as T[number]) ? (v as T[number]) : def);
const num = (v: unknown, def: number, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : def);
const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});

export function normalizarInicio(x: unknown, base: InicioRascunho = INICIO_BASE): InicioRascunho {
  const o = obj(x);
  return {
    style: um(ESTILOS_INICIO, o.style, base.style),
    homeCols: um([0, 3, 4, 5, 6] as const, o.homeCols, base.homeCols),
    homeRows: um([0, 4, 5, 6, 7, 8] as const, o.homeRows, base.homeRows),
    columns: um([0, 4, 5, 6] as const, o.columns, base.columns),
    iconSize: um(TAMANHOS_ICONE, o.iconSize, base.iconSize),
    labels: typeof o.labels === 'boolean' ? o.labels : base.labels,
    labelSize: um(TAMANHOS_NOME, o.labelSize, base.labelSize),
    dockCount: Math.round(num(o.dockCount, base.dockCount, 3, 6)),
    dockBg: um(FUNDOS_BARRA, o.dockBg, base.dockBg),
    clockPos: um(POSICOES_RELOGIO, o.clockPos, base.clockPos),
    barPos: um(POSICOES_BARRA, o.barPos, base.barPos),
    dockPos: um(POSICOES_DOCA, o.dockPos, base.dockPos),
    margin: Math.round(num(o.margin, base.margin, 8, 40)),
    widgetRadius: Math.round(num(o.widgetRadius, base.widgetRadius, 0, 40)),
    widgetTransparency: o.widgetTransparency === null ? null : typeof o.widgetTransparency === 'number' ? Math.round(num(o.widgetTransparency, 0, 0, 100)) : base.widgetTransparency,
    widgetBlur: typeof o.widgetBlur === 'boolean' ? o.widgetBlur : base.widgetBlur,
  };
}

function normalizarPaginas(x: unknown): WidgetRascunho[][] {
  if (!Array.isArray(x)) return [[]];
  const paginas = x.slice(0, 12).map((p) => (Array.isArray(p) ? p : []).filter((w) => w && typeof w.id === 'string' && typeof w.type === 'string').slice(0, 40).map((w) => {
    const out: WidgetRascunho = { id: w.id, type: w.type, size: typeof w.size === 'string' ? w.size : 's' };
    for (const k of ['w', 'h', 'x', 'y'] as const) if (typeof w[k] === 'number' && Number.isFinite(w[k])) out[k] = Math.max(0, Math.min(12, Math.round(w[k])));
    if (w.opts && typeof w.opts === 'object') out.opts = w.opts;
    return out;
  }));
  return paginas.length ? paginas : [[]];
}

export function normalizarFundo(x: unknown): FundoRascunho {
  const o = obj(x), g = obj(o.gerado), a = obj(o.animado), i = obj(o.imagem);
  const B = FUNDO_BASE;
  return {
    tipo: um(['tema', 'gerado', 'animado', 'imagem', 'sistema'] as const, o.tipo, B.tipo),
    gerado: {
      tipo: um(TIPOS_FUNDO.map((t) => t.id), g.tipo, B.gerado.tipo) as TipoFundo,
      densidade: num(g.densidade, B.gerado.densidade, 0, 1), grao: num(g.grao, B.gerado.grao, 0, 1),
      semente: Math.round(num(g.semente, B.gerado.semente, 0, 1e9)),
    },
    animado: {
      tipo: um(CENAS.map((c) => c.id), a.tipo, B.animado.tipo) as TipoCena,
      densidade: num(a.densidade, B.animado.densidade, 0, 1), velocidade: num(a.velocidade, B.animado.velocidade, 0.3, 2),
      fps: um(FPS_CENA, a.fps, B.animado.fps), toque: typeof a.toque === 'boolean' ? a.toque : B.animado.toque,
    },
    imagem: { uri: typeof i.uri === 'string' && i.uri ? i.uri : null, escurecer: num(i.escurecer, 0, 0, 0.8), desfocar: i.desfocar === true },
    alvo: um(['both', 'home', 'lock'] as const, o.alvo, B.alvo),
    ligacao: um(['fundo-segue-tema', 'tema-segue-fundo', 'independentes'] as const, o.ligacao, B.ligacao),
    local: o.local === true,
  };
}

/** Rascunho válido a partir de qualquer coisa (guardado, recebido num código): o que não se conhece volta à base. */
export function normalizarRascunho(x: unknown, base: Rascunho = RASCUNHO_BASE): Rascunho {
  const o = obj(x), ic = obj(o.icones), bl = obj(o.bloqueio), te = obj(o.teclado);
  return {
    tema: typeof o.tema === 'string' && /^[a-z0-9-]{1,40}$/.test(o.tema) ? o.tema : base.tema,
    destaque: o.destaque === null ? null : normHex(typeof o.destaque === 'string' ? o.destaque : '') ?? base.destaque,
    modo: um(['system', 'light', 'dark'] as const, o.modo, base.modo),
    ajustes: o.ajustes === undefined ? base.ajustes : normalizarAjustes(o.ajustes),
    letra: o.letra === undefined ? base.letra : normalizarLetra(o.letra),
    inicio: normalizarInicio(o.inicio, base.inicio),
    paginas: o.paginas === undefined ? base.paginas : normalizarPaginas(o.paginas),
    icones: {
      forma: um(FORMAS_ICONE, ic.forma, base.icones.forma), estilo: um(ESTILOS_ICONE, ic.estilo, base.icones.estilo),
      pacote: typeof ic.pacote === 'string' ? ic.pacote : ic.pacote === null ? null : base.icones.pacote,
      pacoteNome: typeof ic.pacoteNome === 'string' ? ic.pacoteNome : ic.pacoteNome === null ? null : base.icones.pacoteNome,
    },
    fundo: o.fundo === undefined ? base.fundo : normalizarFundo(o.fundo),
    bloqueio: { estilo: um(ESTILOS_BLOQUEIO, bl.estilo, base.bloqueio.estilo) },
    teclado: { tema: typeof te.tema === 'string' && /^[a-z0-9-]{1,30}$/.test(te.tema) ? te.tema : base.teclado.tema },
  };
}

/* ---------------------------------------------------------------- diferenças e plano */

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Secções que mudaram entre dois rascunhos. */
export const diferencas = (a: Rascunho, b: Rascunho): Seccao[] => SECCOES.filter((k) => !igual(a[k], b[k]));

/**
 * Passos para levar o telefone de `antes` a `depois`, pela ordem certa: o tema primeiro (porque escolher um tema
 * repõe a cor, o modo e os ajustes), o fundo no fim (é o passo mais lento e o único que pode abrir o Android).
 */
export const ORDEM_PASSOS: Seccao[] = ['tema', 'ajustes', 'letra', 'destaque', 'modo', 'inicio', 'paginas', 'icones', 'bloqueio', 'teclado', 'fundo'];

export function planoAplicar(antes: Rascunho, depois: Rascunho): Seccao[] {
  const muda = new Set(diferencas(antes, depois));
  if (muda.has('tema')) {
    // O tema novo repõe estes três: voltam a ser escritos se o rascunho os tiver.
    if (depois.destaque !== null) muda.add('destaque');
    if (Object.keys(depois.ajustes).length) muda.add('ajustes');
    muda.add('modo');
  }
  return ORDEM_PASSOS.filter((k) => muda.has(k));
}

export type ResultadoPlano = { ok: boolean; feitos: Seccao[]; falhou: Seccao | null; repostos: Seccao[]; avisos: string[] };

/**
 * Corre os passos um a um. Um passo pode devolver um aviso (texto) sem falhar, por exemplo quando o Android recusa
 * o fundo e o FDAIE o desenha ele próprio. Se um passo lançar um erro, os passos já feitos e o que falhou voltam ao
 * estado anterior, pela ordem inversa; as falhas da reposição não param a reposição.
 */
export async function executarPlano(
  passos: Seccao[],
  fazer: (s: Seccao) => Promise<string | void>,
  repor: (s: Seccao) => Promise<void>,
): Promise<ResultadoPlano> {
  const feitos: Seccao[] = [];
  const avisos: string[] = [];
  for (const s of passos) {
    try {
      const aviso = await fazer(s);
      if (typeof aviso === 'string' && aviso) avisos.push(aviso);
      feitos.push(s);
    } catch {
      const repostos: Seccao[] = [];
      for (const r of [s, ...[...feitos].reverse()]) {
        try { await repor(r); repostos.push(r); } catch {}
      }
      return { ok: false, feitos, falhou: s, repostos, avisos };
    }
  }
  return { ok: true, feitos, falhou: null, repostos: [], avisos };
}

/* ---------------------------------------------------------------- textos */

export const NOME_SECCAO: Record<Seccao, string> = {
  tema: 'estilo', destaque: 'cor de destaque', modo: 'modo claro ou escuro', ajustes: 'cantos e superfícies', letra: 'letra',
  inicio: 'disposição', paginas: 'widgets', icones: 'ícones', fundo: 'fundo', bloqueio: 'bloqueio', teclado: 'teclado',
};

/** Frase curta do que muda, para o botão Aplicar e para o leitor de ecrã. */
export function resumoMudancas(s: Seccao[]): string {
  const nomes = [...new Set(s.filter((k) => k !== 'modo' || s.length === 1).map((k) => NOME_SECCAO[k]))];
  if (!nomes.length) return 'Sem mudanças';
  if (nomes.length === 1) return `Muda ${nomes[0]}`;
  if (nomes.length <= 3) return `Muda ${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  return `${nomes.length} mudanças`;
}

/** Ajuste do tema: devolve os ajustes sem a chave quando o valor é igual ao do tema de base (fica limpo). */
export function ajustar(ajustes: Partial<Estilo>, base: Estilo, k: keyof Estilo, v: string): Partial<Estilo> {
  const valido = (OPCOES[k] as readonly (readonly [string, string])[]).some(([x]) => x === v);
  if (!valido) return ajustes;
  const out = { ...ajustes } as Record<string, string>;
  if (base[k] === v) delete out[k]; else out[k] = v;
  return out as Partial<Estilo>;
}
