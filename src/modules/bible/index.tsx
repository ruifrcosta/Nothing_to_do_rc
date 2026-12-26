import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { useNav } from '../../core/nav';
import { useResource } from '../../core/useResource';
import { load, save } from '../../core/storage';
import { useTheme } from '../../core/theme';
import { VERSES, dayIndex } from '../../data/offline';
import { Attribution, Button, Card, Chip, Chips, Dot, ErrorState, Field, Loading, Row, Screen, SectionTitle, SourceNote, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';
import { BOOKS, parseRef } from './books';
import { chapterUrl, getChapter, getRandomVerse } from './api';

const PLANS = [
  { id: 'joao21', name: 'Evangelho de João', days: 21, book: 'JHN' },
  { id: 'salmos30', name: 'Salmos de conforto', days: 30, book: 'PSA' },
  { id: 'proverbios31', name: 'Provérbios, um por dia', days: 31, book: 'PRO' },
];

function useVerseOfDay() {
  return useResource({
    load: async () => {
      const key = `bible:vod:${new Date().toDateString()}`;
      const stored = await load<{ ref: string; text: string } | null>(key, null);
      if (stored) return stored;
      const v = await getRandomVerse();
      save(key, v);
      return v;
    },
    offline: () => VERSES[dayIndex(VERSES.length)],
  });
}

function VerseCard() {
  const { go } = useNav();
  const r = useVerseOfDay();
  return (
    <Card onPress={() => go('bible')} tone="invert" accessibilityLabel="Versículo do dia">
      <VerseBody r={r} invert />
    </Card>
  );
}

function VerseBody({ r, invert }: { r: ReturnType<typeof useVerseOfDay>; invert?: boolean }) {
  const { theme } = useTheme();
  const color = invert ? theme.onInvert : theme.ink;
  if (r.status === 'loading') return <T style={{ color }} muted>A preparar o versículo do dia</T>;
  if (!r.data) return null;
  return (
    <View style={{ gap: 8 }}>
      <T size={12} style={{ color: theme.accent }} weight="600">Versículo do dia</T>
      <T size={18} style={{ color, lineHeight: 26 }}>{r.data.text}</T>
      <Dot size={16} color={color}>{r.data.ref}</Dot>
    </View>
  );
}

function BibleHome() {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const r = useVerseOfDay();
  const [q, setQ] = useState('');
  const [progress, setProgress] = useState<Record<string, number>>({});
  useEffect(() => { load('bible:plans', {}).then(setProgress); }, []);

  const submit = () => {
    const ref = parseRef(q);
    if (ref) go('bible', 'chapter', { bookId: ref.book[1], chapter: ref.chapter, verse: ref.verse });
  };

  return (
    <Screen title="Bíblia">
      <Card tone="invert"><VerseBody r={r} invert /></Card>
      <SourceNote source={r.source} onRetry={r.reload} />
      <Field placeholder="Ir para: João 3:16, Salmos 23" value={q} onChangeText={setQ} onSubmitEditing={submit} returnKeyType="go" accessibilityLabel="Referência bíblica" />
      <SectionTitle>Planos de reflexão</SectionTitle>
      {PLANS.map((p) => {
        const day = progress[p.id] ?? 0;
        return (
          <Row key={p.id} title={p.name} subtitle={day >= p.days ? 'Plano concluído' : `Dia ${day + 1} de ${p.days}`}
            onPress={() => go('bible', 'chapter', { bookId: p.book, chapter: Math.min(day + 1, BOOKS.find((b) => b[1] === p.book)![2]), planId: p.id })} />
        );
      })}
      <SectionTitle>Livros</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {BOOKS.map(([pt, id]) => <Chip key={id} label={pt} onPress={() => go('bible', 'chapter', { bookId: id, chapter: 1 })} />)}
      </View>
      <Button kind="ghost" label="Outras traduções" onPress={() => openExternal({ appId: 'youversion', deepLink: 'youversion://', webUrl: 'https://www.bible.com' })} />
      <Attribution>Texto: Almeida Revista e Corrigida, edição de Lisboa de 1911, domínio público, via bible-api.com. Versículos offline: tradução de João Ferreira de Almeida.</Attribution>
    </Screen>
  );
}

function ChapterScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const book = BOOKS.find((b) => b[1] === params.bookId) ?? BOOKS[42];
  const chapter: number = params.chapter ?? 1;
  const r = useResource({ load: () => getChapter(book[1], chapter), cacheUrl: chapterUrl(book[1], chapter), deps: [book[1], chapter] });

  const finishPlanDay = async () => {
    const p = await load<Record<string, number>>('bible:plans', {});
    p[params.planId] = (p[params.planId] ?? 0) + 1;
    await save('bible:plans', p);
    back();
  };

  return (
    <Screen title={`${book[0]} ${chapter}`}>
      <Chips>
        {chapter > 1 && <Chip label="Anterior" onPress={() => go('bible', 'chapter', { ...params, chapter: chapter - 1 })} />}
        {chapter < book[2] && <Chip label="Seguinte" onPress={() => go('bible', 'chapter', { ...params, chapter: chapter + 1 })} />}
      </Chips>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && <Loading label="A abrir o capítulo" />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data && (
        <View style={{ gap: 10 }}>
          {r.data.map((v) => (
            <T key={v.verse} size={18} style={{ lineHeight: 28, backgroundColor: v.verse === params.verse ? theme.line : 'transparent', borderRadius: 6 }}>
              <T size={12} style={{ color: theme.accent }} weight="700">{v.verse}  </T>{v.text}
            </T>
          ))}
        </View>
      )}
      {params.planId && r.data && <Button label="Marcar leitura de hoje como feita" onPress={finishPlanDay} />}
    </Screen>
  );
}

registerModule({
  id: 'bible',
  title: 'Bíblia',
  glyph: 'B',
  tagline: 'Leitura, versículo do dia e planos',
  order: 5,
  screens: { index: BibleHome, chapter: ChapterScreen },
  HomeCard: VerseCard,
  search: async (q) => {
    const ref = parseRef(q);
    if (ref) return [{ id: `ref-${q}`, moduleId: 'bible', title: `${ref.book[0]} ${ref.chapter}${ref.verse ? ':' + ref.verse : ''}`, subtitle: 'Abrir passagem', screen: 'chapter', params: { bookId: ref.book[1], chapter: ref.chapter, verse: ref.verse } }];
    const n = q.toLowerCase();
    return BOOKS.filter(([pt]) => pt.toLowerCase().includes(n)).slice(0, 4).map(([pt, id]) => ({ id, moduleId: 'bible', title: pt, subtitle: 'Livro', screen: 'chapter', params: { bookId: id, chapter: 1 } }));
  },
  sources: [{ name: 'bible-api.com', url: 'https://bible-api.com/', licence: 'Sem chave, 15 pedidos/30 s; tradução arc1911 de domínio público' }],
});
