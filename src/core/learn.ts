import { AppState, type NativeEventSubscription } from 'react-native';
import { Ponto } from '../../modules/ponto';
import { db, defineMigrations, safeAll, safeRun } from './db';
import { load, save } from './storage';

/*
 * Aprendizagem do NOTHING e do FDAIE, só no telefone (SQLite, área 'learn').
 * Regista aberturas de apps e módulos, ecrãs, pesquisas, comandos do FDAIE e música ouvida,
 * com a hora, o dia da semana e um contexto simples (a carregar, música a tocar).
 * As escritas vão em lotes (de poucos em poucos segundos, ou quando a app vai para segundo plano)
 * e nunca bloqueiam a interface. Nada disto sai do telefone.
 * As funções de pontuação são puras e exportadas para os testes.
 */

// ---- tipos

export type Kind = 'open' | 'screen' | 'search' | 'command' | 'media';
export type Ev = { at: number; kind: Kind; target: string; detail?: string | null; ok?: number | null; ctx: number };
export type Agg = { kind: string; target: string; wd: number; hr: number; n: number; last: number };
export type Trans = Record<string, Record<string, number>>;
export type PrefixMap = Record<string, Record<string, number>>;
export type Feedback = { at: number; key: string; len: number; value: 1 | -1 };
export type Prediction = { id: string; score: number };
/** Padrão repetido: dias (0 domingo a 6 sábado) e minuto do dia em que costuma acontecer. */
export type Pattern = {
  id: string; kind: 'open' | 'command'; target: string; days: number[]; minute: number; n: number;
  status: 'novo' | 'proposto' | 'aceite' | 'recusado'; at: number;
};
export type LearnedFact = { id: string; text: string; status: 'inferido' | 'confirmado' | 'recusado'; at: number };
export type Suggestion = { id: string; label: string; say?: string; map?: string; weight: number };

/** Contexto em bits: 1 a carregar, 2 auscultadores (quando o sistema o disser), 4 música a tocar. */
export const CTX_CHARGING = 1;
export const CTX_HEADPHONES = 2;
export const CTX_MEDIA = 4;

const DAY = 86400000;
export const RETENTION_DAYS = 90;
const FLUSH_MS = 4000;

defineMigrations('learn', [
  `create table if not exists learn_events (
     id integer primary key autoincrement, at integer not null, kind text not null, target text not null,
     detail text, ok integer, wd integer not null, hr integer not null, ctx integer not null default 0);
   create index if not exists learn_events_kind_at on learn_events(kind, at);
   create index if not exists learn_events_kind_target on learn_events(kind, target);
   create table if not exists learn_agg (kind text not null, target text not null, wd integer not null, hr integer not null,
     n integer not null, last integer not null, primary key (kind, target, wd, hr));
   create table if not exists learn_trans (prev text not null, next text not null, n real not null, last integer not null, primary key (prev, next));
   create table if not exists learn_prefix (prefix text not null, target text not null, n real not null, last integer not null, primary key (prefix, target));
   create table if not exists learn_facts (id text primary key, text text not null, status text not null, at integer not null);
   create table if not exists learn_patterns (id text primary key, kind text not null, target text not null, days text not null,
     minute integer not null, n integer not null, status text not null, at integer not null);
   create table if not exists learn_feedback (id integer primary key autoincrement, at integer not null, key text not null, len integer not null, value integer not null);
   create index if not exists learn_feedback_key on learn_feedback(key);`,
]);

// ---- funções puras (pontuação)

/** Hash FNV-1a de 32 bits em hexadecimal: guarda pesquisas sem guardar o texto. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Texto sem acentos, em minúsculas e com espaços simples. */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Distância circular entre duas horas do dia (0 a 12). */
export function hourDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 24;
  return Math.min(d, 24 - d);
}

/** Peso da hora: a mesma hora vale 1, duas horas de diferença cerca de 0,41. */
export function timeWeight(hrNow: number, hrEvent: number): number {
  const d = hourDistance(hrNow, hrEvent);
  return Math.exp(-(d * d) / (2 * 1.5 * 1.5));
}

const isWeekend = (wd: number) => wd === 0 || wd === 6;
/** Peso do dia: o mesmo dia vale 1, o mesmo tipo de dia (útil ou fim-de-semana) 0,6, os outros 0,3. */
export function dayWeight(wdNow: number, wdEvent: number): number {
  if (wdNow === wdEvent) return 1;
  return isWeekend(wdNow) === isWeekend(wdEvent) ? 0.6 : 0.3;
}

/** Esquecimento gradual: metade do peso a cada halfLifeDays dias. */
export function decay(ageMs: number, halfLifeDays = 14): number {
  return Math.pow(0.5, Math.max(0, ageMs) / (halfLifeDays * DAY));
}

/** Frequência ponderada pela hora, pelo dia da semana e pela idade de cada abertura. */
export function scoreFrequency(events: Pick<Ev, 'at' | 'target'>[], aggs: Agg[], now: number): Record<string, number> {
  const d = new Date(now);
  const hr = d.getHours();
  const wd = d.getDay();
  const out: Record<string, number> = {};
  for (const e of events) {
    const t = new Date(e.at);
    out[e.target] = (out[e.target] ?? 0) + decay(now - e.at) * timeWeight(hr, t.getHours()) * dayWeight(wd, t.getDay());
  }
  for (const a of aggs) {
    // Dados com mais de 90 dias, já resumidos: pesam como contagens antigas.
    out[a.target] = (out[a.target] ?? 0) + a.n * decay(now - a.last, 30) * timeWeight(hr, a.hr) * dayWeight(wd, a.wd);
  }
  return out;
}

