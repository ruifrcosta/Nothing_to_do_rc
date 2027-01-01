// Ferramentas do FDAIE no Treino. A ferramenta saude.treino.ver da versão 1 continua na Saúde (lê o Treino pela ponte).
// Nenhuma ferramenta muda cargas por conta própria: as sugestões vêm das regras de progressão.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { todayISO } from '@nothing/services/productivity/shared';
import { discardActive, displayName, getWorkout, plannedFor, startSession } from './store';
import { personalRecords, trainingDays, weeklyStreak } from './logica/registos';
import { adjustments, ruleAnswer, SAFETY } from './logica/treinador';
import { muscleSets, untrained } from './logica/volume';
import { musclePt } from './logica/tipos';
import { registarFonte } from '@nothing/services/agente/indice';
import { formatDate } from '@nothing/core/i18n';

const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const kg = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
async function state() { try { return await getWorkout(); } catch { return null; } }

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const isoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

registerTool({
  name: 'treino.semana.ver',
  app: 'workout',
  description: 'Plano dos próximos 7 dias: que treino está previsto em cada dia e os dias de descanso.',
  params: {},
  risk: 'read',
  examples: ['plano da semana', 'que treinos tenho esta semana'],
  run: async () => {
    const w = await state();
    if (!w) return fail('O Treino não abriu neste telefone.');
    const hoje = new Date();
    const dias = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i);
      const r = plannedFor(isoDe(d), w);
      return { data: isoDe(d), dia: i === 0 ? 'hoje' : i === 1 ? 'amanhã' : DIAS_SEMANA[d.getDay()], treino: r ? r.name : null };
    });
    const treinos = dias.filter((d) => d.treino);
    if (!treinos.length) return ok('Sem treinos previstos nos próximos 7 dias. Pode escolher um plano no Treino.', { dias, open: { module: 'workout', screen: 'plano', params: {} } });
    return ok(`Próximos 7 dias: ${dias.map((d) => `${d.dia}, ${d.treino ?? 'descanso'}`).join('; ')}.`, { dias, open: { module: 'workout', screen: 'plano', params: {} } });
  },
});

registerTool({
  name: 'treino.hoje.ver',
  app: 'workout',
  description: 'Treino previsto para hoje no plano semanal, treino em curso, último treino e semanas seguidas a treinar.',
  params: {},
  risk: 'read',
  examples: ['que treino tenho hoje', 'treino de hoje'],
  run: async () => {
    const w = await state();
    if (!w) return fail('O Treino não abriu neste telefone.');
    const planned = plannedFor(todayISO(), w);
    const last = w.sessions.length ? [...w.sessions].sort((x, y) => y.startedAt - x.startedAt)[0] : null;
    const streak = weeklyStreak(trainingDays(w.sessions, w.circuits), w.prefs.weeklyTarget ?? 3);
    const parts: string[] = [];
    if (w.active) parts.push(`Treino em curso: ${w.active.name}.`);
    parts.push(planned ? `Previsto para hoje: ${planned.name}, ${planned.items.length} exercício${planned.items.length === 1 ? '' : 's'}.` : 'Nada previsto para hoje no plano semanal.');
    if (last) parts.push(`Último treino: ${last.name}, ${formatDate(new Date(last.startedAt), { day: 'numeric', month: 'long', year: 'numeric' })}.`);
    parts.push(`Esta semana: ${streak.thisWeek} de ${streak.target} treinos.`);
    return ok(parts.join(' '), {
      emCurso: w.active ? { nome: w.active.name, inicio: w.active.startedAt } : null,
      previsto: planned ? { id: planned.id, nome: planned.name, exercicios: planned.items.map((it) => displayName(it.ex)) } : null,
      ultimo: last ? { nome: last.name, inicio: last.startedAt } : null,
      semana: streak,
      open: { module: 'workout', screen: 'index', params: {} },
    });
  },
});

