// Treinador do Treino. As decisões (cargas, séries, plano) vêm sempre das regras: o modelo local só escreve a
// explicação e responde a perguntas de técnica com o catálogo como base. Sem modelo, as respostas são as das regras.
import { CATALOGO, catById, fold, refOfCat, type CatEx } from '../catalogo';
import { nextTarget, type Target } from './progressao';
import { OBJECTIVO_LABEL, LOCAL_LABEL, NIVEL_LABEL, type Perfil, type Routine, type RoutineItem, type WorkoutSession } from './tipos';

export const SAFETY = 'Informação geral, não substitui um profissional de saúde.';
const INJURY = /\b(dor|doi|doem|lesao|lesoes|lesionad|magoei|torci|entors|fractur|tendinite|hernia|inchad|formigueiro|tontura|desmai|peito aperta|falta de ar|gravid|cirurgi|operad)/;

/** A pergunta fala de dor, lesão ou sintomas? Então a resposta encaminha para um profissional. */
export const mentionsInjury = (q: string) => INJURY.test(fold(q));
export const INJURY_REPLY = 'Com dor, lesão ou sintomas como tonturas ou falta de ar, pare o exercício que os provoca e fale com um médico ou fisioterapeuta antes de continuar. Posso ajudar a montar um treino sem essa zona enquanto espera, mas não a avaliar a lesão.';

/** Exercício do catálogo mencionado na pergunta (o nome mais longo que aparece). */
export function exerciseIn(q: string): CatEx | null {
  const t = fold(q);
  let full: CatEx | null = null;
  let part: CatEx | null = null;
  for (const e of CATALOGO) {
    const n = fold(e.nome).replace(/\s*\(.*\)\s*/g, ' ').trim();
    if (t.includes(n)) { if (!full || n.length > fold(full.nome).length) full = e; continue; }
    const short = n.split(/[ ,]/)[0];
    if (!part && short.length >= 6 && t.includes(short)) part = e;
  }
  return full ?? part;
}

const TOPICS: { re: RegExp; text: string }[] = [
  { re: /descans/, text: 'Descanso entre séries: 2 a 3 minutos nos exercícios pesados de força, 1 a 2 minutos para ganhar massa muscular, 30 a 60 segundos em circuitos. Se a respiração ainda não acalmou, descanse mais.' },
  { re: /aquec/, text: 'Aquecimento: 5 minutos de movimento leve e depois 2 ou 3 séries leves do primeiro exercício, subindo a carga. As séries de aquecimento não contam para os recordes.' },
  { re: /\brir\b|reserva/, text: 'Repetições em reserva (RIR): quantas repetições ainda conseguia fazer com boa técnica. RIR 2 quer dizer que parou a duas da falha. Para a maioria das séries, 1 a 3 é um bom ponto.' },
  { re: /\brpe\b|esforco percebido/, text: 'Esforço percebido (RPE) de 1 a 10: 10 é o máximo, 8 deixa cerca de duas repetições em reserva.' },
  { re: /1rm|uma repeticao maxima|repeticao maxima/, text: 'O 1RM estimado é a carga que, em teoria, levantaria uma vez. O Treino calcula-o a partir das suas séries (até 12 repetições), sem precisar de testar o máximo.' },
  { re: /progress|subir (a )?carga|estagn|nao (consigo|consegue) subir/, text: 'Sobrecarga progressiva: suba as repetições até ao limite do intervalo e só depois a carga. Se falhar três treinos seguidos com a mesma carga, o Treino propõe aliviar 10% e voltar a subir. Dormir bem e comer proteína suficiente ajudam.' },
  { re: /quantas vezes|frequencia|dias por semana/, text: 'Duas a três vezes por semana para cada grupo muscular funciona bem para a maioria das pessoas. Três treinos de corpo inteiro por semana é um óptimo começo.' },
  { re: /dor muscular|doms|dorido|dorida/, text: 'A dor muscular de um ou dois dias depois de treinar é normal, sobretudo no início. Movimento leve ajuda. Dor aguda, numa articulação ou que não passa é diferente: fale com um profissional.' },
  { re: /superconjunto|superset|circuito/, text: 'Num superconjunto faz uma série de cada exercício seguida e só descansa no fim da volta. Poupa tempo; resulta melhor com músculos diferentes, como peito e costas.' },
  { re: /drop ?set|descendente/, text: 'Série descendente: no fim da série, baixe a carga cerca de 20% e continue sem descanso. Use pouco, no último exercício, porque cansa muito.' },
  { re: /falha/, text: 'Treinar até à falha de vez em quando não faz mal, mas na maior parte das séries ficar a uma ou duas repetições da falha dá resultados parecidos e recupera melhor.' },
  { re: /peso|emagrec|gordura|perder/, text: 'Para perder gordura o que mais conta é a alimentação e o movimento diário; o treino de força ajuda a manter o músculo. Mudanças lentas e sustentáveis resultam melhor.' },
  { re: /judo|jiu|bjj|tatami|luta|kimono|quimono/, text: 'Para judo e jiu-jitsu: força nas pernas e costas (agachamento, peso morto, remadas), pega (suspensão na toalha), condição física em circuitos curtos e mobilidade da anca. O treino no tatami vem primeiro; o ginásio complementa.' },
  { re: /corr(e|i)da|correr|km|maratona/, text: 'Para correr melhor: a maior parte das corridas a ritmo fácil, uma sessão de séries por semana e duas sessões curtas de força para as pernas. Aumente o tempo total aos poucos, cerca de 10% por semana.' },
];

