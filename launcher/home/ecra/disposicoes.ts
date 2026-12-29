import type { BarPos, ClockPos, DockPos, HomeStyle, IconSize, LauncherPrefs } from '@nothing/core/launcher';
import type { Placed } from '../widgetRegistry';

/*
 * Disposições do ecrã inicial, posições (relógio, barra FDAIE, barra de apps) e predefinições que juntam
 * disposição, posições, widgets e tema. Tudo dados e funções puras, testados em __tests__/ecra-inicial-disposicoes.test.ts.
 */

export type LayoutInfo = { id: HomeStyle; label: string; desc: string; novo?: boolean; umaMao: string };

/** Grupos da galeria: cada disposição e cada predefinição pertence a um. */
export type Grupo = 'minimo' | 'lista' | 'mosaico' | 'widgets' | 'tipografico';
export const GRUPOS: { id: Grupo; nome: string; nota: string }[] = [
  { id: 'minimo', nome: 'Mínimo', nota: 'Pouco no ecrã, relógio e o essencial.' },
  { id: 'lista', nome: 'Lista', nota: 'Nomes das apps em letra grande e índice alfabético.' },
  { id: 'mosaico', nome: 'Mosaico', nota: 'Blocos e colunas de widgets com dados reais.' },
  { id: 'widgets', nome: 'Widgets', nota: 'Páginas livres de widgets e apps.' },
  { id: 'tipografico', nome: 'Tipográfico', nota: 'Revista, matriz de pontos e linha do tempo.' },
];
/** Grupo de cada disposição. */
export const GRUPO_DA_DISPOSICAO: Record<HomeStyle, Grupo> = {
  lista: 'lista', minimal: 'minimo', foco: 'minimo', periferico: 'minimo', laterais: 'minimo',
  mosaico: 'mosaico', colunas: 'mosaico', painel: 'mosaico',
  widgets: 'widgets', grelha: 'widgets', inteligente: 'widgets', paginas: 'widgets',
  editorial: 'tipografico', matriz: 'tipografico', linha: 'tipografico',
};

export const LAYOUTS: LayoutInfo[] = [
  { id: 'widgets', label: 'Widgets', desc: 'Grelha livre de widgets com dados reais, várias páginas.', umaMao: 'Deslize para baixo em qualquer ponto para as notificações.' },
  { id: 'lista', label: 'Lista', desc: 'Favoritas em letra grande, índice alfabético na beira e notificações na linha.', novo: true, umaMao: 'O índice fica na beira, onde o polegar chega sem esticar.' },
  { id: 'mosaico', label: 'Mosaico', desc: 'Widgets em blocos de tamanhos diferentes, encaixados como um mosaico.', novo: true, umaMao: 'O bloco grande fica ao alcance do polegar.' },
  { id: 'colunas', label: 'Colunas', desc: 'Duas colunas de widgets que descem lado a lado.', novo: true, umaMao: 'Cada coluna lê-se de cima para baixo com uma só mão.' },
  { id: 'foco', label: 'Foco', desc: 'Um só widget grande, o que mais interessa agora, e a barra FDAIE.', novo: true, umaMao: 'Tudo cabe num ecrã, sem rolar.' },
  { id: 'periferico', label: 'Polegar', desc: 'Tudo na metade de baixo, ao alcance do polegar.', novo: true, umaMao: 'A metade de cima fica livre; nada exige esticar o dedo.' },
  { id: 'editorial', label: 'Editorial', desc: 'Início tipográfico, como a primeira página de uma revista.', novo: true, umaMao: 'As apps são palavras grandes, fáceis de acertar.' },
  { id: 'matriz', label: 'Matriz', desc: 'Relógio em matriz de pontos, anéis de luz e apps em pontos.', novo: true, umaMao: 'Os anéis e as apps ficam na metade de baixo.' },
  { id: 'linha', label: 'Linha do tempo', desc: 'O dia numa linha vertical: agenda, tarefas, jejum, alarmes e sol.', novo: true, umaMao: 'O agora aparece sempre no centro do ecrã.' },
  { id: 'laterais', label: 'Painéis laterais', desc: 'Deslize para a esquerda para os widgets e para a direita para as apps.', novo: true, umaMao: 'O centro tem só o relógio e a barra.' },
  { id: 'inteligente', label: 'Inteligente', desc: 'Sugere apps conforme a hora e o uso.', umaMao: 'As sugestões ficam no topo.' },
  { id: 'grelha', label: 'Grelha', desc: 'Todas as apps do NOTHING numa grelha.', umaMao: 'Pode reduzir as colunas para ícones maiores.' },
  { id: 'minimal', label: 'Mínimo', desc: 'Relógio grande e nomes das apps, sem ícones.', umaMao: 'Os nomes são alvos grandes.' },
  { id: 'paginas', label: 'Páginas', desc: 'Ecrãs na horizontal, sem deslizar para baixo.', umaMao: 'Mude de página com o polegar.' },
  { id: 'painel', label: 'Painel', desc: 'Só os cartões com a informação do dia.', umaMao: 'Os cartões descem por baixo do relógio.' },
];
export const NEW_LAYOUTS = LAYOUTS.filter((l) => l.novo).map((l) => l.id);
export const isNewLayout = (s: HomeStyle) => NEW_LAYOUTS.includes(s);

