import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Screen, SearchField, SectionTitle, Sheet, T, alerta } from '@nothing/ui/componentes';
import { useUndo } from '@nothing/services/undo';
import { exportAndOffer, tableHtml } from '@nothing/services/pdf/native';
import { Bars, DateField, Group, HBars, Labeled, Line, Progress, addMonths, fmtDateTime, fmtDay, monthKey, monthLabel, MES_CURTO, todayISO, uid } from '@nothing/services/productivity/shared';
import {
  ACCOUNT_LABEL, CURRENCIES, EXPENSE_CATS, INCOME_CATS, balanceOf, convert, getWallet, money, newTx, parseAmount, recordBill, removeAccount, removeBill,
  removeTx, saveAccount, saveBill, saveTx, setBase, setBudget, txInBase, useRates, useWallet,
  type Account, type AccountType, type Bill, type Rates, type Tx, type TxType,
} from './store';
import { CryptoScreen } from './cryptoUi';
import { CartaoScreen, CartoesScreen, useCartoes } from './cartoes';
import { ordenarCartoes } from './codigos';
import './tools';
import './metrics';

const TRACKING = 'Registo pessoal. A Carteira não liga a bancos, não faz pagamentos nem investimentos.';
const TYPE_LABEL: Record<TxType, string> = { despesa: 'Despesa', receita: 'Receita', transferencia: 'Transferência' };

function signed(t: Tx, cur: string) {
  if (t.type === 'transferencia') return money(t.amount, cur);
  return money(t.type === 'receita' ? t.amount : -t.amount, cur, { sign: true });
}

/** Totais do mês na moeda principal. */
function monthTotals(txs: Tx[], accounts: Account[], base: string, rates: Rates | null, key: string) {
  let income = 0; let expense = 0; let missing = 0;
  const byCat: Record<string, number> = {};
  for (const t of txs) {
    if (monthKey(t.date) !== key || t.type === 'transferencia') continue;
    const v = txInBase(t, accounts, base, rates);
    if (v == null) { missing++; continue; }
    if (t.type === 'receita') income += v;
    else { expense += v; byCat[t.category] = (byCat[t.category] ?? 0) + v; }
  }
  return { income, expense, byCat, missing };
}

function TxLines({ items, accounts }: { items: Tx[]; accounts: Account[] }) {
  const { go } = useNav();
  const { theme } = useTheme();
  const undo = useUndo();
  const del = (t: Tx) => { const r = removeTx(t.id); if (r) undo.show('Movimento apagado.', () => saveTx(r)); };
  return (
    <>
      {undo.bar}
      <Group>
        {items.map((t, i) => {
          const a = accounts.find((x) => x.id === t.accountId);
          const to = t.toAccountId ? accounts.find((x) => x.id === t.toAccountId) : undefined;
          const cur = a?.currency ?? 'AOA';
          return (
            <Line key={t.id} last={i === items.length - 1}
              title={t.type === 'transferencia' ? `${a?.name ?? 'Conta'} para ${to?.name ?? 'conta'}` : t.note || t.category}
              subtitle={[t.type === 'transferencia' ? 'Transferência' : t.note ? t.category : '', a && t.type !== 'transferencia' ? a.name : '', fmtDay(t.date)].filter(Boolean).join(', ')}
              right={<T size={15} weight="700" style={{ color: t.type === 'receita' ? theme.accent : theme.ink }}>{signed(t, cur)}</T>}
              onPress={() => go('wallet', 'movimento', { id: t.id })} onLongPress={() => del(t)} />
          );
        })}
      </Group>
    </>
  );
}

function WalletHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWallet();
  const r = useRates();
  const cartoes = useCartoes();
  const base = w.prefs.base;
  const today = todayISO();
  const mk = monthKey(today);

  const worth = useMemo(() => {
    let total = 0; const missing: string[] = [];
    for (const a of w.accounts) {
      const v = convert(balanceOf(a, w.txs), a.currency, base, r.rates);
      if (v == null) missing.push(a.currency); else total += v;
    }
    return { total, missing: [...new Set(missing)] };
  }, [w.accounts, w.txs, base, r.rates]);
  const m = useMemo(() => monthTotals(w.txs, w.accounts, base, r.rates, mk), [w.txs, w.accounts, base, r.rates, mk]);
  const recent = useMemo(() => [...w.txs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 8), [w.txs]);
  const dueBills = useMemo(() => w.bills.filter((b) => b.lastPaid !== mk).sort((a, b) => a.day - b.day), [w.bills, mk]);
  const budgets = Object.entries(w.budgets).map(([cat, limit]) => ({ cat, limit, spent: m.byCat[cat] ?? 0 })).sort((a, b) => b.spent / b.limit - a.spent / a.limit);

  if (!w.ready) return <Screen title="Carteira"><Loading /></Screen>;
  return (
    <Screen title="Carteira" onRefresh={() => r.refresh(true)} refreshing={r.loading}>
      <Card tone="invert">
        <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>{`Património em ${base}`}</T>
        <Dot size={36} numberOfLines={1} adjustsFontSizeToFit color={theme.onInvert} style={{ marginTop: 4 }}>{money(worth.total, base)}</Dot>
        {worth.missing.length > 0 && <T size={12} style={{ color: theme.accent, marginTop: 4 }}>{`Sem taxa para ${worth.missing.join(', ')}: essas contas não entram no total.`}</T>}
        <View style={{ flexDirection: 'row', gap: 20, marginTop: 16 }}>
          <View><T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>{`Entradas em ${MES_CURTO[parseInt(mk.slice(5), 10) - 1]}`}</T><T size={16} weight="700" style={{ color: theme.onInvert }}>{money(m.income, base)}</T></View>
          <View><T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>Saídas</T><T size={16} weight="700" style={{ color: theme.accent }}>{money(m.expense, base)}</T></View>
        </View>
      </Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="accent" label="Nova despesa" onPress={() => go('wallet', 'movimento', { type: 'despesa' })} style={{ flex: 1 }} />
        <Button kind="ghost" label="Nova receita" onPress={() => go('wallet', 'movimento', { type: 'receita' })} style={{ flex: 1 }} />
      </View>
      <T size={12} muted>{TRACKING}</T>

      {cartoes.length > 0 && (
        <>
          <SectionTitle action={<Button kind="ghost" label="Todos" onPress={() => go('wallet', 'cartoes')} />}>Cartões de cliente</SectionTitle>
          <Chips>{ordenarCartoes(cartoes).slice(0, 6).map((c) => <Chip key={c.id} label={c.nome} onPress={() => go('wallet', 'cartao', { id: c.id })} />)}</Chips>
        </>
      )}

      {dueBills.length > 0 && (
        <>
          <SectionTitle>Despesas fixas por registar</SectionTitle>
          <Group>
            {dueBills.slice(0, 4).map((b, i) => {
              const a = w.accounts.find((x) => x.id === b.accountId);
              const late = parseInt(today.slice(8), 10) > b.day;
              return (
                <Line key={b.id} last={i === Math.min(3, dueBills.length - 1)} title={b.name} subtitle={`Dia ${b.day}${late ? ', já passou' : ''}, ${a?.name ?? 'conta'}`}
                  right={<T size={15} weight="700" style={{ color: late ? theme.accent : theme.ink }}>{money(b.amount, a?.currency ?? base)}</T>}
                  onPress={() => go('wallet', 'fixas')} />
              );
            })}
          </Group>
        </>
      )}

      <SectionTitle action={<Button kind="ghost" label="Nova conta" onPress={() => go('wallet', 'conta', {})} />}>Contas</SectionTitle>
      {!w.accounts.length ? <EmptyState title="Sem contas" hint="Crie uma conta para o dinheiro, o banco ou o dinheiro móvel." action={{ label: 'Criar conta', onPress: () => go('wallet', 'conta', {}) }} /> : (
        <Group>
          {w.accounts.map((a, i) => {
            const bal = balanceOf(a, w.txs);
            const conv = a.currency !== base ? convert(bal, a.currency, base, r.rates) : null;
            return (
              <Line key={a.id} last={i === w.accounts.length - 1} title={a.name} subtitle={conv != null ? `${ACCOUNT_LABEL[a.type]}, cerca de ${money(conv, base)}` : ACCOUNT_LABEL[a.type]}
                right={<T size={15} weight="700">{money(bal, a.currency)}</T>} onPress={() => go('wallet', 'movimentos', { account: a.id })} onLongPress={() => go('wallet', 'conta', { id: a.id })} />
            );
          })}
        </Group>
      )}

      {budgets.length > 0 && (
        <>
          <SectionTitle action={<Button kind="ghost" label="Editar" onPress={() => go('wallet', 'orcamentos')} />}>{`Orçamentos de ${monthLabel(mk).split(' ')[0]}`}</SectionTitle>
          <Group>
            {budgets.slice(0, 4).map((b, i) => (
              <View key={b.cat} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: i === Math.min(3, budgets.length - 1) ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T size={15} weight="600">{b.cat}</T>
                  <T size={13} muted>{`${money(b.spent, base, { decimals: 0 })} de ${money(b.limit, base, { decimals: 0 })}`}</T>
                </View>
                <Progress value={b.spent / b.limit} over={b.spent > b.limit} />
              </View>
            ))}
          </Group>
        </>
      )}

      <SectionTitle action={w.txs.length ? <Button kind="ghost" label="Ver todos" onPress={() => go('wallet', 'movimentos')} /> : undefined}>Movimentos recentes</SectionTitle>
      {recent.length ? <TxLines items={recent} accounts={w.accounts} /> : <EmptyState title="Ainda sem movimentos" hint="Registe uma despesa ou uma receita para começar a ver para onde vai o dinheiro." />}

      <SectionTitle>Mais</SectionTitle>
      <Group>
        <Line title="Cartões de cliente" subtitle={cartoes.length ? `${cartoes.length} ${cartoes.length === 1 ? 'cartão' : 'cartões'} com código para mostrar na caixa` : 'Supermercado, farmácia, ginásio: o código no telefone'} onPress={() => go('wallet', 'cartoes')} />
        <Line title="Orçamentos" subtitle="Limite mensal por categoria" onPress={() => go('wallet', 'orcamentos')} />
        <Line title="Despesas fixas" subtitle="Renda, propinas, internet e outras de todos os meses" onPress={() => go('wallet', 'fixas')} />
        <Line title="Relatórios" subtitle="Gastos por categoria, mês a mês, exportar" onPress={() => go('wallet', 'relatorios')} />
        <Line title="Cripto" subtitle="Preços em kwanzas, dólares e euros, e as suas quantidades" onPress={() => go('wallet', 'cripto')} />
        <Line last title="Câmbio e moeda principal" subtitle={r.rates ? `Taxas de ${fmtDateTime(r.rates.at)}` : 'Converter e escolher a moeda do total'} onPress={() => go('wallet', 'cambio')} />
      </Group>
      {!!r.error && <T size={12} muted>{r.error}</T>}
      {r.rates && <Attribution>{`Taxas: ${r.rates.source}, actualizadas ${fmtDateTime(r.rates.at)}. Valores indicativos.`}</Attribution>}
    </Screen>
  );
}

