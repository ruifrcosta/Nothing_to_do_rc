// Ferramentas do FDAIE nas Conversas: conversas por ler e enviar uma mensagem.
// Enviar chega a outra pessoa: risco 'external', o agente pede sempre confirmação antes de correr a ferramenta.
// A mensagem segue a mesma regra da app: com a cifra activa vai cifrada; se a chave de alguém mudou ou alguém
// ainda não tem a versão com cifra, não envia e pede para decidir na app.
import { ChatError } from '@nothing/services/neon';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { cachedInbox, inbox, loadSession, members, send, type InboxItem } from './backend';
import { isEnvelope, planSend, sealMessage } from './crypto';
import { prepareE2E } from './e2e';
import { fetchKeys, loadPins } from './keys';

const APP = 'chat';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string, data?: unknown): ToolResult => ({ ok: false, text, ...(data !== undefined ? { data } : {}) });
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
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
      let envelope: string | null = null;
      const st = await prepareE2E(me);
      if (st.status === 'ready' && st.identity) {
        const ids = (await members(conv.conversation_id)).map((m) => m.user_id).filter((u) => u !== me);
        if (!ids.length) return fail('Ainda não foi possível carregar as pessoas desta conversa. Nada foi enviado.');
        const plan = planSend(ids, await fetchKeys(ids), await loadPins(me));
        if (plan.kind === 'key-changed') return fail('A chave de segurança de alguém desta conversa mudou. Confirme na app Conversas antes de enviar. Nada foi enviado.', { open: { module: APP, screen: 'conversation', params: { id: conv.conversation_id } } });
        if (plan.kind === 'needs-plain') return fail('Alguém desta conversa ainda não tem a versão com cifra. Decida na app Conversas se envia sem cifra. Nada foi enviado.', { open: { module: APP, screen: 'conversation', params: { id: conv.conversation_id } } });
        envelope = sealMessage({ text, conversationId: conv.conversation_id, senderId: me, sender: st.identity.keys, recipients: plan.recipients });
      }
      const m = await send(conv.conversation_id, text, newClientId(), envelope);
      return ok(`Mensagem enviada a ${nameOf(conv)}${envelope ? ', cifrada' : ''}.`, { conversa: conv.conversation_id, id: m?.id ?? null, cifrada: !!envelope });
    } catch (e) {
      return fail(`${msgOf(e, 'A mensagem não foi enviada.')} Nada foi enviado.`);
    }
  },
});
