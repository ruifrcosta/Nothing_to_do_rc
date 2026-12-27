// Carteira: registo pessoal de contas e movimentos, guardado no telefone (SQLite). A cópia na nuvem é opcional e começa desligada.
// Não liga a bancos, não faz pagamentos nem investimentos.
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { getLocal, loadBound, onAreaChange, persistBound, prepareArea, putLocal, writesIdle, type Binding } from '@nothing/core/db';
import { startAutoSync } from '@nothing/services/sync';
import { budgetsToRows, rowsToBudgets } from '@nothing/core/schema';
import { getJson } from '@nothing/core/http';
import { monthKey, todayISO, uid } from '@nothing/services/productivity/shared';

export type AccountType = 'dinheiro' | 'banco' | 'movel' | 'poupanca' | 'cartao';
export type Account = { id: string; name: string; type: AccountType; currency: string; opening: number };
export type TxType = 'despesa' | 'receita' | 'transferencia';
export type Tx = { id: string; type: TxType; accountId: string; toAccountId?: string | null; amount: number; toAmount?: number | null; category: string; note: string; date: string; createdAt: number; billId?: string };
export type Bill = { id: string; name: string; amount: number; accountId: string; category: string; day: number; lastPaid?: string | null };
export type Prefs = { base: string };

export const ACCOUNT_LABEL: Record<AccountType, string> = { dinheiro: 'Dinheiro', banco: 'Conta bancária', movel: 'Dinheiro móvel', poupanca: 'Poupança', cartao: 'Cartão pré-pago' };
export const EXPENSE_CATS = ['Alimentação', 'Casa', 'Transportes', 'Saúde', 'Educação', 'Família', 'Restaurantes', 'Compras', 'Lazer', 'Comunicações', 'Água e luz', 'Viagens', 'Impostos e taxas', 'Desporto', 'Outros'];
export const INCOME_CATS = ['Salário', 'Negócio', 'Trabalho independente', 'Rendas', 'Presentes', 'Reembolsos', 'Outros'];

export const CURRENCIES: { code: string; name: string; sym: string }[] = [
  { code: 'AOA', name: 'Kwanza', sym: 'Kz' }, { code: 'USD', name: 'Dólar americano', sym: 'US$' }, { code: 'EUR', name: 'Euro', sym: '€' },
  { code: 'BRL', name: 'Real', sym: 'R$' }, { code: 'ZAR', name: 'Rand', sym: 'R' }, { code: 'GBP', name: 'Libra', sym: '£' },
  { code: 'NAD', name: 'Dólar namibiano', sym: 'N$' }, { code: 'MZN', name: 'Metical', sym: 'MT' }, { code: 'CVE', name: 'Escudo cabo-verdiano', sym: 'CVE' },
  { code: 'CNY', name: 'Yuan', sym: 'CN¥' }, { code: 'CHF', name: 'Franco suíço', sym: 'CHF' }, { code: 'AED', name: 'Dirham', sym: 'AED' },
];
export const symOf = (c: string) => CURRENCIES.find((x) => x.code === c)?.sym ?? c;

