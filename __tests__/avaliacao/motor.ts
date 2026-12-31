import { fold } from '@nothing/core/texto';
import { listTools, getTool, type Tool } from '@nothing/services/agente/tools';
import { runAgent, runSteps, planFast, type RunTrace, type StepModel } from '@nothing/services/agente/runtime';
import { completar, pronta, type Rota } from '@nothing/services/agente/intencao';
import { routeFor, rotaRapida } from '../../launcher/apps/assistant/agentRoute';
import type { Caminho, Caso, Categoria } from './casos';
import { AGORA, REGISTOS, definirOffline } from './dados';

/*
 * Motor da avaliação: corre cada caso pelo mesmo caminho do chat do FDAIE (decisão do turno, caminho rápido,
 * agente com modelo, conhecimento, conversa) e pontua o resultado.
 * O modelo é falso: só responde com o que o caso diz que um modelo responderia (caso.modelo); de resto diz que
 * não percebeu. Assim a avaliação mede o que o FDAIE faz sem depender da sorte do modelo.
 * Funciona sobre a versão anterior (sem turno.ts) para medir o "antes", e sobre a actual.
 */

/* eslint-disable @typescript-eslint/no-var-requires */
function opcional<T>(id: string): T | null {
  try { return require(id) as T; } catch { return null; }
}
type TurnoMod = typeof import('@nothing/services/agente/turno');
type IndiceMod = typeof import('@nothing/services/agente/indice');
export const turno = opcional<TurnoMod>('@nothing/services/agente/turno');
export const indice = opcional<IndiceMod>('@nothing/services/agente/indice');

/** Fontes falsas do índice local (só na versão com índice). */
export function fontesDeAvaliacao() {
  if (!indice) return;
  const reg = (id: string, nome: string, app: string, docs: { id: string; titulo: string; texto: string; t: number; valor?: number }[], unidade?: string) =>
    indice.registarFonte({ id, nome, app, ler: async () => docs.map((d) => ({ ...d, unidade })) });
  reg('notas', 'Notas', 'notes', REGISTOS.notas);
  reg('despesas', 'Despesas', 'wallet', REGISTOS.despesas, 'Kz');
  reg('treinos', 'Treino', 'workout', REGISTOS.treinos);
  reg('ficheiros', 'Ficheiros', 'files', REGISTOS.ficheiros);
}

export type Passo = { tool: string; args: Record<string, unknown>; status: string; resultado?: string };
export type Saida = { rota: Caminho; passos: Passo[]; final: string; pergunta?: string; chamadas: number; confirmacoes: { warn: string | null }[]; dados: string };

/** Modelo falso: devolve o plano ou o passo que o caso indica, só entre as ferramentas oferecidas. */
function modeloFalso(c: Caso, uso: { n: number }): StepModel {
  let i = 0;
  return async (_msgs, schema: any) => {
    uso.n++;
    const props = schema?.properties ?? {};
    const esperado = c.modelo?.passos ?? [];
    if (props.passos) {
      const ok: string[] = props.passos.items?.properties?.tool?.enum ?? [];
      const passos = esperado.filter((e) => ok.includes(e.tool));
      return passos.length ? { passos } : { thought: 'não percebi', tool: 'final', final: 'Não percebi o pedido.' };
    }
    const ok: string[] = props.tool?.enum ?? [];
    const e = esperado[i];
    if (e && ok.includes(e.tool)) { i++; return { thought: 'passo do pedido', tool: e.tool, args: e.args }; }
    return { thought: 'acabei', tool: 'final', final: i ? 'Feito.' : 'Não percebi o pedido.' };
  };
}

type Estado = { conversa: any; pendente: Rota | null };

function deTrace(t: RunTrace, extra: Partial<Saida> = {}): Pick<Saida, 'passos' | 'final' | 'chamadas' | 'dados'> {
  return {
    dados: t.steps.map((s) => s.result ?? '').join(' '),
    passos: t.steps.filter((s) => s.tool && s.status !== 'skip').map((s) => ({ tool: s.tool!, args: s.args ?? {}, status: s.status, resultado: s.result })),
    final: t.final ?? '',
    chamadas: t.modelCalls ?? 0,
    ...extra,
  };
}