/** P(seguinte | anterior), com alisamento de Laplace para não dar certezas a partir de poucos casos. */
export function transitionProbs(trans: Trans, last: string | null, alpha = 0.5): Record<string, number> {
  if (!last || !trans[last]) return {};
  const row = trans[last];
  const keys = Object.keys(row).filter((k) => k !== last);
  const total = keys.reduce((s, k) => s + row[k], 0);
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = (row[k] + alpha) / (total + alpha * (keys.length + 1));
  return out;
}

/**
 * Próximas apps: frequência por hora e dia com esquecimento (normalizada de 0 a 1), somada à probabilidade
 * de sequência a partir da última app. A sequência pesa menos quando a última abertura já vai longe.
 */
export function predictNext(o: {
  events: Pick<Ev, 'at' | 'target'>[]; aggs?: Agg[]; trans?: Trans; last?: string | null; lastAt?: number | null; now: number; n?: number; exclude?: string[];
}): Prediction[] {
  const freq = scoreFrequency(o.events, o.aggs ?? [], o.now);
  const max = Math.max(0, ...Object.values(freq));
  const seq = transitionProbs(o.trans ?? {}, o.last ?? null);
  const fresh = o.lastAt ? o.now - o.lastAt : Infinity;
  const seqW = fresh < 10 * 60000 ? 0.8 : fresh < 60 * 60000 ? 0.4 : 0.15;
  const ex = new Set(o.exclude ?? []);
  const ids = new Set([...Object.keys(freq), ...Object.keys(seq)]);
  const out: Prediction[] = [];
  for (const id of ids) {
    if (ex.has(id)) continue;
    const score = (max > 0 ? (freq[id] ?? 0) / max : 0) + seqW * (seq[id] ?? 0);
    if (score > 0.01) out.push({ id, score });
  }
  return out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)).slice(0, o.n ?? 4);
}

/** Chaves (em hash) dos prefixos de uma pesquisa: 1 a 4 letras e o termo inteiro até 16 letras. */
export function prefixKeys(query: string): string[] {
  const q = norm(query);
  if (!q) return [];
  const out = new Set<string>();
  for (let i = 1; i <= Math.min(4, q.length); i++) out.add(hashText(`p:${q.slice(0, i)}`));
  out.add(hashText(`q:${q.slice(0, 16)}`));
  return [...out];
}

/** Bónus de 0 a 1 para um resultado, conforme o que a pessoa escolheu antes com o mesmo começo de pesquisa. */
export function prefixBoost(map: PrefixMap, query: string, id: string): number {
  const keys = prefixKeys(query);
  if (!keys.length) return 0;
  let best = 0;
  keys.forEach((k, i) => {
    const row = map[k];
    if (!row || !row[id]) return;
    const total = Object.values(row).reduce((s, v) => s + v, 0);
    // Prefixos mais longos e o termo inteiro dizem mais do que a primeira letra.
    const spec = (i + 1) / keys.length;
    best = Math.max(best, (row[id] / total) * (0.5 + 0.5 * spec));
  });
  return Math.min(1, best);
}

const STOP = new Set(('a o os as um uma uns umas de do da dos das em no na nos nas por para com sem que se e ou mas nao sim me te lhe '
  + 'meu minha meus minhas teu tua seu sua eu tu ele ela nos vos eles elas isto isso aquilo este esta esse essa como quando onde qual quais '
  + 'pessoa muito mais menos ja ha foi ser estar tem ter vai vou sao esta estou pode podes').split(' '));

