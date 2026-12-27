import React, { useEffect, useRef, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { load, save } from '@nothing/core/storage';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { dayIndex } from '@nothing/services/offline';
import { Attribution, Button, Card, Chip, Chips, EmptyState, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { useUndo } from '@nothing/services/undo';
import {
  ALL_QUOTES, CATEGORIES, DEFAULT_PREFS, getQuoteOfDay, getQuotePrefs, onQuotePrefs, quoteText, quotesIn, setQuotePrefs,
  type Category, type Quote, type QuoteBg, type QuoteFont, type QuotePrefs,
} from './quotes';

export { getQuoteOfDay } from './quotes';

const FONT_LABEL: Record<QuoteFont, string> = { sans: 'Sem serifa', serif: 'Serifa', mono: 'Monoespaçada' };
const BG_LABEL: Record<QuoteBg, string> = { cartao: 'Cartão', invertido: 'Invertido', destaque: 'Destaque', pontos: 'Pontos' };
const fontFamily = (f: QuoteFont) => (f === 'serif' ? (Platform.OS === 'android' ? 'serif' : 'Georgia') : f === 'mono' ? (Platform.OS === 'android' ? 'monospace' : 'Courier') : undefined);

function useQuotePrefs(): QuotePrefs {
  const [p, setP] = useState<QuotePrefs>(getQuotePrefs());
  useEffect(() => onQuotePrefs(setP), []);
  return p;
}

const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const doneKey = (d: Date) => `motivation:done:${dateKey(d)}`;
const WEEKDAY = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEKDAY_NAME = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const fmtDay = (k: string) => { const [y, m, d] = k.split('-').map(Number); const dt = new Date(y, m - 1, d); return `${WEEKDAY_NAME[dt.getDay()]}, ${d}/${String(m).padStart(2, '0')}`; };

type Seen = { text: string; author: string; day: string };
const validQuote = (q: unknown): q is Quote => !!q && typeof (q as Quote).text === 'string' && typeof (q as Quote).author === 'string';

/** Fundo do cartão da frase: só cores do tema, ou uma grelha de pontos discreta. */
function DotsBackdrop({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row', flexWrap: 'wrap', padding: 10, opacity: 0.16, overflow: 'hidden' }]}>
      {Array.from({ length: 160 }, (_, i) => <View key={i} style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: color }} /></View>)}
    </View>
  );
}

/** Frase grande e respirada, com o tipo de letra e o fundo escolhidos. */
function QuoteCard({ q, prefs, label, children }: { q: Quote; prefs: QuotePrefs; label: string; children?: React.ReactNode }) {
  const { theme } = useTheme();
  const tone = prefs.bg === 'invertido' ? 'invert' : prefs.bg === 'destaque' ? 'accent' : 'card';
  const ink = tone === 'invert' ? theme.onInvert : tone === 'accent' ? '#FFFFFF' : theme.ink;
  const sub = tone === 'card' ? theme.muted : ink;
  const size = q.text.length > 120 ? 24 : q.text.length > 70 ? 27 : 30;
  return (
    <Card tone={tone} style={{ paddingVertical: 28, overflow: 'hidden' }}>
      {prefs.bg === 'pontos' && <DotsBackdrop color={theme.ink} />}
      <T size={13} weight="600" style={{ marginBottom: 16, color: tone === 'card' ? theme.accent : ink, opacity: tone === 'card' ? 1 : 0.8 }}>{label}</T>
      <T size={size} weight={prefs.font === 'sans' ? '600' : '400'} selectable
        style={{ color: ink, fontFamily: fontFamily(prefs.font), lineHeight: Math.round(size * 1.35), letterSpacing: prefs.font === 'sans' ? -0.3 : 0 }}>{q.text}</T>
      <T size={15} style={{ color: sub, opacity: tone === 'card' ? 1 : 0.8, marginTop: 14 }}>{q.author}</T>
      {children}
    </Card>
  );
}

type Challenge = { today: boolean; streak: number; week: { day: number; done: boolean; isToday: boolean }[] };

/** Dias seguidos com o desafio feito (a contar de hoje, ou de ontem se hoje ainda não está feito) e os últimos 7 dias. */
async function challengeState(): Promise<Challenge> {
  const now = new Date();
  const week: Challenge['week'] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    week.push({ day: d.getDay(), done: await load<boolean>(doneKey(d), false), isToday: i === 0 });
  }
  const today = week[6].done;
  const d = new Date(now);
  if (!today) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (streak < 3650 && (await load<boolean>(doneKey(d), false))) { streak++; d.setDate(d.getDate() - 1); }
  return { today, streak, week };
}

