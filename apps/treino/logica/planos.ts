// Geração de programas por regras: objectivo, local, nível, dias por semana e minutos por treino.
// O treinador com modelo local pode propor outro plano, mas este é sempre o ponto de partida (e a alternativa
// quando não há modelo). As escolhas são previsíveis: as mesmas respostas dão o mesmo plano.
import { CATALOGO, fitsPlace, refOfCat, type CatEx, type Padrao } from '../catalogo';
import { restForGoal } from './descanso';
import { OBJECTIVO_LABEL, LOCAL_LABEL, type Local, type Nivel, type Objectivo, type Perfil, type Progression, type Routine, type RoutineItem } from './tipos';

/** Exercícios que precisam de uma barra fixa ou paralelas, que em casa quase nunca há. */
const NEEDS_BAR = new Set(['Pullups', 'Chin-Up', 'Dips_-_Chest_Version', 'Hanging_Leg_Raise', 'Rope_Climb', 'nt-pega-toalha', 'Band_Assisted_Pull-Up']);
const NIVEL_MAX: Record<Nivel, number> = { iniciante: 1, intermedio: 2, avancado: 3 };

type Slot = { p: Padrao; m?: string; comp?: boolean };
const S = (p: Padrao, m?: string, comp?: boolean): Slot => ({ p, m, comp });

/** Treinos-tipo: lista de posições por ordem (os compostos primeiro). */
const TEMPLATES: Record<string, { nome: string; slots: Slot[] }> = {
  fullA: { nome: 'Corpo inteiro A', slots: [S('joelho', undefined, true), S('peito', undefined, true), S('costas-h', undefined, true), S('anca'), S('ombros'), S('core'), S('bracos', 'biceps')] },
  fullB: { nome: 'Corpo inteiro B', slots: [S('anca', undefined, true), S('costas-v', undefined, true), S('ombros', undefined, true), S('joelho'), S('peito'), S('core'), S('bracos', 'triceps')] },
  fullC: { nome: 'Corpo inteiro C', slots: [S('joelho', undefined, true), S('costas-h', undefined, true), S('peito', undefined, true), S('anca'), S('gemeos'), S('core'), S('ombros')] },
  superior: { nome: 'Parte de cima', slots: [S('peito', undefined, true), S('costas-h', undefined, true), S('ombros', undefined, true), S('costas-v'), S('bracos', 'biceps'), S('bracos', 'triceps'), S('ombros')] },
  inferior: { nome: 'Pernas e abdominais', slots: [S('joelho', undefined, true), S('anca', undefined, true), S('joelho'), S('anca'), S('gemeos'), S('core'), S('core')] },
  empurrar: { nome: 'Empurrar', slots: [S('peito', undefined, true), S('ombros', undefined, true), S('peito'), S('ombros', undefined, false), S('bracos', 'triceps'), S('bracos', 'triceps')] },
  puxar: { nome: 'Puxar', slots: [S('costas-v', undefined, true), S('costas-h', undefined, true), S('costas-h'), S('bracos', 'biceps'), S('bracos', 'biceps'), S('core')] },
  pernas: { nome: 'Pernas', slots: [S('joelho', undefined, true), S('anca', undefined, true), S('joelho'), S('anca'), S('gemeos'), S('core')] },
  lutaForca: { nome: 'Força para o tatami', slots: [S('joelho', undefined, true), S('anca', undefined, true), S('costas-v', undefined, true), S('costas-h', undefined, true), S('luta', 'forearms'), S('core')] },
  lutaCond: { nome: 'Condição de luta', slots: [S('luta', 'quadriceps'), S('luta', 'lats'), S('luta', 'abdominals'), S('luta', 'shoulders'), S('cardio'), S('luta', 'glutes')] },
  mobilidade: { nome: 'Mobilidade', slots: [S('mobilidade'), S('mobilidade'), S('mobilidade'), S('mobilidade'), S('mobilidade'), S('core'), S('mobilidade')] },
  corridaForca: { nome: 'Força para correr', slots: [S('joelho', undefined, true), S('anca'), S('joelho'), S('gemeos'), S('core'), S('anca')] },
};

