/// <reference types="jest" />
/**
 * Desempenho do agente: conta chamadas ao modelo, tokens lidos e gerados e o tempo estimado num telefone
 * (medidor.ts) para pedidos típicos, com as ferramentas reais das apps e um modelo oráculo.
 * Os números de antes foram medidos com este mesmo medidor sobre a versão anterior (commit 9ba3cd2) e ficam
 * em docs/AGENTE.md, secção Desempenho. Este teste garante que os de agora não voltam a piorar.
 */
import fs from 'fs';
import path from 'path';
import { registerApiTools } from '@nothing/services/agente/apiTools';
import { registerDataTools } from '@nothing/services/agente/dadosTools';
import { runAgent, type RunTrace } from '@nothing/services/agente/runtime';
import { AGENT_PREFIX } from '@nothing/services/agente/aquecer';
import { listTools } from '@nothing/services/agente/tools';
import { routeFor, rotaRapida } from '../launcher/apps/assistant/agentRoute';
import { Medidor } from './desempenho/medidor';
import { CENARIOS, ferramentasFalsas, oraculo } from './desempenho/cenarios';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('@neon/realtime/client', () => ({ createRealtimeClient: jest.fn(() => ({ close: jest.fn() })) }));

const ROOT = path.resolve(__dirname, '..');
for (const a of fs.readdirSync(path.join(ROOT, 'apps')).filter((x) => fs.existsSync(path.join(ROOT, 'apps', x, 'package.json')))) require(`@nothing/app-${a}`);
registerApiTools();
registerDataTools();

/** Antes (versão anterior, mesmo medidor): chamadas, tokens lidos, segundos estimados e se cumpria o pedido. */
const ANTES: Record<string, { chamadas: number; lidos: number; segundos: number; cumpria: boolean }> = {
  alarme: { chamadas: 0, lidos: 0, segundos: 0, cumpria: false }, // tocava a rádio "um alarme às 7"
  abrir: { chamadas: 0, lidos: 0, segundos: 0, cumpria: true },
  treinei: { chamadas: 1, lidos: 324, segundos: 9.1, cumpria: false }, // conversa livre, sem dados
  noticias: { chamadas: 1, lidos: 321, segundos: 9, cumpria: false }, // conversa livre, sem dados
  mensagem: { chamadas: 7, lidos: 4684, segundos: 88.9, cumpria: true }, // escolha de acção e 6 passos no ecrã
  manha: { chamadas: 2, lidos: 1380, segundos: 30.8, cumpria: false }, // só fez 1 de 3 partes
  'livre-duas': { chamadas: 1, lidos: 980, segundos: 21, cumpria: false }, // a agenda não chegou a ser oferecida: 0 de 2
  'livre-uma': { chamadas: 2, lidos: 972, segundos: 24.2, cumpria: true }, // ferramenta e uma chamada só para o fim
};

type Depois = { chamadas: number; lidos: number; reaproveitados: number; gerados: number; segundos: number; ferramentas: string[]; caminho: string };

async function medir(id: string): Promise<Depois> {
  const c = CENARIOS.find((x) => x.id === id)!;
  const m = new Medidor();
  m.preencher(AGENT_PREFIX); // a barra e o chat preparam o modelo ao abrir
  const tools = listTools();
  const hooks = { confirm: async () => true, shouldStop: () => false };
  const fast = rotaRapida(c.pedido, { tools });
  let t: RunTrace | null = null;
  let caminho = 'comandos de sempre (sem modelo)';
  if (fast?.kind === 'perguntar') caminho = 'pergunta o valor em falta';
  else if (fast?.kind === 'correr' || routeFor(c.pedido, { tools, modelReady: true }) === 'agent') {
    t = await runAgent(c.pedido, hooks, { model: oraculo(c, m), context: 'Bateria 80%. Próximo evento: Reunião, segunda-feira 10:00.' });
    caminho = t.mode === 'modelo' ? `modelo (${t.modelCalls} chamadas)` : 'caminho rápido (sem modelo)';
  }
  return { ...m.resumo(), ferramentas: t ? t.steps.filter((s) => s.status === 'ok').map((s) => s.tool!) : [], caminho };
}

describe('desempenho do agente', () => {
  beforeAll(() => { ferramentasFalsas(); });
  const res: Record<string, Depois> = {};

  test.each(CENARIOS.map((c) => c.id))('%s: nunca pior do que antes', async (id) => {
    const d = await medir(id);
    res[id] = d;
    expect(d.chamadas).toBeLessThanOrEqual(ANTES[id].chamadas);
    expect(d.segundos).toBeLessThanOrEqual(ANTES[id].segundos + 0.01);
  });

  test('os pedidos típicos correm sem modelo e com a ferramenta certa', () => {
    expect(res.alarme.ferramentas).toEqual(['relogio.alarme.criar']);
    expect(res.treinei.ferramentas).toEqual(['dados.metrica.ler']);
    expect(res.noticias.ferramentas).toEqual(['noticias.principais.listar']);
    expect(res.mensagem.ferramentas).toEqual(['conversas.mensagem.enviar']);
    for (const id of ['alarme', 'abrir', 'treinei', 'noticias', 'mensagem']) expect([id, res[id].chamadas]).toEqual([id, 0]);
  });

  test('objectivo em várias partes: todas as partes feitas', () => {
    expect(res.manha.ferramentas.sort()).toEqual(['agenda.eventos.listar', 'noticias.principais.listar', 'tarefas.tarefa.listar']);
  });

  test('com o modelo: plano numa chamada, fim sem chamada extra, início do pedido em cache', () => {
    for (const id of ['livre-duas', 'livre-uma']) {
      const c = CENARIOS.find((x) => x.id === id)!;
      expect([id, res[id].ferramentas]).toEqual([id, c.esperado.map((e) => e.tool)]);
      expect(res[id].chamadas).toBe(1);
      expect(res[id].reaproveitados).toBeGreaterThan(0);
    }
  });

  afterAll(() => {
    if (process.env.MEDIR) fs.writeFileSync(process.env.MEDIR, JSON.stringify(res, null, 1));
  });
});
