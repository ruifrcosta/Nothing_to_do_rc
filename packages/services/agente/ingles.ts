/*
 * English requests for the agent's fast path (no model): the core intents in British and American English, next to
 * the Portuguese catalogue in intencao.ts, which stays as it is. Same tools and arguments as the Portuguese
 * intents, so everything after the routing (confirmation, undo, replies) is shared.
 * Text arrives already folded (lower case, no accents) by normalizar(); englishText() takes off English courtesy.
 * Tested in __tests__/agente-ingles.test.ts.
 */

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, fifty: 50, sixty: 60, ninety: 90, a: 1, an: 1,
};

const PREFIXES = [
  /^(?:hey|hi|hello|ok|okay)\s*(?:fdaie|nothing)?\s*[,!:]?\s+/,
  /^(?:fdaie|nothing)\s*[,!:]?\s+/,
  /^(?:please)\s*,?\s+/,
  /^(?:can you|could you|would you|will you|i want you to|i'd like you to|i would like you to|i need you to)\s+(?:please\s+)?/,
];
const SUFFIXES = [/\s*,?\s*(?:please|thanks|thank you|cheers)\s*$/, /[\s.!?]+$/];

/** Folded text without English courtesy ("hey fdaie, could you set an alarm for 7, please" -> "set an alarm for 7"). */
export function englishText(f: string): string {
  let s = f.trim();
  for (let k = 0; k < 3; k++) {
    for (const r of PREFIXES) s = s.replace(r, '');
    for (const r of SUFFIXES) s = s.replace(r, '');
  }
  return s.trim();
}

const two = (n: number) => String(n).padStart(2, '0');

/**
 * Time of day as HH:MM: "7", "7:30", "7.30pm", "7 am", "19:15", "half past seven", "quarter to eight", "noon",
 * "midnight", "7 in the evening". Without am or pm, 1 to 6 stay in the morning (like the Portuguese parser).
 */
export function timeOf(text: string): string | null {
  const f = text.toLowerCase();
  if (/\b(?:noon|midday)\b/.test(f)) return '12:00';
  if (/\bmidnight\b/.test(f)) return '00:00';
  const word = '(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
  const rel = f.match(new RegExp(`\\b(half|quarter|\\d{1,2}|five|ten|twenty|twenty five)\\s+(?:minutes\\s+)?(past|to)\\s+${word}\\b(?:\\s*(am|pm|in the morning|in the afternoon|in the evening|at night|tonight))?`));
  if (rel) {
    let h = /\d/.test(rel[3]) ? Number(rel[3]) : WORDS[rel[3]];
    const m = rel[1] === 'half' ? 30 : rel[1] === 'quarter' ? 15 : /\d/.test(rel[1]) ? Number(rel[1]) : WORDS[rel[1]] ?? 0;
    if (isPm(rel[4]) && h < 12) h += 12;
    if (rel[2] === 'past') return h > 23 || m > 59 ? null : `${two(h)}:${two(m)}`;
    h = (h + 23) % 24;
    return `${two(h)}:${two(60 - m)}`;
  }
  const half = f.match(new RegExp(`\\bhalf\\s+${word}\\b`));
  if (half) { const h = /\d/.test(half[1]) ? Number(half[1]) : WORDS[half[1]]; return `${two(h)}:30`; }
  const m = f.match(new RegExp(`(?:\\bat|\\bfor|\\bby|^)\\s*${word}(?:\\s*[:.h]\\s*(\\d{2}))?\\s*(?:o'?clock)?\\s*(am|pm|a\\.m\\.|p\\.m\\.|in the morning|in the afternoon|in the evening|at night|tonight)?\\b`))
    ?? f.match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
  if (!m) return null;
  let h = /\d/.test(m[1]) ? Number(m[1]) : WORDS[m[1]];
  const min = m[2] ? Number(m[2]) : 0;
  const part = m[3];
  if (isPm(part) && h < 12) h += 12;
  if (/^a\.?m/.test(part ?? '') && h === 12) h = 0;
  if (!Number.isFinite(h) || h > 23 || min > 59) return null;
  return `${two(h)}:${two(min)}`;
}
const isPm = (p?: string) => !!p && /^(?:pm|p\.m\.|in the afternoon|in the evening|at night|tonight)$/.test(p);

/** Duration in seconds: "10 minutes", "an hour", "half an hour", "1 hour 30", "90 seconds", "an hour and a half". */
export function durationOf(text: string): number | null {
  const f = text.toLowerCase();
  if (/\bhalf an hour\b/.test(f)) return 1800;
  if (/\b(?:an|one) hour and a half\b/.test(f)) return 5400;
  const hm = f.match(/(\d{1,2})\s*h(?:ours?)?\s*(\d{1,2})\b(?!\s*(?:sec|s\b))/);
  if (hm) return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
  let total = 0, found = false;
  const re = /(\d+(?:\.\d+)?|an?|one|two|three|five|ten|fifteen|twenty|thirty|forty five|forty|ninety)\s*-?\s*(hours?|hrs?|h\b|minutes?|mins?|m\b|seconds?|secs?|s\b)(\s+and\s+a\s+half)?/g;
  for (let m = re.exec(f); m; m = re.exec(f)) {
    const n = /\d/.test(m[1]) ? Number(m[1]) : WORDS[m[1]] ?? 0;
    const u = m[2][0];
    const mult = u === 'h' ? 3600 : u === 's' ? 1 : 60;
    total += n * mult + (m[3] ? mult / 2 : 0);
    found = true;
  }
  return found && total > 0 ? Math.round(total) : null;
}

/** Text of a duration for the tools that take text ("10 minutos"), in the form their Portuguese parser reads. */
export function durationText(seconds: number): string {
  if (seconds < 60) return `${seconds} segundos`;
  if (seconds % 3600 === 0) return `${seconds / 3600} ${seconds === 3600 ? 'hora' : 'horas'}`;
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}h${two(Math.round((seconds % 3600) / 60))}`;
  return `${Math.round(seconds / 60)} minutos`;
}

const clean = (s: string) => String(s ?? '').trim().replace(/^(?:the|a|an|to|about|for|of)\s+/i, '').replace(/[\s.!?]+$/, '').trim();
const DAYS = (f: string) => (/\bweekdays\b|\bevery weekday\b/.test(f) ? 'dias úteis' : /\bevery ?day\b|\bdaily\b/.test(f) ? 'todos os dias' : /\bweekends?\b/.test(f) ? 'fim de semana' : undefined);

type Read = (f: string) => Record<string, unknown> | null;
export type EnglishIntent = { tool: string | string[]; read: Read; confidence?: number };
const on = (r: RegExp, make: (m: RegExpMatchArray, f: string) => Record<string, unknown> | null = () => ({})): Read => (f) => {
  const m = f.match(r);
  return m ? make(m, f) : null;
};

/** The core intents in English. As in Portuguese, the first registered tool of a list wins. */
export const INTENTS_EN: EnglishIntent[] = [
  // Clock
  { tool: ['relogio.alarme.listar', 'telefone.show_alarms'], read: on(/^(?:show|list|what are|which are|see)\b.*\balarms\b|^(?:my )?alarms$/) },
  { tool: 'relogio.proximo.ver', read: on(/\b(?:when does my alarm go off|next alarm|when is my alarm)\b/) },
  { tool: 'relogio.alarme.remover', read: on(/^(?:delete|remove|cancel)\s+(?:the |my )?alarm\b(.*)$/, (m) => { const h = timeOf(m[1]); return h ? { hora: h } : { nome: clean(m[1]) || undefined }; }) },
  {
    tool: ['relogio.alarme.criar', 'telefone.set_alarm'],
    read: (f) => {
      if (/\b(?:delete|remove|cancel|turn off|show|list|which|what are)\b/.test(f)) return null;
      if (!/\balarm\b|^(?:wake me(?: up)?)\b/.test(f)) return null;
      const h = timeOf(f.replace(/^.*?\b(?:alarm|wake me up|wake me)\b/, ''));
      const name = f.match(/\b(?:called|named|labelled|labeled)\s+([a-z ]{2,30})$/);
      const value = h ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) : undefined;
      return { hora: h ?? undefined, value, dias: DAYS(f), nome: name ? name[1].trim() : undefined };
    },
  },
  { tool: 'relogio.temporizador.cancelar', read: on(/^(?:cancel|stop)\s+(?:the )?(?:timer|countdown|stopwatch)$/) },
  { tool: 'relogio.temporizador.ver', read: on(/\bhow (?:much time|long) is left\b.*\btimer\b|^timer\?*$/) },
  {
    tool: ['relogio.temporizador.iniciar', 'telefone.set_timer'],
    read: (f) => {
      if (!/\b(?:timer|countdown)\b|^(?:count down|remind me in)\s+/.test(f)) return null;
      const s = durationOf(f);
      const name = f.match(/\bfor (?:the )?([a-z ]{2,30})$/);
      return { duracao: s ? durationText(s) : undefined, value: s ?? undefined, nome: name && !/\d/.test(name[1]) && !/\b(?:minutes?|hours?|seconds?)\b/.test(name[1]) ? name[1].trim() : undefined };
    },
  },
  // News and messages
  { tool: 'noticias.ia.listar', read: on(/\bnews\b.*\b(?:ai|artificial intelligence)\b|\bai news\b/) },
  { tool: 'noticias.noticia.procurar', read: on(/^(?:search|find|look for)\s+(?:the )?news\s+(?:about|on)\s+(.+)$|^news\s+(?:about|on)\s+(.+)$/, (m) => ({ pesquisa: clean(m[1] ?? m[2]) })) },
  { tool: 'noticias.principais.listar', read: on(/\b(?:news|headlines|latest news)\b|\bwhat'?s new\b/) },
  { tool: 'conversas.conversa.listar', read: on(/^(?:do i have|any)\s+(?:new\s+)?(?:messages|chats)\b|\b(?:unread|new) messages\b/) },
  {
    tool: 'conversas.mensagem.enviar',
    read: (f) => {
      const m = f.match(/^(?:send|text|message|write|tell)\s+(?:a message\s+|a text\s+)?(?:to\s+)?([a-z][a-z'-]*(?: [a-z][a-z'-]*)?)\s*(?:,|:|\s+(?:saying|that)\s+)\s*(.{1,500})$/)
        ?? f.match(/^(?:send|write)\s+(?:a\s+)?(?:message|text)\s+to\s+([a-z][a-z'-]*(?: [a-z][a-z'-]*)?)()$/);
      if (!m) return null;
      return { conversa: m[1].replace(/^(?:to)\s+/, ''), texto: clean(m[2]) || undefined };
    },
  },
  { tool: 'correio.entrada.resumir', read: on(/^(?:do i have|any)\s+(?:new\s+)?(?:emails?|mail)\b|\bsummar(?:ise|ize) (?:my )?(?:inbox|email|mail)\b/) },
  // Calendar, tasks, notes
  {
    tool: 'agenda.lembrete.criar',
    read: (f) => {
      if (/\b(?:in \d+ ?(?:min|minutes?|hours?|h)\b)/.test(f)) return null;
      const m = f.match(/^(?:remind me|set a reminder|create a reminder|add a reminder|reminder)\s+(?:to |about |that |for )?(.{2,200})$/);
      if (!m) return null;
      const t = m[1];
      const hora = timeOf(t);
      const data = /\btomorrow\b/.test(t) ? 'amanhã' : /\btoday\b/.test(t) ? 'hoje' : undefined;
      const titulo = clean(t.replace(/\s*\b(?:at|by|for)\s+(?:\d{1,2}(?:\s*[:.]\s*\d{2})?|noon|midnight|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*(?:am|pm|o'?clock))?\b/g, ' ')
        .replace(/\s*\b(?:today|tomorrow|tonight|this (?:morning|afternoon|evening))\b/g, ' ').replace(/\s+/g, ' '));
      if (!titulo) return null;
      return { titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), hora: hora ?? undefined, data };
    },
  },
  { tool: ['agenda.eventos.listar', 'fdaie.agenda'], read: on(/\b(?:calendar|agenda|events?|meetings?|appointments?)\b|^what(?: do i have| have i got|'?s on)\b.*\b(?:today|tomorrow|this week)\b/) },
  { tool: 'tarefas.tarefa.listar', read: on(/\bmy (?:tasks|to-?dos?)\??$|^(?:my )?tasks$|\b(?:what|which) tasks\b|\bwhat do i have to do\b|^(?:show|list|read)\s+(?:my )?(?:tasks|to-?dos?)\b|\bto-?do list\b/) },
  { tool: 'tarefas.tarefa.concluir', read: on(/^(?:mark|tick off|complete|finish)\s+(?:the task\s+)?(.{2,120}?)(?:\s+as done)?$/, (m) => ({ titulo: clean(m[1]) })) },
  { tool: 'tarefas.tarefa.criar', read: on(/^(?:add (?:a )?task|new task|create (?:a )?task|add to my (?:tasks|to-?do list)|i need to|i have to)\s*:?\s+(.{2,200})$/, (m) => ({ titulo: clean(m[1]) })) },
  { tool: 'notas.nota.criar', read: on(/^(?:note|take a note|make a note|new note|write down|jot down)\s*(?:that|:)?\s*:?\s+(.{2,2000})$/, (m) => { const t = clean(m[1]); return { titulo: t.slice(0, 40), texto: t }; }) },
  { tool: 'notas.nota.procurar', read: on(/^(?:search|find)\s+(?:my |the )?notes?\s+(?:about |for |on )?(.+)$/, (m) => ({ pesquisa: clean(m[1]) })) },
  // Health and workout
  {
    tool: 'saude.agua.adicionar',
    read: (f) => {
      if (!/^(?:i drank|i had|log|add)\b.*\b(?:water|glass(?:es)?|bottle|ml|litres?|liters?)\b/.test(f)) return null;
      const n = Number((f.match(/(\d+(?:\.\d+)?)/) ?? [])[1] ?? NaN);
      const k = Number.isFinite(n) ? n : /\b(?:a|one)\b/.test(f) ? 1 : NaN;
      let ml = 250;
      if (/\b(?:litres?|liters?)\b/.test(f)) ml = Math.round((Number.isFinite(k) ? k : 1) * 1000);
      else if (/\bml\b/.test(f) && Number.isFinite(n)) ml = n;
      else if (/\bbottle\b/.test(f)) ml = 500 * (Number.isFinite(k) ? k : 1);
      else if (/\bglass(?:es)?\b/.test(f) && Number.isFinite(k)) ml = 250 * k;
      return { ml: Math.min(3000, Math.max(1, Math.round(ml))) };
    },
  },
  { tool: 'saude.agua.ver', read: on(/^how much water\b/) },
  { tool: 'saude.jejum.comecar', read: on(/^(?:start|begin)\s+(?:my |the |a )?fast(?:ing)?\b/) },
  { tool: 'saude.jejum.terminar', read: on(/^(?:end|stop|finish|break)\s+(?:my |the )?fast(?:ing)?\b/) },
  { tool: 'saude.jejum.ver', read: on(/^how(?:'s| is) my fast(?:ing)? going\??$|\bhow long have i been fasting\b/) },
  { tool: 'saude.hoje.resumir', read: on(/^(?:how is my health|health summary|today'?s health|how am i doing today)$/) },
  { tool: 'treino.sessao.comecar', read: on(/^(?:start|begin)\s+(?:my |the |a )?workout\b|^let'?s (?:train|work out)$/) },
  { tool: ['treino.hoje.ver', 'saude.treino.ver'], read: on(/^(?:what(?:'s| is)? (?:my )?workout today|today'?s workout)$/) },
  // Wallet
  {
    tool: 'carteira.despesa.registar',
    read: on(/^(?:i spent|i paid|log (?:an )?expense(?: of)?|add (?:an )?expense(?: of)?|expense(?: of)?)\s+(\d[\d,.]*)\s*(?:kz|kwanzas?|aoa|euros?|eur|dollars?|usd)?\s*(?:on|for|at)?\s*(.*)$/, (m) => {
      const valor = Number(m[1].replace(/,/g, ''));
      return valor ? { valor, nota: clean(m[2]) || undefined } : null;
    }),
  },
  { tool: 'carteira.despesas.resumir', read: on(/^how much (?:have i|did i) spen[dt]\b|\bspending summary\b/) },
  { tool: 'carteira.saldo.ver', read: on(/\bbalance\b|^how much money do i have\b/) },
  // Maps
  { tool: 'mapas.rota.calcular', read: on(/^(?:how do i get to|directions to|take me to|navigate to|route to|how far is|how long to)\s+(?:the )?(.{2,80})$/, (m) => ({ destino: clean(m[1]) })) },
  { tool: 'mapas.local.procurar', read: on(/^(?:where is|where'?s|find on the map|show on the map)\s+(?:the |a |an )?(.{2,80})$|^(.{3,40}?)\s+(?:near me|nearby|around here)$/, (m) => ({ pesquisa: clean(m[1] ?? m[2]) })) },
  // Music and radio
  { tool: 'musica.faixa.tocar', read: on(/^(?:play|put on|i want to listen to)\s+(?:some )?(?:songs?|music|tracks?)\s+(?:by|from|called)\s+(.{2,80})$/, (m) => ({ pesquisa: clean(m[1]) })) },
  { tool: 'radio.estacao.tocar', read: on(/^(?:play|put on)\s+(?:the )?radio\s*(.{0,60})$/, (m) => ({ pesquisa: clean(m[1]) || 'Rádio Nacional de Angola' })) },
  { tool: 'radio.estacao.tocar', read: on(/^(?:play|put on)\s+(?:some )?(?:music|something)$/, () => ({ pesquisa: 'Rádio Nacional de Angola' })) },
  { tool: 'musica.leitor.ver', read: on(/^(?:what(?:'s| is) playing|what song is this|what am i listening to)$/) },
  // Knowledge and motivation
  { tool: 'estudo.artigo.procurar', read: on(/^(?:search|find|look for)\s+(?:scientific\s+)?(?:papers?|articles?|studies|research)\s+(?:about|on)\s+(.{2,80})$/, (m) => ({ pesquisa: clean(m[1]) })) },
  { tool: 'estudo.termo.explicar', confidence: 0.8, read: (f) => (/\b(?:this|that|screen)\b|^what (?:do|have|is happening|is on)\b/.test(f) ? null : on(/^(?:what is|what are|what does|define|explain|meaning of|who is|who was)\s+(?:a |an |the )?(.{2,80}?)(?:\s+mean)?\??$/, (m) => ({ termo: clean(m[1]) }))(f)) },
  { tool: 'motivacao.frase.ver', read: on(/^(?:quote of the day|motivate me|inspire me)$/) },
  { tool: 'pdf.documento.listar', read: on(/^(?:my )?pdfs?$|^(?:which|what) pdfs?\b/) },
];

/** English readings of the phone actions (telefone.*), next to MATCHERS in apiTools.ts. */
export const MATCHERS_EN: Record<string, (f: string) => Record<string, unknown> | null> = {
  volume: (f) => {
    const m = f.match(/^(?:set (?:the )?volume(?: to)?|volume(?: to)?|turn (?:the )?volume (?:up |down )?to|change (?:the )?volume to)\s+(\d{1,3}|max(?:imum)?|min(?:imum)?|half)\s*%?$/);
    if (!m) return null;
    const v = /^max/.test(m[1]) ? 100 : /^min/.test(m[1]) ? 0 : m[1] === 'half' ? 50 : Number(m[1]);
    return v > 100 ? null : { value: v };
  },
  brightness: (f) => {
    const m = f.match(/^(?:set (?:the )?brightness(?: to)?|brightness(?: to)?|turn (?:the )?brightness (?:up |down )?to|change (?:the )?brightness to)\s+(\d{1,3}|max(?:imum)?|min(?:imum)?|half)\s*%?$/);
    if (!m) return null;
    const v = /^max/.test(m[1]) ? 100 : /^min/.test(m[1]) ? 0 : m[1] === 'half' ? 50 : Number(m[1]);
    return v > 100 ? null : { value: v };
  },
  torch: (f) => {
    const m = f.match(/^(?:turn|switch)\s+(on|off)\s+(?:the )?(?:torch|flashlight)$|^(?:turn|switch)\s+(?:the )?(?:torch|flashlight)\s+(on|off)$|^(torch|flashlight)\s+(on|off)$/);
    if (!m) return null;
    return { on: (m[1] ?? m[2] ?? m[4]) === 'on' };
  },
  dnd: (f) => {
    const m = f.match(/^(?:turn|switch)\s+(on|off)\s+do not disturb$|^(?:turn|switch)\s+do not disturb\s+(on|off)$/);
    return m ? { on: (m[1] ?? m[2]) === 'on' } : null;
  },
  battery: (f) => (/^(?:battery|how much battery (?:do i have|is left)|battery level|what(?:'s| is) my battery(?: level)?|check (?:the )?battery)$/.test(f) ? {} : null),
  set_alarm: (f) => {
    if (!/^(?:set (?:an |the )?alarm|alarm|wake me(?: up)?)\b/.test(f)) return null;
    const h = timeOf(f.replace(/^.*?\b(?:alarm|wake me up|wake me)\b/, ''));
    return h ? { value: Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) } : null;
  },
  set_timer: (f) => {
    if (!/^(?:set (?:a |the )?timer|timer|start (?:a )?timer)\b/.test(f)) return null;
    const s = durationOf(f);
    return s ? { value: s } : null;
  },
  show_alarms: (f) => (/^(?:show|see|open) (?:my |the )?alarms$/.test(f) ? {} : null),
  call: (f) => { const m = f.match(/^(?:call|ring|phone|dial)\s+([+\d][\d\s]{5,})$/); return m ? { query: m[1].replace(/\s+/g, '') } : null; },
  add_task: (f) => {
    const m = f.match(/^(?:add (?:a )?task|new task|create (?:a )?task|add to my (?:tasks|to-?do list))[:\s]+(.{2,200})$/);
    return m ? { query: m[1] } : null;
  },
};

/** Replies that say something failed, in English (apiTools.okText checks the Portuguese ones). */
export const ENGLISH_FAILURE = /^(?:i couldn'?t|i could not|i didn'?t find|i did not find|i don'?t know|i didn'?t catch|i didn'?t understand|i didn'?t tap|to [a-z ]{2,40}, (?:allow|first)|phone control only|(?:the )?[a-z ]{2,30} only (?:works|changes|open|run)|this version|this phone (?:has no|doesn'?t)|the calendar didn'?t|android (?:didn'?t|doesn'?t)|a task is already running)/;
