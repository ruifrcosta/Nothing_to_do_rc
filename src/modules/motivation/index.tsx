import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { registerModule } from '../../core/registry';
import { getJson } from '../../core/http';
import { load, save } from '../../core/storage';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { QUOTES, dayIndex } from '../../data/offline';
import { Attribution, Button, Card, Dot, Row, Screen, SectionTitle, SourceNote, T } from '../../ui/kit';

type Quote = { text: string; author: string };

// ZenQuotes: sem chave, 5 pedidos por 30 s, atribuição obrigatória. O plano gratuito não
// envia cabeçalhos CORS, por isso na Web a app usa a sua própria colecção.
async function zen(kind: 'today' | 'random'): Promise<Quote> {
  if (Platform.OS === 'web') throw new Error('Fonte disponível só na app instalada.');
  const r = await getJson<{ q: string; a: string }[]>(`https://zenquotes.io/api/${kind}`, { ttlMs: kind === 'today' ? 6 * 3600000 : 0 });
  return { text: r[0].q, author: r[0].a };
}

function QuoteView({ q, invert }: { q: Quote; invert?: boolean }) {
  const { theme } = useTheme();
  const c = invert ? theme.onInvert : theme.ink;
  return (
    <View style={{ gap: 10 }}>
      <Dot size={26} color={c}>{q.text}</Dot>
      <T size={14} style={{ color: invert ? theme.onInvert : theme.muted, opacity: 0.8 }}>{q.author}</T>
    </View>
  );
}

function MotivationHome() {
  const today = useResource({ load: () => zen('today'), offline: () => QUOTES[dayIndex(QUOTES.length)] });
  const [extra, setExtra] = useState<Quote | null>(null);
  const [favs, setFavs] = useState<Quote[]>([]);
  useEffect(() => { load('motivation:favs', []).then(setFavs); }, []);

  const another = async () => {
    try { setExtra(await zen('random')); } catch { setExtra(QUOTES[Math.floor(Math.random() * QUOTES.length)]); }
  };
  const fav = (q: Quote) => {
    const next = favs.some((f) => f.text === q.text) ? favs.filter((f) => f.text !== q.text) : [q, ...favs];
    setFavs(next);
    save('motivation:favs', next);
  };
  const shown = extra ?? today.data;

  return (
    <Screen title="Motivação">
      {shown && <Card tone="invert"><QuoteView q={shown} invert /></Card>}
      <SourceNote source={extra ? null : today.source} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Outra frase" onPress={another} style={{ flex: 1 }} />
        {shown && <Button kind="ghost" label={favs.some((f) => f.text === shown.text) ? 'Guardada' : 'Guardar'} onPress={() => fav(shown)} style={{ flex: 1 }} />}
      </View>
      <Card>
        <T size={12} muted weight="600">Desafio de hoje</T>
        <T size={17} style={{ marginTop: 6 }}>{CHALLENGES[dayIndex(CHALLENGES.length, 3)]}</T>
      </Card>
      {favs.length > 0 && <SectionTitle>Guardadas</SectionTitle>}
      {favs.map((f) => <Row key={f.text} title={f.text} subtitle={f.author} onPress={() => fav(f)} />)}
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