function TxScreen({ params }: ScreenProps) {
  const w = useWallet();
  const { back } = useNav();
  if (!w.ready) return <Screen title="Movimento"><Loading /></Screen>;
  const existing = params.id ? w.txs.find((t) => t.id === params.id) : undefined;
  if (params.id && !existing) return <Screen title="Movimento"><EmptyState title="Movimento não encontrado" hint="Pode ter sido apagado." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  if (!w.accounts.length) return <Screen title="Movimento"><EmptyState title="Crie primeiro uma conta" hint="Os movimentos ficam associados a uma conta." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const type: TxType = params.type ?? 'despesa';
  return <TxForm initial={existing ?? newTx({ type, category: type === 'receita' ? 'Salário' : 'Alimentação', accountId: params.account ?? w.accounts[0].id })} isNew={!existing} />;
}

function TxForm({ initial, isNew }: { initial: Tx; isNew: boolean }) {
  const { theme } = useTheme();
  const { back } = useNav();
  const w = useWallet();
  const r = useRates();
  const [t, setT] = useState<Tx>(initial);
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount).replace('.', ',') : '');
  const [toAmount, setToAmount] = useState(initial.toAmount ? String(initial.toAmount).replace('.', ',') : '');
  const set = (p: Partial<Tx>) => setT((c) => ({ ...c, ...p }));
  const acc = w.accounts.find((a) => a.id === t.accountId);
  const toAcc = t.toAccountId ? w.accounts.find((a) => a.id === t.toAccountId) : undefined;
  const diffCur = t.type === 'transferencia' && acc && toAcc && acc.currency !== toAcc.currency;
  const cats = t.type === 'receita' ? INCOME_CATS : EXPENSE_CATS;
  const v = parseAmount(amount);
  const suggestion = diffCur && v ? convert(v, acc!.currency, toAcc!.currency, r.rates) : null;

  const commit = () => {
    if (!v) { alerta('Falta o valor', 'Escreva um valor maior do que zero.'); return; }
    if (t.type === 'transferencia' && (!t.toAccountId || t.toAccountId === t.accountId)) { alerta('Falta a conta de destino', 'Escolha uma conta diferente da de origem.'); return; }
    let ta: number | null = null;
    if (diffCur) {
      ta = parseAmount(toAmount) ?? (suggestion ? Math.round(suggestion * 100) / 100 : null);
      if (!ta) { alerta('Falta o valor recebido', `Escreva quanto entrou na conta ${toAcc!.name}, em ${toAcc!.currency}.`); return; }
    }
    saveTx({ ...t, amount: v, toAmount: ta, category: t.type === 'transferencia' ? 'Transferência' : t.category, toAccountId: t.type === 'transferencia' ? t.toAccountId : null });
    back();
  };
  const del = () => alerta('Apagar movimento?', 'O saldo da conta volta a ser calculado sem este movimento.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { removeTx(t.id); back(); } },
  ]);
  return (
    <Screen title={isNew ? TYPE_LABEL[t.type] : 'Movimento'}>
      <Chips>{(['despesa', 'receita', 'transferencia'] as TxType[]).map((k) => (
        <Chip key={k} label={TYPE_LABEL[k]} active={t.type === k} onPress={() => set({ type: k, category: k === 'receita' ? 'Salário' : k === 'despesa' ? 'Alimentação' : 'Transferência', toAccountId: k === 'transferencia' ? w.accounts.find((a) => a.id !== t.accountId)?.id ?? null : null })} />
      ))}</Chips>
      <Labeled label={`Valor em ${acc?.currency ?? ''}`}>
        <Field value={amount} onChangeText={setAmount} placeholder="0,00" keyboardType="decimal-pad" autoFocus={isNew} style={{ fontSize: 30, minHeight: 68, fontWeight: '700', color: t.type === 'receita' ? theme.accent : theme.ink }} accessibilityLabel="Valor" />
      </Labeled>
      <Labeled label={t.type === 'transferencia' ? 'De' : 'Conta'}>
        <Chips>{w.accounts.map((a) => <Chip key={a.id} label={`${a.name} (${a.currency})`} active={t.accountId === a.id} onPress={() => set({ accountId: a.id })} />)}</Chips>
      </Labeled>
      {t.type === 'transferencia' && (
        <Labeled label="Para">
          <Chips>{w.accounts.filter((a) => a.id !== t.accountId).map((a) => <Chip key={a.id} label={`${a.name} (${a.currency})`} active={t.toAccountId === a.id} onPress={() => set({ toAccountId: a.id })} />)}</Chips>
          {w.accounts.length < 2 && <T size={13} muted>Crie uma segunda conta para fazer transferências entre contas.</T>}
        </Labeled>
      )}
      {diffCur && (
        <Labeled label={`Valor recebido em ${toAcc!.currency}`}>
          <Field value={toAmount} onChangeText={setToAmount} placeholder={suggestion ? money(suggestion, toAcc!.currency) : '0,00'} keyboardType="decimal-pad" accessibilityLabel="Valor recebido" />
          {suggestion != null && <T size={12} muted>{`Pela taxa do dia seria cerca de ${money(suggestion, toAcc!.currency)}. Deixe vazio para usar este valor.`}</T>}
        </Labeled>
      )}
      {t.type !== 'transferencia' && (
        <Labeled label="Categoria">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {cats.map((c) => <Chip key={c} label={c} active={t.category === c} onPress={() => set({ category: c })} />)}
          </View>
        </Labeled>
      )}
      <Labeled label="Data"><DateField label="Data" value={t.date} onChange={(d) => set({ date: d ?? todayISO() })} /></Labeled>
      <Labeled label="Descrição"><Field value={t.note} onChangeText={(x) => set({ note: x })} placeholder="Por exemplo, mercado do bairro" accessibilityLabel="Descrição" /></Labeled>
      <Button kind="accent" label="Guardar" onPress={commit} style={{ marginTop: 8 }} />
      {!isNew && <Button kind="ghost" label="Apagar" onPress={del} />}
    </Screen>
  );
}

