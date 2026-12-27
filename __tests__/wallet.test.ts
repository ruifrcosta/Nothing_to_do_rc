/// <reference types="jest" />
import { balanceOf, convert, money, parseAmount, symOf, txInBase, upsert, type Account, type Rates, type Tx } from '@nothing/app-carteira/store';

const acc = (p: Partial<Account> = {}): Account => ({ id: 'a', name: 'Dinheiro', type: 'dinheiro', currency: 'AOA', opening: 0, ...p });
const tx = (p: Partial<Tx>): Tx => ({ id: Math.random().toString(36), type: 'despesa', accountId: 'a', amount: 0, category: 'Outros', note: '', date: '2026-12-01', createdAt: 0, ...p });

describe('Carteira: valores', () => {
  test('formata com espaço nos milhares e vírgula decimal', () => {
    expect(money(12345.5, 'AOA')).toBe('12 345,50 Kz');
    expect(money(-50, 'EUR')).toBe('-50,00 €');
    expect(money(20, 'USD', { sign: true })).toBe('+20,00 US$');
    expect(money(1234567, 'AOA')).toBe('1 234 567 Kz');
    expect(money(10, 'XYZ')).toBe('10,00 XYZ');
  });

  test('lê valores escritos de várias formas', () => {
    expect(parseAmount('1 234,50')).toBe(1234.5);
    expect(parseAmount('1234.50')).toBe(1234.5);
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1,234.56')).toBe(1234.56);
    expect(parseAmount('10,005')).toBe(10.01);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
  });

  test('símbolo da moeda', () => {
    expect(symOf('AOA')).toBe('Kz');
    expect(symOf('ABC')).toBe('ABC');
  });
});

describe('Carteira: saldos', () => {
  test('soma receitas, subtrai despesas e trata transferências', () => {
    const a = acc({ id: 'a', opening: 1000 });
    const b = acc({ id: 'b', opening: 0, currency: 'USD' });
    const txs = [
      tx({ type: 'receita', amount: 500 }),
      tx({ type: 'despesa', amount: 200.25 }),
      tx({ type: 'transferencia', amount: 300, toAccountId: 'b', toAmount: 0.33 }),
      tx({ type: 'transferencia', accountId: 'b', toAccountId: 'a', amount: 0.1 }),
    ];
    expect(balanceOf(a, txs)).toBe(1000 + 500 - 200.25 - 300 + 0.1);
    expect(balanceOf(b, txs)).toBe(0.23);
  });

  test('arredonda a cêntimos', () => {
    expect(balanceOf(acc({ opening: 0.1 }), [tx({ type: 'receita', amount: 0.2 })])).toBe(0.3);
  });
});

describe('Carteira: câmbio', () => {
  const r: Rates = { base: 'AOA', rates: { USD: 0.0011, EUR: 0.001 }, at: 0, source: 'teste' };
  test('converte pela moeda base', () => {
    expect(convert(1000, 'AOA', 'USD', r)).toBeCloseTo(1.1);
    expect(convert(1, 'USD', 'AOA', r)).toBeCloseTo(909.09, 1);
    expect(convert(1, 'EUR', 'USD', r)).toBeCloseTo(1.1);
  });
  test('mesma moeda não precisa de taxa', () => {
    expect(convert(5, 'EUR', 'EUR', null)).toBe(5);
  });
  test('sem taxa devolve null', () => {
    expect(convert(5, 'AOA', 'USD', null)).toBeNull();
    expect(convert(5, 'AOA', 'BRL', r)).toBeNull();
  });
  test('movimento na moeda principal', () => {
    const accounts = [acc({ id: 'u', currency: 'USD' })];
    expect(txInBase(tx({ accountId: 'u', amount: 1.1 }), accounts, 'AOA', r)).toBeCloseTo(1000);
    expect(txInBase(tx({ accountId: 'x', amount: 7 }), accounts, 'AOA', r)).toBe(7);
  });
});

describe('upsert', () => {
  test('substitui pelo id ou junta no início', () => {
    const l = [{ id: '1', v: 1 }, { id: '2', v: 2 }];
    expect(upsert(l, { id: '2', v: 9 })).toEqual([{ id: '1', v: 1 }, { id: '2', v: 9 }]);
    expect(upsert(l, { id: '3', v: 3 })[0]).toEqual({ id: '3', v: 3 });
  });
});
