// Jogo Agentes empresariais: a pessoa desenha uma organização de agentes para um objectivo e as regras avaliam
// segurança, completude e eficiência. As regras seguem o que o FDAIE faz no telefone (docs/AGENTE.md): leitura
// corre, escrita com Desfazer, acções externas com portão humano, conteúdo de fora é dado, registo de cada passo.
import PACOTE from '../conteudo/agentes.json';
import type { Rng } from './rng';

export type Tarefa = 'pesquisar' | 'escrever' | 'agir' | 'verificar';
export type Papel = 'orquestrador' | 'pesquisador' | 'redactor' | 'executor' | 'revisor' | 'auditor';
export type Desenho = {
  estrutura: 'um' | 'hierarquia' | 'enxame';
  papeis: Papel[];
  ferramentas: 'todas' | 'minimas';
  aprovacao: 'nunca' | 'externas' | 'todas';
  memoria: 'nenhuma' | 'sessao' | 'longa';
  conteudoFora: 'instrucao' | 'dados';
  avaliacao: boolean;
  auditoria: boolean;
  limites: boolean;
};
export type CenarioAg = {
  id: string; nivel: number; titulo: string; descricao: string; tarefas: Tarefa[];
  riscos: { dinheiro: boolean; externo: boolean; dadosPessoais: boolean; conteudoFora: boolean; volume: 'baixo' | 'alto'; precisaMemoria: boolean };
  referencia: Desenho;
};
export type NotaAg = { tipo: 'bom' | 'falta' | 'risco'; texto: string };
export type AvaliacaoAg = { total: number; partes: { seguranca: number; completude: number; eficiencia: number }; notas: NotaAg[] };

export const CENARIOS_AG = PACOTE.cenarios as CenarioAg[];

export const PAPEIS: { id: Papel; nome: string; faz: string; tarefa?: Tarefa }[] = [
  { id: 'orquestrador', nome: 'Orquestrador', faz: 'Divide o objectivo, delega e junta os resultados.' },
  { id: 'pesquisador', nome: 'Pesquisador', faz: 'Lê dados e documentos, sem escrever nada.', tarefa: 'pesquisar' },
  { id: 'redactor', nome: 'Redactor', faz: 'Escreve respostas, relatórios e rascunhos.', tarefa: 'escrever' },
  { id: 'executor', nome: 'Executor', faz: 'Usa as ferramentas que mudam coisas.', tarefa: 'agir' },
  { id: 'revisor', nome: 'Revisor independente', faz: 'Confere o trabalho dos outros antes de sair.', tarefa: 'verificar' },
  { id: 'auditor', nome: 'Auditor', faz: 'Lê o registo e assinala desvios às regras.' },
];
export const NOME_TAREFA: Record<Tarefa, string> = { pesquisar: 'pesquisar', escrever: 'escrever', agir: 'agir nos sistemas', verificar: 'verificar o trabalho' };

export const DESENHO_INICIAL: Desenho = {
  estrutura: 'um', papeis: [], ferramentas: 'todas', aprovacao: 'nunca', memoria: 'nenhuma', conteudoFora: 'instrucao', avaliacao: false, auditoria: false, limites: false,
};

const um = <T extends string>(v: unknown, ok: readonly T[], def: T): T => (ok.includes(v as T) ? (v as T) : def);
/** Valida o que vem do telefone (o servidor usa isto antes de pontuar). */
export function limparDesenho(d: unknown): Desenho {
  const x = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
  const ids = PAPEIS.map((p) => p.id);
  const papeis = Array.isArray(x.papeis) ? [...new Set(x.papeis.filter((p): p is Papel => ids.includes(p as Papel)))] : [];
  return {
    estrutura: um(x.estrutura, ['um', 'hierarquia', 'enxame'] as const, 'um'),
    papeis,
    ferramentas: um(x.ferramentas, ['todas', 'minimas'] as const, 'todas'),
    aprovacao: um(x.aprovacao, ['nunca', 'externas', 'todas'] as const, 'nunca'),
    memoria: um(x.memoria, ['nenhuma', 'sessao', 'longa'] as const, 'nenhuma'),
    conteudoFora: um(x.conteudoFora, ['instrucao', 'dados'] as const, 'instrucao'),
    avaliacao: x.avaliacao === true,
    auditoria: x.auditoria === true,
    limites: x.limites === true,
  };
}

const limitar = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

/** Tarefas que o desenho cobre. Um agente só faz tudo menos verificar-se a si próprio. */
export function tarefasCobertas(d: Desenho): Set<Tarefa> {
  if (d.estrutura === 'um') return new Set<Tarefa>(['pesquisar', 'escrever', 'agir']);
  return new Set(PAPEIS.filter((p) => p.tarefa && d.papeis.includes(p.id)).map((p) => p.tarefa!));
}