function TxList({ params }: ScreenProps) {
  const w = useWallet();
  const [q, setQ] = useRouteState('q', (params.q as string) ?? '');
  const [type, setType] = useRouteState<TxType | ''>('type', '');
  const [account, setAccount] = useRouteState<string>('account', (params.account as string) ?? '');
  const [cat, setCat] = useRouteState<string>('cat', '');
  const [month, setMonth] = useRouteState<string>('month', '');
  const list = useMemo(() => w.txs.filter((t) =>
    (!type || t.type === type) && (!account || t.accountId === account || t.toAccountId === account) && (!cat || t.category === cat) && (!month || monthKey(t.date) === month) &&
    (!q || `${t.note} ${t.category} ${String(t.amount).replace('.', ',')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt), [w.txs, q, type, account, cat, month]);
  const cats = useMemo(() => [...new Set(w.txs.map((t) => t.category))].sort(), [w.txs]);
  const groups = useMemo(() => {
    const m: { key: string; items: Tx[] }[] = [];
    for (const t of list.slice(0, 400)) { const k = monthKey(t.date); const g = m[m.length - 1]; if (g?.key === k) g.items.push(t); else m.push({ key: k, items: [t] }); }
    return m;
  }, [list]);
  const acc = w.accounts.find((a) => a.id === account);
  return (
    <Screen title={acc ? acc.name : 'Movimentos'}>
      {acc && <T muted>{`Saldo: ${money(balanceOf(acc, w.txs), acc.currency)}`}</T>}
      <SearchField placeholder="Procurar por descrição, categoria ou valor" value={q} onChangeText={setQ} onSubmit={setQ} />
      <Chips>
        <Chip label="Todos" active={!type} onPress={() => setType('')} />
        {(['despesa', 'receita', 'transferencia'] as TxType[]).map((k) => <Chip key={k} label={TYPE_LABEL[k]} active={type === k} onPress={() => setType(type === k ? '' : k)} />)}
      </Chips>
      <Chips>
        <Chip label="Todos os meses" active={!month} onPress={() => setMonth('')} />
        {Array.from({ length: 6 }, (_, i) => monthKey(addMonths(todayISO(), -i))).map((k) => <Chip key={k} label={monthLabel(k)} active={month === k} onPress={() => setMonth(month === k ? '' : k)} />)}
      </Chips>
      {w.accounts.length > 1 && (
        <Chips>
          <Chip label="Todas as contas" active={!account} onPress={() => setAccount('')} />
          {w.accounts.map((a) => <Chip key={a.id} label={a.name} active={account === a.id} onPress={() => setAccount(account === a.id ? '' : a.id)} />)}
        </Chips>
      )}
      {cats.length > 1 && (
        <Chips>
          <Chip label="Todas as categorias" active={!cat} onPress={() => setCat('')} />
          {cats.map((c) => <Chip key={c} label={c} active={cat === c} onPress={() => setCat(cat === c ? '' : c)} />)}
        </Chips>
      )}
      {!list.length && (w.txs.length
        ? <EmptyState title="Nenhum movimento encontrado" hint="Experimente outra palavra ou retire um filtro." action={{ label: 'Limpar filtros', onPress: () => { setQ(''); setType(''); setAccount(''); setCat(''); setMonth(''); } }} />
        : <EmptyState title="Ainda sem movimentos" hint="Os movimentos registados aparecem aqui, do mais recente para o mais antigo." />)}
      {groups.map((g) => (
        <View key={g.key} style={{ gap: 12 }}>
          <SectionTitle>{monthLabel(g.key)}</SectionTitle>
          <TxLines items={g.items} accounts={w.accounts} />
        </View>
      ))}
      {list.length > 400 && <T size={12} muted>A mostrar os 400 mais recentes. Use os filtros para ver os outros.</T>}
      {list.length > 0 && <T size={12} muted>Mantenha um movimento premido para o apagar.</T>}
    </Screen>
  );
}

function AccountScreen({ params }: ScreenProps) {
  const w = useWallet();
  const { back } = useNav();
  if (!w.ready) return <Screen title="Conta"><Loading /></Screen>;
  const existing = params.id ? w.accounts.find((a) => a.id === params.id) : undefined;
  return <AccountForm initial={existing ?? { id: uid(), name: '', type: 'banco', currency: w.prefs.base, opening: 0 }} isNew={!existing} back={back} count={existing ? w.txs.filter((t) => t.accountId === existing.id || t.toAccountId === existing.id).length : 0} />;
}

function AccountForm({ initial, isNew, back, count }: { initial: Account; isNew: boolean; back: () => void; count: number }) {
  const [a, setA] = useState(initial);
  const [opening, setOpening] = useState(initial.opening ? String(initial.opening).replace('.', ',') : '');
  const commit = () => {
    if (!a.name.trim()) { alerta('Falta o nome', 'Dê um nome à conta, por exemplo BAI ou Unitel Money.'); return; }
    saveAccount({ ...a, name: a.name.trim(), opening: parseAmount(opening) ?? 0 });
    back();
  };
  const del = () => alerta(`Apagar a conta ${a.name}?`, count ? `Apaga também ${count} movimentos desta conta. Não pode ser desfeito.` : 'Não pode ser desfeito.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { removeAccount(a.id); back(); } },
  ]);
  return (
    <Screen title={isNew ? 'Nova conta' : 'Conta'}>
      <Labeled label="Nome"><Field value={a.name} onChangeText={(x) => setA({ ...a, name: x })} placeholder="Por exemplo, BAI ou Unitel Money" autoFocus={isNew} accessibilityLabel="Nome da conta" /></Labeled>
      <Labeled label="Tipo">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(Object.keys(ACCOUNT_LABEL) as AccountType[]).map((k) => <Chip key={k} label={ACCOUNT_LABEL[k]} active={a.type === k} onPress={() => setA({ ...a, type: k })} />)}
        </View>
      </Labeled>
      <Labeled label="Moeda">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CURRENCIES.map((c) => <Chip key={c.code} label={`${c.code}, ${c.name}`} active={a.currency === c.code} onPress={() => setA({ ...a, currency: c.code })} />)}
        </View>
      </Labeled>
      <Labeled label="Saldo inicial"><Field value={opening} onChangeText={setOpening} placeholder="0,00" keyboardType="decimal-pad" accessibilityLabel="Saldo inicial" /></Labeled>
      <T size={12} muted>O saldo é calculado a partir do saldo inicial e dos movimentos que registar. Nada é lido do banco.</T>
      <Button kind="accent" label="Guardar" onPress={commit} />
      {!isNew && <Button kind="ghost" label="Apagar conta" onPress={del} />}
    </Screen>
  );
}

function BudgetsScreen() {
  const { theme } = useTheme();
  const w = useWallet();
  const r = useRates();
  const base = w.prefs.base;
  const mk = monthKey(todayISO());
  const m = monthTotals(w.txs, w.accounts, base, r.rates, mk);
  const [edit, setEdit] = useState<string | null>(null);
  const [val, setVal] = useState('');
  const totalLimit = Object.values(w.budgets).reduce((a, b) => a + b, 0);
  const totalSpent = Object.keys(w.budgets).reduce((a, c) => a + (m.byCat[c] ?? 0), 0);
  return (
    <Screen title="Orçamentos">
      <Card>
        <T size={13} muted>{`${monthLabel(mk)}, em ${base}`}</T>
        <Dot size={26} style={{ marginTop: 4 }}>{totalLimit ? `${money(totalSpent, base, { decimals: 0 })} de ${money(totalLimit, base, { decimals: 0 })}` : 'Sem limites'}</Dot>
        {totalLimit > 0 && <View style={{ marginTop: 12 }}><Progress value={totalSpent / totalLimit} over={totalSpent > totalLimit} /></View>}
      </Card>
      <T size={13} muted>Toque numa categoria para definir quanto quer gastar por mês. Os valores são na moeda principal.</T>
      <Group>
        {EXPENSE_CATS.map((c, i) => {
          const limit = w.budgets[c];
          const spent = m.byCat[c] ?? 0;
          return (
            <View key={c} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: i === EXPENSE_CATS.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <Line last title={c} subtitle={limit ? `${money(spent, base, { decimals: 0 })} de ${money(limit, base, { decimals: 0 })}${spent > limit ? ', acima do limite' : ''}` : spent ? `${money(spent, base, { decimals: 0 })} este mês, sem limite` : 'Sem limite'}
                onPress={() => { setEdit(c); setVal(limit ? String(limit) : ''); }} />
              {!!limit && <Progress value={spent / limit} over={spent > limit} />}
            </View>
          );
        })}
      </Group>
      <Sheet visible={!!edit} onClose={() => setEdit(null)}>
        {edit && (
          <>
            <Dot size={22}>{edit}</Dot>
            <Labeled label={`Limite mensal em ${base}`}><Field value={val} onChangeText={setVal} keyboardType="decimal-pad" placeholder="0" autoFocus accessibilityLabel="Limite mensal" /></Labeled>
            <Button kind="accent" label="Guardar" onPress={() => { setBudget(edit, parseAmount(val)); setEdit(null); }} />
            {!!w.budgets[edit] && <Button kind="ghost" label="Retirar limite" onPress={() => { setBudget(edit, null); setEdit(null); }} />}
          </>
        )}
      </Sheet>
    </Screen>
  );
}

function BillsScreen() {
  const { theme } = useTheme();
  const w = useWallet();
  const mk = monthKey(todayISO());
  const [form, setForm] = useState<Bill | null>(null);
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('');
  const openForm = (b?: Bill) => {
    const x = b ?? { id: uid(), name: '', amount: 0, accountId: w.accounts[0]?.id ?? '', category: 'Casa', day: 1 };
    setForm(x); setAmount(x.amount ? String(x.amount).replace('.', ',') : ''); setDay(String(x.day));
  };
  const commit = () => {
    if (!form) return;
    const v = parseAmount(amount);
    const d = parseInt(day, 10);
    if (!form.name.trim() || !v) { alerta('Faltam dados', 'Escreva o nome e o valor da despesa fixa.'); return; }
    if (!(d >= 1 && d <= 31)) { alerta('Dia inválido', 'Escreva um dia do mês entre 1 e 31.'); return; }
    if (!form.accountId) { alerta('Falta a conta', 'Crie uma conta primeiro.'); return; }
    saveBill({ ...form, name: form.name.trim(), amount: v, day: d });
    setForm(null);
  };
  const record = (b: Bill) => {
    const a = w.accounts.find((x) => x.id === b.accountId);
    alerta('Registar como pago?', `Regista uma despesa de ${money(b.amount, a?.currency ?? 'AOA')} na conta ${a?.name ?? ''}. Não faz nenhum pagamento.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Registar', onPress: () => { recordBill(b); } },
    ]);
  };
  const sorted = [...w.bills].sort((a, b) => a.day - b.day);
  return (
    <Screen title="Despesas fixas">
      <T size={13} muted>Despesas que se repetem todos os meses. Ao marcar como paga, a Carteira regista a despesa. Não faz nenhum pagamento.</T>
      <Button kind="accent" label="Nova despesa fixa" onPress={() => openForm()} />
      {!sorted.length && <EmptyState title="Sem despesas fixas" hint="Adicione a renda, as propinas, a internet ou o ginásio para não se esquecer." />}
      {sorted.length > 0 && (
        <Group>
          {sorted.map((b, i) => {
            const a = w.accounts.find((x) => x.id === b.accountId);
            const paid = b.lastPaid === mk;
            return (
              <Line key={b.id} last={i === sorted.length - 1} title={b.name} subtitle={`Dia ${b.day}, ${b.category}, ${a?.name ?? 'sem conta'}${paid ? ', registada este mês' : ''}`}
                right={paid ? <T size={13} muted>Registada</T> : <Button kind="ghost" label="Paga" onPress={() => record(b)} style={{ minHeight: 40 }} />}
                onPress={() => openForm(b)} />
            );
          })}
        </Group>
      )}
      <Sheet visible={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            <Dot size={22}>{w.bills.some((b) => b.id === form.id) ? 'Despesa fixa' : 'Nova despesa fixa'}</Dot>
            <Field value={form.name} onChangeText={(x) => setForm({ ...form, name: x })} placeholder="Nome, por exemplo Renda" accessibilityLabel="Nome" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 2 }}><Field value={amount} onChangeText={setAmount} placeholder="Valor" keyboardType="decimal-pad" accessibilityLabel="Valor" /></View>
              <View style={{ flex: 1 }}><Field value={day} onChangeText={setDay} placeholder="Dia" keyboardType="number-pad" maxLength={2} accessibilityLabel="Dia do mês" /></View>
            </View>
            <Chips>{w.accounts.map((a) => <Chip key={a.id} label={`${a.name} (${a.currency})`} active={form.accountId === a.id} onPress={() => setForm({ ...form, accountId: a.id })} />)}</Chips>
            <Chips>{EXPENSE_CATS.map((c) => <Chip key={c} label={c} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}</Chips>
            <Button kind="accent" label="Guardar" onPress={commit} />
            {w.bills.some((b) => b.id === form.id) && <Button kind="ghost" label="Apagar" onPress={() => { removeBill(form.id); setForm(null); }} />}
            <T size={12} muted style={{ color: theme.muted }}>Para não se esquecer, crie também um lembrete na app Tarefas com repetição mensal.</T>
          </>
        )}
      </Sheet>
    </Screen>
  );
}