export const CLOCK_POSITIONS: { id: ClockPos; label: string }[] = [
  { id: 'topo', label: 'Em cima' }, { id: 'centro', label: 'Ao centro' }, { id: 'fundo', label: 'Em baixo' }, { id: 'lado', label: 'De lado' }, { id: 'escondido', label: 'Escondido' },
];
export const BAR_POSITIONS: { id: BarPos; label: string }[] = [
  { id: 'topo', label: 'Em cima' }, { id: 'fundo', label: 'Em baixo' }, { id: 'flutuante', label: 'A flutuar' },
];
export const DOCK_POSITIONS: { id: DockPos; label: string }[] = [
  { id: 'fundo', label: 'Em baixo' }, { id: 'lado', label: 'Coluna lateral' }, { id: 'escondida', label: 'Escondida' },
];
export const ICON_SIZES: { id: IconSize; label: string }[] = [
  { id: 'pequeno', label: 'Pequenos' }, { id: 'medio', label: 'Médios' }, { id: 'grande', label: 'Grandes' },
];
export const DENSITIES: { id: 0 | 4 | 5 | 6; label: string }[] = [
  { id: 4, label: 'Folgada' }, { id: 0, label: 'Automática' }, { id: 5, label: 'Normal' }, { id: 6, label: 'Densa' },
];

/** Posições efectivas, com os valores de origem para cópias antigas. */
export function positionsOf(p: Partial<LauncherPrefs>): { clock: ClockPos; bar: BarPos; dock: DockPos } {
  return { clock: p.clockPos ?? 'topo', bar: p.barPos ?? 'topo', dock: p.dockPos ?? 'fundo' };
}

// ---- predefinições

type W = [type: string, w: number, h: number, opts?: Record<string, unknown>];
export type Preset = {
  id: string;
  name: string;
  desc: string;
  style: HomeStyle;
  prefs: Partial<LauncherPrefs>;
  /** Uma lista por página; cada widget com tipo, colunas e linhas. */
  pages: W[][];
  /** Tema do catálogo (tema:estilo) e cor de destaque livre (tema:destaque); null mantém a cor do tema. */
  theme: { estilo: string; destaque: string | null } | null;
  /** Grupo na galeria; por omissão, o da disposição. */
  grupo?: Grupo;
};

/** Grupo de uma predefinição na galeria. */
export const grupoDe = (p: Pick<Preset, 'style' | 'grupo'>): Grupo => p.grupo ?? GRUPO_DA_DISPOSICAO[p.style] ?? 'widgets';

/** Predefinições agrupadas pela ordem de GRUPOS, sem grupos vazios. */
export function presetsPorGrupo(lista: Preset[] = PRESETS): { grupo: (typeof GRUPOS)[number]; presets: Preset[] }[] {
  return GRUPOS.map((g) => ({ grupo: g, presets: lista.filter((p) => grupoDe(p) === g.id) })).filter((x) => x.presets.length > 0);
}

