// Tipos do Treino. Compatíveis com os dados gravados pela versão 1 (dentro da app Saúde): os campos novos são
// opcionais e a migração (migracao.ts) preenche-os sem mudar ids, chaves de armazenamento nem tabelas.

export type ExKind = 'forca' | 'tempo' | 'cardio';
/** Exercício guardado numa rotina ou num treino. `image` é o caminho no free-exercise-db (por exemplo Pushups/0.jpg). */
export type ExRef = {
  id: string; name: string; muscles: string[]; secondary?: string[]; equipment: string | null;
  image?: string | null; kind: ExKind; custom?: boolean; description?: string;
};

export type SetType = 'aquecimento' | 'normal' | 'falha' | 'drop';
export const SET_TYPES: SetType[] = ['aquecimento', 'normal', 'falha', 'drop'];
export const SET_LABEL: Record<SetType, string> = { aquecimento: 'Aquecimento', normal: 'Normal', falha: 'Até à falha', drop: 'Descendente' };
export const SET_SHORT: Record<SetType, string> = { aquecimento: 'A', normal: '', falha: 'F', drop: 'D' };

export type Progression = 'nenhuma' | 'linear' | 'dupla' | 'tempo';
export const PROGRESSION_LABEL: Record<Progression, string> = {
  nenhuma: 'Sem progressão', linear: 'Linear: mais carga quando cumpre', dupla: 'Dupla: mais repetições, depois mais carga', tempo: 'Tempo: mais segundos',
};

export type RoutineItem = {
  uid: string; ex: ExRef; sets: number; reps: number; kg: number; seconds: number; rest: number;
  /** Versão 1: ligado ao exercício seguinte. Mantido em leitura; a versão 2 usa `group`. */
  superset?: boolean;
  /** Itens seguidos com o mesmo grupo fazem um superconjunto (dois) ou um circuito (três ou mais). */
  group?: string | null;
  /** Limite superior das repetições na progressão dupla (por omissão reps + 4). */
  repsMax?: number;
  /** Séries de aquecimento antes das séries de trabalho. */
  warmup?: number;
  note?: string;
};
export type Routine = {
  id: string; name: string; items: RoutineItem[]; progression: Progression; step: number; createdAt: number;
  /** Programa de onde veio (gerado pelas regras ou pelo treinador). */
  programId?: string | null;
  /** Voltas de um circuito (por omissão 1). */
  rounds?: number;
};

export type SetLog = {
  reps: number; kg: number; seconds: number; km: number; done: boolean;
  rir?: number | null; rpe?: number | null; pr?: boolean; type?: SetType;
};
export type SessionEx = { uid: string; ex: ExRef; sets: SetLog[]; rest: number; superset?: boolean; group?: string | null; note?: string; swappedFrom?: string | null };
export type WorkoutSession = {
  id: string; routineId: string | null; name: string; startedAt: number; endedAt?: number; bodyWeight?: number | null;
  exercises: SessionEx[]; note?: string;
  /** Como se sentiu no fim, de 1 (muito cansado) a 5 (muito bem). */
  feel?: number | null;
};
export type BodyEntry = { date: string; kg: number };
export type Measure = { date: string; waist?: number; chest?: number; hips?: number; arm?: number; thigh?: number; fat?: number };
export type WeekPlan = { days: Record<string, string | null>; overrides: Record<string, string | null> };
export type CircuitLog = { at: string; planId: string; minutes: number; partial?: boolean };