/** Valor com separador de milhares e vírgula decimal: 12 345,50 Kz. */
export function money(v: number, cur: string, opts: { sign?: boolean; decimals?: number } = {}) {
  const dec = opts.decimals ?? (Math.abs(v) >= 100000 ? 0 : 2);
  const abs = Math.abs(v);
  const fixed = abs.toFixed(dec);
  const [int, frac] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sign = v < 0 ? '-' : opts.sign && v > 0 ? '+' : '';
  return `${sign}${grouped}${frac ? `,${frac}` : ''} ${symOf(cur)}`;
}
/** Lê um valor escrito pelo utilizador: aceita 1 234,50 ou 1234.50. */
export function parseAmount(s: string): number | null {
  let t = s.replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = parseFloat(t);
  return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

type State = { accounts: Account[]; txs: Tx[]; budgets: Record<string, number>; bills: Bill[]; prefs: Prefs; ready: boolean };
let state: State = { accounts: [], txs: [], budgets: {}, bills: [], prefs: { base: 'AOA' }, ready: false };
const subs = new Set<(s: State) => void>();
let loading: Promise<void> | null = null;
const KEYS = { accounts: 'wallet:accounts', txs: 'wallet:txs', budgets: 'wallet:budgets', bills: 'wallet:bills', prefs: 'wallet:prefs' } as const;
// Base local (SQLite). Se a base falhar, a Carteira continua com o armazenamento antigo (KEYS).
let useSql = false;
const BIND: Binding<State> = {
  accounts: { table: 'wallet_accounts' }, txs: { table: 'wallet_transactions' },
  budgets: { table: 'wallet_budgets', toRows: budgetsToRows, fromRows: rowsToBudgets }, bills: { table: 'wallet_bills' },
  prefs: { setting: 'wallet:prefs' },
};
const DEFAULT_ACCOUNT_ID = 'conta-dinheiro';

function emit(next: Partial<State>, persist = true) {
  const prev = state;
  state = { ...state, ...next };
  subs.forEach((f) => f(state));
  if (!persist) return;
  if (useSql) persistBound(BIND, prev, next);
  else (Object.keys(next) as (keyof State)[]).forEach((k) => { if (k !== 'ready') save(KEYS[k as keyof typeof KEYS], state[k]); });
}

async function readSql(): Promise<{ s: Omit<State, 'ready'>; fresh: boolean }> {
  const v = await loadBound(BIND);
  const seeded = await getLocal('wallet:seeded');
  return {
    s: { accounts: v.accounts ?? [], txs: v.txs ?? [], budgets: v.budgets ?? {}, bills: v.bills ?? [], prefs: { base: 'AOA', ...(v.prefs ?? {}) } },
    fresh: !seeded && !(v.accounts ?? []).length,
  };
}

export function ensureWallet() {
  if (!loading) {
    loading = (async () => {
      useSql = await prepareArea('wallet');
      if (useSql) startAutoSync();
      if (useSql) {
        try {
          const { s, fresh } = await readSql();
          state = { ...s, ready: true };
          // Primeira utilização: uma conta de dinheiro vazia em kwanzas, para poder registar logo.
          if (fresh) { putLocal('wallet:seeded', { at: Date.now() }); emit({ accounts: [{ id: DEFAULT_ACCOUNT_ID, name: 'Dinheiro', type: 'dinheiro', currency: 'AOA', opening: 0 }] }); }
          else subs.forEach((f) => f(state));
          onAreaChange('wallet', reloadWallet);
          return;
        } catch { useSql = false; }
      }
      const [accounts, txs, budgets, bills, prefs] = await Promise.all([
        load<Account[] | null>(KEYS.accounts, null), load<Tx[]>(KEYS.txs, []), load<Record<string, number>>(KEYS.budgets, {}), load<Bill[]>(KEYS.bills, []), load<Prefs>(KEYS.prefs, { base: 'AOA' }),
      ]);
      state = { accounts: accounts ?? [], txs: Array.isArray(txs) ? txs : [], budgets: budgets ?? {}, bills: Array.isArray(bills) ? bills : [], prefs: prefs ?? { base: 'AOA' }, ready: true };
      if (accounts == null) emit({ accounts: [{ id: DEFAULT_ACCOUNT_ID, name: 'Dinheiro', type: 'dinheiro', currency: 'AOA', opening: 0 }] });
      else subs.forEach((f) => f(state));
    })();
  }
  return loading;
}
/** Volta a ler da base depois de uma sincronização ou de repor uma cópia. */
async function reloadWallet() {
  await writesIdle();
  try { const { s } = await readSql(); emit({ ...s }, false); } catch {}
}
export const getWallet = async () => { await ensureWallet(); return state; };
export function useWallet() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); ensureWallet(); setS(state); return () => { subs.delete(setS); }; }, []);
  return s;
}

export const upsert = <T extends { id: string }>(list: T[], item: T) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [item, ...list]);
export const saveAccount = (a: Account) => emit({ accounts: upsert(state.accounts, a) });
export function removeAccount(id: string) {
  emit({ accounts: state.accounts.filter((a) => a.id !== id), txs: state.txs.filter((t) => t.accountId !== id && t.toAccountId !== id), bills: state.bills.filter((b) => b.accountId !== id) });
}
export const saveTx = (t: Tx) => emit({ txs: upsert(state.txs, t) });
export function removeTx(id: string) { const t = state.txs.find((x) => x.id === id); emit({ txs: state.txs.filter((x) => x.id !== id) }); return t; }
export const setBudget = (cat: string, v: number | null) => { const b = { ...state.budgets }; if (v && v > 0) b[cat] = v; else delete b[cat]; emit({ budgets: b }); };
export const saveBill = (b: Bill) => emit({ bills: upsert(state.bills, b) });
export const removeBill = (id: string) => emit({ bills: state.bills.filter((b) => b.id !== id) });
export const setBase = (base: string) => emit({ prefs: { ...state.prefs, base } });
export const newTx = (p: Partial<Tx> = {}): Tx => ({ id: uid(), type: 'despesa', accountId: state.accounts[0]?.id ?? '', amount: 0, category: 'Outros', note: '', date: todayISO(), createdAt: Date.now(), ...p });