function ReportsScreen() {
  const w = useWallet();
  const r = useRates();
  const base = w.prefs.base;
  const [mk, setMk] = useRouteState('month', monthKey(todayISO()));
  const m = useMemo(() => monthTotals(w.txs, w.accounts, base, r.rates, mk), [w.txs, w.accounts, base, r.rates, mk]);
  const months = useMemo(() => Array.from({ length: 6 }, (_, i) => monthKey(addMonths(mk + '-01', i - 5))), [mk]);
  const series = useMemo(() => months.map((k) => ({ k, ...monthTotals(w.txs, w.accounts, base, r.rates, k) })), [months, w.txs, w.accounts, base, r.rates]);
  const cats = Object.entries(m.byCat).sort((a, b) => b[1] - a[1]);
  const fmt0 = (v: number) => money(v, base, { decimals: 0 });
  const short = (v: number) => (v >= 1e6 ? `${Math.round(v / 1e5) / 10} M` : v >= 1e3 ? `${Math.round(v / 100) / 10} mil` : String(Math.round(v)));
  const monthTx = w.txs.filter((t) => monthKey(t.date) === mk).sort((a, b) => a.date.localeCompare(b.date));

  const csv = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = [...w.txs].sort((a, b) => a.date.localeCompare(b.date)).map((t) => {
      const a = w.accounts.find((x) => x.id === t.accountId);
      const v = t.type === 'despesa' ? -t.amount : t.amount;
      return [t.date, TYPE_LABEL[t.type], a?.name ?? '', t.category, t.note, String(v).replace('.', ','), a?.currency ?? ''].map(esc).join(';');
    });
    const text = ['Data;Tipo;Conta;Categoria;Descrição;Valor;Moeda', ...rows].join('\n');
    Share.share({ title: 'Carteira, movimentos', message: text }).catch(() => {});
  };
  const pdf = () => {
    const rows = monthTx.map((t) => {
      const a = w.accounts.find((x) => x.id === t.accountId);
      return [fmtDay(t.date), TYPE_LABEL[t.type], t.category, t.note, a?.name ?? '', signed(t, a?.currency ?? base)];
    });
    const intro = `Entradas ${fmt0(m.income)}, saídas ${fmt0(m.expense)}, saldo do mês ${money(m.income - m.expense, base, { decimals: 0, sign: true })}. Registo pessoal, valores em ${base}.`;
    exportAndOffer(`Carteira, ${monthLabel(mk)}`, tableHtml(`Carteira, ${monthLabel(mk)}`, intro, ['Data', 'Tipo', 'Categoria', 'Descrição', 'Conta', 'Valor'], rows), 'carteira');
  };
  return (
    <Screen title="Relatórios">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button kind="ghost" label="Anterior" onPress={() => setMk(monthKey(addMonths(mk + '-01', -1)))} />
        <T weight="700">{monthLabel(mk)}</T>
        <Button kind="ghost" label="Seguinte" disabled={mk >= monthKey(todayISO())} onPress={() => setMk(monthKey(addMonths(mk + '-01', 1)))} />
      </View>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}><T size={12} muted>Entradas</T><T size={17} weight="700">{fmt0(m.income)}</T></View>
          <View style={{ flex: 1 }}><T size={12} muted>Saídas</T><T size={17} weight="700">{fmt0(m.expense)}</T></View>
          <View style={{ flex: 1 }}><T size={12} muted>Saldo</T><T size={17} weight="700">{money(m.income - m.expense, base, { decimals: 0, sign: true })}</T></View>
        </View>
        {m.missing > 0 && <T size={12} muted style={{ marginTop: 8 }}>{`${m.missing} movimentos sem taxa de câmbio ficaram de fora.`}</T>}
      </Card>
      <SectionTitle>Gastos por categoria</SectionTitle>
      {cats.length ? <Card><HBars data={cats.map(([label, value], i) => ({ label, value, mark: i === 0 }))} format={fmt0} /></Card> : <EmptyState title="Sem despesas neste mês" />}
      <SectionTitle>Saídas mês a mês</SectionTitle>
      <Card><Bars data={series.map((s) => ({ label: MES_CURTO[parseInt(s.k.slice(5), 10) - 1], value: s.expense, mark: s.k === mk }))} format={short} /></Card>
      <SectionTitle>Entradas mês a mês</SectionTitle>
      <Card><Bars data={series.map((s) => ({ label: MES_CURTO[parseInt(s.k.slice(5), 10) - 1], value: s.income, mark: s.k === mk }))} format={short} /></Card>
      <SectionTitle>Exportar</SectionTitle>
      <Group>
        <Line title="Todos os movimentos em CSV" subtitle="Para abrir numa folha de cálculo. Partilha o texto." onPress={csv} />
        <Line last title={`Relatório de ${monthLabel(mk)} em PDF`} subtitle="Fica guardado na app PDF" onPress={pdf} />
      </Group>
    </Screen>
  );
}