export const PRESETS: Preset[] = [
  {
    id: 'fdaie', name: 'FDAIE', desc: 'A identidade de origem: relógio com o Cursor, agenda, saúde e música, em grafite e brasa.', style: 'widgets',
    prefs: { clockPos: 'topo', barPos: 'topo', dockPos: 'fundo', homeCols: 0, homeRows: 0, labels: true },
    pages: [[['agenda-contagem', 4, 1], ['saude-hoje', 2, 2], ['musica-agora', 2, 2], ['tarefas-hoje', 4, 2]], [['citacao', 4, 2], ['nota-fixada', 2, 2], ['jejum', 2, 2]]],
    theme: { estilo: 'fdaie', destaque: null },
  },
  {
    id: 'lista', name: 'Lista', desc: 'Só nomes, em letra grande, e um índice alfabético. Sem ícones nem cartões.', style: 'lista',
    prefs: { clockPos: 'topo', barPos: 'flutuante', dockPos: 'escondida', labels: true },
    pages: [[['agenda-contagem', 4, 1]]],
    theme: { estilo: 'lista', destaque: null },
  },
  {
    id: 'lista-papel', name: 'Lista clara', desc: 'A Lista em papel quente, com o cobalto como destaque.', style: 'lista',
    prefs: { clockPos: 'topo', barPos: 'flutuante', dockPos: 'escondida', labels: true },
    pages: [[['agenda-contagem', 4, 1]]],
    theme: { estilo: 'fdaie-papel', destaque: null },
  },
  {
    id: 'classico', name: 'NOTHING', desc: 'Relógio em pontos, saúde do dia e música, no tema de origem.', style: 'widgets',
    prefs: { clockPos: 'topo', barPos: 'topo', dockPos: 'fundo', homeCols: 0, homeRows: 0, labels: true },
    pages: [[['relogio-matriz', 4, 2], ['saude-hoje', 2, 2], ['jejum', 2, 2], ['agenda-contagem', 4, 1], ['musica-agora', 4, 1]], [['tarefas-hoje', 4, 2], ['nota-fixada', 2, 2], ['citacao', 2, 2]]],
    theme: { estilo: 'nothing', destaque: null },
  },
  {
    id: 'matriz', name: 'Matriz', desc: 'Tudo em pontos de luz: relógio, anéis de bateria e de jejum.', style: 'matriz',
    prefs: { clockPos: 'centro', barPos: 'fundo', dockPos: 'fundo', labels: false },
    pages: [[['bateria-glifo', 2, 2], ['jejum', 2, 2], ['passos-treino', 4, 1]]],
    theme: { estilo: 'matriz', destaque: null },
  },
  {
    id: 'editorial', name: 'Revista', desc: 'Manchete, agenda em texto e apps como índice.', style: 'editorial',
    prefs: { clockPos: 'topo', barPos: 'fundo', dockPos: 'escondida', labels: true },
    pages: [[['manchete', 4, 2], ['agenda-contagem', 4, 1], ['citacao', 4, 1]]],
    theme: { estilo: 'jornal', destaque: null },
  },
  {
    id: 'foco', name: 'Foco', desc: 'Um só widget, o que interessa agora, num ecrã escuro e calmo.', style: 'foco',
    prefs: { clockPos: 'topo', barPos: 'fundo', dockPos: 'escondida', labels: false },
    pages: [[['pilha', 4, 4, { stack: ['agenda-contagem', 'jejum', 'musica-agora', 'tarefas-hoje', 'temporizador', 'saude-hoje'] }]]],
    theme: { estilo: 'amoled', destaque: null },
  },
  {
    id: 'polegar', name: 'Polegar', desc: 'Para usar com uma só mão: tudo na metade de baixo.', style: 'periferico',
    prefs: { clockPos: 'fundo', barPos: 'fundo', dockPos: 'fundo', iconSize: 'grande', labels: false },
    pages: [[['pilha', 2, 2, { stack: ['agenda-contagem', 'musica-agora', 'jejum', 'tempo-horas'] }], ['atalhos', 2, 2], ['fdaie-sugestoes', 4, 1]]],
    theme: { estilo: 'grafite-suave', destaque: null },
  },
  {
    id: 'colunas', name: 'Duas colunas', desc: 'Colunas de widgets para ler de relance.', style: 'colunas',
    prefs: { clockPos: 'topo', barPos: 'topo', dockPos: 'fundo' },
    pages: [[['tempo-horas', 2, 2], ['agenda-contagem', 2, 2], ['agua', 2, 2], ['tarefas-hoje', 2, 3], ['sono', 2, 2], ['carteira-mes', 2, 2], ['noticias-ia', 2, 2]]],
    theme: { estilo: 'papel', destaque: null },
  },
  {
    id: 'mosaico', name: 'Blocos', desc: 'Blocos de tamanhos diferentes, em vidro cinzento.', style: 'mosaico',
    prefs: { clockPos: 'topo', barPos: 'flutuante', dockPos: 'fundo' },
    pages: [[['relogio-matriz', 4, 2], ['saude-hoje', 2, 2], ['tempo-horas', 2, 2], ['musica-agora', 4, 1], ['sol-lua', 2, 1], ['bateria-glifo', 2, 1]]],
    theme: { estilo: 'vidro-cinza', destaque: null },
  },
  {
    id: 'dia', name: 'O meu dia', desc: 'Linha do tempo com a agenda, as tarefas, o jejum e o sol.', style: 'linha',
    prefs: { clockPos: 'topo', barPos: 'fundo', dockPos: 'fundo' },
    pages: [[['agenda-contagem', 4, 1], ['tarefas-hoje', 4, 2]]],
    theme: { estilo: 'clareza', destaque: null },
  },
  {
    id: 'laterais', name: 'Três painéis', desc: 'Widgets à esquerda, apps à direita, o centro limpo.', style: 'laterais',
    prefs: { clockPos: 'centro', barPos: 'fundo', dockPos: 'escondida' },
    pages: [[['relogio-mundial', 4, 2], ['agenda-contagem', 4, 1], ['tarefas-hoje', 4, 2], ['carteira-mes', 2, 2], ['por-ler', 2, 2]]],
    theme: { estilo: 'noite-profunda', destaque: null },
  },
  {
    id: 'atleta', name: 'Treino e saúde', desc: 'Pontuação do dia, jejum, água, passos e sono.', style: 'widgets',
    prefs: { clockPos: 'topo', barPos: 'topo', dockPos: 'fundo', homeCols: 4, homeRows: 6 },
    pages: [[['saude-hoje', 2, 2], ['jejum', 2, 2], ['agua', 4, 1], ['passos-treino', 4, 1], ['sono', 2, 2], ['humor-semana', 2, 2]], [['calorias-dia', 4, 2], ['temporizador', 2, 2], ['cronometro', 2, 2]]],
    theme: { estilo: 'tonal-verde', destaque: null },
  },
  {
    id: 'produtivo', name: 'Trabalho', desc: 'Agenda, tarefas, nota fixada e mensagens, numa grelha densa.', style: 'widgets',
    prefs: { clockPos: 'topo', barPos: 'topo', dockPos: 'fundo', homeCols: 5, homeRows: 7 },
    pages: [[['agenda-contagem', 4, 1], ['por-ler', 1, 1], ['tarefas-hoje', 3, 3], ['nota-fixada', 2, 2], ['intencao', 4, 1], ['fdaie-sugestoes', 4, 1]]],
    theme: { estilo: 'branco-absoluto', destaque: null },
  },
  {
    id: 'luanda', name: 'Luanda', desc: 'Hora do mundo, tempo, rádio e notícias, nas cores de Luanda.', style: 'widgets',
    prefs: { clockPos: 'topo', barPos: 'topo', dockPos: 'fundo' },
    pages: [[['relogio-mundial', 4, 2], ['tempo-horas', 4, 2], ['radio-favorita', 2, 2], ['sol-lua', 2, 2], ['noticias-ia', 4, 2]]],
    theme: { estilo: 'luanda', destaque: null },
  },
  {
    id: 'lateral', name: 'Coluna de apps', desc: 'Nomes grandes, relógio de lado e apps numa coluna à direita.', style: 'minimal',
    prefs: { clockPos: 'lado', barPos: 'flutuante', dockPos: 'lado', labels: true },
    pages: [[['citacao', 4, 2]]],
    theme: { estilo: 'tinta-electronica', destaque: null },
  },
];