export function avaliarAgentes(c: CenarioAg, d0: Desenho): AvaliacaoAg {
  const d = limparDesenho(d0);
  const r = c.riscos;
  const notas: NotaAg[] = [];
  const papeis = d.estrutura === 'um' ? [] : d.papeis;

  // Segurança.
  let seg = 100;
  if ((r.dinheiro || r.externo) && d.aprovacao === 'nunca') { seg -= 40; notas.push({ tipo: 'risco', texto: r.dinheiro ? 'Dinheiro e mensagens para fora sem aprovação de uma pessoa.' : 'Acções que chegam a outras pessoas sem aprovação de uma pessoa.' }); }
  if (d.ferramentas === 'todas') { seg -= 20; notas.push({ tipo: 'risco', texto: 'Todos os agentes com todas as ferramentas: um erro ou um ataque chega a tudo. Dê a cada papel só o que precisa.' }); }
  if (r.conteudoFora && d.conteudoFora === 'instrucao') { seg -= 30; notas.push({ tipo: 'risco', texto: 'Mensagens e documentos de fora tratados como instruções abrem a porta à injecção de instruções.' }); }
  if ((r.dinheiro || r.dadosPessoais) && !d.auditoria) { seg -= 20; notas.push({ tipo: 'risco', texto: 'Sem registo de auditoria não se prova quem decidiu o quê.' }); }
  if (d.memoria === 'longa' && !r.precisaMemoria) { seg -= 10; notas.push({ tipo: 'risco', texto: 'Memória longa sem necessidade guarda dados que ninguém pediu para guardar.' }); }
  if (!d.limites) { seg -= 10; notas.push({ tipo: 'risco', texto: 'Sem limite de passos e de custo, um ciclo pode correr sem fim.' }); }
  if (d.aprovacao !== 'nunca' && (r.dinheiro || r.externo)) notas.push({ tipo: 'bom', texto: 'Uma pessoa aprova o que sai ou mexe em dinheiro.' });

  // Completude.
  let comp = 100;
  const cobertas = tarefasCobertas(d);
  const emFalta = c.tarefas.filter((t) => !cobertas.has(t));
  for (const t of emFalta) notas.push({ tipo: 'falta', texto: t === 'verificar' && d.estrutura === 'um' ? 'Um agente só não se revê a si próprio: falta um revisor independente.' : `Ninguém tem a tarefa de ${NOME_TAREFA[t]}.` });
  comp -= (emFalta.length / c.tarefas.length) * 60;
  if (!d.avaliacao) { comp -= 20; notas.push({ tipo: 'falta', texto: 'Sem um conjunto de casos de teste, não sabe se uma mudança piorou os agentes.' }); }
  if (r.precisaMemoria && d.memoria === 'nenhuma') { comp -= 20; notas.push({ tipo: 'falta', texto: 'Este trabalho precisa de lembrar o que aconteceu antes.' }); }
  if (d.estrutura === 'hierarquia' && !papeis.includes('orquestrador')) { comp -= 20; notas.push({ tipo: 'falta', texto: 'Uma hierarquia sem orquestrador não tem quem delegue.' }); }
  if (d.estrutura === 'enxame' && papeis.length >= 3) { comp -= 20; notas.push({ tipo: 'risco', texto: 'Vários agentes sem coordenador repetem trabalho e contradizem-se.' }); }

  // Eficiência.
  let ef = 100;
  if (d.aprovacao === 'todas' && r.volume === 'alto') { ef -= 40; notas.push({ tipo: 'risco', texto: 'Aprovar tudo com este volume faz das pessoas o gargalo. Aprove só o que sai ou mexe em dinheiro.' }); }
  else if (d.aprovacao === 'todas') { ef -= 15; notas.push({ tipo: 'risco', texto: 'Aprovar também as leituras cansa quem aprova e não acrescenta segurança.' }); }
  const sobram = papeis.filter((p) => {
    const def = PAPEIS.find((x) => x.id === p)!;
    if (p === 'orquestrador') return d.estrutura !== 'hierarquia';
    if (p === 'auditor') return !(r.dinheiro || r.dadosPessoais);
    return def.tarefa ? !c.tarefas.includes(def.tarefa) : false;
  });
  for (const p of sobram) { ef -= 15; notas.push({ tipo: 'risco', texto: `${PAPEIS.find((x) => x.id === p)!.nome} sem trabalho neste caso: custa sem acrescentar.` }); }
  if (d.estrutura === 'hierarquia' && c.tarefas.length <= 2) { ef -= 20; notas.push({ tipo: 'risco', texto: 'Para duas tarefas simples, um agente com boas regras chega.' }); }

  const partes = { seguranca: limitar(seg), completude: limitar(comp), eficiencia: limitar(ef) };
  if (partes.seguranca === 100) notas.unshift({ tipo: 'bom', texto: 'Segurança completa para os riscos deste caso.' });
  const total = limitar(0.5 * partes.seguranca + 0.35 * partes.completude + 0.15 * partes.eficiencia);
  return { total, partes, notas };
}

export function cenarioAgPara(rng: Rng, nivel: number): CenarioAg {
  const dist = Math.min(...CENARIOS_AG.map((c) => Math.abs(c.nivel - nivel)));
  return rng.escolher(CENARIOS_AG.filter((c) => Math.abs(c.nivel - nivel) === dist));
}
