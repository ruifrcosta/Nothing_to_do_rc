import React, { useEffect, useRef, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { registerModule } from '../../core/registry';
import { getJson } from '../../core/http';
import { load, save } from '../../core/storage';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { QUOTES, dayIndex } from '../../data/offline';
import { Attribution, Button, Card, Chip, Chips, Loading, Row, Screen, SectionTitle, SourceNote, T, tap } from '../../ui/kit';
import { useUndo } from '../workout/undo';

type Quote = { text: string; author: string; lang?: 'en' };

// ZenQuotes: sem chave, 5 pedidos por 30 s, atribuição obrigatória. O plano gratuito não
// envia cabeçalhos CORS, por isso na Web a app usa a sua própria colecção.
async function zen(kind: 'today' | 'random'): Promise<Quote> {
  if (Platform.OS === 'web') throw new Error('Fonte disponível só na app instalada.');
  const r = await getJson<{ q: string; a: string }[]>(`https://zenquotes.io/api/${kind}`, { ttlMs: kind === 'today' ? 6 * 3600000 : 0 });
  if (!r?.[0]?.q) throw new Error('Resposta sem frase.');
  return { text: r[0].q, author: r[0].a, lang: 'en' };
}

/** Frase em letra normal: a fonte de pontos fica para títulos curtos e não se lê bem em frases longas. */
function QuoteView({ q, invert }: { q: Quote; invert?: boolean }) {
  const { theme } = useTheme();
  const c = invert ? theme.onInvert : theme.ink;
  const size = q.text.length > 140 ? 18 : q.text.length > 80 ? 20 : 23;
  return (
    <View style={{ gap: 10 }}>
      <T size={size} weight="600" style={{ color: c }} selectable>{q.text}</T>
      <T size={14} style={{ color: invert ? theme.onInvert : theme.muted, opacity: 0.8 }}>{q.author}</T>
      {q.lang === 'en' && <T size={12} style={{ color: invert ? theme.onInvert : theme.muted, opacity: 0.6 }}>Frase original em inglês, como na fonte.</T>}
    </View>
  );
}

const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const doneKey = (d: Date) => `motivation:done:${dateKey(d)}`;

/** Dias seguidos com o desafio feito, a contar de hoje (ou de ontem, se hoje ainda não está feito). */
async function challengeStreak(): Promise<{ today: boolean; streak: number }> {
  const d = new Date();
  const today = await load<boolean>(doneKey(d), false);
  if (!today) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (streak < 3650 && (await load<boolean>(doneKey(d), false))) { streak++; d.setDate(d.getDate() - 1); }
  return { today, streak };
}

function MotivationHome() {
  const scrollRef = useRef<any>(null);
  const today = useResource({ load: () => zen('today'), offline: () => QUOTES[dayIndex(QUOTES.length)] });
  const [extra, setExtra] = useState<Quote | null>(null);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [favs, setFavs] = useState<Quote[]>([]);
  const [challenge, setChallenge] = useState<{ today: boolean; streak: number }>({ today: false, streak: 0 });
  const undo = useUndo();
  useEffect(() => {
    load<Quote[]>('motivation:favs', []).then(setFavs);
    challengeStreak().then(setChallenge);
  }, []);

  const another = async () => {
    setLoadingExtra(true);
    try { setExtra(await zen('random')); } catch { setExtra(QUOTES[Math.floor(Math.random() * QUOTES.length)]); }
    setLoadingExtra(false);
  };
  const storeFavs = (next: Quote[]) => { setFavs(next); save('motivation:favs', next); };
  const toggleFav = (q: Quote) => storeFavs(favs.some((f) => f.text === q.text) ? favs.filter((f) => f.text !== q.text) : [q, ...favs]);
  const removeFav = (q: Quote) => {
    const before = favs;
    storeFavs(favs.filter((f) => f.text !== q.text));
    undo.show('Frase removida das guardadas.', () => storeFavs(before));
  };
  const showFav = (q: Quote) => {
    setExtra(q);
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  };
  const share = async (q: Quote) => {
    try { await Share.share({ message: `${q.text}\n${q.author}` }); } catch {}
  };
  const markDone = async () => {
    const next = !challenge.today;
    await save(doneKey(new Date()), next);
    if (next) tap('success');
    setChallenge(await challengeStreak());
  };
  const shown = extra ?? today.data;
  const saved = !!shown && favs.some((f) => f.text === shown.text);

  return (
    <Screen title="Motivação" scrollRef={scrollRef} onRefresh={today.reload} refreshing={today.status === 'loading' && !!today.data}>
      <Card tone="invert">
        {loadingExtra || (!shown && today.status === 'loading') ? <Loading label="A procurar uma frase" /> : shown ? <QuoteView q={shown} invert /> : null}
      </Card>
      <SourceNote source={extra ? null : today.source} onRetry={today.reload} />
      {!!extra && <Chips><Chip label="Frase do dia" onPress={() => setExtra(null)} /></Chips>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Outra frase" onPress={another} disabled={loadingExtra} style={{ flex: 1 }} />
        {shown && <Button kind="ghost" label={saved ? 'Guardada' : 'Guardar'} onPress={() => toggleFav(shown)} style={{ flex: 1 }} />}
      </View>
      {shown && <Button kind="ghost" label="Partilhar" onPress={() => share(shown)} />}
      <Card>
        <T size={12} muted weight="600">Desafio de hoje</T>
        <T size={17} style={{ marginTop: 6 }}>{CHALLENGES[dayIndex(CHALLENGES.length, 3)]}</T>
        <Button kind={challenge.today ? 'ghost' : 'accent'} label={challenge.today ? 'Feito hoje' : 'Feito'} onPress={markDone} style={{ marginTop: 12 }} />
        {challenge.streak > 0 && <T size={13} muted style={{ marginTop: 8 }}>{challenge.streak === 1 ? '1 dia seguido' : `${challenge.streak} dias seguidos`}</T>}
      </Card>
      {undo.bar}
      {favs.length > 0 && <SectionTitle>Guardadas</SectionTitle>}
      {favs.length > 0 && <T size={12} muted>Toque para ver a frase. Mantenha premida para a remover.</T>}
      {favs.map((f) => <Row key={f.text} title={f.text} subtitle={f.author} onPress={() => showFav(f)} onLongPress={() => removeFav(f)} />)}
      <Attribution>Frases em inglês: ZenQuotes (zenquotes.io). Colecção em português: autores de domínio público, tradução do NOTHING.</Attribution>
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
  const r = useResource({ load: () => zen('today'), offline: () => QUOTES[dayIndex(QUOTES.length)] });
  return <Card onPress={() => go('motivation')}>{r.data ? <QuoteView q={r.data} /> : <T muted>A preparar a frase do dia</T>}</Card>;
}

registerModule({
  id: 'motivation',
  title: 'Motivação',
  glyph: 'F',
  tagline: 'Frase do dia e pequenos desafios',
  order: 8,
  screens: { index: MotivationHome },
  HomeCard: QuoteCard,
  sources: [{ name: 'ZenQuotes', url: 'https://zenquotes.io/', licence: 'Sem chave; 5 pedidos/30 s; atribuição obrigatória; sem CORS no plano gratuito' }],
});