/** Palavras com significado (sem acentos, sem palavras vazias, a partir de 3 letras). */
export function keywords(text: string): string[] {
  return norm(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
}

/**
 * Factos mais úteis para uma pergunta: os que partilham palavras com ela primeiro, depois as preferências
 * gerais (nome, como responder), até n. Mantém o contexto do modelo curto.
 */
export function relevantFacts(facts: string[], question: string, n = 6): string[] {
  const q = new Set(keywords(question));
  const scored = facts.map((f, i) => {
    const k = keywords(f);
    const overlap = k.filter((w) => q.has(w) || [...q].some((x) => x.length >= 5 && w.startsWith(x.slice(0, 5)))).length;
    const general = /\b(nome|tratad|prefere|respostas|vive|trabalha)\b/i.test(norm(f)) ? 0.5 : 0;
    return { f, s: overlap * 2 + general + i * 0.001 };
  });
  return scored.sort((a, b) => b.s - a.s).slice(0, n).filter((x, i) => x.s > 0 || i < 2).map((x) => x.f);
}

/**
 * Tom das respostas a partir dos botões útil e não útil: se as respostas longas são marcadas como
 * não úteis, pede respostas curtas; se as curtas falham e as longas agradam, pede mais detalhe.
 */
export function styleHint(fb: Pick<Feedback, 'len' | 'value'>[]): string | null {
  if (fb.length < 4) return null;
  const long = fb.filter((f) => f.len > 280);
  const short = fb.filter((f) => f.len <= 280);
  const bad = (l: typeof fb) => (l.length ? l.filter((f) => f.value < 0).length / l.length : 0);
  if (long.length >= 2 && bad(long) >= 0.6 && bad(long) > bad(short) + 0.2) return 'Prefere respostas curtas';
  if (short.length >= 3 && long.length >= 2 && bad(short) >= 0.5 && bad(long) <= 0.25) return 'Prefere respostas mais completas';
  return null;
}

/** Peso de uma sugestão pelos botões útil e não útil (entre 0,2 e 2). */
export function feedbackWeight(fb: Pick<Feedback, 'key' | 'value'>[], key: string): number {
  const s = fb.filter((f) => f.key === key).reduce((t, f) => t + f.value, 0);
  return Math.max(0.2, Math.min(2, 1 + 0.25 * s));
}

/** Categoria de um pedido ao FDAIE, para contar sucessos e propor sugestões sem guardar a conversa. */
export function commandCategory(q: string): string {
  const t = norm(q);
  const rules: [RegExp, string][] = [
    [/\b(lembra-te|memoriza|esquece|o que sabes|chamo-me|o meu nome|trata-me|prefiro)\b/, 'memoria'],
    [/\brotina\b/, 'rotina'],
    [/\b(alarme|acorda|despertador|temporizador)\b/, 'alarme'],
    [/\b(volume|som|silencio|vibrar|equalizador)\b/, 'som'],
    [/\b(brilho|lanterna|wi-?fi|bluetooth|aviao|nao incomodar|ecra|captura)\b/, 'telefone'],
    [/\b(musica|radio|tocar|toca|podcast|seguinte|pausa)\b/, 'musica'],
    [/\b(tempo|chuva|chover|temperatura)\b/, 'tempo'],
    [/\b(agenda|evento|reuniao|calendario)\b/, 'agenda'],
    [/\b(tarefa|tarefas|lembra-me|lembrete)\b/, 'tarefas'],
    [/\b(abre|abrir|abra)\b/, 'abrir'],
    [/\b(tema|fundo|bloqueio|widget)\b/, 'aspecto'],
    [/\b(bom dia|boa noite|modo foco)\b/, 'rotina'],
  ];
  for (const [re, c] of rules) if (re.test(t)) return c;
  return 'conversa';
}

/** Se um pedido de acção correu bem, pela resposta do FDAIE. */
export function replyOk(reply: string | null | undefined): boolean {
  if (!reply) return false;
  return !/^(nao consegui|nao encontrei|nao conheco|para |o controlo do telefone so|sem ligacao)/.test(norm(reply));
}

/** Minuto do dia (0 a 1439). */
const minuteOf = (at: number) => { const d = new Date(at); return d.getHours() * 60 + d.getMinutes(); };
const dayKey = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

const CLASSES: { key: string; days: number[] }[] = [
  { key: 'uteis', days: [1, 2, 3, 4, 5] },
  { key: 'fds', days: [0, 6] },
  ...[0, 1, 2, 3, 4, 5, 6].map((d) => ({ key: `d${d}`, days: [d] })),
];

/** Quantos dias de uma classe cabem entre duas datas. */
function daysOfClassBetween(from: number, to: number, days: number[]): number {
  let n = 0;
  const start = new Date(from); start.setHours(12, 0, 0, 0);
  for (let t = start.getTime(); t <= to; t += DAY) if (days.includes(new Date(t).getDay())) n++;
  return n;
}

/**
 * Padrões repetidos nos últimos 28 dias: a mesma app (ou o mesmo comando) quase todos os dias de uma classe
 * (dias úteis, fins-de-semana ou um dia da semana) dentro de uma janela de 40 minutos.
 * Exige pelo menos 3 dias distintos e 60% dos dias possíveis.
 */
export function detectRoutines(events: Pick<Ev, 'at' | 'kind' | 'target' | 'detail' | 'ok'>[], now: number): Omit<Pattern, 'status' | 'at'>[] {
  const since = now - 28 * DAY;
  const groups = new Map<string, { kind: 'open' | 'command'; target: string; ats: number[] }>();
  for (const e of events) {
    if (e.at < since) continue;
    let target: string | null = null;
    let kind: 'open' | 'command';
    if (e.kind === 'open') { target = e.target; kind = 'open'; }
    else if (e.kind === 'command' && e.ok === 1 && e.detail && !['conversa', 'memoria', 'rotina'].includes(e.target)) { target = e.detail; kind = 'command'; }
    else continue;
    const k = `${kind}|${target}`;
    const g = groups.get(k) ?? { kind, target, ats: [] };
    g.ats.push(e.at);
    groups.set(k, g);
  }
  const out: Omit<Pattern, 'status' | 'at'>[] = [];
  for (const g of groups.values()) {
    const first = Math.min(...g.ats);
    const found: Omit<Pattern, 'status' | 'at'>[] = [];
    for (const c of CLASSES) {
      const pts = g.ats.filter((a) => c.days.includes(new Date(a).getDay())).map((a) => ({ m: minuteOf(a), day: dayKey(a) })).sort((a, b) => a.m - b.m);
      if (pts.length < 3) continue;
      // Janela de 40 minutos com mais dias distintos.
      let best: { days: Set<string>; ms: number[] } = { days: new Set(), ms: [] };
      for (let i = 0, j = 0; i < pts.length; i++) {
        while (pts[i].m - pts[j].m > 40) j++;
        const win = pts.slice(j, i + 1);
        const days = new Set(win.map((p) => p.day));
        if (days.size > best.days.size) best = { days, ms: win.map((p) => p.m) };
      }
      const possible = daysOfClassBetween(Math.max(first, since), now, c.days);
      if (best.days.size < 3 || possible < 3 || best.days.size / possible < 0.6) continue;
      const ms = best.ms.sort((a, b) => a - b);
      const median = ms[Math.floor(ms.length / 2)];
      // Arredonda a 5 minutos.
      const minute = Math.round(median / 5) * 5 % 1440;
      found.push({ id: `${g.kind}:${hashText(g.target)}:${c.key}:${Math.floor(minute / 30)}`, kind: g.kind, target: g.target, days: c.days, minute, n: best.days.size });
    }
    // Um padrão de classe larga (dias úteis, fins-de-semana) cobre os de dias soltos à mesma hora.
    for (const p of found) {
      const covered = found.some((q) => q !== p && q.days.length > p.days.length && p.days.every((d) => q.days.includes(d)) && Math.abs(q.minute - p.minute) <= 40);
      if (!covered) out.push(p);
    }
  }
  return out.sort((a, b) => b.n - a.n);
}

const WD_PLURAL = ['aos domingos', 'às segundas-feiras', 'às terças-feiras', 'às quartas-feiras', 'às quintas-feiras', 'às sextas-feiras', 'aos sábados'];
/** "nos dias úteis", "aos fins-de-semana", "aos domingos", "todos os dias". */
export function daysPhrase(days: number[]): string {
  const s = [...days].sort().join(',');
  if (s === '0,1,2,3,4,5,6') return 'todos os dias';
  if (s === '1,2,3,4,5') return 'nos dias úteis';
  if (s === '0,6') return 'aos fins-de-semana';
  if (days.length === 1) return WD_PLURAL[days[0]] ?? '';
  return days.map((d) => WD_PLURAL[d]).join(' e ');
}

/** "07:30" */
export function minuteText(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Preferências deduzidas do uso, marcadas como inferidas até a pessoa as confirmar.
 * names resolve o id de uma app ou módulo para o nome que se mostra.
 */
export function inferPreferences(o: { opens: Pick<Ev, 'at' | 'target'>[]; media: Pick<Ev, 'detail'>[]; feedback: Pick<Feedback, 'len' | 'value'>[]; now: number; names: (id: string) => string | null }): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  const recent = o.opens.filter((e) => e.at > o.now - 30 * DAY);
  const counts: Record<string, number> = {};
  for (const e of recent) counts[e.target] = (counts[e.target] ?? 0) + 1;
  const top = Object.entries(counts).filter(([, n]) => n >= 10).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => o.names(id)).filter((x): x is string => !!x);
  if (top.length) out.push({ id: 'pref:apps', text: `Usa muito ${top.length > 1 ? `${top.slice(0, -1).join(', ')} e ${top[top.length - 1]}` : top[0]}` });
  // Primeira abertura de cada dia útil: a hora a que costuma começar o dia.
  const firstByDay = new Map<string, number>();
  for (const e of recent) {
    const d = new Date(e.at);
    if (isWeekend(d.getDay()) || d.getHours() < 4) continue;
    const k = dayKey(e.at);
    const m = minuteOf(e.at);
    if (!firstByDay.has(k) || m < firstByDay.get(k)!) firstByDay.set(k, m);
  }
  if (firstByDay.size >= 5) {
    const ms = [...firstByDay.values()].sort((a, b) => a - b);
    const med = Math.round(ms[Math.floor(ms.length / 2)] / 15) * 15;
    out.push({ id: 'pref:inicio', text: `Começa o dia por volta das ${minuteText(med)} nos dias úteis` });
  }
  const artists: Record<string, number> = {};
  for (const m of o.media) if (m.detail) artists[m.detail] = (artists[m.detail] ?? 0) + 1;
  const art = Object.entries(artists).filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1])[0];
  if (art) out.push({ id: 'pref:musica', text: `Ouve muito ${art[0]}` });
  const style = styleHint(o.feedback);
  if (style) out.push({ id: 'pref:estilo', text: style });
  return out;
}