/** Widgets de uma predefinição, com ids únicos e estáveis dentro dela. */
export function presetPages(p: Preset, stamp: string): Placed[][] {
  return p.pages.map((page, pi) => page.map(([type, w, h, opts], i) => ({
    id: `${p.id}-${stamp}-${pi}-${i}`, type, size: w >= 2 && h >= 2 ? 'l' : w >= 2 ? 'm' : 's', w, h, ...(opts ? { opts: { ...opts } } : {}),
  } as Placed)));
}

/** O que aplicar ao escolher uma predefinição: preferências por cima das actuais, páginas novas e tema. */
export function presetSetup(p: Preset, current: LauncherPrefs, stamp: string): { prefs: LauncherPrefs; pages: Placed[][]; theme: Preset['theme'] } {
  return { prefs: { ...current, ...p.prefs, style: p.style }, pages: presetPages(p, stamp), theme: p.theme };
}

/** Tipos de widget de que uma predefinição precisa (para avisar se algum não está registado). */
export const presetTypes = (p: Preset) => [...new Set(p.pages.flat().flatMap(([t, , , o]) => [t, ...(Array.isArray(o?.stack) ? (o!.stack as string[]) : [])]))];

// ---- linha do tempo do dia

export type TimelineKind = 'evento' | 'tarefa' | 'jejum' | 'alarme' | 'sol' | 'agora';
export type TimelineItem = { id: string; at: number; kind: TimelineKind; title: string; detail?: string; past: boolean; open?: { module: string; screen?: string } };