export type Escolha = { local: Local; nivel: Nivel; usados: Set<string>; variante: number };

/** Exercício para uma posição: cabe no local e no nível, ainda não usado na rotina; `variante` muda a escolha entre rotinas. */
export function pick(slot: Slot, c: Escolha): CatEx | null {
  const max = NIVEL_MAX[c.nivel];
  const ok = (e: CatEx, lvl: number) => e.padrao === slot.p && fitsPlace(e, c.local) && e.nivel <= lvl && !c.usados.has(e.id)
    && (c.local === 'ginasio' || !NEEDS_BAR.has(e.id)) && (!slot.m || e.musc.includes(slot.m)) && (slot.comp === undefined || !!e.composto === slot.comp);
  let list = CATALOGO.filter((e) => ok(e, max));
  if (!list.length) list = CATALOGO.filter((e) => ok(e, 3));
  if (!list.length && slot.comp !== undefined) return pick({ ...slot, comp: undefined }, c);
  if (!list.length && slot.p === 'costas-v') return pick({ p: 'costas-h', comp: slot.comp }, c);
  if (!list.length) return null;
  // Em casa e com elásticos, prefere o que usa o material escolhido.
  if (c.local === 'elasticos' || c.local === 'halteres') {
    const want = c.local === 'elasticos' ? 'bands' : 'dumbbell';
    const own = list.filter((e) => e.equip === want);
    if (own.length) list = [...own, ...list.filter((e) => e.equip !== want)];
  }
  return list[c.variante % list.length];
}

type Dose = { sets: number; reps: number; repsMax?: number; seconds: number; progression: Progression; step: number; circuit: boolean };
export function doseFor(o: Objectivo, nivel: Nivel): Dose {
  const extra = nivel === 'avancado' ? 1 : 0;
  switch (o) {
    case 'forca': return nivel === 'iniciante' ? { sets: 3, reps: 6, seconds: 0, progression: 'linear', step: 2.5, circuit: false } : { sets: 5, reps: 5, seconds: 0, progression: 'linear', step: 2.5, circuit: false };
    case 'hipertrofia': return { sets: 3 + extra, reps: 8, repsMax: 12, seconds: 0, progression: 'dupla', step: 2, circuit: false };
    case 'resistencia': return { sets: 3, reps: 15, repsMax: 20, seconds: 40, progression: 'dupla', step: 1, circuit: true };
    case 'perda': return { sets: 3, reps: 12, repsMax: 15, seconds: 40, progression: 'dupla', step: 1, circuit: true };
    case 'mobilidade': return { sets: 2, reps: 8, seconds: 40, progression: 'tempo', step: 0, circuit: true };
    case 'artes': return { sets: 3 + extra, reps: 6, repsMax: 10, seconds: 40, progression: 'dupla', step: 2.5, circuit: false };
    case 'corrida': return { sets: 3, reps: 10, repsMax: 15, seconds: 40, progression: 'dupla', step: 2, circuit: false };
  }
}

/** Quantos exercícios cabem nos minutos dados (cerca de 8 a 9 minutos por exercício, de 3 a 7). */
export const exercisesFor = (minutos: number) => Math.min(7, Math.max(3, Math.round(minutos / 8.5)));

/** Treinos da semana, pelo objectivo, dias e local. */
export function splitFor(p: Pick<Perfil, 'objectivo' | 'dias' | 'nivel' | 'local'>): string[] {
  const d = Math.min(6, Math.max(1, p.dias));
  if (p.objectivo === 'mobilidade') return Array.from({ length: d }, () => 'mobilidade');
  if (p.objectivo === 'artes') return ['lutaForca', 'lutaCond', 'mobilidade', 'lutaForca', 'lutaCond', 'mobilidade'].slice(0, d);
  if (p.objectivo === 'corrida') return ['corrida-facil', 'corridaForca', 'corrida-series', 'corrida-longa', 'corridaForca', 'corrida-facil'].slice(0, d);
  if (d <= 3 && (p.nivel === 'iniciante' || p.local !== 'ginasio' || d < 3)) return ['fullA', 'fullB', 'fullC'].slice(0, d);
  if (d === 3) return ['empurrar', 'puxar', 'pernas'];
  if (d === 4) return ['superior', 'inferior', 'superior', 'inferior'];
  if (d === 5) return ['empurrar', 'puxar', 'pernas', 'superior', 'inferior'];
  return ['empurrar', 'puxar', 'pernas', 'empurrar', 'puxar', 'pernas'];
}

