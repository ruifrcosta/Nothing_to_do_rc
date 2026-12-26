import React, { useEffect, useRef, useState } from 'react';
import { Share, View } from 'react-native';
import { registerModule } from '../../core/registry';
import { load, save } from '../../core/storage';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { QUOTES, dayIndex } from '../../data/offline';
import { Attribution, Button, Card, EmptyState, Row, Screen, SectionTitle, T, tap } from '../../ui/kit';
import { useUndo } from '../workout/undo';

type Quote = { text: string; author: string };

/**
 * Só frases em português: a colecção offline do NOTHING mais algumas de autores de domínio
 * público (tradução portuguesa corrente). A frase do dia vem sempre de QUOTES, como no widget.
 */
const EXTRA: Quote[] = [
  { text: 'Deus quer, o homem sonha, a obra nasce.', author: 'Fernando Pessoa, Mensagem' },
  { text: 'Para ser grande, sê inteiro: nada teu exclui ou exagera. Sê todo em cada coisa. Põe quanto és no mínimo que fazes.', author: 'Ricardo Reis (Fernando Pessoa)' },
  { text: 'Não há vento favorável para quem não sabe para onde vai.', author: 'Séneca' },
  { text: 'Enquanto adiamos, a vida passa.', author: 'Séneca' },
  { text: 'Não são as coisas que nos perturbam, mas as opiniões que temos sobre elas.', author: 'Epicteto' },
  { text: 'A melhor maneira de te vingares é não seres como quem te fez mal.', author: 'Marco Aurélio' },
  { text: 'Gota a gota, a água fura a pedra.', author: 'Ovídio' },
  { text: 'Ninguém se banha duas vezes no mesmo rio.', author: 'Heraclito' },
];
const POOL: Quote[] = [...QUOTES, ...EXTRA];
const quoteOfDay = (): Quote => QUOTES[dayIndex(QUOTES.length)];

/** Frase grande e respirada; a fonte de pontos fica para títulos curtos. */
function QuoteView({ q, big }: { q: Quote; big?: boolean }) {
  const size = big ? (q.text.length > 120 ? 26 : q.text.length > 70 ? 28 : 30) : 18;
  return (
    <View style={{ gap: big ? 14 : 8 }}>
      <T size={size} weight="600" style={{ lineHeight: Math.round(size * 1.35), letterSpacing: big ? -0.3 : 0 }} selectable>{q.text}</T>
      <T size={big ? 15 : 14} muted>{q.author}</T>
    </View>
  );
}

const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const doneKey = (d: Date) => `motivation:done:${dateKey(d)}`;
const WEEKDAY = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEKDAY_NAME = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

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
  const { theme } = useTheme();
  const scrollRef = useRef<any>(null);
  const [extra, setExtra] = useState<Quote | null>(null);
  const [favs, setFavs] = useState<Quote[]>([]);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const undo = useUndo();
  useEffect(() => {
    load<Quote[]>('motivation:favs', []).then((list) => setFavs(Array.isArray(list) ? list.filter((q) => q && typeof q.text === 'string') : []));
    challengeState().then(setChallenge);
  }, []);

  const shown = extra ?? quoteOfDay();
  const another = () => {
    const options = POOL.filter((q) => q.text !== shown.text);
    setExtra(options[Math.floor(Math.random() * options.length)] ?? null);
  };
  const storeFavs = (next: Quote[]) => { setFavs(next); save('motivation:favs', next); };
  const saved = favs.some((f) => f.text === shown.text);
  const toggleFav = () => {
    if (!saved) tap('success');
    storeFavs(saved ? favs.filter((f) => f.text !== shown.text) : [shown, ...favs]);
  };
  const removeFav = (q: Quote) => {
    const before = favs;
    storeFavs(favs.filter((f) => f.text !== q.text));
    undo.show('Frase removida das favoritas.', () => storeFavs(before));
  };
  const showFav = (q: Quote) => {
    setExtra(q);
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  };
  const share = async () => {
    try { await Share.share({ message: `${shown.text}\n${shown.author}` }); } catch {}
  };
  const markDone = async () => {
    const next = !challenge?.today;
    await save(doneKey(new Date()), next);
    if (next) tap('success');
    setChallenge(await challengeState());
  };
  const isToday = !extra || extra.text === quoteOfDay().text;

  return (
    <Screen title="Motivação" scrollRef={scrollRef}>
      <Card style={{ paddingVertical: 28 }}>
        <T size={13} weight="600" style={{ marginBottom: 16, color: theme.accent }}>{isToday ? 'Frase do dia' : 'Outra frase'}</T>
        <QuoteView q={shown} big />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 24 }}>
          <Button label="Partilhar" onPress={share} style={{ flex: 1 }} />
          <Button kind="ghost" label={saved ? 'Guardada' : 'Guardar'} onPress={toggleFav} style={{ flex: 1 }} />
        </View>
      </Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label="Outra frase" onPress={another} style={{ flex: 1 }} />
        {!isToday && <Button kind="ghost" label="Frase do dia" onPress={() => setExtra(null)} style={{ flex: 1 }} />}
      </View>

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
            {favs.map((f) => <Row key={f.text} title={f.text} subtitle={f.author} onPress={() => showFav(f)} onLongPress={() => removeFav(f)} />)}
          </Card>
          <T size={12} muted>Toque para ver a frase. Mantenha premida para a remover.</T>
        </>
      )}
      <Attribution>Frases de autores de domínio público, em português.</Attribution>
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

function QuoteCard() {
  const { go } = useNav();
  return <Card onPress={() => go('motivation')} accessibilityLabel="Frase do dia"><QuoteView q={quoteOfDay()} /></Card>;
}

registerModule({
  id: 'motivation',
  title: 'Motivação',
  glyph: 'F',
  tagline: 'Frase do dia e pequenos desafios',
  order: 8,
  screens: { index: MotivationHome },
  HomeCard: QuoteCard,
  sources: [],
});
