// Ferramentas do FDAIE na família Saúde: Saúde Hoje, Jejum, água, humor e o resumo do treino (lido pela ponte do Treino).
// As ferramentas completas do treino estão na app Treino (apps/treino/tools.ts).
// Usam os armazenamentos de cada app directamente. Regras de segurança do Jejum, iguais às da app:
// nunca começa um jejum sem as perguntas de segurança respondidas, nem quando a pessoa marcou gravidez,
// diabetes, menos de 18 anos ou perturbação do comportamento alimentar (mayOfferPlans). Com a perturbação
// alimentar marcada não há pontuação, sequências, calorias nem metas de alimentação.
import { loadRows } from '@nothing/core/db';
import { load } from '@nothing/core/storage';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { todayISO } from '@nothing/services/productivity/shared';
import { getMeals } from './calorias/store';
import { mealTotals } from './calorias/logic';
import { fmtHours, fmtTime, mayOfferPlans, planOf, snapshot } from './fasting/logic';
import { cancelFast, endFast, getFasting, removeFast, startFast } from './fasting/store';
import { getHealth } from './health/connect';
import { dayKey, dayPlan, dayScore, fmtMl, hubFacts, moodName, safetyOf, type HcDayLite, type HubCtx, type MealLite, type RoutineLite } from './hub/logic';
import { DEFAULT_SETTINGS, KEYS, doneValue, dueToday, freqLabel, read, strength, uid, valueOn, waterGoalOf, waterOn, write, type Checks, type Entry, type Habit, type Night, type Settings, type WaterLog } from './wellbeing/store';
import { foldTrim } from '@nothing/core/texto';
import { loadTreino, plannedTreino } from '@nothing/services/treino/ponte';
import { formatDate } from '@nothing/core/i18n';

const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string, data?: unknown): ToolResult => ({ ok: false, text, ...(data !== undefined ? { data } : {}) });
const NOTE = 'Informação geral, não substitui aconselhamento médico.';

async function guard<T>(f: () => Promise<T>, fallback: T): Promise<T> {
  try { return await f(); } catch { return fallback; }
}