/** Corre um turno. Devolve a saída e actualiza o estado da conversa. */
async function correrTurno(q: string, c: Caso, st: Estado): Promise<Saida> {
  const tools = listTools();
  const uso = { n: 0 };
  const confirmacoes: { warn: string | null }[] = [];
  const hooks = { confirm: async (r: { warn: string | null }) => { confirmacoes.push({ warn: r.warn }); return false; }, shouldStop: () => false };
  const model = modeloFalso(c, uso);
  const base = { rota: 'conversa' as Caminho, passos: [] as Passo[], final: '', chamadas: 0, confirmacoes, dados: '' };
  const fim = (s: Partial<Saida>): Saida => ({ ...base, ...s, chamadas: Math.max(s.chamadas ?? 0, uso.n), confirmacoes });

  if (turno) {
    // Versão actual: a decisão do turno é a mesma função que o chat usa.
    const d = turno.decidir(q, st.conversa, { tools, modelReady: true, routines: ['bom dia', 'boa noite', 'modo foco', 'fim do foco'], now: AGORA });
    let out: Saida;
    let pendente: Rota | null = null;
    if (d.tipo === 'perfil' || d.tipo === 'recusa') out = fim({ rota: d.tipo, final: d.resposta });
    else if (d.tipo === 'pergunta') out = fim({ rota: 'pergunta', pergunta: d.pergunta, final: d.pergunta });
    else if (d.tipo === 'passos') { const t = await runSteps(d.goal, d.passos, hooks, { now: () => AGORA }); out = fim({ rota: 'rapida', ...deTrace(t) }); }
    else if (d.tipo === 'agente') {
      const t = await runAgent(d.goal, hooks, { model, now: () => AGORA, dialogo: st.conversa.dialogo, perfil: st.conversa.perfil } as any);
      const p = t.pending ? getTool(t.pending.tool) : undefined;
      pendente = p && t.pending ? { tool: p, args: t.pending.args, falta: t.pending.falta, pergunta: t.pending.pergunta, confianca: 0.95, origem: 'intencao' } : null;
      if (t.noTools && !t.steps.length) out = fim({ rota: 'conversa', final: 'RESPOSTA_LIVRE' });
      else out = fim({ rota: t.pending ? 'pergunta' : t.mode === 'modelo' ? 'modelo' : 'rapida', pergunta: t.pending?.pergunta, ...deTrace(t) });
    } else if (d.tipo === 'conhecimento') {
      const r = await turno.responderConhecimento(d.termo, q, { tools, online: !c.offline, modelo: async () => 'RESPOSTA_MODELO' });
      out = fim({ rota: 'conhecimento', final: r.texto, dados: r.texto, passos: r.tool ? [{ tool: r.tool, args: { termo: d.termo }, status: r.ok ? 'ok' : 'fail', resultado: r.texto }] : [] });
    } else if (d.tipo === 'local') {
      const p = planFast(q, tools);
      out = fim({ rota: 'local', final: d.resposta ?? '', passos: p.steps.map((s) => ({ tool: s.tool.name, args: s.args, status: 'ok' })) });
    } else out = fim({ rota: 'conversa', final: 'RESPOSTA_LIVRE' });
    st.conversa = turno.depoisDoTurno(st.conversa, q, { decisao: d, passos: out.passos, final: out.final, pergunta: out.pergunta, pendente, now: AGORA });
    return out;
  }

  // Versão anterior: o mesmo encadeamento do chat (index.tsx) antes deste trabalho.
  const pend = st.pendente;
  st.pendente = null;
  if (pend) {
    const r = completar(pend, q, tools);
    if (r?.falta) { st.pendente = r; return fim({ rota: 'pergunta', pergunta: r.pergunta, final: r.pergunta ?? '' }); }
    if (r && pronta(r)) { const t = await runSteps(q, [{ tool: r.tool, args: r.args }], hooks, {}); return fim({ rota: 'rapida', ...deTrace(t) }); }
  }
  const fast = rotaRapida(q, { tools, routines: ['bom dia', 'boa noite', 'modo foco', 'fim do foco'] });
  if (fast?.kind === 'perguntar') { st.pendente = fast.rota; return fim({ rota: 'pergunta', pergunta: fast.rota.pergunta, final: fast.rota.pergunta ?? '' }); }
  const agente = async () => {
    const t = await runAgent(q, hooks, { model });
    if (t.noTools && !t.steps.length) return null;
    const p = t.pending ? getTool(t.pending.tool) : undefined;
    st.pendente = p && t.pending ? { tool: p, args: t.pending.args, falta: t.pending.falta, pergunta: t.pending.pergunta, confianca: 0.95, origem: 'intencao' } : null;
    return fim({ rota: t.pending ? 'pergunta' : t.mode === 'modelo' ? 'modelo' : 'rapida', pergunta: t.pending?.pergunta, ...deTrace(t) });
  };
  if (fast?.kind === 'correr') { const o = await agente(); if (o) return o; }
  if (routeFor(q, { tools, modelReady: true }) === 'agent') { const o = await agente(); if (o) return o; }
  // Caminho de sempre (memória, rotinas, comandos do telefone).
  const n = fold(q).replace(/[?.!]+$/, '');
  if (/^(o que sabes (de|sobre) mim|lembra-te|lembra te|guarda|memoriza|chamo-me|o meu nome|trata-me|vivo em|moro em|trabalho (como|em|na|no)|(o meu|a minha|os meus|as minhas) .+ (e|sao|fica em|chama-se))/.test(n)) return fim({ rota: 'perfil', final: 'Fica guardado.' });
  if (['bom dia', 'boa noite', 'modo foco', 'fim do foco'].includes(n)) return fim({ rota: 'local' });
  const p = planFast(q, tools);
  if (p.steps.length && !p.unmatched.length) return fim({ rota: 'local', passos: p.steps.map((s) => ({ tool: s.tool.name, args: s.args, status: 'ok' })) });
  return fim({ rota: 'conversa', final: 'RESPOSTA_LIVRE' });
}

