/*
 * Ecrã por pedido: formato declarativo dos widgets e painéis gerados.
 *
 * Um widget gerado é só uma descrição em JSON: disposição (linha, coluna, grelha, pilha), componentes (número em
 * matriz de pontos, anel, barras, linha de tendência, lista, texto, botão, interruptor, temporizador), ligações a
 * dados (métricas da camada de dados, ferramentas de leitura do agente, hora e data) e acções (ferramentas do agente,
 * sempre pelas regras do motor). Não leva código nem dados da pessoa: os valores são lidos no telefone, ao desenhar.
 */

export const ESPEC_VERSAO = 1;

/** Componentes conhecidos. Um componente desconhecido é ignorado ao validar e ao desenhar. */
export const COMPONENTES = ['numero', 'anel', 'barras', 'tendencia', 'lista', 'texto', 'botao', 'interruptor', 'temporizador'] as const;
export type Componente = (typeof COMPONENTES)[number];
export const CONTENTORES = ['linha', 'coluna', 'grelha', 'pilha'] as const;
export type Contentor = (typeof CONTENTORES)[number];

/** Nome de cada peça, para a pessoa (Ajustar, leitor de ecrã). */
export const NOME_PECA: Record<Componente | Contentor, string> = {
  numero: 'Número grande', anel: 'Anel', barras: 'Barras', tendencia: 'Linha de tendência', lista: 'Lista', texto: 'Texto',
  botao: 'Botão de acção', interruptor: 'Interruptor', temporizador: 'Temporizador',
  linha: 'Lado a lado', coluna: 'Em coluna', grelha: 'Grelha', pilha: 'Sobrepostos',
};

/** Valor simples aceite nos argumentos das ferramentas. */
export type ArgValor = string | number | boolean;
export type Args = Record<string, ArgValor>;

/** Como juntar os pontos de uma métrica num número. */
export type Agregacao = 'hoje' | 'ultimo' | 'media7';

export type Fonte =
  | { k: 'metrica'; id: string; agg?: Agregacao }
  /** Resultado de uma ferramenta de leitura; campo escolhe um valor de data (por exemplo 'hoje', 'eventos'). */
  | { k: 'ferramenta'; nome: string; args?: Args; campo?: string }
  | { k: 'hora' }
  | { k: 'data' };

export type Accao = { ferramenta: string; args?: Args };

export type No =
  | { t: 'linha' | 'coluna' | 'pilha'; filhos: No[] }
  | { t: 'grelha'; colunas?: 2 | 3; filhos: No[] }
  | { t: 'numero'; fonte: Fonte; rotulo?: string; unidade?: string; casas?: 0 | 1 }
  /** meta: número fixo; metaCampo: campo do mesmo resultado da ferramenta (por exemplo 'meta'). */
  | { t: 'anel'; fonte: Fonte; meta?: number; metaCampo?: string; rotulo?: string; unidade?: string }
  | { t: 'barras'; fonte: Fonte; dias?: 7 | 14; rotulo?: string }
  | { t: 'tendencia'; fonte: Fonte; dias?: 7 | 14 | 30; rotulo?: string }
  | { t: 'lista'; fonte: Fonte; max?: number; rotulo?: string }
  | { t: 'texto'; texto?: string; fonte?: Fonte; tam?: 'p' | 'm' | 'g' }
  | { t: 'botao'; rotulo: string; accao: Accao }
  /** O estado vem de um campo verdadeiro ou falso da fonte (por exemplo 'activo' do jejum). */
  | { t: 'interruptor'; rotulo: string; fonte: Fonte; ligar: Accao; desligar: Accao }
  /** Contagem local; accao opcional (por exemplo o temporizador do Relógio, que toca com a app fechada). */
  | { t: 'temporizador'; minutos: number; rotulo?: string; accao?: Accao };

export type NoFolha = Exclude<No, { filhos: No[] }>;
export const eContentor = (n: No): n is Extract<No, { filhos: No[] }> => (CONTENTORES as readonly string[]).includes(n.t);

