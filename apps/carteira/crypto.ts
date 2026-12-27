import { useEffect, useState } from 'react';
import { getJson, HttpError, qs } from '@nothing/core/http';
import { load, save } from '@nothing/core/storage';
import { cached, cooldown, spacer } from '@nothing/services/net/net';

/*
 * Cripto na Carteira: só acompanhamento de preços e registo manual de quantidades.
 * CoinGecko, API pública (plano Demo sem chave, poucos pedidos por minuto): cache de 5 minutos e pausa após um 429.
 * Não há compra, venda, ligação a corretoras nem carteiras.
 */

const CG = 'https://api.coingecko.com/api/v3';
const space = spacer(2500);
const pause = cooldown('CoinGecko');
const TTL = 5 * 60000;

export type Fiat = 'AOA' | 'USD' | 'EUR';
export const FIATS: Fiat[] = ['AOA', 'USD', 'EUR'];

export type Coin = { id: string; symbol: string; name: string; image?: string };
/** Lista curta para escolher sem pesquisar. */
export const POPULAR: Coin[] = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' }, { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' }, { id: 'tether', symbol: 'USDT', name: 'Tether' },
  { id: 'usd-coin', symbol: 'USDC', name: 'USDC' }, { id: 'binancecoin', symbol: 'BNB', name: 'BNB' }, { id: 'solana', symbol: 'SOL', name: 'Solana' },
  { id: 'ripple', symbol: 'XRP', name: 'XRP' }, { id: 'cardano', symbol: 'ADA', name: 'Cardano' }, { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
  { id: 'tron', symbol: 'TRX', name: 'TRON' }, { id: 'litecoin', symbol: 'LTC', name: 'Litecoin' }, { id: 'the-open-network', symbol: 'TON', name: 'Toncoin' },
];

export type Quote = {
  id: string; symbol: string; name: string; image?: string;
  price: Partial<Record<Fiat, number>>; change24h?: number; spark: number[]; updatedAt: number;
};

async function cg<T>(path: string, p: Record<string, string | number>): Promise<T> {
  pause.check();
  try {
    return await space(() => getJson<T>(`${CG}${path}?${qs(p)}`, { ttlMs: 0, timeoutMs: 15000, retries: 0 }));
  } catch (e) {
    pause.hit(e, 90000);
    if (e instanceof HttpError && e.status === 429) throw new HttpError('O CoinGecko atingiu o limite de pedidos gratuitos. Os preços voltam daqui a um minuto ou dois.', 429);
    throw e;
  }
}

export const quotesKey = (ids: string[]) => `crypto:quotes:${[...ids].sort().join(',')}`;

/** Preços em AOA, USD e EUR, variação de 24 h e linha dos últimos 7 dias. */
export async function quotes(ids: string[]): Promise<Quote[]> {
  if (!ids.length) return [];
  return cached(quotesKey(ids), TTL, async () => {
    const list = ids.join(',');
    const markets = await cg<{ id: string; symbol: string; name: string; image?: string; current_price?: number; price_change_percentage_24h?: number | null; sparkline_in_7d?: { price?: number[] }; last_updated?: string }[]>(
      '/coins/markets', { vs_currency: 'usd', ids: list, sparkline: 'true', price_change_percentage: '24h', per_page: 50 });
    // O kwanza só existe no /simple/price.
    const simple = await cg<Record<string, Partial<Record<'aoa' | 'usd' | 'eur', number>>>>('/simple/price', { ids: list, vs_currencies: 'aoa,usd,eur' }).catch(() => ({} as Record<string, Partial<Record<'aoa' | 'usd' | 'eur', number>>>));
    return markets.map((m) => {
      const s = simple[m.id] ?? {};
      return {
        id: m.id, symbol: m.symbol.toUpperCase(), name: m.name, image: m.image?.startsWith('https://') ? m.image : undefined,
        price: { USD: s.usd ?? m.current_price, EUR: s.eur, AOA: s.aoa }, change24h: m.price_change_percentage_24h ?? undefined,
        spark: (m.sparkline_in_7d?.price ?? []).filter((x) => isFinite(x)), updatedAt: m.last_updated ? Date.parse(m.last_updated) || Date.now() : Date.now(),
      };
    }).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  });
}

/** Procura moedas pelo nome ou símbolo. */
export async function searchCoins(term: string): Promise<Coin[]> {
  return cached(`crypto:search:${term.toLowerCase()}`, 24 * 3600000, async () => {
    const r = await cg<{ coins?: { id: string; name: string; symbol: string; thumb?: string; market_cap_rank?: number | null }[] }>('/search', { query: term });
    return (r.coins ?? []).slice(0, 15).map((c) => ({ id: c.id, name: c.name, symbol: c.symbol.toUpperCase(), image: c.thumb?.startsWith('https://') ? c.thumb : undefined }));
  });
}

// ---- lista escolhida e quantidades registadas à mão

type CryptoState = { watch: Coin[]; holdings: Record<string, number>; fiat: Fiat };
const KEY = 'wallet:crypto';
let state: CryptoState = { watch: POPULAR.slice(0, 3), holdings: {}, fiat: 'AOA' };
let ready = false;
let loading: Promise<void> | null = null;
const subs = new Set<(s: CryptoState) => void>();

function ensure() {
  if (ready) return Promise.resolve();
  loading ??= load<CryptoState | null>(KEY, null).then((s) => { if (s?.watch) state = { ...state, ...s }; ready = true; subs.forEach((f) => f(state)); });
  return loading;
}
function emit(next: Partial<CryptoState>) {
  state = { ...state, ...next };
  save(KEY, state);
  subs.forEach((f) => f(state));
}

export function useCrypto() {
  const [s, setS] = useState(state);
  const [ok, setOk] = useState(ready);
  useEffect(() => {
    const f = (x: CryptoState) => { setS(x); setOk(true); };
    subs.add(f);
    ensure().then(() => { setS(state); setOk(true); });
    return () => { subs.delete(f); };
  }, []);
  return { ...s, ready: ok };
}

export const addCoin = (c: Coin) => { if (!state.watch.some((x) => x.id === c.id) && state.watch.length < 20) emit({ watch: [...state.watch, c] }); };
export function removeCoin(id: string) {
  const holdings = { ...state.holdings };
  delete holdings[id];
  emit({ watch: state.watch.filter((x) => x.id !== id), holdings });
}
export function setHolding(id: string, amount: number | null) {
  const holdings = { ...state.holdings };
  if (amount && amount > 0) holdings[id] = amount; else delete holdings[id];
  emit({ holdings });
}
export const setFiat = (fiat: Fiat) => emit({ fiat });

/** Lê uma quantidade de cripto: aceita até 8 casas decimais, com vírgula ou ponto. */
export function parseQty(s: string): number | null {
  const t = s.replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return isFinite(n) && n >= 0 ? Math.round(n * 1e8) / 1e8 : null;
}
export const qtyLabel = (n: number) => String(n).replace('.', ',');