export type Objectivo = 'forca' | 'hipertrofia' | 'resistencia' | 'perda' | 'mobilidade' | 'artes' | 'corrida';
export type Local = 'ginasio' | 'casa' | 'halteres' | 'elasticos';
export type Nivel = 'iniciante' | 'intermedio' | 'avancado';
export const OBJECTIVO_LABEL: Record<Objectivo, string> = {
  forca: 'Força', hipertrofia: 'Massa muscular', resistencia: 'Resistência', perda: 'Perder peso', mobilidade: 'Mobilidade', artes: 'Judo e jiu-jitsu', corrida: 'Corrida',
};
export const LOCAL_LABEL: Record<Local, string> = { ginasio: 'Ginásio', casa: 'Casa, sem material', halteres: 'Casa, com halteres', elasticos: 'Elásticos' };
export const NIVEL_LABEL: Record<Nivel, string> = { iniciante: 'A começar', intermedio: 'Treino há meses', avancado: 'Treino há anos' };

/** Respostas das três perguntas iniciais (e ajustes posteriores). */
export type Perfil = { objectivo: Objectivo; local: Local; nivel: Nivel; dias: number; minutos: number; feito: boolean };
export const PERFIL_PADRAO: Perfil = { objectivo: 'hipertrofia', local: 'casa', nivel: 'iniciante', dias: 3, minutos: 45, feito: false };

export type WorkoutPrefs = {
  defaultRest: number; askWeight: boolean; goalWeight: number | null; effort: boolean;
  /** Versão dos dados já migrados (1 ou ausente: versão antiga). */
  schema?: number;
  /** Escala de esforço quando `effort` está ligado. */
  effortScale?: 'rir' | 'rpe';
  /** Aviso no fim do descanso com a app em segundo plano. */
  notifyRest?: boolean;
  /** Ecrã aceso durante o treino. */
  keepAwake?: boolean;
  /** Barra e discos disponíveis, para a calculadora de discos. */
  barKg?: number;
  plates?: number[];
  /** Semana a contar para a sequência: treinos por semana que contam como semana cumprida. */
  weeklyTarget?: number;
};
export const DEFAULT_PREFS: WorkoutPrefs = {
  defaultRest: 90, askWeight: false, goalWeight: null, effort: false, schema: 2, effortScale: 'rir', notifyRest: true, keepAwake: true,
  barKg: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], weeklyTarget: 3,
};

export type WorkoutState = {
  ready: boolean; routines: Routine[]; plan: WeekPlan; sessions: WorkoutSession[]; active: WorkoutSession | null;
  body: BodyEntry[]; measures: Measure[]; custom: ExRef[]; prefs: WorkoutPrefs; circuits: CircuitLog[]; perfil: Perfil;
};

export const KIND_LABEL: Record<ExKind, string> = { forca: 'Séries e carga', tempo: 'Tempo', cardio: 'Cardio' };
export const MEASURE_LABEL: Record<Exclude<keyof Measure, 'date'>, string> = { waist: 'Cintura (cm)', chest: 'Peito (cm)', hips: 'Anca (cm)', arm: 'Braço (cm)', thigh: 'Coxa (cm)', fat: 'Gordura corporal (%)' };

export const MUSCULOS: Record<string, string> = {
  abdominals: 'Abdominais', chest: 'Peito', quadriceps: 'Quadríceps', hamstrings: 'Posteriores da coxa', glutes: 'Glúteos',
  shoulders: 'Ombros', biceps: 'Bíceps', triceps: 'Tríceps', lats: 'Dorsais', 'middle back': 'Meio das costas',
  'lower back': 'Lombar', calves: 'Gémeos', forearms: 'Antebraços', traps: 'Trapézio', neck: 'Pescoço', adductors: 'Adutores', abductors: 'Abdutores',
};
export const EQUIP: Record<string, string> = {
  'body only': 'Peso corporal', dumbbell: 'Halteres', barbell: 'Barra', machine: 'Máquina', cable: 'Cabo', kettlebells: 'Kettlebell',
  bands: 'Elásticos', 'medicine ball': 'Bola medicinal', 'exercise ball': 'Bola de pilates', 'foam roll': 'Rolo', 'e-z curl bar': 'Barra EZ', other: 'Outro',
};
export const musclePt = (m: string) => MUSCULOS[m] ?? m;
export const musclesPt = (m: string[]) => m.map(musclePt).join(', ');
