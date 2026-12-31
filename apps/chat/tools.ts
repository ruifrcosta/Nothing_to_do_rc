// Ferramentas do FDAIE nas Conversas: conversas por ler, ler as últimas mensagens (decifradas neste telefone),
// enviar e agendar uma mensagem.
// Enviar chega a outra pessoa: risco 'external', o agente pede sempre confirmação antes de correr a ferramenta.
// A mensagem segue a mesma regra da app: com a cifra activa vai cifrada; se a chave de alguém mudou ou alguém
// ainda não tem a versão com cifra, não envia e pede para decidir na app.
import { ChatError } from '@nothing/services/neon';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { cachedInbox, inbox, loadSession, send, type InboxItem } from './backend';
import { isEnvelope } from './crypto';
import { prepareE2E } from './e2e';
import { sendContentTo } from './envio';
import { plainFor } from './sessoes';
import { fallbackText, parseContent } from './conteudo';
import { makeScheduled } from './agenda';
import { saveScheduled } from './loja';
import { foldTrim as fold } from '@nothing/core/texto';
import { registarFonte } from '@nothing/services/agente/indice';

const APP = 'chat';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string, data?: unknown): ToolResult => ({ ok: false, text, ...(data !== undefined ? { data } : {}) });
const nameOf = (c: InboxItem) => (c.is_group ? c.title || 'Grupo' : c.other_name || 'Conversa');
const msgOf = (e: unknown, fallback: string) => (e instanceof ChatError ? e.message : fallback);
const SIGNED_OUT = 'Ainda não entrou nas Conversas neste telefone. Abra as Conversas para entrar.';
/** Mensagem cifrada ponta a ponta (sem estreitar o tipo, ao contrário de isEnvelope). */
const sealed = (s: string): boolean => isEnvelope(s);
const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Caixa de entrada do servidor; sem rede, a última guardada no telefone. */
async function rows(): Promise<{ list: InboxItem[]; offline: boolean } | null> {
  try { return { list: await inbox(), offline: false }; } catch (e) {
    if (e instanceof ChatError && e.kind === 'auth') return null;
    return { list: await cachedInbox().catch(() => []), offline: true };
  }
}

registerTool({
  name: 'conversas.conversa.listar',
  app: APP,
  description: 'Lista as conversas com mensagens por ler e quantas são. Não mostra o conteúdo das mensagens cifradas.',
  params: {},
  risk: 'read',
  run: async () => {
    const session = await loadSession().catch(() => null);
    if (!session) return fail(SIGNED_OUT, { open: { module: APP, screen: 'index', params: {} } });
    const r = await rows();
    if (!r) return fail(SIGNED_OUT);
    const unread = r.list.filter((c) => c.unread > 0 && !c.blocked).sort((a, b) => b.last_at.localeCompare(a.last_at));
    if (!unread.length) return ok(`Não há mensagens por ler.${r.offline ? ' (Sem rede: lista guardada no telefone.)' : ''}`, { conversas: [] });
    const total = unread.reduce((s, c) => s + c.unread, 0);
    return ok(`${total} mensagem${total === 1 ? '' : 's'} por ler em ${unread.length} conversa${unread.length === 1 ? '' : 's'}: ${unread.map((c) => `${nameOf(c)} (${c.unread})`).join('; ')}.`, {
      offline: r.offline,
      conversas: unread.slice(0, 20).map((c) => ({
        id: c.conversation_id, nome: nameOf(c), grupo: c.is_group, porLer: c.unread, ultima: c.last_at,
        // Só o início de mensagens não cifradas; as cifradas ficam sem pré-visualização.
        previa: c.last_body && !c.last_deleted && !sealed(c.last_body) ? c.last_body.slice(0, 80) : null,
        open: { module: APP, screen: 'conversation', params: { id: c.conversation_id } },
      })),
    });
  },
});