/** Contexto para as sugestões do FDAIE. */
export type SuggestCtx = {
  hour: number; charging: boolean; headphones: boolean | null; mediaActive: boolean;
  event: { title: string; location?: string; minutes: number } | null;
  feedback: Pick<Feedback, 'key' | 'value'>[];
  /** Quantas vezes cada categoria de comando foi usada a esta hora (aprendido). */
  habits: Record<string, number>;
};

/**
 * Sugestões do FDAIE conforme o momento: manhã (agenda e tempo), música com auscultadores ou leitor activo,
 * noite (boa noite, tema escuro), antes de um evento (mapa para o local). Pesadas pelo que a pessoa
 * costuma pedir a esta hora e pelos botões útil e não útil.
 */
export function contextSuggestions(c: SuggestCtx, n = 4): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (id: string, label: string, base: number, extra: Partial<Suggestion> = {}) => {
    const habit = Math.log1p(c.habits[id] ?? 0) * 0.4;
    out.push({ id, label, say: extra.map ? undefined : label, ...extra, weight: (base + habit) * feedbackWeight(c.feedback, `chip:${id}`) });
  };
  const h = c.hour;
  if (c.event && c.event.minutes >= 0 && c.event.minutes <= 120 && c.event.location) {
    add('mapa', `Mapa para ${c.event.location.slice(0, 40)}`, 3, { map: c.event.location });
  }
  if (h >= 5 && h < 11) {
    add('agenda', 'Agenda', 2.2, { say: 'agenda' });
    add('tempo', 'Tempo', 2, { say: 'tempo' });
    add('bomdia', 'Bom dia', 1.4, { say: 'bom dia' });
  }
  if (c.headphones || c.mediaActive) add('musica', c.mediaActive ? 'O que está a tocar' : 'Tocar música', c.headphones ? 2.6 : 1.6, { say: c.mediaActive ? 'o que está a tocar' : 'abrir música' });
  if (h >= 21 || h < 5) {
    add('boanoite', 'Boa noite', 2.4, { say: 'boa noite' });
    add('temaescuro', 'Tema escuro', 1.6, { say: 'tema Ponto Noite' });
    add('alarme', 'Alarme para amanhã', 1.3, { say: 'alarmes' });
  }
  if (h >= 11 && h < 21) {
    add('foco', 'Modo foco', 1.4, { say: 'modo foco' });
    add('tarefas', 'Tarefas', 1.3, { say: 'tarefas' });
    add('agenda', 'Agenda', 1.2, { say: 'agenda' });
  }
  if (c.charging) add('bateria', 'Bateria', 0.8, { say: 'bateria' });
  if (!c.mediaActive && !c.headphones) add('musica', 'Tocar música', 0.7, { say: 'abrir música' });
  const seen = new Set<string>();
  return out.sort((a, b) => b.weight - a.weight).filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true))).slice(0, n);
}