/** Dias da semana (0 domingo) para n treinos, com descanso entre eles sempre que possível. */
export function weekDays(n: number): number[] {
  return ({ 1: [3], 2: [2, 5], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6] } as Record<number, number[]>)[Math.min(6, Math.max(1, n))];
}

const RUN: Record<string, { nome: string; id: string; min: (m: number, n: Nivel) => number; note: string }> = {
  'corrida-facil': { nome: 'Corrida fácil', id: 'Running_Outdoor', min: (m, n) => Math.round(Math.min(m, n === 'iniciante' ? 25 : 40) * 0.8), note: 'Ritmo em que consegue falar. Se é iniciante, alterne 2 minutos a correr com 1 a andar.' },
  'corrida-series': { nome: 'Séries de corrida', id: 'Sprints', min: () => 1, note: 'Aqueça 10 minutos. Faça as séries curtas e recupere a andar.' },
  'corrida-longa': { nome: 'Corrida longa', id: 'Running_Outdoor', min: (m, n) => Math.round(Math.min(90, m * (n === 'iniciante' ? 1 : 1.3))), note: 'Mais devagar do que pensa. O objectivo é o tempo, não a velocidade.' },
};

export type Programa = { id: string; nome: string; descricao: string; routines: Routine[]; semana: Record<string, string | null> };

/** Gera um programa completo. `newId` permite ids previsíveis nos testes. */
export function gerarPrograma(p: Perfil, newId: () => string, now = Date.now()): Programa {
  const split = splitFor(p);
  const dose = doseFor(p.objectivo, p.nivel);
  const n = exercisesFor(p.minutos);
  const programId = `prog-${p.objectivo}-${p.local}-${p.dias}-${newId()}`;
  const cache = new Map<string, Routine>();
  const routines: Routine[] = [];
  const order: string[] = [];
  split.forEach((key, idx) => {
    const variant = split.slice(0, idx).filter((k) => k === key).length;
    const cacheKey = `${key}#${variant}`;
    if (key.startsWith('corrida-')) {
      const run = RUN[key];
      const r = cache.get(key) ?? runRoutine(key, run, p, newId, programId, now);
      if (!cache.has(key)) { cache.set(key, r); routines.push(r); }
      order.push(r.id);
      return;
    }
    // Repetições do mesmo treino na semana ficam com a mesma rotina (A, B, A...), excepto no corpo inteiro.
    const reuse = cache.get(key);
    if (reuse && !key.startsWith('full')) { order.push(reuse.id); return; }
    if (cache.has(cacheKey)) { order.push(cache.get(cacheKey)!.id); return; }
    const t = TEMPLATES[key];
    const c: Escolha = { local: p.local, nivel: p.nivel, usados: new Set(), variante: variant };
    const items: RoutineItem[] = [];
    for (const slot of t.slots.slice(0, n)) {
      const e = pick(slot, c);
      if (!e) continue;
      c.usados.add(e.id);
      items.push(itemFor(e, dose, p.objectivo, newId));
    }
    // Circuitos: na resistência, na perda de peso e na mobilidade, os exercícios fazem-se em voltas.
    if (dose.circuit && items.length >= 3) {
      const g = `g-${newId()}`;
      items.forEach((it, i) => { it.group = g; it.superset = i < items.length - 1; it.rest = i === items.length - 1 ? restForGoal(p.objectivo, false) : 0; });
    }
    const r: Routine = { id: newId(), name: t.nome, items, progression: dose.progression, step: dose.step, createdAt: now, programId, rounds: dose.circuit ? dose.sets : 1 };
    cache.set(key, r); cache.set(cacheKey, r); routines.push(r); order.push(r.id);
  });
  const days = weekDays(split.length);
  const semana: Record<string, string | null> = {};
  for (let d = 0; d < 7; d++) semana[String(d)] = null;
  days.forEach((d, i) => { semana[String(d)] = order[i] ?? null; });
  return { id: programId, nome: nomePrograma(p), descricao: descricaoPrograma(p, split.length), routines, semana };
}

