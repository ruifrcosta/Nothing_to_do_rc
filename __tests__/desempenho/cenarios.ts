import { registerTool, listTools, type Tool } from '@nothing/services/agente/tools';
import type { StepModel } from '@nothing/services/agente/runtime';
import { Medidor, type Msg } from './medidor';

/*
 * Pedidos típicos usados na medição e o "modelo oráculo": devolve sempre o passo certo (o melhor caso para o
 * modelo), para a medição contar só o custo do caminho escolhido e não erros do modelo.
 */

export type Esperado = { tool: string; args: Record<string, unknown> };
export type Cenario = { id: string; pedido: string; esperado: Esperado[]; modelo?: boolean };

export const CENARIOS: Cenario[] = [
  { id: 'alarme', pedido: 'põe um alarme às 7', esperado: [{ tool: 'relogio.alarme.criar', args: { hora: '07:00' } }] },
  { id: 'abrir', pedido: 'abre o treino', esperado: [{ tool: 'telefone.open_module', args: { id: 'treino' } }] },
  { id: 'treinei', pedido: 'quanto treinei esta semana', esperado: [{ tool: 'dados.metrica.ler', args: { metrica: 'treino', periodo: 'semana' } }] },
  { id: 'noticias', pedido: 'resume as notícias', esperado: [{ tool: 'noticias.principais.listar', args: {} }] },
  { id: 'mensagem', pedido: 'manda mensagem à Ana a dizer que chego às 8', esperado: [{ tool: 'conversas.mensagem.enviar', args: { conversa: 'Ana', texto: 'chego às 8' } }] },
  { id: 'manha', pedido: 'prepara a manhã: agenda de hoje, tarefas de hoje e as notícias', esperado: [
    { tool: 'agenda.eventos.listar', args: { periodo: 'hoje' } },
    { tool: 'tarefas.tarefa.listar', args: { vista: 'hoje' } },
    { tool: 'noticias.principais.listar', args: {} },
  ] },
  // Pedidos que o caminho rápido não percebe: vão ao modelo (passos dependentes ou frases livres).
  { id: 'livre-duas', modelo: true, pedido: 'vê o que tenho amanhã e depois marca um lembrete uma hora antes da primeira reunião', esperado: [
    { tool: 'agenda.eventos.listar', args: { periodo: 'amanha' } },
    { tool: 'agenda.lembrete.criar', args: { titulo: 'Reunião de equipa', hora: '09:00' } },
  ] },
  { id: 'livre-uma', modelo: true, pedido: 'apetece-me ouvir qualquer coisa calma para relaxar', esperado: [{ tool: 'radio.estacao.tocar', args: { pesquisa: 'música calma' } }] },
];

/** Resultado típico de uma ferramenta (cerca de 200 caracteres), sem rede nem dados reais. */
export const RESULTADO = 'Hoje às 10:00 reunião de equipa; às 15:30 consulta. Três tarefas por fazer: ligar ao banco, comprar pão e rever o relatório. Seis notícias: Angola, economia e desporto.';

/** Substitui a execução das ferramentas por um resultado fixo (a medição não depende de rede nem de dados). */
export function ferramentasFalsas(): Tool[] {
  const out = listTools().map((t) => ({ ...t, run: async () => ({ ok: true, text: RESULTADO }) }));
  out.forEach(registerTool);
  return out;
}

/** Oráculo: com o esquema de um passo, devolve a próxima ferramenta esperada; com o esquema de um plano, devolve todas. */
export function oraculo(c: Cenario, m: Medidor): StepModel {
  let i = 0;
  return async (msgs, schema: any) => {
    const props = schema?.properties ?? {};
    let out: unknown;
    if (props.passos) {
      const enumOk: string[] = props.passos.items?.properties?.tool?.enum ?? [];
      out = { passos: c.esperado.filter((e) => enumOk.includes(e.tool)).map((e) => ({ tool: e.tool, args: e.args })) };
    } else {
      const offered: string[] = props.tool?.enum ?? [];
      const e = c.esperado[i];
      if (e && offered.includes(e.tool)) { i++; out = { thought: 'próximo passo do pedido', tool: e.tool, args: e.args }; }
      else out = { thought: 'acabei', tool: 'final', final: 'Tem duas reuniões hoje, três tarefas por fazer e as notícias principais são de Angola e desporto.' };
    }
    m.registar(msgs as Msg[], JSON.stringify(out));
    return out;
  };
}