async function settingsOf(): Promise<Settings> {
  const s = await guard(() => read<Settings>(KEYS.settings, DEFAULT_SETTINGS), DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
}

/** O mesmo contexto que o Saúde Hoje monta com hooks (hub/data.ts), lido sem React. */
export async function loadHubCtx(now = Date.now()): Promise<HubCtx> {
  const [fast, w, settings, water, nights, journal, cal, hc, phone] = await Promise.all([
    getFasting(),
    guard(loadTreino, null),
    settingsOf(),
    guard(() => read<WaterLog>(KEYS.water, {}), {} as WaterLog),
    guard(() => read<Night[]>(KEYS.sleep, []), [] as Night[]),
    guard(() => read<Entry[]>(KEYS.journal, []), [] as Entry[]),
    guard(() => load<{ hideNumbers?: boolean; reference?: number | null } | null>('calorias:settings', null), null),
    guard(async () => (await getHealth()).days ?? {}, {} as Record<string, HcDayLite>),
    guard(async () => {
      const out: Record<string, number> = {};
      for (const r of await loadRows<{ day: string; steps: number }>('wellbeing_steps')) if (r && typeof r.day === 'string') out[r.day] = Number(r.steps) || 0;
      return out;
    }, {} as Record<string, number>),
  ]);
  const today = todayISO();
  const ed = !!fast.flags?.eatingDisorder;
  const hideKcal = ed || !!cal?.hideNumbers;
  // As refeições só se lêem quando as calorias podem aparecer.
  const meals = hideKcal ? null : await guard(async () => {
    const m = await getMeals();
    return m.error ? null : m.meals.map((x): MealLite => ({ at: x.at, day: x.day, kind: x.kind, kcal: Math.round(mealTotals(x.items).kcal) }));
  }, null);
  const reference = typeof cal?.reference === 'number' && cal.reference > 0 ? cal.reference : null;
  const routine: RoutineLite | null = w ? plannedTreino(today) : null;
  const hcToday = hc[today] ?? {};
  const phoneSteps = phone[today];
  const steps = Math.max(Number(phoneSteps) || 0, Number(hcToday.steps) || 0);
  const source = steps <= 0 ? null : (Number(phoneSteps) || 0) >= (Number(hcToday.steps) || 0) ? 'telefone' as const : 'relógio' as const;
  return {
    now,
    safety: safetyOf({ flags: fast.flags, checked: fast.checked, hideKcal, kcalReference: reference }),
    fasting: { active: fast.active, history: fast.history, plan: planOf(fast.plan, fast.customH) },
    water: { log: water && typeof water === 'object' ? water : {}, goal: waterGoalOf(settings) },
    steps: { today: source ? steps : null, goal: settings.stepGoal, source },
    workout: {
      sessions: (w?.sessions ?? []).map((s) => ({ startedAt: s.startedAt, endedAt: s.endedAt, name: s.name })),
      circuits: (w?.circuits ?? []).map((c) => ({ at: c.at, minutes: c.minutes })),
      active: w?.active ? { startedAt: w.active.startedAt, name: w.active.name } : null,
      planned: routine,
    },
    sleep: { nights: (Array.isArray(nights) ? nights : []).map((n) => ({ day: n.day, bed: n.bed, wake: n.wake, quality: n.quality })), goal: settings.sleepGoal, bedtime: settings.bedtime },
    moods: (Array.isArray(journal) ? journal : []).map((e) => ({ day: e.day, at: e.at, mood: e.mood })),
    meals,
    kcalReference: reference,
    hcDays: hc,
    body: ed ? [] : (w?.body ?? []),
  };
}

/* ---------- Saúde Hoje ---------- */

registerTool({
  name: 'saude.hoje.resumir',
  app: 'health-today',
  description: 'Resumo de hoje da Saúde: pontuação do dia, jejum, água, movimento, sono, humor e o plano para o resto do dia.',
  params: {},
  risk: 'read',
  run: async () => {
    let ctx: HubCtx;
    try { ctx = await loadHubCtx(); } catch { return fail('Não consegui ler os dados da Saúde neste telefone.'); }
    const score = dayScore(ctx);
    const plan = dayPlan(ctx).map((l) => l.text);
    const facts = hubFacts(ctx, score);
    const head = score && score.score !== null ? `Saúde Hoje: ${score.score} de 100.` : 'Saúde Hoje.';
    const parts = score ? score.parts.map((p) => `${p.label} ${Math.round(p.value * 100)}%`).join(', ') : '';
    return ok(`${head}${parts ? ` ${parts}.` : ''} ${plan.join(' ')} ${NOTE}`.replace(/\s+/g, ' ').trim(), {
      pontuacao: score?.score ?? null,
      partes: score?.parts.map((p) => ({ id: p.id, nome: p.label, valor: p.value, pontos: p.points, detalhe: p.detail })) ?? [],
      emFalta: score?.missing ?? [],
      plano: plan,
      factos: facts,
    });
  },
});

/* ---------- Jejum ---------- */

registerTool({
  name: 'saude.jejum.ver',
  app: 'fasting',
  description: 'Estado do jejum: se há um em curso, há quanto tempo, a meta, a fase e o último jejum terminado.',
  params: {},
  risk: 'read',
  run: async () => {
    const f = await guard(getFasting, null);
    if (!f) return fail('O Jejum não abriu neste telefone.');
    if (f.flags?.eatingDisorder) return ok('O Jejum está desligado para si, por escolha própria. Se precisar de apoio, fale com um profissional de saúde.', { activo: false, disponivel: false });
    if (!f.checked) return ok('O Jejum ainda não tem as perguntas de segurança respondidas. Abra o Jejum para as responder.', { activo: false, disponivel: false, open: { module: 'fasting', screen: 'index', params: {} } });
    if (!mayOfferPlans(f.flags)) return ok('O Jejum não propõe planos para si, pelas respostas de segurança. Fale com um médico antes de jejuar.', { activo: false, disponivel: false });
    const plan = planOf(f.plan, f.customH);
    const last = f.history.length ? f.history[f.history.length - 1] : null;
    const lastText = last ? ` Último jejum: ${fmtHours((last.end - last.start) / 3600000)}, terminado às ${fmtTime(last.end)}.` : '';
    if (!f.active) return ok(`Sem jejum em curso. Plano ${plan.name}.${lastText}`, { activo: false, disponivel: true, plano: plan.name, ultimo: last });
    const sn = snapshot(f.active, Date.now());
    const text = sn.reached
      ? `Jejum em curso há ${fmtHours(sn.elapsedH)}: meta de ${f.active.targetH} h cumprida. Fase: ${sn.stage.title}. Termine quando quiser.`
      : `Jejum em curso há ${fmtHours(sn.elapsedH)}, meta de ${f.active.targetH} h às ${fmtTime(sn.goalAt)}. Fase: ${sn.stage.title}. Terminar antes é sempre válido.`;
    return ok(`${text} ${NOTE}`, { activo: true, disponivel: true, inicio: f.active.start, metaHoras: f.active.targetH, horas: sn.elapsedH, fase: sn.stage.title, metaCumprida: sn.reached, plano: plan.name });
  },
});

registerTool({
  name: 'saude.jejum.comecar',
  app: 'fasting',
  description: 'Começa um jejum com o plano escolhido na app Jejum. Só funciona com as perguntas de segurança respondidas.',
  params: {
    haMinutos: { type: 'number', description: 'Começou há quantos minutos (0 a 720, por omissão agora).' },
  },
  risk: 'write',
  run: async (a) => {
    const f = await guard(getFasting, null);
    if (!f) return fail('O Jejum não abriu neste telefone.');
    // Sem as perguntas de segurança respondidas, nunca: a pessoa responde na app.
    if (!f.checked) return fail('Antes do primeiro jejum é preciso responder às perguntas de segurança na app Jejum. Não comecei nenhum jejum.', { open: { module: 'fasting', screen: 'index', params: {} } });
    if (f.flags?.eatingDisorder) return fail('O Jejum está desligado para si, por escolha própria. Não comecei nenhum jejum.');
    if (!mayOfferPlans(f.flags)) return fail('Pelas respostas de segurança, o Jejum não começa jejuns para si. Fale com um médico antes de jejuar.');
    if (f.active) return fail(`Já há um jejum em curso desde as ${fmtTime(f.active.start)}.`);
    const mins = Math.max(0, Math.min(720, Math.round(Number(a.haMinutos) || 0)));
    const active = startFast(Date.now() - mins * 60000);
    const plan = planOf(active.plan, active.targetH);
    return ok(`Jejum começado às ${fmtTime(active.start)}, plano ${plan.name}, meta de ${active.targetH} h. Terminar antes é sempre válido. ${NOTE}`,
      { inicio: active.start, metaHoras: active.targetH }, async () => { cancelFast(); });
  },
});

registerTool({
  name: 'saude.jejum.terminar',
  app: 'fasting',
  description: 'Termina o jejum em curso e guarda-o no histórico.',
  params: {},
  risk: 'write',
  run: async () => {
    const f = await guard(getFasting, null);
    if (!f) return fail('O Jejum não abriu neste telefone.');
    if (!f.active) return fail('Não há nenhum jejum em curso.');
    const done = endFast();
    if (!done) return fail('Não consegui terminar o jejum. Tente na app Jejum.');
    const h = (done.end - done.start) / 3600000;
    return ok(`Jejum terminado: ${fmtHours(h)} de ${done.targetH} h.`, { inicio: done.start, fim: done.end, horas: h }, async () => {
      removeFast(done.id);
      startFast(done.start);
    });
  },
});

/* ---------- Água e humor (Bem-estar) ---------- */

registerTool({
  name: 'saude.agua.adicionar',
  app: 'wellbeing',
  description: 'Regista água bebida hoje, em mililitros.',
  params: {
    ml: { type: 'number', description: 'Mililitros (1 a 3000, por omissão 250, um copo).' },
  },
  risk: 'write',
  run: async (a) => {
    const ml = a.ml === undefined ? 250 : Math.round(Number(a.ml));
    if (!(ml > 0 && ml <= 3000)) return fail('A quantidade tem de estar entre 1 e 3000 ml.');
    const k = dayKey(Date.now());
    let log: WaterLog;
    try { log = await read<WaterLog>(KEYS.water, {}); } catch { return fail('O registo de água não abriu neste telefone.'); }
    const prev = Array.isArray(log[k]) ? log[k] : [];
    write<WaterLog>(KEYS.water, { ...log, [k]: [...prev, ml] });
    const total = prev.reduce((s, x) => s + (Number(x) || 0), 0) + ml;
    const goal = waterGoalOf(await settingsOf());
    return ok(`${fmtMl(ml)} registados. Hoje: ${fmtMl(total)} de ${fmtMl(goal)}.`, { ml, hoje: total, meta: goal }, async () => {
      const cur = await read<WaterLog>(KEYS.water, {});
      const list = Array.isArray(cur[k]) ? [...cur[k]] : [];
      const i = list.lastIndexOf(ml);
      if (i >= 0) list.splice(i, 1);
      write<WaterLog>(KEYS.water, { ...cur, [k]: list });
    });
  },
});

registerTool({
  name: 'saude.agua.ver',
  app: 'wellbeing',
  description: 'Água bebida hoje e a meta diária.',
  params: {},
  risk: 'read',
  run: async () => {
    let log: WaterLog;
    try { log = await read<WaterLog>(KEYS.water, {}); } catch { return fail('O registo de água não abriu neste telefone.'); }
    const total = waterOn(log && typeof log === 'object' ? log : {}, dayKey(Date.now()));
    const goal = waterGoalOf(await settingsOf());
    return ok(`Água hoje: ${fmtMl(total)} de ${fmtMl(goal)}.`, { hoje: total, meta: goal });
  },
});

registerTool({
  name: 'saude.humor.registar',
  app: 'wellbeing',
  description: 'Regista como a pessoa se sente agora, de 1 (muito mal) a 5 (muito bem).',
  params: {
    humor: { type: 'number', description: 'De 1 (muito mal) a 5 (muito bem).', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const mood = Math.round(Number(a.humor));
    if (!(mood >= 1 && mood <= 5)) return fail('O humor tem de ser um número de 1 a 5.');
    let entries: Entry[];
    try { entries = await read<Entry[]>(KEYS.journal, []); } catch { return fail('O diário não abriu neste telefone.'); }
    const now = Date.now();
    const e: Entry = { id: uid(), day: dayKey(now), at: now, mood, text: '', tags: [] };
    write<Entry[]>(KEYS.journal, [e, ...(Array.isArray(entries) ? entries : [])]);
    return ok(`Humor registado: ${moodName(mood).toLowerCase()}.`, { id: e.id, humor: mood }, async () => {
      const cur = await read<Entry[]>(KEYS.journal, []);
      write<Entry[]>(KEYS.journal, (Array.isArray(cur) ? cur : []).filter((x) => x.id !== e.id));
    });
  },
});

/* ---------- Hábitos (Bem-estar) ---------- */

async function habitsAndChecks(): Promise<{ habits: Habit[]; checks: Checks } | null> {
  try {
    const habits = await read<Habit[]>(KEYS.habits, []);
    const checks = await read<Checks>(KEYS.checks, {});
    return { habits: Array.isArray(habits) ? habits.filter((h) => h && typeof h.name === 'string') : [], checks: checks && typeof checks === 'object' ? checks : {} };
  } catch { return null; }
}

registerTool({
  name: 'saude.habitos.ver',
  app: 'wellbeing',
  description: 'Hábitos do Bem-estar previstos para hoje: feitos, por fazer e a pontuação de cada um (0 a 100).',
  params: {},
  risk: 'read',
  run: async () => {
    const hc = await habitsAndChecks();
    if (!hc) return fail('Os hábitos não abriram neste telefone.');
    const k = dayKey(Date.now());
    const list = hc.habits.filter((h) => !h.archived && dueToday(h, hc.checks)).map((h) => ({
      nome: h.name, feito: doneValue(h, valueOn(hc.checks, h, k)), valor: valueOn(hc.checks, h, k), meta: h.kind === 'measure' ? h.target : 1,
      unidade: h.kind === 'measure' ? h.unit : '', frequencia: freqLabel(h.freq), forca: strength(h, hc.checks),
    }));
    if (!list.length) return ok(hc.habits.length ? 'Nenhum hábito previsto para hoje.' : 'Ainda não há hábitos no Bem-estar.', { habitos: [] });
    const done = list.filter((h) => h.feito);
    const todo = list.filter((h) => !h.feito);
    return ok(`Hábitos de hoje: ${done.length} de ${list.length} feitos.${todo.length ? ` Por fazer: ${todo.map((h) => h.nome).join(', ')}.` : ''}`, { habitos: list });
  },
});

registerTool({
  name: 'saude.habito.marcar',
  app: 'wellbeing',
  description: 'Marca um hábito do Bem-estar como feito hoje, ou junta uma quantidade a um hábito com quantidade (copos, páginas, minutos).',
  params: {
    nome: { type: 'string', description: 'Nome do hábito, como aparece no Bem-estar.', required: true },
    quantidade: { type: 'number', description: 'Só para hábitos com quantidade: quanto juntar hoje (por omissão 1).' },
  },
  risk: 'write',
  run: async (a) => {
    const hc = await habitsAndChecks();
    if (!hc) return fail('Os hábitos não abriram neste telefone.');
    const q = foldTrim(String(a.nome ?? ''));
    if (!q) return fail('Indique o hábito.');
    const active = hc.habits.filter((h) => !h.archived);
    const h = active.find((x) => foldTrim(x.name) === q) ?? active.find((x) => foldTrim(x.name).includes(q));
    if (!h) return fail(active.length ? `Não encontrei esse hábito. Hábitos: ${active.map((x) => x.name).join(', ')}.` : 'Ainda não há hábitos no Bem-estar.');
    const k = dayKey(Date.now());
    const prev = valueOn(hc.checks, h, k);
    const add = h.kind === 'measure' ? Math.max(1, Math.min(10000, Math.round(Number(a.quantidade ?? 1)) || 1)) : 1;
    const next = h.kind === 'measure' ? prev + add : 1;
    if (h.kind === 'bool' && prev >= 1) return ok(`${h.name} já estava feito hoje.`, { habito: h.name, feito: true });
    write<Checks>(KEYS.checks, { ...hc.checks, [h.id]: { ...(hc.checks[h.id] ?? {}), [k]: next } });
    const text = h.kind === 'measure' ? `${h.name}: ${next} de ${h.target} ${h.unit} hoje.` : `${h.name} marcado como feito hoje.`;
    return ok(text, { habito: h.name, valor: next, meta: h.kind === 'measure' ? h.target : 1 }, async () => {
      const cur = await read<Checks>(KEYS.checks, {});
      const row = { ...((cur ?? {})[h.id] ?? {}) };
      if (prev > 0) row[k] = prev; else delete row[k];
      write<Checks>(KEYS.checks, { ...cur, [h.id]: row });
    });
  },
});

/* ---------- Treino (pela ponte; a app Treino tem as ferramentas completas) ---------- */

registerTool({
  name: 'saude.treino.ver',
  app: 'health-today',
  description: 'Treino previsto para hoje, treino em curso e o último treino feito, lidos da app Treino.',
  params: {},
  risk: 'read',
  run: async () => {
    const w = await guard(loadTreino, null);
    if (!w) return fail('O Treino não abriu neste telefone.');
    const planned = plannedTreino(todayISO());
    const last = w.sessions.length ? [...w.sessions].sort((x, y) => y.startedAt - x.startedAt)[0] : null;
    if (!planned && !last && !w.active) return ok('Sem treinos registados nem previstos para hoje.', { emCurso: null, previsto: null, ultimo: null });
    const parts: string[] = [];
    if (w.active) parts.push(`Treino em curso: ${w.active.name}.`);
    parts.push(planned ? `Previsto para hoje: ${planned.name}, ${planned.items.length} exercício${planned.items.length === 1 ? '' : 's'}.` : 'Nada previsto para hoje no plano semanal.');
    if (last) parts.push(`Último treino: ${last.name}, ${formatDate(new Date(last.startedAt), { day: 'numeric', month: 'long', year: 'numeric' })}.`);
    return ok(parts.join(' '), {
      emCurso: w.active ? { nome: w.active.name, inicio: w.active.startedAt } : null,
      previsto: planned ? { nome: planned.name, exercicios: planned.items.length } : null,
      ultimo: last ? { nome: last.name, inicio: last.startedAt } : null,
    });
  },
});
