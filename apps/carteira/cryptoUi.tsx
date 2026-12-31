import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useResource } from '@nothing/core/useResource';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, DotArt, EmptyState, ErrorState, Field, Loading, Screen, SearchField, SectionTitle, Sheet, SourceNote, T, tap } from '@nothing/ui/componentes';
import { ago, cachedAt } from '@nothing/services/net/net';
import { convert, money, useRates } from './store';
import {
  addCoin, FIATS, parseQty, POPULAR, qtyLabel, quotes, quotesKey, removeCoin, searchCoins, setFiat, setHolding, useCrypto,
  type Coin, type Fiat, type Quote,
} from './crypto';
import { erroComDica } from '@nothing/services/ui-apps/erro';

/*
 * Secção Cripto da Carteira: preços de uma lista curta escolhida pela pessoa, em kwanzas, dólares ou euros,
 * com a variação de 24 horas e a linha dos últimos 7 dias. As quantidades são registadas à mão.
 */

const decimalsFor = (v: number) => (v >= 100000 ? 0 : v >= 1 ? 2 : v >= 0.01 ? 4 : 6);
const pct = (v?: number) => (v === undefined ? '' : `${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}% em 24 h`);

/** Linha de 7 dias desenhada em pontos, sem bibliotecas de gráficos. */
function Spark({ values, width = 84, height = 28 }: { values: number[]; width?: number; height?: number }) {
  const { theme } = useTheme();
  if (values.length < 2) return <View style={{ width, height }} />;
  const n = 21;
  const step = (values.length - 1) / (n - 1);
  const pts = Array.from({ length: n }, (_, i) => values[Math.round(i * step)]);
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const up = pts[pts.length - 1] >= pts[0];
  const d = 3;
  return (
    <View style={{ width, height }} accessibilityLabel={`Últimos 7 dias: ${up ? 'a subir' : 'a descer'}`}>
      {pts.map((v, i) => (
        <View key={i} style={{
          position: 'absolute', left: (i * (width - d)) / (n - 1), top: (1 - (v - min) / span) * (height - d), width: d, height: d, borderRadius: d,
          backgroundColor: i === n - 1 ? (up ? theme.ink : theme.accent) : theme.muted, opacity: i === n - 1 ? 1 : 0.4 + (0.6 * i) / n,
        }} />
      ))}
    </View>
  );
}

