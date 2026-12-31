// Ferramentas do FDAIE na Carteira: saldo, despesas do mês e registar uma despesa.
// A Carteira é um registo pessoal: não liga a bancos, não faz pagamentos nem transferências de dinheiro.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { monthKey, monthLabel, todayISO } from '@nothing/services/productivity/shared';
import { EXPENSE_CATS, balanceOf, convert, getRates, getWallet, money, newTx, removeTx, saveTx, txInBase, type Account, type Rates } from './store';
import { registarFonte } from '@nothing/services/agente/indice';
import { foldTrim as fold } from '@nothing/core/texto';
import { lerCartoes } from './cartoesStore';
import { FORMATO_NOME, numeroLegivel, ordenarCartoes, procurarCartoes } from './codigos';

const APP = 'wallet';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const UNAVAILABLE = 'A Carteira não abriu neste telefone. Tente de novo.';
const NOTE = 'Registo pessoal; a Carteira não faz pagamentos.';
/** Espera pela promessa no máximo ms milissegundos (devolve null se o tempo acabar) e limpa o temporizador. */
async function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<null>((res) => { timer = setTimeout(() => res(null), ms); })]);
  } finally { if (timer) clearTimeout(timer); }
}

async function walletOrNull() {
  try { return await getWallet(); } catch { return null; }
}
/** Taxas guardadas (ou novas, no máximo 8 segundos à espera). */
async function ratesOrNull(): Promise<Rates | null> {
  try {
    const r = await within(getRates(false), 8000);
    return r?.rates ?? null;
  } catch { return null; }
}

registerTool({
  name: 'carteira.saldo.ver',
  app: APP,
  description: 'Saldo de cada conta registada na Carteira e o total na moeda principal.',
  params: {},
  risk: 'read',
  run: async () => {
    const w = await walletOrNull();
    if (!w) return fail(UNAVAILABLE);
    if (!w.accounts.length) return ok('Ainda não há contas na Carteira.', { contas: [] });
    const base = w.prefs.base;
    const rates = w.accounts.some((a) => a.currency !== base) ? await ratesOrNull() : null;
    let total = 0;
    let missing = false;
    const contas = w.accounts.map((a: Account) => {
      const v = balanceOf(a, w.txs);
      const inBase = convert(v, a.currency, base, rates);
      if (inBase == null) missing = true; else total += inBase;
      return { id: a.id, nome: a.name, moeda: a.currency, saldo: v, texto: money(v, a.currency) };
    });
    const totalText = missing ? '' : ` Total: ${money(total, base)}.`;
    return ok(`${contas.map((c) => `${c.nome}: ${c.texto}`).join('; ')}.${totalText}${missing ? ' Falta a taxa de câmbio de alguma moeda para o total.' : ''} ${NOTE}`,
      { contas, total: missing ? null : Math.round(total * 100) / 100, moeda: base });
  },
});

registerTool({
  name: 'carteira.despesas.resumir',
  app: APP,
  description: 'Receitas e despesas de um mês, com as categorias onde se gastou mais.',
  params: {
    mes: { type: 'string', description: 'Mês no formato AAAA-MM (por omissão o actual).' },
  },
  risk: 'read',
  run: async (a) => {
    const w = await walletOrNull();
    if (!w) return fail(UNAVAILABLE);
    const key = a.mes !== undefined ? String(a.mes) : monthKey(todayISO());
    if (!/^\d{4}-\d{2}$/.test(key)) return fail('O mês tem de estar no formato AAAA-MM.');
    const base = w.prefs.base;
    const rates = w.accounts.some((x) => x.currency !== base) ? await ratesOrNull() : null;
    let income = 0; let expense = 0; let missing = 0;
    const byCat: Record<string, number> = {};
    for (const t of w.txs) {
      if (monthKey(t.date) !== key || t.type === 'transferencia') continue;
      const v = txInBase(t, w.accounts, base, rates);
      if (v == null) { missing++; continue; }
      if (t.type === 'receita') income += v;
      else { expense += v; byCat[t.category] = (byCat[t.category] ?? 0) + v; }
    }
    const top = Object.entries(byCat).sort((x, y) => y[1] - x[1]).slice(0, 5);
    const topText = top.length ? ` Mais gasto em: ${top.map(([c, v]) => `${c} ${money(v, base)}`).join(', ')}.` : '';
    return ok(`${monthLabel(key)}: despesas ${money(expense, base)}, receitas ${money(income, base)}.${topText}${missing ? ` ${missing} movimento${missing === 1 ? '' : 's'} sem taxa de câmbio ficaram de fora.` : ''}`,
      { mes: key, despesas: expense, receitas: income, moeda: base, categorias: top.map(([c, v]) => ({ categoria: c, valor: v })), semTaxa: missing });
  },
});

