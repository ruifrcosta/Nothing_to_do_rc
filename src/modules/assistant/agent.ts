import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { load, save } from '../../core/storage';
import { fold } from '../../core/launcher';
import { Ponto } from '../../../modules/ponto';
import { getPlace } from '../maps/location';
import { describe, getWeather } from '../maps/weather';
import { readEvents } from '../calendar';
import { QUOTES, dayIndex } from '../../data/offline';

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
async function setMemory(f: Fact[]) { await save('fdaie:memory', f); }

export type Routine = { name: string; steps: string[]; builtIn?: boolean };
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
  ];
  for (const [re, make] of facts) {
    const m = t.match(re);
    if (m) {
      const text = make(m);
      const f = await memory();
      await setMemory([...f.filter((x) => x.text !== text), { id: String(Date.now()), text, at: Date.now() }].slice(-50));
      return `Fica guardado: ${text.replace(/^A pessoa /, '').replace(/^O nome da pessoa é /, 'chama-se ')}. Pode pedir "o que sabes de mim" para ver tudo.`;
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

/** Contexto enviado ao modelo no servidor, para respostas certas sobre o telefone e a pessoa. */
export async function contextFor() {
  const facts = (await memory()).map((f) => f.text);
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
