import { useCallback, useEffect, useRef, useState } from 'react';
import { getTool, listTools } from '@nothing/services/agente/tools';
import { runAgent, runSteps, traceSummary, type AgentHooks, type RunTrace } from '@nothing/services/agente/runtime';
import { loadToolWeights, recordToolFeedback } from '@nothing/services/agente/feedback';
import { getCanAct } from '@nothing/services/agente/settings';
import { saveTrace } from '@nothing/services/agente/proactivos';
import { getSafeMode } from '@nothing/services/dados/saude-app';
import { chat, refreshLlm, stopGenerating, structured, type ChatMsg } from '@nothing/core/llm';
import { decidir, depoisDoTurno, estadoInicial, responderConhecimento, type EstadoConversa } from '@nothing/services/agente/turno';
import { carregarPerfil, guardarPerfil } from '@nothing/services/agente/perfil';
import { routines } from '../apps/assistant/agent';
import { prepararAgente } from '@nothing/services/agente/aquecer';
import { safeModeActive } from '../safeMode';
import { emptyTrace, undoKey, undos } from '../apps/assistant/agentChat';
import { barTools } from './barra';
import { recordActionFb, setAgentBusy } from './store';

/*
 * O agente fora do chat (barra FDAIE, sugestões do início, pesquisa, menus): o mesmo motor e as mesmas regras do
 * chat do FDAIE (packages/services/agente/runtime.ts e policy.ts). Leitura corre; mudanças correm com Desfazer;
 * tudo o que é externo pára num cartão de confirmação; com "Agente pode agir" desligado fica sugestão; apps em
 * modo seguro não são tocadas; no modo seguro geral não se usa o modelo. Ferramentas internas (tocar e escrever
 * noutras apps) ficam só no chat. Cada execução fica no registo do ecrã Agentes.
 */

export type Ask = { text: string; warn: string | null; answer: (yes: boolean) => void };

/**
 * Estado da conversa da barra (seguimentos, pergunta pendente, perfil): partilhado entre aberturas do painel
 * durante a sessão, como no chat. O perfil vem do telefone na primeira utilização.
 */
let conversa: EstadoConversa = estadoInicial();
let perfilLido = false;

/** Só o que o motor precisa saber para correr fora do chat. */
async function baseOptions() {
  const [weights, canAct] = await Promise.all([loadToolWeights().catch(() => ({})), getCanAct().catch(() => true)]);
  return {
    origin: 'agent' as const,
    canAct,
    weights,
    isSafe: (app: string) => getSafeMode(app),
    feedback: (tool: string, kind: Parameters<typeof recordToolFeedback>[1]) => { recordToolFeedback(tool, kind).catch(() => {}); },
  };
}