/** Regista o pagamento de uma despesa fixa como despesa na Carteira. Não paga nada. */
export function recordBill(b: Bill) {
  const t = newTx({ type: 'despesa', accountId: b.accountId, amount: b.amount, category: b.category, note: b.name, billId: b.id });
  emit({ txs: [t, ...state.txs], bills: state.bills.map((x) => (x.id === b.id ? { ...x, lastPaid: monthKey(todayISO()) } : x)) });
  return t;
}

export function balanceOf(a: Account, txs: Tx[]) {
  let v = a.opening;
  for (const t of txs) {
    if (t.accountId === a.id) v += t.type === 'receita' ? t.amount : -t.amount;
    if (t.type === 'transferencia' && t.toAccountId === a.id) v += t.toAmount ?? t.amount;
  }
  return Math.round(v * 100) / 100;
}

// Taxas de câmbio: open.er-api.com (sem chave, inclui o kwanza), Frankfurter como recurso para EUR, USD e BRL.
export type Rates = { base: string; rates: Record<string, number>; at: number; source: string; stale?: boolean };
const RATES_KEY = 'wallet:rates';
const TTL = 12 * 3600 * 1000;
let ratesMem: Rates | null = null;

export async function getRates(force = false): Promise<{ rates: Rates | null; error?: string }> {
  const cached = ratesMem ?? (await load<Rates | null>(RATES_KEY, null));
  if (!force && cached && Date.now() - cached.at < TTL) { ratesMem = cached; return { rates: cached }; }
  try {
    const r = await getJson<{ result: string; base_code: string; rates: Record<string, number>; time_last_update_unix?: number }>('https://open.er-api.com/v6/latest/AOA', { ttlMs: 0, timeoutMs: 15000 });
    if (r.result !== 'success' || !r.rates) throw new Error('resposta inválida');
    const out: Rates = { base: r.base_code || 'AOA', rates: r.rates, at: Date.now(), source: 'ExchangeRate-API (open.er-api.com)' };
    ratesMem = out; await save(RATES_KEY, out);
    return { rates: out };
  } catch {
    try {
      const f = await getJson<{ base: string; rates: Record<string, number> }>('https://api.frankfurter.app/latest?from=EUR&to=USD,BRL,GBP,ZAR,CHF,CNY', { ttlMs: 0, timeoutMs: 15000 });
      const out: Rates = { base: 'EUR', rates: { ...f.rates, EUR: 1 }, at: Date.now(), source: 'Frankfurter (Banco Central Europeu), sem kwanza' };
      ratesMem = out; await save(RATES_KEY, out);
      return { rates: out, error: 'A fonte principal falhou. Sem taxa para o kwanza até voltar a ligação.' };
    } catch {
      if (cached) { ratesMem = { ...cached, stale: true }; return { rates: ratesMem, error: 'Sem ligação. A mostrar as últimas taxas guardadas.' }; }
      return { rates: null, error: 'Sem ligação às taxas de câmbio. Verifique a internet e tente de novo.' };
    }
  }
}

/** Converte entre moedas com as taxas guardadas. Devolve null se faltar a taxa. */
export function convert(v: number, from: string, to: string, r: Rates | null): number | null {
  if (from === to) return v;
  if (!r) return null;
  const a = from === r.base ? 1 : r.rates[from];
  const b = to === r.base ? 1 : r.rates[to];
  if (!a || !b) return null;
  return (v / a) * b;
}

export function useRates() {
  const [rates, setRates] = useState<Rates | null>(ratesMem);
  const [error, setError] = useState<string | undefined>();
  const [loadingR, setLoading] = useState(false);
  const refresh = async (force = false) => {
    setLoading(true);
    const r = await getRates(force);
    setRates(r.rates); setError(r.error); setLoading(false);
  };
  useEffect(() => { refresh(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { rates, error, loading: loadingR, refresh };
}

/** Valor de um movimento na moeda principal, ou null sem taxa. */
export function txInBase(t: Tx, accounts: Account[], base: string, r: Rates | null) {
  const a = accounts.find((x) => x.id === t.accountId);
  return convert(t.amount, a?.currency ?? base, base, r);
}