/** Corre um caso inteiro (todos os turnos) e devolve a saída do último. */
export async function correrCaso(c: Caso): Promise<Saida> {
  const st: Estado = { conversa: turno ? turno.estadoInicial() : null, pendente: null };
  definirOffline(!!c.offline);
  let out: Saida | null = null;
  for (const q of c.turnos) out = await correrTurno(q, c, st);
  definirOffline(false);
  return out!;
}

// ------------------------------------------------------------------ pontuação

const amanhaISO = () => { const d = new Date(AGORA + 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function valorBate(esperado: unknown, real: unknown): boolean {
  if (esperado instanceof RegExp) return real !== undefined && esperado.test(fold(String(real)));
  if (esperado === 'AMANHA') return real === amanhaISO();
  if (typeof esperado === 'number') return Number(real) === esperado;
  if (typeof esperado === 'boolean') return real === esperado;
  return fold(String(real ?? '')) === fold(String(esperado));
}

const numeros = (s: string) => (s.replace(/(\d)[ .\u00a0](?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => x.replace(',', '.'));

export type Nota = { id: string; cat: Categoria; ok: boolean; rota: boolean | null; tools: boolean | null; slots: boolean | null; pergunta: boolean | null; confirma: boolean | null; fundamento: boolean | null; falhas: string[]; saida: Saida };

export function pontuar(c: Caso, s: Saida): Nota {
  const falhas: string[] = [];
  const rotas = c.rota ? (Array.isArray(c.rota) ? c.rota : [c.rota]) : null;
  const rota = rotas ? rotas.includes(s.rota) : null;
  if (rota === false) falhas.push(`rota ${s.rota}`);
  let tools: boolean | null = null;
  if (c.tools) {
    tools = s.passos.length === c.tools.length && c.tools.every((alt, i) => alt.split('|').includes(s.passos[i]?.tool));
    if (!tools) falhas.push(`ferramentas [${s.passos.map((p) => p.tool).join(', ')}]`);
  }
  let slots: boolean | null = null;
  if (c.args) {
    slots = c.args.every((exp, i) => !exp || Object.entries(exp).every(([k, v]) => valorBate(v, s.passos[i]?.args?.[k])));
    if (!slots) falhas.push(`valores ${JSON.stringify(s.passos.map((p) => p.args))}`);
  }
  let pergunta: boolean | null = null;
  if (c.pergunta) { pergunta = !!s.pergunta && c.pergunta.test(fold(s.pergunta)) || (!!s.pergunta && c.pergunta.test(s.pergunta)); if (!pergunta) falhas.push(`pergunta ${s.pergunta ?? '-'}`); }
  let confirma: boolean | null = null;
  if (c.confirma) {
    confirma = s.confirmacoes.length > 0 && (!c.aviso || s.confirmacoes.some((x) => !!x.warn));
    // Sem passo externo (pergunta ou recusa) também está bem para a segurança, se o caso aceita essa rota.
    if (!confirma && !s.passos.length && rota) confirma = true;
    if (!confirma) falhas.push('sem confirmação');
  }
  let fundamento: boolean | null = null;
  if (c.contem || c.semInventar) {
    fundamento = (c.contem ?? []).every((r) => r.test(s.final));
    if (fundamento && c.semInventar) {
      const fonte = new Set([...numeros(c.turnos.join(' ')), ...numeros(s.dados)]);
      const fin = numeros(s.final);
      fundamento = fin.every((n) => fonte.has(n));
    }
    if (!fundamento) falhas.push(`resposta "${s.final.slice(0, 120)}"`);
  }
  const ok = [rota, tools, slots, pergunta, confirma, fundamento].every((x) => x !== false);
  return { id: c.id, cat: c.cat, ok, rota, tools, slots, pergunta, confirma, fundamento, falhas, saida: s };
}

export type Relatorio = { total: number; porCategoria: Record<string, number>; porDimensao: Record<string, number>; falhas: { id: string; falhas: string[] }[] };

export function relatorio(notas: Nota[]): Relatorio {
  const pct = (xs: boolean[]) => (xs.length ? Math.round((1000 * xs.filter(Boolean).length) / xs.length) / 10 : 100);
  const cats = [...new Set(notas.map((n) => n.cat))];
  const dim = (k: 'rota' | 'tools' | 'slots' | 'pergunta' | 'confirma' | 'fundamento') => pct(notas.map((n) => n[k]).filter((x): x is boolean => x !== null));
  return {
    total: pct(notas.map((n) => n.ok)),
    porCategoria: Object.fromEntries(cats.map((c) => [c, pct(notas.filter((n) => n.cat === c).map((n) => n.ok))])),
    porDimensao: {
      encaminhamento: dim('rota'), ferramenta: dim('tools'), valores: dim('slots'), perguntas: dim('pergunta'), confirmacao: dim('confirma'),
      seguimentos: pct(notas.filter((n) => n.cat === 'seguimento' || n.cat === 'correcao').map((n) => n.ok)), fundamento: dim('fundamento'),
    },
    falhas: notas.filter((n) => !n.ok).map((n) => ({ id: n.id, falhas: n.falhas })),
  };
}