/**
 * Junta o dia numa só linha, por hora: eventos, tarefas com hora (as sem hora ficam ao meio-dia), fim do jejum,
 * alarmes e o sol. O marcador "agora" entra no seu lugar. Só o dia de hoje, das 0 às 24 horas locais.
 */
export function dayTimeline(o: {
  now: number;
  events?: { title: string; start: number; end: number; allDay?: boolean; location?: string | null }[];
  tasks?: { id: string; title: string; dueAt: number | null; done?: boolean }[];
  fastEnd?: number | null;
  alarms?: { id: string; at: number; label?: string }[];
  sunrise?: number | null;
  sunset?: number | null;
}): TimelineItem[] {
  const d = new Date(o.now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const end = start + 86400000;
  const inDay = (t: number) => t >= start && t < end;
  const out: TimelineItem[] = [];
  for (const [i, e] of (o.events ?? []).entries()) {
    const at = e.allDay ? start + 8 * 3600000 : e.start;
    if (!inDay(at) && !(e.start < start && e.end > start)) continue;
    out.push({ id: `e${i}`, at: Math.max(at, start), kind: 'evento', title: e.title || 'Evento', detail: e.allDay ? 'Todo o dia' : e.location || undefined, past: e.end <= o.now, open: { module: 'calendar' } });
  }
  for (const t of o.tasks ?? []) {
    if (t.done) continue;
    const at = t.dueAt ?? start + 12 * 3600000;
    if (!inDay(at)) continue;
    out.push({ id: `t${t.id}`, at, kind: 'tarefa', title: t.title, detail: t.dueAt ? undefined : 'Sem hora', past: false, open: { module: 'tasks' } });
  }
  if (o.fastEnd && inDay(o.fastEnd)) out.push({ id: 'jejum', at: o.fastEnd, kind: 'jejum', title: 'Fim do jejum', past: o.fastEnd <= o.now, open: { module: 'fasting' } });
  for (const a of o.alarms ?? []) if (inDay(a.at)) out.push({ id: `a${a.id}`, at: a.at, kind: 'alarme', title: a.label || 'Alarme', past: a.at <= o.now, open: { module: 'clock' } });
  if (o.sunrise && inDay(o.sunrise)) out.push({ id: 'nascer', at: o.sunrise, kind: 'sol', title: 'Nascer do sol', past: o.sunrise <= o.now });
  if (o.sunset && inDay(o.sunset)) out.push({ id: 'por', at: o.sunset, kind: 'sol', title: 'Pôr do sol', past: o.sunset <= o.now });
  out.push({ id: 'agora', at: o.now, kind: 'agora', title: 'Agora', past: false });
  return out.sort((a, b) => a.at - b.at || (a.kind === 'agora' ? 1 : b.kind === 'agora' ? -1 : 0));
}

// ---- mosaico

/** Moldes do mosaico: tamanhos que se repetem por ordem, em 4 colunas. */
export const BENTO: [number, number][] = [[4, 2], [2, 2], [2, 2], [2, 1], [2, 1], [4, 1], [2, 2], [1, 1], [1, 1], [4, 2]];
/** Tamanho de cada widget no mosaico, pela posição, sem mexer no que está gravado na página. */
export const bentoSpan = (i: number): [number, number] => BENTO[i % BENTO.length];

/** Duas colunas equilibradas pela altura: cada widget vai para a coluna mais curta. */
export function twoColumns<T>(items: T[], heightOf: (t: T) => number): [T[], T[]] {
  const cols: [T[], T[]] = [[], []];
  const h = [0, 0];
  for (const it of items) { const k = h[0] <= h[1] ? 0 : 1; cols[k].push(it); h[k] += Math.max(1, heightOf(it)); }
  return cols;
}