export type Tamanho = { w: number; h: number };

export type Espec = {
  v: typeof ESPEC_VERSAO;
  titulo: string;
  tamanho: Tamanho;
  raiz: No;
  /** Veio de um código partilhado (partilha.ts): apagar e enviar pedem sempre confirmação (agente/policy.ts). */
  origem?: 'partilha';
};

/** Limites do formato: protegem o ecrã inicial de widgets pesados ou ilegíveis. */
export const LIMITES = {
  colunas: 4,
  linhas: 4,
  profundidade: 3,
  pecas: 12,
  filhosPorContentor: 6,
  itensLista: 5,
  titulo: 40,
  rotulo: 24,
  texto: 120,
  minutos: 600,
  args: 6,
} as const;

/** Espaço mínimo de cada componente na grelha do início (colunas x linhas). */
export const MINIMO: Record<Componente, Tamanho> = {
  numero: { w: 1, h: 1 }, anel: { w: 1, h: 1 }, texto: { w: 1, h: 1 }, botao: { w: 1, h: 1 }, interruptor: { w: 2, h: 1 },
  temporizador: { w: 1, h: 1 }, barras: { w: 2, h: 1 }, tendencia: { w: 2, h: 1 }, lista: { w: 2, h: 2 },
};

/** Percorre a árvore em profundidade. */
export function percorrer(n: No, fn: (n: No, caminho: number[]) => void, caminho: number[] = []) {
  fn(n, caminho);
  if (eContentor(n)) n.filhos.forEach((f, i) => percorrer(f, fn, [...caminho, i]));
}

export function contarPecas(n: No): number {
  let c = 0;
  percorrer(n, (x) => { if (!eContentor(x)) c++; });
  return c;
}

export function folhas(n: No): NoFolha[] {
  const out: NoFolha[] = [];
  percorrer(n, (x) => { if (!eContentor(x)) out.push(x as NoFolha); });
  return out;
}

/** Nó num caminho (índices dos filhos desde a raiz), ou null. */
export function noEm(raiz: No, caminho: number[]): No | null {
  let n: No = raiz;
  for (const i of caminho) {
    if (!eContentor(n) || !n.filhos[i]) return null;
    n = n.filhos[i];
  }
  return n;
}

/** Cópia da árvore com o nó do caminho substituído (ou retirado, com null). Contentores vazios desaparecem. */
export function trocarNo(raiz: No, caminho: number[], novo: No | null): No | null {
  if (!caminho.length) return novo;
  if (!eContentor(raiz)) return raiz;
  const [i, ...resto] = caminho;
  const filhos = raiz.filhos.map((f, k) => (k === i ? trocarNo(f, resto, novo) : f)).filter((f): f is No => !!f);
  if (!filhos.length) return null;
  if (filhos.length === 1 && raiz.t !== 'grelha') return filhos[0];
  return { ...raiz, filhos } as No;
}

/** Ferramentas e métricas que um widget usa (para a privacidade, o registo e a aprendizagem). */
export function usos(e: Pick<Espec, 'raiz'>): { metricas: string[]; leituras: string[]; accoes: string[] } {
  const m = new Set<string>(); const l = new Set<string>(); const a = new Set<string>();
  const fonte = (f?: Fonte) => { if (f?.k === 'metrica') m.add(f.id); else if (f?.k === 'ferramenta') l.add(f.nome); };
  for (const x of folhas(e.raiz)) {
    if ('fonte' in x) fonte(x.fonte);
    if (x.t === 'botao') a.add(x.accao.ferramenta);
    if (x.t === 'interruptor') { a.add(x.ligar.ferramenta); a.add(x.desligar.ferramenta); }
    if (x.t === 'temporizador' && x.accao) a.add(x.accao.ferramenta);
  }
  return { metricas: [...m], leituras: [...l], accoes: [...a] };
}