function WeekDots({ week }: { week: Challenge['week'] }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }} accessibilityLabel={`Últimos sete dias: ${week.filter((w) => w.done).length} feitos`}>
      {week.map((w, i) => (
        <View key={i} style={{ alignItems: 'center', gap: 6, width: 32 }} accessibilityLabel={`${WEEKDAY_NAME[w.day]}, ${w.done ? 'feito' : 'por fazer'}`}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: w.done ? theme.accent : 'transparent', borderWidth: w.done ? 0 : w.isToday ? 2 : 1, borderColor: w.isToday ? theme.ink : theme.line }} />
          <T size={12} muted weight={w.isToday ? '700' : undefined}>{WEEKDAY[w.day]}</T>
        </View>
      ))}
    </View>
  );
}

function MotivationHome() {
  const scrollRef = useRef<any>(null);
  const prefs = useQuotePrefs();
  const [extra, setExtra] = useState<Quote | null>(null);
  const [favs, setFavs] = useState<Quote[]>([]);
  const [history, setHistory] = useState<Seen[]>([]);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [browse, setBrowse] = useRouteState('biblioteca', false);
  const [showHistory, setShowHistory] = useRouteState('historico', false);
  const undo = useUndo();
  const daily = getQuoteOfDay(prefs.category);

  const remember = (q: Quote, list: Seen[]) => {
    const day = dateKey(new Date());
    if (list.some((s) => s.text === q.text && s.day === day)) return list;
    const next = [{ text: q.text, author: q.author, day }, ...list].slice(0, 120);
    save('motivation:history', next);
    return next;
  };

  useEffect(() => {
    load<Quote[]>('motivation:favs', []).then((list) => setFavs(Array.isArray(list) ? list.filter(validQuote) : []));
    load<Seen[]>('motivation:history', []).then((list) => {
      const clean = Array.isArray(list) ? list.filter((s) => validQuote(s) && typeof s.day === 'string') : [];
      setHistory(remember(daily, clean));
    });
    challengeState().then(setChallenge);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = extra ?? daily;
  const isToday = shown.text === daily.text;
  const show = (q: Quote) => { setExtra(q.text === daily.text ? null : q); setHistory((h) => remember(q, h)); scrollRef.current?.scrollTo?.({ y: 0, animated: true }); };
  const another = () => {
    const options = quotesIn(prefs.category).filter((q) => q.text !== shown.text);
    const pick = options[Math.floor(Math.random() * options.length)];
    if (pick) show(pick);
  };
  const storeFavs = (next: Quote[]) => { setFavs(next); save('motivation:favs', next); };
  const saved = favs.some((f) => f.text === shown.text);
  const toggleFav = () => {
    if (!saved) tap('success');
    storeFavs(saved ? favs.filter((f) => f.text !== shown.text) : [{ text: shown.text, author: shown.author, category: shown.category }, ...favs]);
  };
  const removeFav = (q: Quote) => {
    const before = favs;
    storeFavs(favs.filter((f) => f.text !== q.text));
    undo.show('Frase removida das favoritas.', () => storeFavs(before));
  };
  const share = async () => { try { await Share.share({ message: quoteText(shown) }); } catch {} };
  const markDone = async () => {
    const next = !challenge?.today;
    await save(doneKey(new Date()), next);
    if (next) tap('success');
    setChallenge(await challengeState());
  };
  const pickCategory = (c: Category | null) => { setQuotePrefs({ category: c }); setExtra(null); };
  const list = quotesIn(prefs.category);

  return (
    <Screen title="Motivação" scrollRef={scrollRef}>
      <QuoteCard q={shown} prefs={prefs} label={isToday ? 'Frase do dia' : shown.category ?? 'Outra frase'}>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 24 }}>
          <Button kind={prefs.bg === 'invertido' || prefs.bg === 'destaque' ? 'ghost' : 'solid'} label="Partilhar" onPress={share} style={{ flex: 1 }} />
          <Button kind="ghost" label={saved ? 'Guardada' : 'Guardar'} onPress={toggleFav} style={{ flex: 1 }} />
        </View>
      </QuoteCard>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label="Outra frase" onPress={another} style={{ flex: 1 }} />
        {!isToday && <Button kind="ghost" label="Frase do dia" onPress={() => setExtra(null)} style={{ flex: 1 }} />}
      </View>

      <SectionTitle>Categoria</SectionTitle>
      <Chips>
        <Chip label="Todas" active={!prefs.category} onPress={() => pickCategory(null)} />
        {CATEGORIES.map((c) => <Chip key={c} label={c} active={prefs.category === c} onPress={() => pickCategory(c)} />)}
      </Chips>
      <T size={12} muted>A frase do dia, o widget do ecrã inicial e Outra frase seguem a categoria escolhida.</T>

      <SectionTitle>Aspecto do cartão</SectionTitle>
      <Chips>{(Object.keys(FONT_LABEL) as QuoteFont[]).map((f) => <Chip key={f} label={FONT_LABEL[f]} active={prefs.font === f} onPress={() => setQuotePrefs({ font: f })} />)}</Chips>
      <Chips>{(Object.keys(BG_LABEL) as QuoteBg[]).map((b) => <Chip key={b} label={BG_LABEL[b]} active={prefs.bg === b} onPress={() => setQuotePrefs({ bg: b })} />)}</Chips>
      {(prefs.font !== DEFAULT_PREFS.font || prefs.bg !== DEFAULT_PREFS.bg) && <Button kind="ghost" label="Repor aspecto" onPress={() => setQuotePrefs({ font: DEFAULT_PREFS.font, bg: DEFAULT_PREFS.bg })} />}

      <SectionTitle>Desafio de hoje</SectionTitle>
      <Card>
        <T size={18} style={{ lineHeight: 26 }}>{CHALLENGES[dayIndex(CHALLENGES.length, 3)]}</T>
        <Button kind={challenge?.today ? 'ghost' : 'accent'} label={challenge?.today ? 'Feito hoje' : 'Marcar como feito'} onPress={markDone} style={{ marginTop: 16 }} />
        {challenge && <WeekDots week={challenge.week} />}
        {!!challenge && (
          <T size={13} muted style={{ marginTop: 12, textAlign: 'center' }}>
            {challenge.streak === 0 ? 'Marque o desafio para começar uma sequência.' : challenge.streak === 1 ? '1 dia seguido' : `${challenge.streak} dias seguidos`}
          </T>
        )}
      </Card>
      {undo.bar}

      <SectionTitle>Favoritas</SectionTitle>
      {favs.length === 0 ? (
        <EmptyState title="Ainda sem favoritas" hint="Toque em Guardar numa frase para a encontrar aqui." />
      ) : (
        <>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {favs.map((f) => <Row key={f.text} title={f.text} subtitle={f.author} onPress={() => show(f)} onLongPress={() => removeFav(f)} />)}
          </Card>
          <T size={12} muted>Toque para ver a frase. Mantenha premida para a remover.</T>
        </>
      )}

      <SectionTitle action={<Chip label={showHistory ? 'Esconder' : 'Mostrar'} active={showHistory} onPress={() => setShowHistory(!showHistory)} />}>Histórico</SectionTitle>
      {showHistory && (history.length === 0 ? <T muted size={14}>As frases que vir aparecem aqui.</T> : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {history.slice(0, 30).map((s, i) => <Row key={`${s.day}-${i}`} title={s.text} subtitle={`${s.author}. ${fmtDay(s.day)}`} onPress={() => show(ALL_QUOTES.find((q) => q.text === s.text) ?? s)} />)}
        </Card>
      ))}

      <SectionTitle action={<Chip label={browse ? 'Esconder' : `Ver ${list.length}`} active={browse} onPress={() => setBrowse(!browse)} />}>{prefs.category ? `Biblioteca: ${prefs.category}` : 'Biblioteca'}</SectionTitle>
      {browse && (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {list.map((q) => <Row key={q.text} title={q.text} subtitle={q.author} onPress={() => show(q)} />)}
        </Card>
      )}
      <Attribution>{`${ALL_QUOTES.length} frases de autores em domínio público e provérbios populares, em português, guardadas no telefone.`}</Attribution>
    </Screen>
  );
}

const CHALLENGES = [
  'Escreva três coisas pelas quais está grato hoje.',
  'Faça uma caminhada de dez minutos sem o telemóvel.',
  'Envie uma mensagem de agradecimento a alguém que o ajudou.',
  'Termine primeiro a tarefa que mais tem adiado.',
  'Beba um copo de água sempre que abrir o NOTHING hoje.',
  'Leia cinco páginas de um livro antes de dormir.',
  'Arrume o espaço onde trabalha durante cinco minutos.',
];

function QuoteHomeCard() {
  const { go } = useNav();
  const prefs = useQuotePrefs();
  const q = getQuoteOfDay(prefs.category);
  return (
    <Card onPress={() => go('motivation')} accessibilityLabel="Frase do dia">
      <T size={18} weight="600" style={{ lineHeight: 24, fontFamily: fontFamily(prefs.font) }}>{q.text}</T>
      <T size={14} muted style={{ marginTop: 8 }}>{q.author}</T>
    </Card>
  );
}

registerModule({
  id: 'motivation',
  title: 'Motivação',
  glyph: 'F',
  tagline: 'Frase do dia e pequenos desafios',
  order: 8,
  screens: { index: MotivationHome },
  HomeCard: QuoteHomeCard,
  sources: [],
});