function itemFor(e: CatEx, d: Dose, o: Objectivo, newId: () => string): RoutineItem {
  const kind = e.kind;
  const compound = !!e.composto;
  return {
    uid: newId(), ex: refOfCat(e),
    sets: kind === 'cardio' ? 1 : d.sets,
    reps: kind === 'forca' ? (o === 'forca' && !compound ? 8 : d.reps) : 0,
    repsMax: kind === 'forca' && d.repsMax ? (o === 'forca' && !compound ? 12 : d.repsMax) : undefined,
    kg: 0,
    seconds: kind === 'tempo' ? d.seconds : kind === 'cardio' ? 20 * 60 : 0,
    rest: restForGoal(o, compound),
    warmup: o === 'forca' && compound && e.equip === 'barbell' ? 2 : 0,
    group: null,
  };
}

function runRoutine(key: string, run: (typeof RUN)[string], p: Perfil, newId: () => string, programId: string, now: number): Routine {
  const e = CATALOGO.find((x) => x.id === run.id)!;
  const ex = refOfCat(e);
  const items: RoutineItem[] = key === 'corrida-series'
    ? [
      { uid: newId(), ex: refOfCat(CATALOGO.find((x) => x.id === 'Fast_Skipping')!), sets: 2, reps: 0, kg: 0, seconds: 30, rest: 30, group: null },
      { uid: newId(), ex: { ...ex, kind: 'tempo' }, sets: p.nivel === 'iniciante' ? 6 : 8, reps: 0, kg: 0, seconds: p.nivel === 'iniciante' ? 20 : 30, rest: 90, group: null, note: run.note },
    ]
    : [{ uid: newId(), ex, sets: 1, reps: 0, kg: 0, seconds: Math.max(10, run.min(p.minutos, p.nivel)) * 60, rest: 0, group: null, note: run.note }];
  return { id: newId(), name: run.nome, items, progression: key === 'corrida-series' ? 'nenhuma' : 'tempo', step: 0, createdAt: now, programId, rounds: 1 };
}

export function nomePrograma(p: Pick<Perfil, 'objectivo' | 'local' | 'dias'>) {
  return `${OBJECTIVO_LABEL[p.objectivo]}, ${p.dias} ${p.dias === 1 ? 'dia' : 'dias'}, ${LOCAL_LABEL[p.local].toLowerCase()}`;
}

export function descricaoPrograma(p: Perfil, n: number): string {
  const base: Record<Objectivo, string> = {
    forca: 'Poucos exercícios compostos, poucas repetições e descansos longos. A carga sobe quando cumpre todas as séries.',
    hipertrofia: 'Entre 8 e 12 repetições. Quando chega às 12 em todas as séries, a carga sobe e volta às 8.',
    resistencia: 'Circuitos com muitas repetições e descansos curtos.',
    perda: 'Circuitos de corpo inteiro para gastar energia e manter o músculo. O que come conta mais do que o treino; o movimento diário também ajuda.',
    mobilidade: 'Movimentos lentos e posições mantidas, para ganhar amplitude sem pressa.',
    artes: 'Força para agarrar, puxar e projectar, condição física de luta e mobilidade. Complementa o tatami, não o substitui.',
    corrida: 'Corridas fáceis, uma sessão de séries, uma corrida longa e força para proteger as pernas. Aumente o tempo aos poucos, cerca de 10% por semana.',
  };
  return `${base[p.objectivo]} ${n} ${n === 1 ? 'treino' : 'treinos'} por semana, cerca de ${p.minutos} minutos cada.`;
}

/** Programas de arranque mostrados no separador Planos (um por objectivo, ajustados ao perfil). */
export const OBJECTIVOS: Objectivo[] = ['hipertrofia', 'forca', 'perda', 'resistencia', 'artes', 'corrida', 'mobilidade'];