function RatesScreen() {
  const w = useWallet();
  const r = useRates();
  const [amount, setAmount] = useState('1000');
  const [from, setFrom] = useState(w.prefs.base === 'AOA' ? 'USD' : 'AOA');
  const [to, setTo] = useState(w.prefs.base);
  const v = parseAmount(amount);
  const out = v != null ? convert(v, from, to, r.rates) : null;
  const codes = CURRENCIES.map((c) => c.code);
  return (
    <Screen title="Câmbio" onRefresh={() => r.refresh(true)} refreshing={r.loading}>
      <Card>
        <T size={13} muted>{`${money(v ?? 0, from)} correspondem a`}</T>
        <Dot size={32} numberOfLines={1} adjustsFontSizeToFit style={{ marginTop: 4 }}>{out != null ? money(out, to) : 'Sem taxa'}</Dot>
        {r.rates && <T size={12} muted style={{ marginTop: 8 }}>{`${r.rates.source}, actualizado ${fmtDateTime(r.rates.at)}${r.rates.stale ? ', sem ligação' : ''}. Valor indicativo.`}</T>}
      </Card>
      {!!r.error && <T size={13} muted>{r.error}</T>}
      <Field value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Valor" accessibilityLabel="Valor a converter" />
      <Labeled label="De"><Chips>{codes.map((c) => <Chip key={c} label={c} active={from === c} onPress={() => setFrom(c)} />)}</Chips></Labeled>
      <Labeled label="Para"><Chips>{codes.map((c) => <Chip key={c} label={c} active={to === c} onPress={() => setTo(c)} />)}</Chips></Labeled>
      <Button kind="ghost" label="Trocar moedas" onPress={() => { setFrom(to); setTo(from); }} />
      <Button label={r.loading ? 'A actualizar' : 'Actualizar taxas'} disabled={r.loading} onPress={() => r.refresh(true)} />
      <SectionTitle>Moeda principal</SectionTitle>
      <T size={13} muted>O património, os orçamentos e os relatórios aparecem nesta moeda.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CURRENCIES.map((c) => <Chip key={c.code} label={`${c.code}, ${c.name}`} active={w.prefs.base === c.code} onPress={() => setBase(c.code)} />)}
      </View>
      {r.rates && (
        <>
          <SectionTitle>{`1 ${w.prefs.base} em outras moedas`}</SectionTitle>
          <Group>
            {codes.filter((c) => c !== w.prefs.base).map((c, i, arr) => {
              const x = convert(1, w.prefs.base, c, r.rates);
              const inv = convert(1, c, w.prefs.base, r.rates);
              return <Line key={c} last={i === arr.length - 1} title={c} subtitle={inv != null ? `1 ${c} = ${money(inv, w.prefs.base)}` : 'Sem taxa nesta fonte'} right={<T size={14} weight="600">{x != null ? x.toPrecision(4).replace('.', ',') : '-'}</T>} />;
            })}
          </Group>
        </>
      )}
      <Attribution>Taxas de câmbio: ExchangeRate-API (open.er-api.com), dados gratuitos com atribuição; recurso: Frankfurter, taxas de referência do Banco Central Europeu. Guardadas por 12 horas.</Attribution>
    </Screen>
  );
}

