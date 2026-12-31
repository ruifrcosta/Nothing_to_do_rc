// Ferramentas do FDAIE no Correio: resumo da caixa de entrada e enviar uma mensagem.
// Enviar chega a outra pessoa: risco 'external', o agente pede sempre confirmação antes de correr a ferramenta.
import { PontoMail, mailErrorMessage } from '@nothing/native/mail';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { getAccounts, personName, readInboxes, shortDate, syncAccounts } from './store';
import { filtrar, type Filtro } from './caixa';

const APP = 'mail';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string, data?: unknown): ToolResult => ({ ok: false, text, ...(data !== undefined ? { data } : {}) });
const NO_ACCOUNT = 'Não há nenhuma conta de correio ligada. Junte uma conta no Correio.';
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;

registerTool({
  name: 'correio.entrada.resumir',
  app: APP,
  description: 'Resumo da caixa de entrada de todas as contas: mensagens por ler, remetentes e assuntos recentes.',
  params: {
    limite: { type: 'number', description: 'Quantas mensagens recentes (1 a 20, por omissão 8).' },
    soPorLer: { type: 'boolean', description: 'Só as mensagens por ler.' },
  },
  risk: 'read',
  run: async (a) => {
    const accounts = await syncAccounts().catch(() => getAccounts());
    if (!accounts.length) return fail(NO_ACCOUNT, { open: { module: APP, screen: 'setup', params: {} } });
    let box: Awaited<ReturnType<typeof readInboxes>>;
    try { box = await readInboxes(5 * 60000); } catch { return fail('O Correio não abriu. Tente de novo.'); }
    const n = Math.max(1, Math.min(20, Math.round(Number(a.limite) || 8)));
    const pool = a.soPorLer ? box.items.filter((i) => !i.seen) : box.items;
    const list = pool.slice(0, n);
    const errors = box.errors.length ? ` Contas com erro: ${box.errors.join('; ')}.` : '';
    if (!list.length) return ok(`${box.unread ? `${box.unread} por ler.` : 'Nada por ler.'}${errors}`, { porLer: box.unread, mensagens: [] });
    return ok(`${box.unread} mensage${box.unread === 1 ? 'm' : 'ns'} por ler. Recentes: ${list.map((i) => `${personName(i.from)}, "${i.subject || 'Sem assunto'}"`).join('; ')}.${errors}`, {
      porLer: box.unread,
      mensagens: list.map((i) => ({
        de: personName(i.from), assunto: i.subject || 'Sem assunto', quando: shortDate(i.date), lida: i.seen, anexos: i.hasAttachments,
        open: { module: APP, screen: 'message', params: { accountId: i.accountId, path: i.folder, uid: i.uid, item: i, role: 'inbox' } },
      })),
    });
  },
});

registerTool({
  name: 'correio.entrada.procurar',
  app: APP,
  description: 'Procura nas mensagens da caixa de entrada pelo remetente ou assunto, com filtro por ler, sinalizadas ou com anexos.',
  params: {
    pesquisa: { type: 'string', description: 'Palavras do remetente ou do assunto.' },
    filtro: { type: 'string', description: 'Que mensagens.', enum: ['todas', 'porLer', 'sinalizadas', 'anexos'] },
    limite: { type: 'number', description: 'Máximo de mensagens (1 a 20, por omissão 8).' },
  },
  risk: 'read',
  run: async (a) => {
    const accounts = await syncAccounts().catch(() => getAccounts());
    if (!accounts.length) return fail(NO_ACCOUNT, { open: { module: APP, screen: 'setup', params: {} } });
    let box: Awaited<ReturnType<typeof readInboxes>>;
    try { box = await readInboxes(5 * 60000); } catch { return fail('O Correio não abriu. Tente de novo.'); }
    const f: Filtro = a.filtro === 'porLer' || a.filtro === 'sinalizadas' || a.filtro === 'anexos' ? a.filtro : 'todas';
    const q = typeof a.pesquisa === 'string' ? a.pesquisa : '';
    const n = Math.max(1, Math.min(20, Math.round(Number(a.limite) || 8)));
    const found = filtrar(box.items, f, q);
    if (!found.length) return ok(q ? `Nenhuma mensagem com "${q}".` : 'Nenhuma mensagem com esse filtro.', { mensagens: [] });
    const list = found.slice(0, n);
    return ok(`${found.length} mensage${found.length === 1 ? 'm' : 'ns'}: ${list.map((i) => `${personName(i.from)}, "${i.subject || 'Sem assunto'}"`).join('; ')}.`, {
      total: found.length,
      mensagens: list.map((i) => ({
        de: personName(i.from), assunto: i.subject || 'Sem assunto', quando: shortDate(i.date), lida: i.seen, sinalizada: i.flagged, anexos: i.hasAttachments,
        open: { module: APP, screen: 'message', params: { accountId: i.accountId, path: i.folder, uid: i.uid, item: i, role: 'inbox' } },
      })),
    });
  },
});

registerTool({
  name: 'correio.mensagem.enviar',
  app: APP,
  description: 'Envia um email a partir de uma conta ligada. Pede confirmação antes.',
  params: {
    para: { type: 'string', description: 'Endereço de email do destinatário (vários separados por vírgula).', required: true },
    assunto: { type: 'string', description: 'Assunto do email.', required: true },
    texto: { type: 'string', description: 'Texto exacto da mensagem.', required: true },
    conta: { type: 'string', description: 'Endereço da conta que envia (por omissão a primeira).' },
  },
  risk: 'external',
  run: async (a) => {
    if (!PontoMail) return fail('Esta versão do NOTHING ainda não envia correio. Nada foi enviado.');
    const accounts = await syncAccounts().catch(() => getAccounts());
    if (!accounts.length) return fail(NO_ACCOUNT);
    const to = String(a.para ?? '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    if (!to.length || !to.every((x) => EMAIL.test(x))) return fail('O destinatário tem de ser um endereço de email válido. Nada foi enviado.');
    const subject = String(a.assunto ?? '').trim();
    const body = String(a.texto ?? '').trim();
    if (!subject || !body) return fail('Falta o assunto ou o texto. Nada foi enviado.');
    const from = typeof a.conta === 'string' && a.conta.trim() ? accounts.find((x) => x.email.toLowerCase() === a.conta!.toString().trim().toLowerCase()) : accounts[0];
    if (!from) return fail(`Não há nenhuma conta ${a.conta} no Correio. Nada foi enviado.`);
    try {
      await PontoMail.send(from.id, { to: to.join(', '), subject, body });
    } catch (e) {
      return fail(`${mailErrorMessage(e)} Nada foi enviado.`);
    }
    return ok(`Email enviado de ${from.email} para ${to.join(', ')}.`, { de: from.email, para: to, assunto: subject });
  },
});