registerTool({
  name: 'treino.sessao.comecar',
  app: 'workout',
  description: 'Começa o treino previsto para hoje (ou um treino livre se não houver nenhum) e abre a sessão guiada.',
  params: {},
  risk: 'write',
  final: true,
  examples: ['começar o treino', 'vamos treinar'],
  run: async () => {
    const w = await state();
    if (!w) return fail('O Treino não abriu neste telefone.');
    if (w.active) return ok(`Já há um treino em curso: ${w.active.name}.`, { open: { module: 'workout', screen: 'agora', params: {} } });
    const r = plannedFor(todayISO(), w);
    const s = startSession(r);
    return ok(r ? `Treino ${r.name} começado.` : 'Treino livre começado.', { open: { module: 'workout', screen: 'agora', params: {} } }, async () => {
      const cur = await state();
      if (cur?.active?.id === s.id && !cur.active.exercises.some((e) => e.sets.some((x) => x.done))) discardActive();
    });
  },
});

registerTool({
  name: 'treino.progressao.ver',
  app: 'workout',
  description: 'O que muda no próximo treino: cargas e repetições sugeridas pelas regras de progressão, com o motivo.',
  params: {},
  risk: 'read',
  run: async () => {
    const w = await state();
    if (!w) return fail('O Treino não abriu neste telefone.');
    const r = plannedFor(todayISO(), w) ?? w.routines[0] ?? null;
    if (!r) return ok('Ainda não há rotinas. Abra o Treino para escolher um plano.', { open: { module: 'workout', screen: 'index', params: {} } });
    const adj = adjustments(r, w.sessions);
    const nameOf = (u: string, n: string) => displayName(r.items.find((i) => i.uid === u)?.ex ?? { id: '', name: n });
    const lines = adj.map((a) => `${nameOf(a.uid, a.name)}: ${a.target.reason}`);
    return ok(`${r.name}. ${lines.join(' ')}`, { rotina: r.name, ajustes: adj.map((a) => ({ exercicio: nameOf(a.uid, a.name), kg: a.target.kg, reps: a.target.reps, segundos: a.target.seconds, motivo: a.target.reason })) });
  },
});

registerTool({
  name: 'treino.recordes.ver',
  app: 'workout',
  description: 'Recordes pessoais do Treino (melhor carga, repetições e 1RM estimado) e músculos sem treino nas últimas duas semanas.',
  params: {},
  risk: 'read',
  run: async () => {
    const w = await state();
    if (!w) return fail('O Treino não abriu neste telefone.');
    const prs = personalRecords(w.sessions).slice(0, 5);
    const left = untrained(muscleSets(w.sessions, Date.now() - 14 * 86400000)).map(musclePt);
    if (!prs.length) return ok('Ainda sem recordes: registe o primeiro treino.');
    const text = prs.map((p) => `${displayName(p.ex)}: ${p.kg ? `${kg(p.kg)} kg x ${p.reps}` : p.seconds ? `${p.seconds} s` : `${p.reps} repetições`}${p.rm ? `, 1RM estimado ${kg(p.rm)} kg` : ''}`).join('. ');
    return ok(`${text}.${left.length ? ` Sem treino há duas semanas: ${left.join(', ')}.` : ''}`, { recordes: prs.map((p) => ({ exercicio: displayName(p.ex), kg: p.kg, reps: p.reps, rm: p.rm, segundos: p.seconds })), semTreino: left });
  },
});

registerTool({
  name: 'treino.tecnica.explicar',
  app: 'workout',
  description: 'Explica a técnica de um exercício ou um tema de treino, como descanso ou progressão. Com dor ou lesão, encaminha para um profissional.',
  params: { pergunta: { type: 'string', description: 'A pergunta, por exemplo "como se faz o peso morto romeno".', required: true } },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pergunta ?? '').trim();
    if (!q) return fail('Falta a pergunta.');
    const r = ruleAnswer(q);
    return ok(`${r.text} ${SAFETY}`, { exercicio: r.exercise?.id ?? null, lesao: r.injury });
  },
});

// Fonte do índice local do FDAIE ("quando foi o último treino de pernas"): sessões com exercícios e músculos.
registarFonte({
  id: 'treinos', nome: 'Treino', app: 'workout',
  ler: async () => {
    const w = await getWorkout().catch(() => null);
    if (!w) return [];
    return w.sessions.slice(-500).map((s) => ({
      id: s.id, titulo: s.name || 'Treino',
      texto: [s.exercises.map((e) => displayName(e.ex)).join(', '), [...new Set(s.exercises.flatMap((e) => e.ex.muscles ?? []))].map(musclePt).join(', '), s.note].filter(Boolean).join('. '),
      t: s.startedAt, abrir: { module: 'workout', screen: 'index', params: {} },
    }));
  },
});