export function useAgentRunner() {
  const [trace, setTrace] = useState<RunTrace | null>(null);
  const [running, setRunning] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const stopRef = useRef(false);
  const askRef = useRef<Ask | null>(null);
  const alive = useRef(true);

  const answerPending = (yes: boolean) => { const a = askRef.current; askRef.current = null; if (alive.current) setAsk(null); a?.answer(yes); };

  const hooks: AgentHooks = {
    onUpdate: (t) => { if (alive.current) setTrace(t); },
    confirm: (c) => new Promise<boolean>((resolve) => {
      const a: Ask = { text: c.text, warn: c.warn, answer: resolve };
      askRef.current = a;
      if (alive.current) setAsk(a); else resolve(false);
    }),
    shouldStop: () => stopRef.current,
    onUndo: (n, fn, runId) => { undos.set(undoKey(runId, n), fn); },
  };

  const begin = (label: string) => {
    stopRef.current = false;
    setRunning(true);
    setAgentBusy(true);
    setTrace(emptyTrace(label));
  };
  const end = (t: RunTrace | null) => {
    if (t) saveTrace(traceSummary(t)).catch(() => {});
    if (alive.current) { setRunning(false); if (t) setTrace(t); }
    setAgentBusy(false);
  };

  /**
   * Um passo escolhido pela pessoa (sugestão, menu, pesquisa, frase reconhecida). Respeita o interruptor
   * "Agente pode agir"; explicit (a pessoa tocou na sugestão que o próprio agente deixou) corre como no chat.
   */
  const runStep = useCallback(async (toolName: string, args: Record<string, unknown>, label: string, o: { feedbackId?: string; explicit?: boolean; imported?: boolean } = {}) => {
    if (running) return null;
    const tool = getTool(toolName);
    if (!tool || tool.internal) { setTrace({ ...emptyTrace(label), final: 'Esta acção já não está disponível aqui. Peça-a no chat do FDAIE.' }); return null; }
    if (o.feedbackId) recordActionFb(o.feedbackId, 'toque').catch(() => {});
    begin(label);
    let t: RunTrace | null = null;
    try {
      const base = await baseOptions();
      const opts = { ...(o.explicit ? { ...base, canAct: true } : base), imported: !!o.imported };
      t = await runSteps(label, [{ tool, args }], hooks, opts);
      return t;
    } catch {
      t = { ...emptyTrace(label), final: 'O passo falhou. Tente de novo.' };
      return t;
    } finally { end(t); }
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Um objectivo em vários passos: planeador por regras, ou o modelo do telefone quando está pronto. */
  const runGoal = useCallback(async (goal: string) => {
    if (running) return null;
    begin(goal);
    let t: RunTrace | null = null;
    try {
      const safeAll = safeModeActive() || getSafeMode('assistant');
      const llm = safeAll ? null : await refreshLlm().catch(() => null);
      const modelReady = !!llm && llm.status === 'ready';
      if (!perfilLido) { perfilLido = true; conversa = { ...conversa, perfil: await carregarPerfil().catch(() => conversa.perfil) }; }
      const base = await baseOptions();
      const tools = barTools(listTools());
      // A mesma decisão do chat: perfil, recusas, seguimentos ("e amanhã?"), correcções e conhecimento.
      const d = decidir(goal, conversa, { tools, modelReady, weights: base.weights, routines: (await routines().catch(() => [])).map((r) => r.name) });
      const soTexto = (final: string): RunTrace => ({ ...emptyTrace(goal), final, endedAt: Date.now() });
      if (d.tipo === 'perfil') { if (d.perfil) await guardarPerfil(d.perfil).catch(() => {}); t = soTexto(d.resposta); }
      else if (d.tipo === 'recusa') t = soTexto(d.resposta);
      else if (d.tipo === 'pergunta') t = soTexto(d.pergunta);
      else if (d.tipo === 'local' && d.resposta) t = soTexto(d.resposta);
      else if (d.tipo === 'passos') t = await runSteps(d.goal, d.passos, hooks, base);
      else if (d.tipo === 'conhecimento') {
        const r = await responderConhecimento(d.termo, goal, { tools, modelo: modelReady ? (p) => chat([{ role: 'system', content: 'És o FDAIE. Responde em português europeu, com a grafia antiga, em duas a quatro frases. Se não tiveres a certeza, diz.' }, { role: 'user', content: p }], undefined, { maxTokens: 220 }) : null });
        t = soTexto(r.texto);
        conversa = depoisDoTurno(conversa, goal, { decisao: d, passos: r.tool ? [{ tool: r.tool, args: { termo: d.termo }, status: r.ok ? 'ok' : 'fail', resultado: r.texto }] : [], final: r.texto, now: Date.now() });
        return t;
      } else {
        t = await runAgent(d.tipo === 'agente' ? d.goal : goal, hooks, {
          ...base,
          tools,
          model: modelReady ? (msgs, schema, max, onText) => structured(msgs as ChatMsg[], schema, max, onText) : null,
          cancelModel: () => { try { stopGenerating(); } catch {} },
        });
      }
      const pend = t.pending ? getTool(t.pending.tool) : undefined;
      conversa = depoisDoTurno(conversa, goal, {
        decisao: d,
        passos: t.steps.filter((x) => x.tool).map((x) => ({ tool: x.tool!, args: x.args ?? {}, status: x.status, resultado: x.result })),
        final: t.final ?? '',
        pendente: pend && t.pending ? { tool: pend, args: t.pending.args, falta: t.pending.falta, pergunta: t.pending.pergunta, confianca: 0.95, origem: 'intencao' } : null,
        now: Date.now(),
      });
      return t;
    } catch {
      t = { ...emptyTrace(goal), final: 'O agente não conseguiu acabar. Tente de novo no chat do FDAIE.' };
      return t;
    } finally { end(t); }
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = useCallback(() => { stopRef.current = true; answerPending(false); try { stopGenerating(); } catch {} }, []);

  /** Desfazer um passo: chama a função guardada e marca o passo como desfeito. */
  const undo = useCallback(async (runId: string, n: number) => {
    const fn = undos.get(undoKey(runId, n));
    if (!fn) return false;
    undos.delete(undoKey(runId, n));
    try {
      await fn();
      setTrace((cur) => {
        if (!cur || cur.id !== runId) return cur;
        const step = cur.steps.find((s) => s.n === n);
        if (step?.tool) recordToolFeedback(step.tool, 'desfeito').catch(() => {});
        return { ...cur, steps: cur.steps.map((s) => (s.n === n ? { ...s, status: 'undone' as const, undo: false } : s)) };
      });
      return true;
    } catch { return false; }
  }, []);

  const reset = useCallback(() => { if (!running) setTrace(null); }, [running]);

  /**
   * Preparar o modelo ao abrir a barra: carrega e lê o início fixo do prompt do agente, para o primeiro pedido
   * com modelo não esperar. Não faz nada sem modelo, no modo seguro ou com pouca memória livre.
   */
  const prepare = useCallback(() => {
    if (safeModeActive() || getSafeMode('assistant')) return;
    refreshLlm().then((llm) => prepararAgente(llm)).catch(() => {});
  }, []);

  // Ao fechar o painel: uma confirmação por responder conta como não, e a execução pára.
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; stopRef.current = true; answerPending(false); setAgentBusy(false); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { trace, running, ask, runStep, runGoal, stop, undo, reset, prepare, answer: answerPending };
}