/** Resposta por regras: lesão primeiro, depois um exercício do catálogo, depois um tema conhecido. */
export function ruleAnswer(q: string): { text: string; exercise: CatEx | null; injury: boolean } {
  if (mentionsInjury(q)) return { text: INJURY_REPLY, exercise: null, injury: true };
  const e = exerciseIn(q);
  if (e) return { text: `${e.nome}: ${e.passos.join(' ')}${e.dica ? ` ${e.dica}` : ''}`, exercise: e, injury: false };
  const t = fold(q);
  const topic = TOPICS.find((x) => x.re.test(t));
  if (topic) return { text: topic.text, exercise: null, injury: false };
  return { text: 'Ainda não sei responder a isso sem o modelo. Posso explicar a técnica de um exercício (diga o nome), o descanso, o aquecimento, as repetições em reserva ou a progressão.', exercise: null, injury: false };
}

/** Instruções para o modelo local. */
export function systemPrompt(p: Perfil): string {
  return [
    'És o treinador do NOTHING Treino. Respondes em português europeu, ortografia anterior ao Acordo de 1990 (acção, óptimo), frases curtas e claras, sem travessões.',
    'Nunca fazes diagnósticos nem dás conselhos médicos. Com dor, lesão, gravidez ou doença, recomendas falar com um médico ou fisioterapeuta.',
    'Não inventas números: as cargas e as séries vêm do plano e das regras que te são dadas. Explicas o porquê com simplicidade.',
    `A pessoa: objectivo ${OBJECTIVO_LABEL[p.objectivo].toLowerCase()}, treina em ${LOCAL_LABEL[p.local].toLowerCase()}, nível ${NIVEL_LABEL[p.nivel].toLowerCase()}, ${p.dias} dias por semana, cerca de ${p.minutos} minutos.`,
  ].join(' ');
}

/** Contexto de técnica para uma pergunta (passos do catálogo), para o modelo não inventar. */
export function techniqueContext(q: string): string {
  const e = exerciseIn(q);
  return e ? `Técnica de referência para ${e.nome}: ${e.passos.join(' ')}${e.dica ? ` Cuidado: ${e.dica}` : ''}` : '';
}

export type Adjust = { uid: string; name: string; target: Target };
/** Ajustes para o próximo treino de uma rotina, só por regras. */
export function adjustments(r: Routine, sessions: WorkoutSession[]): Adjust[] {
  return r.items.map((it) => ({ uid: it.uid, name: it.ex.name, target: nextTarget(it, r.progression, r.step, sessions) }));
}
/** Texto das regras para o modelo explicar (ou para mostrar tal como está sem modelo). */
export function adjustmentsText(adj: Adjust[]): string {
  return adj.map((a) => `${a.name}: ${a.target.reason}`).join('\n');
}

/** Formato que o modelo deve devolver para propor um plano. Só ids do catálogo são aceites. */
export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    nome: { type: 'string' },
    treinos: {
      type: 'array', minItems: 1, maxItems: 6,
      items: {
        type: 'object',
        properties: {
          nome: { type: 'string' },
          exercicios: { type: 'array', minItems: 2, maxItems: 8, items: { type: 'object', properties: { id: { type: 'string' }, series: { type: 'integer' }, reps: { type: 'integer' }, segundos: { type: 'integer' } }, required: ['id', 'series'] } },
        },
        required: ['nome', 'exercicios'],
      },
    },
  },
  required: ['nome', 'treinos'],
} as const;

type ModelPlan = { nome?: unknown; treinos?: { nome?: unknown; exercicios?: { id?: unknown; series?: unknown; reps?: unknown; segundos?: unknown }[] }[] };

/**
 * Converte a proposta do modelo em rotinas, ignorando ids que não existem no catálogo e números fora de limites.
 * Devolve null se sobrar pouco (o ecrã usa então o plano das regras).
 */
export function routinesFromModel(raw: ModelPlan | null, base: Routine[], newId: () => string, now = Date.now()): Routine[] | null {
  if (!raw || !Array.isArray(raw.treinos)) return null;
  const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
  const out: Routine[] = [];
  raw.treinos.slice(0, 6).forEach((t, i) => {
    const items: RoutineItem[] = [];
    for (const x of Array.isArray(t?.exercicios) ? t.exercicios.slice(0, 8) : []) {
      const e = typeof x?.id === 'string' ? catById(x.id) : undefined;
      if (!e || items.some((it) => it.ex.id === e.id)) continue;
      const tmpl = base.flatMap((r) => r.items).find((it) => it.ex.id === e.id);
      items.push({
        uid: newId(), ex: refOfCat(e), sets: clamp(x.series, 1, 8, 3),
        reps: e.kind === 'forca' ? clamp(x.reps, 1, 30, tmpl?.reps ?? 10) : 0, kg: 0,
        seconds: e.kind === 'forca' ? 0 : clamp(x.segundos, 10, 3600, tmpl?.seconds ?? 40),
        rest: tmpl?.rest ?? (e.composto ? 120 : 75), group: null,
      });
    }
    if (items.length >= 2) out.push({ id: newId(), name: typeof t?.nome === 'string' && t.nome.trim() ? t.nome.trim().slice(0, 40) : base[i]?.name ?? `Treino ${i + 1}`, items, progression: base[0]?.progression ?? 'dupla', step: base[0]?.step ?? 2.5, createdAt: now, programId: base[0]?.programId ?? null });
  });
  return out.length ? out : null;
}

/** Ids do catálogo que servem ao perfil (para dizer ao modelo por onde escolher). */
export function allowedIds(p: Perfil): string[] {
  return CATALOGO.filter((e) => p.local === 'ginasio' || ['body only', 'other', null].includes(e.equip) || (p.local === 'halteres' && ['dumbbell', 'kettlebells'].includes(e.equip ?? '')) || (p.local === 'elasticos' && e.equip === 'bands')).map((e) => `${e.id} (${e.nome})`);
}
