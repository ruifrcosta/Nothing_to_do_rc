// Conversas: conteúdo das mensagens e linha do tempo (lógica pura, testável).
//
// Tudo o que vai além do texto (anexos, autocolantes, reacções, edições, apagar, fixar, sondagens, widgets
// partilhados) viaja DENTRO da mensagem cifrada, no campo "x" do conteúdo interno (crypto.ts). Para o
// servidor, uma reacção ou um voto são só mais uma mensagem cifrada: não sabe que tipo de acção é.
// O campo "t" leva sempre um texto simples para versões antigas da app.
//
// A linha do tempo junta as mensagens de controlo às mensagens a que se referem (alvo = identificador
// interno aleatório da mensagem original, que o servidor não vê) e aplica as regras:
// * editar: só quem enviou, até EDIT_WINDOW_MS depois do envio, no máximo MAX_EDITS vezes, com histórico;
// * apagar para todos: só quem enviou, até DELETE_WINDOW_MS;
// * reacções: qualquer emoji, uma por pessoa e por mensagem (a última conta; vazio tira);
// * fixar: qualquer pessoa da conversa, até MAX_PINS fixadas;
// * sondagens: um voto por pessoa (o último conta), escolha única ou múltipla.

export const EDIT_WINDOW_MS = 15 * 60_000;
export const MAX_EDITS = 5;
export const DELETE_WINDOW_MS = 48 * 3600_000;
export const MAX_PINS = 3;
export const FORWARD_LIMIT_CHATS = 5;
export const FORWARDED_MANY = 5;
export const POLL_MAX_OPTIONS = 12;

export type AttachmentKind = 'foto' | 'video' | 'voz' | 'ficheiro';
export type Attachment = {
  tipo: AttachmentKind;
  /** Chave do objecto cifrado no armazenamento. */
  id: string;
  /** Chave aleatória do anexo (Base64, 32 bytes). */
  k: string;
  tam: number;
  mime: string;
  nome?: string;
  w?: number; h?: number;
  /** Duração em segundos (vídeo e voz). */
  dur?: number;
  /** Miniatura pequena já cifrada junto com a mensagem (JPEG em Base64). */
  mini?: string;
  /** Forma de onda da nota de voz (0 a 15 por barra). */
  onda?: number[];
};
export type Quote = { alvo: string; de: string; resumo: string };
export type Effect = 'pontos' | 'eco' | 'brilho';
export const EFFECTS: { id: Effect; nome: string }[] = [
  { id: 'pontos', nome: 'Pontos' },
  { id: 'eco', nome: 'Eco' },
  { id: 'brilho', nome: 'Brilho' },
];
export type StickerRef = { pack: string; i: number; /** Autocolante inteiro, para quem não tem o pacote. */ dados: string };

export type Content =
  | { k: 'texto'; t: string; q?: Quote; m?: string[]; fx?: Effect; fw?: number }
  | { k: 'anexo'; a: Attachment; t?: string; q?: Quote; vo?: boolean; fw?: number }
  | { k: 'autocolante'; s: StickerRef; q?: Quote }
  | { k: 'reacao'; alvo: string; e: string }
  | { k: 'edicao'; alvo: string; t: string }
  | { k: 'apagar'; alvo: string }
  | { k: 'fixar'; alvo: string; on: boolean }
  | { k: 'sondagem'; pergunta: string; opcoes: string[]; multipla: boolean }
  | { k: 'voto'; alvo: string; o: number[] }
  | { k: 'visto'; alvo: string }
  | { k: 'widget'; w: unknown }
  | { k: 'pacote'; nome: string; id: string; dados: string }
  | { k: 'estado'; estado: string; t: string };

const CONTROL = new Set(['reacao', 'edicao', 'apagar', 'fixar', 'voto', 'visto', 'widget']);
export const isControl = (c: Content) => CONTROL.has(c.k);

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

function quote(v: any): Quote | undefined | null {
  if (v === undefined) return undefined;
  return v && id(v.alvo) && str(v.de, 64) && str(v.resumo, 200) ? { alvo: v.alvo, de: v.de, resumo: v.resumo } : null;
}