function CoinIcon({ coin, size = 36 }: { coin: { image?: string; name: string }; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!coin.image || failed) return <DotArt seed={coin.name} size={size} dots={4} />;
  return <Image source={{ uri: coin.image }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityIgnoresInvertColors />;
}

/** Preço numa moeda; sem o valor directo, converte a partir do dólar com as taxas da Carteira. */
function priceIn(q: Quote, fiat: Fiat, rates: ReturnType<typeof useRates>['rates']) {
  const direct = q.price[fiat];
  if (direct !== undefined) return direct;
  return q.price.USD !== undefined ? convert(q.price.USD, 'USD', fiat, rates) : null;
}

export function CryptoScreen() {
  const { theme } = useTheme();
  const c = useCrypto();
  const { rates } = useRates();
  const ids = c.watch.map((x) => x.id);
  const key = quotesKey(ids);
  const r = useResource({ load: () => quotes(ids), cacheUrl: key, deps: [key], enabled: c.ready });
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => { if (r.data) cachedAt(key).then(setAt); }, [r.data, key]);
  const [edit, setEdit] = useState<Quote | Coin | null>(null);
  const [qty, setQty] = useState('');
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const found = useResource({ load: () => searchCoins(term), deps: [term], enabled: adding && !!term });

  const fiat = c.fiat;
  const list = r.data ?? [];
  const held = list.filter((x) => c.holdings[x.id]);
  const total = held.reduce((n, x) => n + (priceIn(x, fiat, rates) ?? 0) * c.holdings[x.id], 0);
  const before = held.reduce((n, x) => {
    const p = priceIn(x, fiat, rates) ?? 0;
    return n + (x.change24h !== undefined ? p / (1 + x.change24h / 100) : p) * c.holdings[x.id];
  }, 0);
  const totalChange = before ? ((total - before) / before) * 100 : undefined;

  const openEdit = (x: Quote | Coin) => { setEdit(x); setQty(c.holdings[x.id] ? qtyLabel(c.holdings[x.id]) : ''); };
  const saveQty = () => { if (edit) setHolding(edit.id, parseQty(qty)); setEdit(null); };
  const qtyError = qty.trim() && parseQty(qty) === null ? 'Escreva só números, por exemplo 0,025.' : undefined;

  return (
    <Screen title="Cripto" subtitle="Carteira" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <Card>
        <T size={13} muted weight="600">{held.length ? 'Valor das quantidades registadas' : 'Acompanhamento de preços'}</T>
        <Dot size={34} style={{ marginTop: 8 }}>{held.length ? money(total, fiat, { decimals: decimalsFor(total) }) : `${c.watch.length} moedas`}</Dot>
        <T size={14} muted style={{ marginTop: 4 }}>
          {held.length ? (totalChange !== undefined ? pct(totalChange) : '') : 'Toque numa moeda para registar quanto tem. Fica só neste telefone.'}
        </T>
      </Card>

      <Chips>{FIATS.map((f) => <Chip key={f} label={f === 'AOA' ? 'Kwanzas' : f === 'USD' ? 'Dólares' : 'Euros'} active={f === fiat} onPress={() => setFiat(f)} />)}</Chips>

      <SectionTitle action={<Button kind="ghost" label="Juntar moeda" onPress={() => setAdding(true)} style={{ minHeight: 36, paddingHorizontal: 16 }} />}>A sua lista</SectionTitle>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {(!c.ready || (r.status === 'loading' && !r.data)) && <Loading label="A ler os preços" />}
      {r.status === 'error' && <ErrorState message={erroComDica(r.error, 'O CoinGecko não respondeu.', 'Verifique a ligação e tente de novo.')} onRetry={r.reload} />}
      {c.ready && !c.watch.length && <EmptyState title="Lista vazia" hint="Junte as moedas que quer acompanhar." action={{ label: 'Juntar moeda', onPress: () => setAdding(true) }} />}
      <View>
        {list.map((x, i) => {
          const p = priceIn(x, fiat, rates);
          const mine = c.holdings[x.id];
          return (
            <Pressable key={x.id} onPress={() => { tap(); openEdit(x); }} accessibilityRole="button"
              accessibilityLabel={`${x.name}, ${p !== null ? money(p, fiat, { decimals: decimalsFor(p) }) : 'sem preço'}, ${pct(x.change24h)}. Registar quantidade`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12, borderBottomWidth: i === list.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
              <CoinIcon coin={x} />
              <View style={{ flex: 1, gap: 2 }}>
                <T size={16} weight="600" numberOfLines={1}>{`${x.name} (${x.symbol})`}</T>
                <T size={13} muted numberOfLines={1}>{mine ? `Tem ${qtyLabel(mine)} ${x.symbol}` : pct(x.change24h) || 'Sem variação'}</T>
              </View>
              <Spark values={x.spark} />
              <View style={{ alignItems: 'flex-end', minWidth: 96 }}>
                <T size={15} weight="600">{p !== null ? money(p, fiat, { decimals: decimalsFor(p) }) : 'Sem preço'}</T>
                {x.change24h !== undefined && <T size={13} style={{ color: x.change24h < 0 ? theme.accent : theme.muted }}>{`${x.change24h > 0 ? '+' : ''}${x.change24h.toFixed(1).replace('.', ',')}%`}</T>}
              </View>
            </Pressable>
          );
        })}
      </View>

      <T size={13} muted>Só acompanhamento. A Carteira não compra, não vende, não guarda moedas e não liga a corretoras. Os preços são indicativos.</T>
      <Attribution>{`Preços: CoinGecko${at ? `, actualizados ${ago(at)}` : ''}. Actualiza no máximo de 5 em 5 minutos.`}</Attribution>

      <Sheet visible={!!edit} onClose={() => setEdit(null)}>
        {edit && (
          <View style={{ gap: 12 }}>
            <Dot size={24}>{edit.name}</Dot>
            <Field label={`Quantidade de ${edit.symbol}`} value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="0" error={qtyError} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button label="Guardar" disabled={!!qtyError} onPress={saveQty} />
              <Button kind="ghost" label="Tirar da lista" onPress={() => { removeCoin(edit.id); setEdit(null); }} />
              <Button kind="ghost" label="Cancelar" onPress={() => setEdit(null)} />
            </View>
          </View>
        )}
      </Sheet>

      <Sheet visible={adding} onClose={() => { setAdding(false); setQ(''); setTerm(''); }}>
        <View style={{ gap: 12 }}>
          <Dot size={24}>Juntar moeda</Dot>
          <SearchField placeholder="Nome ou símbolo, por exemplo BTC" value={q} onChangeText={setQ} onSubmit={setTerm} />
          {!term && (
            <Chips>
              {POPULAR.filter((p) => !c.watch.some((w) => w.id === p.id)).map((p) => <Chip key={p.id} label={p.symbol} onPress={() => { addCoin(p); setAdding(false); }} />)}
            </Chips>
          )}
          {!!term && found.status === 'loading' && <Loading label="A procurar" />}
          {!!term && found.status === 'error' && <T size={14} muted>{erroComDica(found.error, 'O CoinGecko não respondeu.', 'Tente de novo.')}</T>}
          {!!term && found.data && !found.data.length && <T size={14} muted>Nenhuma moeda com esse nome.</T>}
          {!!term && found.data?.map((x) => (
            <Pressable key={x.id} onPress={() => { tap(); addCoin(x); setAdding(false); setQ(''); setTerm(''); }} accessibilityRole="button" accessibilityLabel={`Juntar ${x.name}`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, opacity: pressed ? 0.6 : 1 })}>
              <CoinIcon coin={x} size={28} />
              <T size={15} style={{ flex: 1 }}>{`${x.name} (${x.symbol})`}</T>
            </Pressable>
          ))}
          {c.watch.length >= 20 && <T size={13} muted>A lista já tem 20 moedas. Tire uma para juntar outra.</T>}
        </View>
      </Sheet>
    </Screen>
  );
}