function WalletCard() {
  const { go } = useNav();
  const w = useWallet();
  const mk = monthKey(todayISO());
  const sameCur = w.txs.filter((t) => monthKey(t.date) === mk && t.type === 'despesa' && w.accounts.find((a) => a.id === t.accountId)?.currency === w.prefs.base);
  const spent = sameCur.reduce((a, t) => a + t.amount, 0);
  return (
    <Card onPress={() => go('wallet')}>
      <T size={12} muted weight="600">Carteira</T>
      <Dot size={24} numberOfLines={1} adjustsFontSizeToFit style={{ marginTop: 4 }}>{money(spent, w.prefs.base, { decimals: 0 })}</Dot>
      <T size={13} muted>{`gastos em ${monthLabel(mk).split(' ')[0]}`}</T>
    </Card>
  );
}

registerModule({
  id: 'wallet',
  en: { title: "Wallet", tagline: "Accounts, spending and budgets" },
  title: 'Carteira',
  glyph: 'C',
  tagline: 'Contas, gastos e orçamentos',
  order: 17,
  screens: { index: WalletHome, movimento: TxScreen, movimentos: TxList, conta: AccountScreen, orcamentos: BudgetsScreen, fixas: BillsScreen, relatorios: ReportsScreen, cambio: RatesScreen, cripto: CryptoScreen, cartoes: CartoesScreen, cartao: CartaoScreen },
  HomeCard: WalletCard,
  search: async (q) => {
    const n = q.toLowerCase();
    const w = await getWallet();
    return w.txs.filter((t) => `${t.note} ${t.category}`.toLowerCase().includes(n)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)
      .map((t) => {
        const a = w.accounts.find((x) => x.id === t.accountId);
        return { id: t.id, moduleId: 'wallet', title: t.note || t.category, subtitle: `${signed(t, a?.currency ?? w.prefs.base)}, ${fmtDay(t.date)}`, screen: 'movimento', params: { id: t.id } };
      });
  },
  sources: [
    { name: 'ExchangeRate-API (open.er-api.com)', url: 'https://www.exchangerate-api.com/docs/free', licence: 'Gratuito sem chave, com atribuição' },
    { name: 'Frankfurter', url: 'https://www.frankfurter.app', licence: 'Gratuito, taxas de referência do BCE' },
    { name: 'CoinGecko', url: 'https://docs.coingecko.com/', licence: 'API pública sem chave (plano Demo); só preços; cache de 5 minutos; com atribuição' },
  ],
});