registerTool({
  name: 'carteira.despesa.registar',
  app: APP,
  description: 'Regista uma despesa já feita, para controlo pessoal. Não paga nada.',
  params: {
    valor: { type: 'number', description: 'Valor gasto, na moeda da conta.', required: true },
    categoria: { type: 'string', description: `Categoria, por exemplo ${EXPENSE_CATS.slice(0, 5).join(', ')} (por omissão Outros).` },
    nota: { type: 'string', description: 'Descrição curta, por exemplo "almoço".' },
    conta: { type: 'string', description: 'Nome da conta (por omissão a primeira).' },
    data: { type: 'string', description: 'Data no formato AAAA-MM-DD (por omissão hoje).' },
  },
  risk: 'write',
  run: async (a) => {
    const w = await walletOrNull();
    if (!w) return fail(UNAVAILABLE);
    if (!w.accounts.length) return fail('Ainda não há contas na Carteira. Crie uma conta na app primeiro.');
    const amount = Math.round(Number(a.valor) * 100) / 100;
    if (!(amount > 0) || amount > 1e12) return fail('O valor tem de ser maior do que zero.');
    const accQ = typeof a.conta === 'string' ? fold(a.conta) : '';
    const acc = accQ ? w.accounts.find((x) => fold(x.name) === accQ) ?? w.accounts.find((x) => fold(x.name).includes(accQ)) : w.accounts[0];
    if (!acc) return fail(`Não há nenhuma conta chamada ${a.conta}.`);
    const catQ = typeof a.categoria === 'string' ? fold(a.categoria) : '';
    const category = (catQ && EXPENSE_CATS.find((c) => fold(c) === catQ || fold(c).startsWith(catQ))) || 'Outros';
    const date = a.data !== undefined ? String(a.data) : todayISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('A data tem de estar no formato AAAA-MM-DD.');
    const t = newTx({ type: 'despesa', accountId: acc.id, amount, category, note: String(a.nota ?? '').trim().slice(0, 200), date });
    saveTx(t);
    return ok(`Despesa de ${money(amount, acc.currency)} registada em ${category}, conta ${acc.name}. ${NOTE}`, { id: t.id, valor: amount, categoria: category, conta: acc.name }, async () => { removeTx(t.id); });
  },
});

// Fonte do índice local do FDAIE ("quanto gastei em combustível este mês"): as despesas, com valor para somar.
registarFonte({
  id: 'despesas', nome: 'Despesas', app: APP,
  ler: async () => {
    const w = await getWallet().catch(() => null);
    if (!w) return [];
    const cur = (id: string) => w.accounts.find((a) => a.id === id)?.currency ?? w.prefs.base;
    return w.txs.filter((t) => t.type === 'despesa').slice(0, 2000).map((t) => ({
      id: t.id, titulo: t.note?.trim() || t.category, texto: [t.note, t.category].filter(Boolean).join(', '),
      t: new Date(`${t.date}T12:00:00`).getTime(), valor: t.amount, unidade: cur(t.accountId), abrir: { module: APP, screen: 'index', params: {} },
    }));
  },
});

registerTool({
  name: 'carteira.cartao.mostrar',
  app: APP,
  description: 'Abre um cartão de cliente guardado na Carteira (supermercado, farmácia, ginásio) com o código para a caixa. Sem nome, lista os cartões.',
  params: {
    nome: { type: 'string', description: 'Nome do cartão, por exemplo "farmácia".' },
  },
  risk: 'read',
  run: async (a) => {
    let lista;
    try { lista = ordenarCartoes(await lerCartoes()); } catch { return fail(UNAVAILABLE); }
    if (!lista.length) return ok('Ainda não há cartões de cliente na Carteira.', { cartoes: [], open: { module: APP, screen: 'cartoes', params: {} } });
    const q = typeof a.nome === 'string' ? a.nome.trim() : '';
    if (!q) return ok(`${lista.length} cart${lista.length === 1 ? 'ão' : 'ões'}: ${lista.map((c) => c.nome).join('; ')}.`, { cartoes: lista.map((c) => ({ id: c.id, nome: c.nome, tipo: FORMATO_NOME[c.formato] })), open: { module: APP, screen: 'cartoes', params: {} } });
    const c = procurarCartoes(lista, q)[0];
    if (!c) return fail(`Não há nenhum cartão com "${q}".`);
    return ok(`Cartão ${c.nome}: ${numeroLegivel(c.numero)}.`, { id: c.id, nome: c.nome, numero: c.numero, open: { module: APP, screen: 'cartao', params: { id: c.id } } });
  },
});
