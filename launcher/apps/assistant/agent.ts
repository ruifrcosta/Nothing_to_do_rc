import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { load, save } from '@nothing/core/storage';
import { fold } from '@nothing/core/launcher';
import { Ponto } from '@nothing/native';
import { getPlace } from '@nothing/services/geo/location';
import { describe, getWeather } from '@nothing/services/geo/weather';
import { readEvents } from '@nothing/app-agenda';
import { QUOTES, dayIndex } from '@nothing/services/offline';
import { daysPhrase, factsForModel, minuteText, relevantFacts, setPatternStatus, type Pattern } from '@nothing/core/learn';

/*
 * Camada de agente do FDAIE, no próprio telefone:
 * - memória que a pessoa controla ("lembra-te que", "o que sabes de mim", "esquece");
 * - rotinas (várias acções com uma frase), incluídas e criadas pela pessoa;
 * - respostas com o contexto do telefone (tempo, agenda, bateria, música);
 * - vários pedidos numa frase ("volume 30 e depois tocar rádio nacional").
 * O que não se resolve aqui vai para o modelo no servidor, com este contexto.
 */

export type Fact = { id: string; text: string; at: number };
export async function memory() { return load<Fact[]>('fdaie:memory', []); }
export async function setMemory(f: Fact[]) { await save('fdaie:memory', f); }
/** Corrige o texto de um facto (ecrã O que o FDAIE aprendeu). */
export async function editFact(id: string, text: string) {
  const t = text.trim().slice(0, 300);
  if (!t) return;
  await setMemory((await memory()).map((f) => (f.id === id ? { ...f, text: t, at: Date.now() } : f)));
}
export async function deleteFact(id: string) { await setMemory((await memory()).filter((f) => f.id !== id)); }

/** when: rotina aprendida que o FDAIE faz sozinho nesses dias (0 domingo) por volta desse minuto do dia. learned: id do padrão. */
export type Routine = { name: string; steps: string[]; builtIn?: boolean; when?: { days: number[]; minute: number }; learned?: string };
const BUILT_IN: Routine[] = [
  { name: 'bom dia', steps: ['bateria', 'tempo', 'agenda', 'frase do dia'], builtIn: true },
  { name: 'boa noite', steps: ['ligar não incomodar', 'volume 20', 'bateria'], builtIn: true },
  { name: 'modo foco', steps: ['ligar não incomodar', 'tarefas'], builtIn: true },
  { name: 'fim do foco', steps: ['desligar não incomodar'], builtIn: true },
];
export async function routines(): Promise<Routine[]> { return [...BUILT_IN, ...(await load<Routine[]>('fdaie:routines', []))]; }
async function setUserRoutines(r: Routine[]) { await save('fdaie:routines', r.filter((x) => !x.builtIn)); }

/** Divide uma frase em pedidos: "e depois", "depois", ponto e vírgula. */
export function splitCommands(input: string): string[] {
  return input.split(/\s*(?:;|\be depois\b|\bdepois disso\b|\be a seguir\b)\s*/i).map((x) => x.trim()).filter(Boolean);
}