/** Resume eventos antigos em contagens por (tipo, alvo, dia, hora). */
export function compactRows(rows: Pick<Ev, 'at' | 'kind' | 'target'>[]): Agg[] {
  const m = new Map<string, Agg>();
  for (const r of rows) {
    const d = new Date(r.at);
    const k = `${r.kind}|${r.target}|${d.getDay()}|${d.getHours()}`;
    const a = m.get(k);
    if (a) { a.n++; a.last = Math.max(a.last, r.at); }
    else m.set(k, { kind: r.kind, target: r.target, wd: d.getDay(), hr: d.getHours(), n: 1, last: r.at });
  }
  return [...m.values()];
}

// ---- estado em memória

let paused: boolean | null = null;
let keepQueryText = false;
let loaded: Promise<void> | null = null;
const opens: Ev[] = [];
const commands: Ev[] = [];
const media: Ev[] = [];
let aggs: Agg[] = [];
let trans: Trans = {};
let prefix: PrefixMap = {};
let feedbackRows: Feedback[] = [];
let lastOpen: { id: string; at: number } | null = null;
let pendingQuery: { q: string; at: number; category: string } | null = null;
let lastMedia = '';
const listeners = new Set<() => void>();

type Op = [string, (string | number | null)[]];
let buffer: Op[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let appSub: NativeEventSubscription | null = null;

/** Avisa quem mostra previsões que os dados mudaram. */
export function onLearnChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
const emit = () => listeners.forEach((f) => { try { f(); } catch {} });

/** A aprendizagem está ligada? Partilha o interruptor de Definições, Privacidade. */
export async function isLearning(): Promise<boolean> {
  if (paused === null) paused = !(await load<boolean>('usage:enabled', true));
  return !paused;
}
/** Chamado por usage.setLearning: um só interruptor para tudo. */
export function setPausedFlag(p: boolean) { paused = p; if (p) { buffer = []; } }

export async function getKeepQueryText() { keepQueryText = await load<boolean>('learn:queryText', false); return keepQueryText; }
export async function setKeepQueryText(v: boolean) { keepQueryText = v; await save('learn:queryText', v); }

/** Carrega o que já foi aprendido (uma vez) e resume o que passou dos 90 dias. */
export function ensureLoaded(): Promise<void> {
  if (!loaded) loaded = (async () => {
    keepQueryText = await load<boolean>('learn:queryText', false);
    const since = Date.now() - RETENTION_DAYS * DAY;
    const rows = await safeAll<Ev>('select at, kind, target, detail, ok, ctx from learn_events where at >= ? and kind in (\'open\', \'command\', \'media\') order by at desc limit 20000', [since]);
    opens.length = 0; commands.length = 0; media.length = 0;
    for (const r of rows.reverse()) (r.kind === 'open' ? opens : r.kind === 'command' ? commands : media).push(r);
    aggs = await safeAll<Agg>('select kind, target, wd, hr, n, last from learn_agg where kind = \'open\'');
    trans = {};
    for (const t of await safeAll<{ prev: string; next: string; n: number }>('select prev, next, n from learn_trans')) (trans[t.prev] ??= {})[t.next] = t.n;
    prefix = {};
    for (const p of await safeAll<{ prefix: string; target: string; n: number }>('select prefix, target, n from learn_prefix')) (prefix[p.prefix] ??= {})[p.target] = p.n;
    feedbackRows = await safeAll<Feedback>('select at, key, len, value from learn_feedback order by at desc limit 500');
    const lo = opens[opens.length - 1];
    if (lo) lastOpen = { id: lo.target, at: lo.at };
    // Resumo diário, fora do arranque.
    setTimeout(() => { compactOld().catch(() => {}); }, 15000);
  })().catch(() => {});
  return loaded;
}

function ctxNow(): number {
  let c = 0;
  try { if (Ponto?.controlState().charging) c |= CTX_CHARGING; } catch {}
  try { if (Ponto?.media().playing) c |= CTX_MEDIA; } catch {}
  return c;
}

function schedule() {
  if (!appSub) {
    try {
      appSub = AppState.addEventListener('change', (s) => { if (s !== 'active') flush().catch(() => {}); });
    } catch {}
  }
  if (timer) return;
  timer = setTimeout(() => { timer = null; flush().catch(() => {}); }, FLUSH_MS);
}

/** Grava o lote pendente numa só transacção. */
export async function flush(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!buffer.length) return;
  const ops = buffer;
  buffer = [];
  try {
    const d = await db();
    await d.withTransactionAsync(async () => { for (const [sql, p] of ops) await d.runAsync(sql, p); });
  } catch {}
}

