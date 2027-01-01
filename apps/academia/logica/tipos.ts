// Tipos comuns da Academia FDAIE. Lógica pura: nada aqui importa React Native, para a função academia da Neon
// recalcular as pontuações com o mesmo código.

export type Competencia = 'frontend' | 'mobile' | 'backend' | 'dados' | 'cloud' | 'arquitectura' | 'agentes' | 'seguranca' | 'negocio' | 'raciocinio';
export type Jogo = 'compat' | 'arq' | 'agentes' | 'feynman' | 'diag' | 'raciocinio' | 'nback' | 'revisao';

export const COMPETENCIAS: { id: Competencia; nome: string; resumo: string }[] = [
  { id: 'frontend', nome: 'Frontend', resumo: 'React, Next.js, desempenho e acessibilidade na Web.' },
  { id: 'mobile', nome: 'Mobile', resumo: 'React Native, Expo, Android e versões que têm de bater certo.' },
  { id: 'backend', nome: 'Backend', resumo: 'Node.js, Python, APIs, filas e serviços.' },
  { id: 'dados', nome: 'Dados', resumo: 'Postgres, índices, transacções e consultas.' },
  { id: 'cloud', nome: 'Cloud e DevOps', resumo: 'Implantação, escala, observabilidade e custos.' },
  { id: 'arquitectura', nome: 'Arquitectura', resumo: 'Sistemas completos: blocos, falhas, custo e latência.' },
  { id: 'agentes', nome: 'Agentes', resumo: 'Organizações de agentes: papéis, ferramentas, aprovações e auditoria.' },
  { id: 'seguranca', nome: 'Segurança', resumo: 'Autenticação, autorização, segredos e conteúdo de fora.' },
  { id: 'negocio', nome: 'Negócio', resumo: 'Explicar valor, custo e risco a quem decide.' },
  { id: 'raciocinio', nome: 'Raciocínio', resumo: 'Padrões, sequências, lógica e memória de trabalho.' },
];
export const nomeCompetencia = (c: Competencia) => COMPETENCIAS.find((x) => x.id === c)?.nome ?? c;

export const JOGOS: { id: Jogo; nome: string; resumo: string; minutos: string; ranking: boolean }[] = [
  { id: 'compat', nome: 'Compatibilidades', resumo: 'Que versões trabalham juntas e como actualizar sem partir nada.', minutos: '3 min', ranking: true },
  { id: 'arq', nome: 'Arquitectura', resumo: 'Monte um sistema para um caso real e veja onde falha.', minutos: '4 min', ranking: true },
  { id: 'agentes', nome: 'Agentes empresariais', resumo: 'Desenhe uma organização de agentes segura e completa.', minutos: '4 min', ranking: true },
  { id: 'feynman', nome: 'Explica como FDAIE', resumo: 'Explique um tema por palavras suas e descubra as falhas.', minutos: '5 min', ranking: false },
  { id: 'diag', nome: 'Diagnóstico', resumo: 'Encontre o erro ou o gargalo num excerto de código ou registo.', minutos: '3 min', ranking: true },
  { id: 'raciocinio', nome: 'Raciocínio', resumo: 'Sequências, matrizes e grelhas lógicas que se adaptam a si.', minutos: '3 min', ranking: true },
  { id: 'nback', nome: 'Memória dupla', resumo: 'Dual n-back: posição e letra de há n passos.', minutos: '2 min', ranking: true },
  { id: 'revisao', nome: 'Revisão', resumo: 'O que falhou volta na altura certa, com repetição espaçada.', minutos: '2 min', ranking: false },
];
export const nomeJogo = (j: Jogo) => JOGOS.find((x) => x.id === j)?.nome ?? j;
export const JOGOS_RANKING: Jogo[] = JOGOS.filter((j) => j.ranking).map((j) => j.id);

export type Fonte = { nome: string; url: string };

/** Pergunta de escolha múltipla ou de ordenar. As opções já vêm na ordem em que se mostram. */
export type Pergunta = {
  id: string;
  jogo: Jogo;
  competencia: Competencia;
  nivel: number;
  tipo: 'escolha' | 'ordem';
  enunciado: string;
  /** Excerto de código, registo ou desenho, em letra mono. */
  detalhe?: string;
  /** Escolha: as opções. Ordem: os passos, baralhados. */
  opcoes: string[];
  /** Escolha: índice da certa. Ordem: índices das opções pela ordem certa. */
  certa: number | number[];
  explicacao: string;
  fontes: Fonte[];
  /** Matriz do raciocínio: 8 células e a que falta (desenho em texto). */
  grelha?: string[];
};

export type RespostaPergunta = number | number[] | null;

export const NIVEIS = [1, 2, 3, 4, 5] as const;
export const nomeNivel = (n: number) => ['Base', 'Prático', 'Sólido', 'Avançado', 'Especialista'][Math.min(5, Math.max(1, n)) - 1];

/** Uma resposta está certa? Ordem: só a sequência exacta. */
export function certaPergunta(p: Pergunta, r: RespostaPergunta): boolean {
  if (r === null || r === undefined) return false;
  if (p.tipo === 'escolha') return typeof r === 'number' && r === p.certa;
  const c = p.certa as number[];
  return Array.isArray(r) && r.length === c.length && r.every((x, i) => x === c[i]);
}