/** Memória: devolve a resposta, ou null se a frase não é sobre memória. */
export async function memoryCommand(input: string): Promise<string | null> {
  const t = input.trim();
  const add = t.match(/^(?:lembra-te|lembra te|lembre-se|guarda|memoriza)(?: de)? que (.+)$/i);
  if (add) {
    const f = await memory();
    await setMemory([...f, { id: String(Date.now()), text: add[1].slice(0, 300), at: Date.now() }].slice(-50));
    return `Fica guardado: ${add[1]}. Pode pedir "o que sabes de mim" para ver tudo.`;
  }
  // Factos ditos de passagem: nome, cidade, trabalho, como quer ser tratado.
  const facts: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^(?:chamo-me|o meu nome é|o meu nome e|meu nome é|meu nome e)\s+([^.,!?]{2,40})[.!]?$/i, (m) => `O nome da pessoa é ${m[1].trim()}`],
    [/^(?:trata-me por)\s+([^.,!?]{2,40})[.!]?$/i, (m) => `A pessoa quer ser tratada por ${m[1].trim()}`],
    [/^(?:vivo em|moro em)\s+([^.!?]{2,60})[.!]?$/i, (m) => `A pessoa vive em ${m[1].trim()}`],
    [/^(?:trabalho (?:como|em|na|no))\s+([^.!?]{2,80})[.!]?$/i, (m) => `A pessoa trabalha ${t.match(/trabalho (como|em|na|no)/i)?.[1] ?? 'em'} ${m[1].trim()}`],
    // "o meu ginásio é o Fitness Club", "a minha cor preferida é o azul"
    [/^(o meu|a minha|os meus|as minhas)\s+([^.,!?]{2,40}?)\s+(é|são|sao|fica em|fica no|fica na|ficam em)\s+([^!?]{2,80}?)[.!]?$/i,
      (m) => `${({ 'o meu': 'O', 'a minha': 'A', 'os meus': 'Os', 'as minhas': 'As' } as Record<string, string>)[m[1].toLowerCase()] ?? 'O'} ${m[2].trim()} da pessoa ${m[3].toLowerCase() === 'sao' ? 'são' : m[3].toLowerCase()} ${m[4].trim()}`],
    // "prefiro respostas curtas"
    [/^(?:prefiro|gosto mais de|quero sempre)\s+([^!?]{3,80}?)[.!]?$/i, (m) => `A pessoa prefere ${m[1].trim()}`],
  ];
  for (const [re, make] of facts) {
    const m = t.match(re);
    if (m) {
      const text = make(m);
      const f = await memory();
      await setMemory([...f.filter((x) => x.text !== text), { id: String(Date.now()), text, at: Date.now() }].slice(-50));
      return `Fica guardado: ${text.replace(/^A pessoa /, '').replace(/^O nome da pessoa é /, 'chama-se ').replace(/^(O|A|Os|As) (.+?) da pessoa /, (_x, a: string, b: string) => `${a.toLowerCase() === 'o' ? 'o seu' : a.toLowerCase() === 'a' ? 'a sua' : a.toLowerCase() === 'os' ? 'os seus' : 'as suas'} ${b} `)}. Pode pedir "o que sabes de mim" para ver tudo.`;
    }
  }
  const n = fold(t).replace(/[?.!]+$/, '');
  if (/^(o que sabes (de|sobre) mim|memoria|a tua memoria)$/.test(n)) {
    const f = await memory();
    return f.length ? `Sei isto: ${f.map((x, i) => `${i + 1}. ${x.text}`).join('; ')}.` : 'Ainda não guardei nada sobre si. Diga "lembra-te que..."';
  }
  if (/^esquece tudo$/.test(n)) { await setMemory([]); return 'Apaguei tudo o que tinha guardado.'; }
  const del = n.match(/^esquece (?:o |a )?(\d+)$/);
  if (del) {
    const f = await memory();
    const i = Number(del[1]) - 1;
    if (!f[i]) return 'Não encontrei esse número na memória.';
    await setMemory(f.filter((_, k) => k !== i));
    return `Esqueci: ${f[i].text}.`;
  }
  return null;
}

/** Rotinas: criar, listar, apagar. Executar devolve os passos para o agente correr. */
export async function routineCommand(input: string): Promise<{ reply?: string; run?: Routine } | null> {
  const t = input.trim();
  const create = t.match(/^(?:criar |cria |nova )?rotina ([^:]{2,30}):\s*(.+)$/i);
  if (create) {
    const name = fold(create[1]).trim();
    const steps = create[2].split(/\s*[;,]\s*/).filter(Boolean).slice(0, 8);
    const all = await routines();
    if (all.some((r) => r.builtIn && r.name === name)) return { reply: `A rotina ${name} já existe e não pode ser alterada.` };
    await setUserRoutines([...all.filter((r) => !r.builtIn && r.name !== name), { name, steps }]);
    return { reply: `Rotina ${name} criada com ${steps.length} passos. Diga "${name}" para a correr.` };
  }
  const n = fold(t).replace(/[?.!]+$/, '');
  if (/^(rotinas|as minhas rotinas|que rotinas tenho)$/.test(n)) {
    const all = await routines();
    return { reply: all.map((r) => `${r.name}: ${r.steps.join(', ')}`).join('. ') + '.' };
  }
  const del = n.match(/^apagar rotina (.+)$/);
  if (del) {
    const all = await routines();
    if (!all.some((r) => !r.builtIn && r.name === del[1])) return { reply: 'Não encontrei essa rotina criada por si.' };
    await setUserRoutines(all.filter((r) => r.name !== del[1]));
    return { reply: `Apaguei a rotina ${del[1]}.` };
  }
  const name = n.replace(/^(correr |executar |rotina )/, '');
  const r = (await routines()).find((x) => x.name === name);
  return r ? { run: r } : null;
}

async function nextEvent() {
  if (Platform.OS !== 'android') return null;
  if ((await Calendar.getCalendarPermissionsAsync()).status !== 'granted') return null;
  const r = await readEvents(2);
  return r.events.find((e) => e.end.getTime() > Date.now()) ?? null;
}