function push(sql: string, params: (string | number | null)[]) { buffer.push([sql, params]); schedule(); }

function insertEvent(e: Ev) {
  const d = new Date(e.at);
  push('insert into learn_events (at, kind, target, detail, ok, wd, hr, ctx) values (?, ?, ?, ?, ?, ?, ?, ?)', [e.at, e.kind, e.target, e.detail ?? null, e.ok ?? null, d.getDay(), d.getHours(), e.ctx]);
}

/** Lê a música a tocar (noutra app, com acesso às notificações) e regista-a quando muda. */
function sampleMedia(at: number) {
  try {
    const m = Ponto?.media();
    if (!m?.active || !m.playing || !m.title) return;
    const key = `${m.title}|${m.artist}`;
    if (key === lastMedia) return;
    lastMedia = key;
    logMedia(m.title, m.artist || null, at);
  } catch {}
}

async function ready(): Promise<boolean> {
  if (!(await isLearning())) return false;
  await ensureLoaded();
  return true;
}

/** Abertura de uma app ("app:pacote") ou de um módulo ("music"). */
export async function logOpen(id: string) {
  if (!id || !(await ready())) return;
  const at = Date.now();
  const e: Ev = { at, kind: 'open', target: id, ctx: ctxNow() };
  opens.push(e);
  insertEvent(e);
  if (lastOpen && lastOpen.id !== id && at - lastOpen.at < 15 * 60000) {
    (trans[lastOpen.id] ??= {})[id] = (trans[lastOpen.id][id] ?? 0) + 1;
    push('insert into learn_trans (prev, next, n, last) values (?, ?, 1, ?) on conflict(prev, next) do update set n = n + 1, last = excluded.last', [lastOpen.id, id, at]);
  }
  lastOpen = { id, at };
  // A seguir a uma pesquisa: aprende que este começo de pesquisa leva a esta app.
  if (pendingQuery && at - pendingQuery.at < 60000) {
    learnPrefix(pendingQuery.q, id, at);
    insertEvent({ at, kind: 'search', target: keepQueryText ? norm(pendingQuery.q).slice(0, 80) : hashText(norm(pendingQuery.q)), detail: `${pendingQuery.category}:${id.startsWith('app:') ? 'app' : 'modulo'}`, ctx: e.ctx });
    pendingQuery = null;
  }
  sampleMedia(at);
  emit();
}

function learnPrefix(q: string, id: string, at: number) {
  for (const k of prefixKeys(q)) {
    (prefix[k] ??= {})[id] = (prefix[k][id] ?? 0) + 1;
    push('insert into learn_prefix (prefix, target, n, last) values (?, ?, 1, ?) on conflict(prefix, target) do update set n = n + 1, last = excluded.last', [k, id, at]);
  }
}

/** Visita a um ecrã de um módulo. */
export async function logScreen(moduleId: string, screen: string) {
  if (!(await ready())) return;
  insertEvent({ at: Date.now(), kind: 'screen', target: `${moduleId}/${screen}`.slice(0, 80), ctx: ctxNow() });
}

/** Termo escrito numa pesquisa (gaveta ou global). Só fica gravado se for seguido de uma escolha, ou pela pesquisa global. */
export function noteQuery(q: string, category = 'gaveta') {
  const t = q.trim();
  if (t.length < 1) return;
  if (paused) return;
  pendingQuery = { q: t, at: Date.now(), category };
}

/** Pesquisa global feita: guarda o hash e a categoria (o texto só com autorização). */
export async function logSearch(q: string, category: string) {
  const t = norm(q);
  if (t.length < 2 || !(await ready())) return;
  noteQuery(q, category);
  insertEvent({ at: Date.now(), kind: 'search', target: keepQueryText ? t.slice(0, 80) : hashText(t), detail: category, ctx: ctxNow() });
}

/** Comando do FDAIE e se correu bem. Guarda a categoria e, para acções curtas, o comando (para propor rotinas). */
export async function logCommand(text: string, ok: boolean) {
  if (!(await ready())) return;
  const cat = commandCategory(text);
  const t = norm(text);
  const e: Ev = { at: Date.now(), kind: 'command', target: cat, detail: cat !== 'conversa' && cat !== 'memoria' && t.length <= 60 ? t : null, ok: ok ? 1 : 0, ctx: ctxNow() };
  commands.push(e);
  insertEvent(e);
  emit();
}

/** Faixa ouvida (no NOTHING ou noutra app). */
export async function logMedia(title: string, artist: string | null, at = Date.now()) {
  if (!title || !(await ready())) return;
  const e: Ev = { at, kind: 'media', target: title.slice(0, 120), detail: artist ? artist.slice(0, 80) : null, ctx: CTX_MEDIA };
  media.push(e);
  insertEvent(e);
}

/** Botões útil e não útil numa resposta do FDAIE. */
export async function logFeedback(key: string, len: number, value: 1 | -1) {
  const f: Feedback = { at: Date.now(), key: key.slice(0, 60), len, value };
  feedbackRows.unshift(f);
  push('insert into learn_feedback (at, key, len, value) values (?, ?, ?, ?)', [f.at, f.key, f.len, f.value]);
  emit();
}

// ---- leitura

/** Próximas apps e módulos para agora (ids: "app:pacote" ou id do módulo). */
export async function nextApps(n = 4, exclude: string[] = []): Promise<Prediction[]> {
  await ensureLoaded();
  if (paused) return [];
  return predictNext({ events: opens, aggs, trans, last: lastOpen?.id, lastAt: lastOpen?.at, now: Date.now(), n, exclude });
}