function attachment(v: any): Attachment | null {
  if (!v || !['foto', 'video', 'voz', 'ficheiro'].includes(v.tipo)) return null;
  if (!str(v.id, 200) || !v.id || !str(v.k, 64) || !Number.isFinite(v.tam) || v.tam < 0 || !str(v.mime, 100)) return null;
  const a: Attachment = { tipo: v.tipo, id: v.id, k: v.k, tam: v.tam, mime: v.mime };
  if (str(v.nome, 200)) a.nome = v.nome;
  for (const n of ['w', 'h', 'dur'] as const) if (Number.isFinite(v[n]) && v[n] >= 0) a[n] = v[n];
  if (str(v.mini, 12000)) a.mini = v.mini;
  if (Array.isArray(v.onda) && v.onda.length <= 128 && v.onda.every((x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 15)) a.onda = v.onda;
  return a;
}

/** Valida o conteúdo que veio dentro de uma mensagem. Null se não for reconhecido. */
export function parseContent(v: unknown): Content | null {
  const o = v as any;
  if (!o || typeof o !== 'object' || typeof o.k !== 'string') return null;
  const q = quote(o.q);
  if (q === null) return null;
  switch (o.k) {
    case 'texto': {
      if (!str(o.t, 4000)) return null;
      const c: Content = { k: 'texto', t: o.t };
      if (q) c.q = q;
      if (Array.isArray(o.m) && o.m.length <= 64 && o.m.every(id)) c.m = o.m;
      if (EFFECTS.some((e) => e.id === o.fx)) c.fx = o.fx;
      if (Number.isInteger(o.fw) && o.fw > 0) c.fw = Math.min(o.fw, 999);
      return c;
    }
    case 'anexo': {
      const a = attachment(o.a);
      if (!a || (o.t !== undefined && !str(o.t, 4000))) return null;
      const c: Content = { k: 'anexo', a };
      if (o.t) c.t = o.t;
      if (q) c.q = q;
      if (o.vo === true && (a.tipo === 'foto' || a.tipo === 'video' || a.tipo === 'voz')) c.vo = true;
      if (Number.isInteger(o.fw) && o.fw > 0) c.fw = Math.min(o.fw, 999);
      return c;
    }
    case 'autocolante':
      if (!o.s || !str(o.s.pack, 64) || !Number.isInteger(o.s.i) || !str(o.s.dados, 20000)) return null;
      return { k: 'autocolante', s: { pack: o.s.pack, i: o.s.i, dados: o.s.dados }, ...(q ? { q } : {}) };
    case 'reacao': return id(o.alvo) && str(o.e, 32) ? { k: 'reacao', alvo: o.alvo, e: o.e } : null;
    case 'edicao': return id(o.alvo) && str(o.t, 4000) && o.t.trim() ? { k: 'edicao', alvo: o.alvo, t: o.t } : null;
    case 'apagar': return id(o.alvo) ? { k: 'apagar', alvo: o.alvo } : null;
    case 'fixar': return id(o.alvo) && typeof o.on === 'boolean' ? { k: 'fixar', alvo: o.alvo, on: o.on } : null;
    case 'sondagem':
      if (!str(o.pergunta, 300) || !o.pergunta.trim() || !Array.isArray(o.opcoes) || o.opcoes.length < 2 || o.opcoes.length > POLL_MAX_OPTIONS) return null;
      if (!o.opcoes.every((x: unknown) => str(x, 100) && (x as string).trim())) return null;
      return { k: 'sondagem', pergunta: o.pergunta, opcoes: o.opcoes, multipla: o.multipla === true };
    case 'voto':
      return id(o.alvo) && Array.isArray(o.o) && o.o.length <= POLL_MAX_OPTIONS && o.o.every((x: unknown) => Number.isInteger(x) && (x as number) >= 0) ? { k: 'voto', alvo: o.alvo, o: [...new Set(o.o as number[])] } : null;
    case 'visto': return id(o.alvo) ? { k: 'visto', alvo: o.alvo } : null;
    case 'widget': return o.w && typeof o.w === 'object' ? { k: 'widget', w: o.w } : null;
    case 'pacote': return str(o.nome, 60) && id(o.id) && str(o.dados, 60000) ? { k: 'pacote', nome: o.nome, id: o.id, dados: o.dados } : null;
    case 'estado': return id(o.estado) && str(o.t, 4000) ? { k: 'estado', estado: o.estado, t: o.t } : null;
    default: return null;
  }
}

const KIND_TEXT: Record<AttachmentKind, string> = { foto: 'Fotografia', video: 'Vídeo', voz: 'Nota de voz', ficheiro: 'Ficheiro' };

/** Texto simples para versões antigas, notificações locais, pesquisa e citações. */
export function fallbackText(c: Content): string {
  switch (c.k) {
    case 'texto': return c.t;
    case 'anexo': return c.vo ? `${KIND_TEXT[c.a.tipo]} para ver uma vez` : c.t ? `${KIND_TEXT[c.a.tipo]}: ${c.t}` : c.a.tipo === 'ficheiro' && c.a.nome ? `Ficheiro: ${c.a.nome}` : KIND_TEXT[c.a.tipo];
    case 'autocolante': return 'Autocolante';
    case 'reacao': return c.e ? `Reagiu com ${c.e}` : 'Tirou a reacção';
    case 'edicao': return `Editou uma mensagem: ${c.t}`;
    case 'apagar': return 'Apagou uma mensagem';
    case 'fixar': return c.on ? 'Fixou uma mensagem' : 'Desafixou uma mensagem';
    case 'sondagem': return `Sondagem: ${c.pergunta}`;
    case 'voto': return 'Votou numa sondagem';
    case 'visto': return 'Abriu uma mensagem para ver uma vez';
    case 'widget': return 'Actualizou um widget partilhado';
    case 'pacote': return `Pacote de autocolantes: ${c.nome}`;
    case 'estado': return `Resposta a um estado: ${c.t}`;
  }
}

/** Resumo curto para citações (máx. 120 caracteres, numa linha). */
export const summary = (c: Content) => fallbackText(c).replace(/\s+/g, ' ').trim().slice(0, 120);

// ---------------------------------------------------------------------------
// Linha do tempo
// ---------------------------------------------------------------------------

/** Uma mensagem já decifrada (de qualquer formato). */
export type Entry = {
  /** Identificador no servidor (ou local- para as que ainda não foram enviadas). */
  id: string;
  /** Identificador interno aleatório (dentro da cifra). */
  inner: string;
  from: string;
  /** Hora de envio dita pelo remetente (dentro da cifra) em ms. */
  at: number;
  c: Content;
};

export type PollView = { pergunta: string; opcoes: string[]; multipla: boolean; votos: Record<string, number[]>; contagem: number[]; total: number };

export type Item = {
  id: string; inner: string; from: string; at: number;
  c: Content;
  /** Texto actual (depois das edições). */
  texto?: string;
  edicoes: { t: string; at: number }[];
  apagada: boolean;
  /** Emoji -> pessoas. */
  reacoes: Record<string, string[]>;
  fixada: boolean;
  sondagem?: PollView;
  /** Mensagem para ver uma vez já aberta (por mim ou, para quem enviou, por alguém). */
  vista: string[];
};

export type Timeline = { items: Item[]; pinned: Item[]; widgets: { from: string; at: number; w: unknown }[] };

export function buildTimeline(entries: Entry[]): Timeline {
  const sorted = [...entries].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const items: Item[] = [];
  const byInner = new Map<string, Item>();
  const pinOrder: string[] = [];
  const widgets: Timeline['widgets'] = [];
  const reactionOf = new Map<string, Map<string, string>>(); // alvo -> pessoa -> emoji
  for (const e of sorted) {
    if (byInner.has(e.inner)) continue; // repetição
    if (!isControl(e.c)) {
      const it: Item = { id: e.id, inner: e.inner, from: e.from, at: e.at, c: e.c, edicoes: [], apagada: false, reacoes: {}, fixada: false, vista: [] };
      if (e.c.k === 'texto') it.texto = e.c.t;
      if (e.c.k === 'anexo') it.texto = e.c.t;
      if (e.c.k === 'sondagem') it.sondagem = { pergunta: e.c.pergunta, opcoes: e.c.opcoes, multipla: e.c.multipla, votos: {}, contagem: e.c.opcoes.map(() => 0), total: 0 };
      items.push(it);
      byInner.set(e.inner, it);
      continue;
    }
    const c = e.c;
    if (c.k === 'widget') { widgets.push({ from: e.from, at: e.at, w: c.w }); continue; }
    const target = byInner.get((c as { alvo: string }).alvo);
    if (!target) continue;
    switch (c.k) {
      case 'reacao': {
        const m = reactionOf.get(target.inner) ?? new Map<string, string>();
        if (c.e) m.set(e.from, c.e); else m.delete(e.from);
        reactionOf.set(target.inner, m);
        break;
      }
      case 'edicao':
        if (e.from === target.from && !target.apagada && e.at - target.at <= EDIT_WINDOW_MS && e.at >= target.at && target.edicoes.length < MAX_EDITS && (target.c.k === 'texto' || target.c.k === 'anexo')) {
          target.edicoes.push({ t: target.texto ?? '', at: e.at });
          target.texto = c.t;
        }
        break;
      case 'apagar':
        if (e.from === target.from && e.at - target.at <= DELETE_WINDOW_MS) { target.apagada = true; target.texto = undefined; target.edicoes = []; }
        break;
      case 'fixar': {
        const i = pinOrder.indexOf(target.inner);
        if (i >= 0) pinOrder.splice(i, 1);
        if (c.on) { pinOrder.push(target.inner); if (pinOrder.length > MAX_PINS) pinOrder.shift(); }
        break;
      }
      case 'voto':
        if (target.sondagem) {
          const valid = c.o.filter((x) => x < target.sondagem!.opcoes.length);
          const chosen = target.sondagem.multipla ? valid : valid.slice(0, 1);
          if (chosen.length) target.sondagem.votos[e.from] = chosen; else delete target.sondagem.votos[e.from];
        }
        break;
      case 'visto':
        if (!target.vista.includes(e.from)) target.vista.push(e.from);
        break;
    }
  }
  for (const [inner, m] of reactionOf) {
    const it = byInner.get(inner);
    if (!it) continue;
    const r: Record<string, string[]> = {};
    for (const [who, emo] of m) (r[emo] ??= []).push(who);
    it.reacoes = r;
  }
  for (const it of items) {
    if (!it.sondagem) continue;
    const cnt = it.sondagem.opcoes.map(() => 0);
    for (const v of Object.values(it.sondagem.votos)) for (const x of v) cnt[x] += 1;
    it.sondagem.contagem = cnt;
    it.sondagem.total = Object.keys(it.sondagem.votos).length;
  }
  const pinned = pinOrder.map((p) => byInner.get(p)).filter((x): x is Item => !!x && !x.apagada);
  for (const p of pinned) p.fixada = true;
  return { items, pinned, widgets };
}

/** Pode editar esta mensagem agora? */
export function canEdit(it: Item, me: string, now = Date.now()): boolean {
  return it.from === me && !it.apagada && (it.c.k === 'texto' || (it.c.k === 'anexo' && !it.c.vo)) && now - it.at <= EDIT_WINDOW_MS && it.edicoes.length < MAX_EDITS;
}

export function canDeleteForAll(it: Item, me: string, now = Date.now()): boolean {
  return it.from === me && !it.apagada && now - it.at <= DELETE_WINDOW_MS;
}

/** Conteúdo para reencaminhar: conta os saltos; os de ver uma vez não se reencaminham. */
export function forwardContent(c: Content): Content | null {
  if (c.k === 'texto') return { k: 'texto', t: c.t, fw: (c.fw ?? 0) + 1 };
  if (c.k === 'anexo' && !c.vo) return { k: 'anexo', a: c.a, ...(c.t ? { t: c.t } : {}), fw: (c.fw ?? 0) + 1 };
  if (c.k === 'autocolante') return { k: 'autocolante', s: c.s };
  return null;
}

export const forwardedLabel = (c: Content): string | null => {
  const fw = c.k === 'texto' || c.k === 'anexo' ? c.fw ?? 0 : 0;
  if (!fw) return null;
  return fw >= FORWARDED_MANY ? 'Reencaminhada muitas vezes' : 'Reencaminhada';
};

/** Menções: "@Nome" no texto escrito para identificadores de membros (nomes mais longos primeiro). */
export function findMentions(text: string, members: { id: string; name: string }[]): string[] {
  const out = new Set<string>();
  let low = text.toLocaleLowerCase('pt-PT');
  for (const m of [...members].sort((a, b) => b.name.length - a.name.length)) {
    const n = m.name.trim().toLocaleLowerCase('pt-PT');
    if (!n) continue;
    const i = low.indexOf(`@${n}`);
    if (i >= 0) {
      const after = low[i + n.length + 1];
      if (after === undefined || !/[\p{L}\p{N}]/u.test(after)) {
        out.add(m.id);
        // Tapa o nome encontrado para um nome mais curto (Ana em "Ana Maria") não contar outra vez.
        low = low.slice(0, i) + ' '.repeat(n.length + 1) + low.slice(i + n.length + 1);
      }
    }
  }
  return [...out];
}

/** Emojis de reacção rápida (qualquer outro pode ser escrito). */
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

/** Aceita um emoji escrito pela pessoa: até 2 grafemas, sem letras nem algarismos. */
export function validReaction(e: string): boolean {
  const s = e.trim();
  if (!s || s.length > 32) return false;
  if (/[\p{L}\p{N}]/u.test(s.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, ''))) return false;
  return /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/u.test(s);
}