/** Perguntas que o telefone responde sozinho. */
export async function contextAnswer(input: string): Promise<string | null> {
  const n = fold(input.trim()).replace(/[?.!]+$/, '');
  if (/^(tempo|que tempo (esta|faz)|como esta o tempo|vai chover|temperatura)$/.test(n)) {
    try {
      const p = await getPlace();
      const w = await getWeather(p.lat, p.lon);
      const rain = /chuv|trovo/i.test(describe(w.code));
      return `${Math.round(w.temp)} graus, ${describe(w.code).toLowerCase()}. Máxima ${Math.round(w.max)}, mínima ${Math.round(w.min)}.${n === 'vai chover' ? (rain ? ' Sim, há chuva prevista.' : ' Não há chuva prevista agora.') : ''}`;
    } catch { return 'Não consegui ler o tempo agora.'; }
  }
  if (/^(agenda|proximo evento|o que tenho hoje|qual e o proximo evento)$/.test(n)) {
    try {
      const e = await nextEvent();
      if (!e) return 'Não encontrei eventos para hoje e amanhã, ou o calendário ainda não está autorizado.';
      const today = e.start.toDateString() === new Date().toDateString();
      return `${today ? 'Hoje' : 'Amanhã'}${e.allDay ? '' : ` às ${e.start.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`}: ${e.title}.`;
    } catch { return 'Não consegui ler a agenda.'; }
  }
  if (/^(frase do dia|frase|motiva-me|motivacao)$/.test(n)) {
    const q = QUOTES[dayIndex(QUOTES.length)];
    return `${q.text} ${q.author}.`;
  }
  return null;
}

/**
 * Contexto enviado ao modelo, para respostas certas sobre o telefone e a pessoa.
 * Os factos vão filtrados pela pergunta (palavras em comum), mais as preferências aprendidas,
 * para o contexto ficar curto.
 */
export async function contextFor(question = '') {
  let learned: string[] = [];
  try { learned = await factsForModel(); } catch {}
  const all = [...(await memory()).map((f) => f.text), ...learned];
  const facts = question ? relevantFacts(all, question, 8) : all.slice(-8);
  let battery: number | null = null;
  let charging = false;
  try { const st = Ponto?.controlState(); battery = st?.battery ?? null; charging = !!st?.charging; } catch {}
  let event: string | null = null;
  try { const e = await nextEvent(); if (e) event = `${e.title}, ${e.start.toLocaleString('pt-PT', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}`; } catch {}
  // Música a tocar noutra app (com o acesso às notificações autorizado).
  let nowPlaying: string | null = null;
  try { const m = Ponto?.media(); if (m?.active && m.title) nowPlaying = `${m.title}${m.artist ? `, ${m.artist}` : ''}${m.playing ? '' : ' (em pausa)'}`; } catch {}
  return { facts, battery, charging, nextEvent: event, nowPlaying };
}

/** Sugestões conforme a hora: o FDAIE propõe a rotina certa. */
export function suggestions(): string[] {
  const h = new Date().getHours();
  const base = h < 11 ? ['Bom dia', 'Tempo', 'Agenda'] : h >= 21 ? ['Boa noite', 'Bateria', 'Tarefas'] : ['Modo foco', 'Agenda', 'Tempo'];
  return [...base, 'Volume 40', 'Adicionar widget tempo', 'O que sabes de mim'];
}

// ---- rotinas aprendidas (propostas pelo FDAIE, ligadas só com o sim da pessoa)

/** Nome de uma rotina aprendida, a partir do que ela faz. */
export function learnedName(label: string, p: Pick<Pattern, 'days' | 'minute'>) {
  return fold(`${label} ${minuteText(p.minute)}`).slice(0, 30);
}

/** Frase da proposta: "Reparei que abre Música nos dias úteis por volta das 07:30. Quer que eu faça isto sozinho?" */
export function proposalText(p: Pick<Pattern, 'kind' | 'days' | 'minute'>, label: string) {
  const what = p.kind === 'open' ? `abre ${label}` : `pede "${label}"`;
  return `Reparei que ${what} ${daysPhrase(p.days)} por volta das ${minuteText(p.minute)}. Quer que eu faça isto sozinho?`;
}

/** Passo que o FDAIE corre para um padrão: abrir a app ou repetir o comando. */
export function patternStep(p: Pick<Pattern, 'kind' | 'target'>, label: string) {
  return p.kind === 'open' ? `abrir ${label}` : p.target;
}

/** A pessoa disse sim: guarda a rotina com horário na lista de rotinas do FDAIE. */
export async function acceptPattern(p: Pattern, label: string) {
  const all = await routines();
  const name = learnedName(label, p);
  const r: Routine = { name, steps: [patternStep(p, label)], when: { days: p.days, minute: p.minute }, learned: p.id };
  await setUserRoutines([...all.filter((x) => !x.builtIn && x.learned !== p.id && x.name !== name), r]);
  await setPatternStatus(p.id, 'aceite');
  return name;
}

/** Desliga uma rotina aprendida (sai das rotinas; o padrão fica como recusado para não voltar a ser proposto). */
export async function removeLearned(patternId: string) {
  const all = await routines();
  await setUserRoutines(all.filter((x) => !x.builtIn && x.learned !== patternId));
  await setPatternStatus(patternId, 'recusado');
}

/** Rotinas aprendidas que devem correr agora: dia certo, até 15 minutos depois da hora, ainda não corridas hoje. */
export function dueRoutines(list: Routine[], now: Date, ran: Record<string, string>): Routine[] {
  const m = now.getHours() * 60 + now.getMinutes();
  const today = now.toDateString();
  return list.filter((r) => r.when && r.when.days.includes(now.getDay()) && m >= r.when.minute && m - r.when.minute <= 15 && ran[r.name] !== today);
}