/** Bónus síncrono para ordenar resultados de pesquisa: escolhas anteriores com o mesmo começo e o hábito a esta hora. */
let ctxCache: { at: number; norm: Record<string, number> } = { at: 0, norm: {} };
export function searchBoost(query: string, id: string): number {
  if (paused || !id) return 0;
  const now = Date.now();
  if (now - ctxCache.at > 60000) {
    const f = scoreFrequency(opens, aggs, now);
    const max = Math.max(0, ...Object.values(f));
    const nrm: Record<string, number> = {};
    if (max > 0) for (const k of Object.keys(f)) nrm[k] = f[k] / max;
    ctxCache = { at: now, norm: nrm };
  }
  return prefixBoost(prefix, query, id) * 1.2 + (ctxCache.norm[id] ?? 0) * 0.3;
}

/** Categorias de comando usadas perto desta hora (para as sugestões). */
export function habitsNow(now = Date.now()): Record<string, number> {
  const hr = new Date(now).getHours();
  const out: Record<string, number> = {};
  const map: Record<string, string> = { agenda: 'agenda', tempo: 'tempo', musica: 'musica', rotina: 'bomdia', tarefas: 'tarefas', alarme: 'alarme' };
  for (const c of commands) {
    if (now - c.at > 30 * DAY || hourDistance(hr, new Date(c.at).getHours()) > 1) continue;
    const id = map[c.target];
    if (id) out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}

export function feedbackList(): Feedback[] { return feedbackRows; }

/** Peso de um botão de sugestão (útil e não útil). */
export function chipWeight(id: string) { return feedbackWeight(feedbackRows, `chip:${id}`); }

/** Tom das respostas aprendido com os botões útil e não útil. */
export function learnedStyle(): string | null { return styleHint(feedbackRows); }

// ---- padrões e preferências

export async function refreshPatterns(): Promise<Pattern[]> {
  await ensureLoaded();
  const found = detectRoutines([...opens, ...commands], Date.now());
  const stored = await safeAll<{ id: string; kind: string; target: string; days: string; minute: number; n: number; status: string; at: number }>('select * from learn_patterns');
  const byId = new Map(stored.map((s) => [s.id, s]));
  if (!paused) {
    for (const p of found) {
      if (byId.has(p.id)) await safeRun('update learn_patterns set n = ?, minute = ? where id = ?', [p.n, p.minute, p.id]);
      else await safeRun('insert into learn_patterns (id, kind, target, days, minute, n, status, at) values (?, ?, ?, ?, ?, ?, ?, ?)', [p.id, p.kind, p.target, p.days.join(','), p.minute, p.n, 'novo', Date.now()]);
    }
  }
  const rows = await safeAll<{ id: string; kind: string; target: string; days: string; minute: number; n: number; status: string; at: number }>('select * from learn_patterns order by n desc');
  return rows.map((r) => ({ id: r.id, kind: r.kind as Pattern['kind'], target: r.target, days: r.days.split(',').filter(Boolean).map(Number), minute: r.minute, n: r.n, status: r.status as Pattern['status'], at: r.at }));
}

export async function setPatternStatus(id: string, status: Pattern['status']) {
  await safeRun('update learn_patterns set status = ? where id = ?', [status, id]);
  emit();
}

export async function deletePattern(id: string) { await safeRun('delete from learn_patterns where id = ?', [id]); emit(); }

/** Preferências inferidas (actualizadas com o uso) e as que a pessoa confirmou ou editou. */
export async function learnedFacts(names: (id: string) => string | null): Promise<LearnedFact[]> {
  await ensureLoaded();
  const stored = await safeAll<LearnedFact>('select id, text, status, at from learn_facts');
  const byId = new Map(stored.map((s) => [s.id, s]));
  if (!paused) {
    for (const p of inferPreferences({ opens, media, feedback: feedbackRows, now: Date.now(), names })) {
      const s = byId.get(p.id);
      if (!s) await safeRun('insert into learn_facts (id, text, status, at) values (?, ?, ?, ?)', [p.id, p.text, 'inferido', Date.now()]);
      else if (s.status === 'inferido' && s.text !== p.text) await safeRun('update learn_facts set text = ?, at = ? where id = ?', [p.text, Date.now(), p.id]);
    }
  }
  return safeAll<LearnedFact>('select id, text, status, at from learn_facts where status != \'recusado\' order by at desc');
}

export async function confirmFact(id: string, text?: string) {
  await safeRun(text ? 'update learn_facts set status = \'confirmado\', text = ?, at = ? where id = ?' : 'update learn_facts set status = \'confirmado\', at = ? where id = ?', text ? [text.slice(0, 300), Date.now(), id] : [Date.now(), id]);
  emit();
}

/** Apagar uma preferência inferida: fica marcada como recusada para não voltar a ser deduzida. */
export async function rejectFact(id: string) { await safeRun('update learn_facts set status = \'recusado\' where id = ?', [id]); emit(); }

/** Preferências para o contexto do modelo: confirmadas primeiro, inferidas marcadas como tal. */
export async function factsForModel(): Promise<string[]> {
  const rows = await safeAll<LearnedFact>('select id, text, status, at from learn_facts where status != \'recusado\' order by status = \'confirmado\' desc, at desc limit 8');
  const out = rows.map((r) => (r.status === 'confirmado' ? r.text : `${r.text} (inferido)`));
  const st = learnedStyle();
  if (st && !rows.some((r) => r.id === 'pref:estilo')) out.push(`${st} (inferido)`);
  return out;
}

// ---- estatísticas, esquecer, exportar

export type LearnStats = {
  events: number; since: number | null; top: { id: string; n: number }[]; searches: number;
  commands: { total: number; ok: number }; artists: { name: string; n: number }[]; paused: boolean; keepQueryText: boolean;
};

export async function stats(): Promise<LearnStats> {
  await ensureLoaded();
  const [cnt] = await safeAll<{ n: number; since: number | null }>('select count(*) as n, min(at) as since from learn_events');
  const [srch] = await safeAll<{ n: number }>('select count(*) as n from learn_events where kind = \'search\'');
  const top = await safeAll<{ id: string; n: number }>('select target as id, count(*) as n from learn_events where kind = \'open\' and at >= ? group by target order by n desc limit 8', [Date.now() - 30 * DAY]);
  const [cmd] = await safeAll<{ total: number; ok: number }>('select count(*) as total, coalesce(sum(ok), 0) as ok from learn_events where kind = \'command\'');
  const artists = await safeAll<{ name: string; n: number }>('select detail as name, count(*) as n from learn_events where kind = \'media\' and detail is not null group by detail order by n desc limit 5');
  return {
    events: cnt?.n ?? 0, since: cnt?.since ?? null, top, searches: srch?.n ?? 0, commands: { total: cmd?.total ?? 0, ok: cmd?.ok ?? 0 }, artists,
    paused: !!paused, keepQueryText,
  };
}

/** Esquece tudo o que foi aprendido sobre uma app ou módulo. */
export async function forgetTarget(id: string) {
  await flush();
  for (const sql of [
    'delete from learn_events where target = ?', 'delete from learn_agg where target = ?', 'delete from learn_trans where prev = ? or next = ?',
    'delete from learn_prefix where target = ?', 'delete from learn_patterns where target = ?',
  ]) await safeRun(sql, sql.includes('prev') ? [id, id] : [id]);
  for (const list of [opens, commands, media]) for (let i = list.length - 1; i >= 0; i--) if (list[i].target === id) list.splice(i, 1);
  delete trans[id];
  for (const k of Object.keys(trans)) delete trans[k][id];
  for (const k of Object.keys(prefix)) delete prefix[k][id];
  aggs = aggs.filter((a) => a.target !== id);
  ctxCache.at = 0;
  emit();
}

/** Apaga o registo de utilização (eventos, resumos, sequências, pesquisas). keepFacts mantém preferências e rotinas. */
export async function clearLearning(keepFacts = false) {
  buffer = [];
  const tables = ['learn_events', 'learn_agg', 'learn_trans', 'learn_prefix', 'learn_feedback', ...(keepFacts ? [] : ['learn_facts', 'learn_patterns'])];
  for (const t of tables) await safeRun(`delete from ${t}`);
  opens.length = 0; commands.length = 0; media.length = 0;
  aggs = []; trans = {}; prefix = {}; feedbackRows = []; lastOpen = null; pendingQuery = null; ctxCache.at = 0;
  emit();
}

/** Tudo o que foi aprendido, em JSON legível, para a pessoa guardar. */
export async function exportJson(extra: Record<string, unknown> = {}): Promise<string> {
  await flush();
  const out = {
    exportado: new Date().toISOString(),
    nota: 'Dados aprendidos pelo NOTHING e pelo FDAIE neste telefone.',
    ...extra,
    preferencias: await safeAll('select id, text as texto, status as estado, at from learn_facts'),
    padroes: await safeAll('select id, kind as tipo, target as alvo, days as dias, minute as minuto, n, status as estado from learn_patterns'),
    eventos: await safeAll('select at, kind as tipo, target as alvo, detail as detalhe, ok, wd as dia, hr as hora, ctx as contexto from learn_events order by at desc limit 5000'),
    resumos: await safeAll('select kind as tipo, target as alvo, wd as dia, hr as hora, n, last as ultimo from learn_agg'),
    sequencias: await safeAll('select prev as anterior, next as seguinte, n from learn_trans'),
    avaliacoes: await safeAll('select at, key as chave, len as tamanho, value as valor from learn_feedback'),
  };
  return JSON.stringify(out, null, 2);
}

/** Uma vez por dia: eventos com mais de 90 dias passam a contagens por dia e hora e saem do registo. */
async function compactOld() {
  const today = new Date().toDateString();
  if ((await load<string>('learn:compacted', '')) === today) return;
  const cutoff = Date.now() - RETENTION_DAYS * DAY;
  const old = await safeAll<Ev>('select at, kind, target from learn_events where at < ? limit 50000', [cutoff]);
  if (old.length) {
    try {
      const d = await db();
      await d.withTransactionAsync(async () => {
        for (const a of compactRows(old.filter((r) => r.kind === 'open' || r.kind === 'media' || r.kind === 'command'))) {
          await d.runAsync('insert into learn_agg (kind, target, wd, hr, n, last) values (?, ?, ?, ?, ?, ?) on conflict(kind, target, wd, hr) do update set n = n + excluded.n, last = max(last, excluded.last)', [a.kind, a.target, a.wd, a.hr, a.n, a.last]);
        }
        await d.runAsync('delete from learn_events where at < ?', [cutoff]);
        await d.runAsync('delete from learn_feedback where at < ?', [cutoff]);
      });
      aggs = await safeAll<Agg>('select kind, target, wd, hr, n, last from learn_agg where kind = \'open\'');
    } catch {}
  }
  await save('learn:compacted', today);
}