registerTool({
  name: 'conversas.mensagem.enviar',
  app: APP,
  description: 'Envia uma mensagem numa conversa que já existe, pelo nome da pessoa ou do grupo. Pede confirmação antes.',
  params: {
    conversa: { type: 'string', description: 'Nome da pessoa ou do grupo, ou o identificador da conversa.', required: true },
    texto: { type: 'string', description: 'Texto exacto a enviar.', required: true },
  },
  risk: 'external',
  run: async (a) => {
    const text = String(a.texto ?? '').trim();
    if (!text) return fail('A mensagem está vazia.');
    if (text.length > 4000) return fail('A mensagem é demasiado longa (máximo 4000 caracteres).');
    const session = await loadSession().catch(() => null);
    if (!session) return fail(SIGNED_OUT);
    const r = await rows();
    if (!r) return fail(SIGNED_OUT);
    if (r.offline) return fail('Sem ligação ao servidor das Conversas. Nada foi enviado.');
    const q = fold(String(a.conversa ?? ''));
    const candidates = r.list.filter((c) => !c.blocked);
    const exact = candidates.filter((c) => c.conversation_id === a.conversa || fold(nameOf(c)) === q);
    const partial = exact.length ? exact : candidates.filter((c) => fold(nameOf(c)).includes(q));
    if (!partial.length) return fail(`Não encontrei nenhuma conversa com "${a.conversa}". Nada foi enviado.`);
    if (partial.length > 1) return fail(`Há várias conversas com "${a.conversa}": ${partial.slice(0, 5).map(nameOf).join(', ')}. Diga qual. Nada foi enviado.`);
    const conv = partial[0];
    const me = session.user.id;
    try {
      const st = await prepareE2E(me);
      if (st.status === 'ready' && st.identity) {
        // Mesmo caminho da app: catraca dupla ou chaves de remetente quando possível, e cópia local cifrada.
        try {
          const r2 = await sendContentTo(conv.conversation_id, { k: 'texto', t: text });
          return ok(`Mensagem enviada a ${nameOf(conv)}, cifrada.`, { conversa: conv.conversation_id, id: r2.message?.id ?? null, cifrada: true });
        } catch (e) {
          const code = e instanceof ChatError ? e.code : undefined;
          if (code === 'key-changed') return fail('A chave de segurança de alguém desta conversa mudou. Confirme na app Conversas antes de enviar. Nada foi enviado.', { open: { module: APP, screen: 'conversation', params: { id: conv.conversation_id } } });
          if (code === 'needs-plain') return fail('Alguém desta conversa ainda não tem a versão com cifra. Decida na app Conversas se envia sem cifra. Nada foi enviado.', { open: { module: APP, screen: 'conversation', params: { id: conv.conversation_id } } });
          throw e;
        }
      }
      const m = await send(conv.conversation_id, text, newClientId(), null);
      return ok(`Mensagem enviada a ${nameOf(conv)}.`, { conversa: conv.conversation_id, id: m?.id ?? null, cifrada: false });
    } catch (e) {
      return fail(`${msgOf(e, 'A mensagem não foi enviada.')} Nada foi enviado.`);
    }
  },
});

/** Encontra uma conversa pelo nome ou identificador. */
async function findConversation(name: unknown): Promise<{ conv?: InboxItem; error?: string }> {
  const r = await rows();
  if (!r) return { error: SIGNED_OUT };
  const q = fold(String(name ?? ''));
  const candidates = r.list.filter((c) => !c.blocked);
  const exact = candidates.filter((c) => c.conversation_id === name || fold(nameOf(c)) === q);
  const partial = exact.length ? exact : candidates.filter((c) => fold(nameOf(c)).includes(q));
  if (!partial.length) return { error: `Não encontrei nenhuma conversa com "${name}".` };
  if (partial.length > 1) return { error: `Há várias conversas com "${name}": ${partial.slice(0, 5).map(nameOf).join(', ')}. Diga qual.` };
  return { conv: partial[0] };
}

registerTool({
  name: 'conversas.mensagens.ler',
  app: APP,
  description: 'Lê as últimas mensagens de uma conversa, já decifradas neste telefone (nunca saem do aparelho). Serve para resumir ou responder.',
  params: {
    conversa: { type: 'string', description: 'Nome da pessoa ou do grupo.', required: true },
    quantas: { type: 'number', description: 'Quantas mensagens (até 60).' },
  },
  risk: 'read',
  run: async (a) => {
    const session = await loadSession().catch(() => null);
    if (!session) return fail(SIGNED_OUT);
    const f = await findConversation(a.conversa);
    if (!f.conv) return fail(f.error ?? 'Conversa não encontrada.');
    const n = Math.max(1, Math.min(60, Number(a.quantas) || 20));
    const cache = await plainFor(session.user.id, f.conv.conversation_id);
    const list = Object.values(cache)
      .map((p) => ({ p, c: parseContent(p.x) ?? { k: 'texto' as const, t: p.t } }))
      .filter((x) => !['reacao', 'voto', 'visto', 'widget', 'fixar', 'apagar', 'edicao'].includes(x.c.k))
      .sort((x, y) => x.p.ts - y.p.ts).slice(-n);
    if (!list.length) return ok(`Ainda não há mensagens decifradas de ${nameOf(f.conv)} neste telefone. Abra a conversa uma vez.`, { mensagens: [] });
    return ok(`Últimas ${list.length} mensagens de ${nameOf(f.conv)}.`, {
      mensagens: list.map((x) => ({ de: x.p.from === session.user.id ? 'eu' : x.p.from, quando: new Date(x.p.ts).toISOString(), texto: fallbackText(x.c).slice(0, 600) })),
      open: { module: APP, screen: 'conversation', params: { id: f.conv.conversation_id } },
    });
  },
});

registerTool({
  name: 'conversas.depois.enviar',
  app: APP,
  description: 'Guarda uma mensagem para enviar mais tarde: a uma hora (ISO 8601), quando a pessoa estiver activa, ou quando estiverem perto. Pede confirmação antes.',
  params: {
    conversa: { type: 'string', description: 'Nome da pessoa ou do grupo.', required: true },
    texto: { type: 'string', description: 'Texto exacto a enviar.', required: true },
    quando: { type: 'string', description: 'Data e hora ISO 8601, ou "activa", ou "perto".', required: true },
  },
  risk: 'external',
  run: async (a) => {
    const session = await loadSession().catch(() => null);
    if (!session) return fail(SIGNED_OUT);
    const f = await findConversation(a.conversa);
    if (!f.conv) return fail(`${f.error ?? 'Conversa não encontrada.'} Nada foi agendado.`);
    const w = String(a.quando ?? '').trim().toLowerCase();
    const at = Date.parse(String(a.quando ?? ''));
    const cond = w === 'activa' ? { tipo: 'activa' as const } : w === 'perto' ? { tipo: 'perto' as const } : Number.isFinite(at) ? { tipo: 'hora' as const, em: at } : null;
    if (!cond) return fail('Não percebi quando enviar. Use uma data e hora, "activa" ou "perto". Nada foi agendado.');
    try {
      const sc = makeScheduled({ id: newClientId(), conversationId: f.conv.conversation_id, peerId: f.conv.is_group ? undefined : f.conv.other_id ?? undefined, text: String(a.texto ?? ''), cond });
      await saveScheduled(session.user.id, (cur) => [...cur, sc]);
      return ok(`Mensagem para ${nameOf(f.conv)} guardada neste telefone, cifrada. É enviada quando a condição se cumprir (com as Conversas abertas).`, { open: { module: APP, screen: 'conversation', params: { id: f.conv.conversation_id } } });
    } catch (e) {
      return fail(`${e instanceof Error ? (e.message === 'a hora já passou' ? 'A hora já passou.' : e.message === 'só em conversas a dois' ? '"Activa" e "perto" só funcionam em conversas a dois.' : 'Não foi possível agendar.') : 'Não foi possível agendar.'} Nada foi agendado.`);
    }
  },
});

// Fonte do índice local do FDAIE: só o nome de cada conversa e a data da última mensagem (nunca o conteúdo,
// que vem de terceiros e vai cifrado).
registarFonte({
  id: 'conversas', nome: 'Conversas', app: APP,
  ler: async () => {
    const r = await cachedInbox().catch(() => [] as InboxItem[]);
    return r.filter((c) => !c.blocked).slice(0, 300).map((c) => ({
      id: c.conversation_id, titulo: c.title || c.other_name || 'Conversa', texto: c.is_group ? `grupo de ${c.member_count}` : 'conversa',
      t: Date.parse(c.last_at) || undefined, abrir: { module: APP, screen: 'index', params: {} },
    }));
  },
});
