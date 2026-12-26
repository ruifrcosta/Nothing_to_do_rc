import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { useNav, useRouteState } from '../../core/nav';
import { useResource } from '../../core/useResource';
import { load, save } from '../../core/storage';
import { useTheme } from '../../core/theme';
import { VERSES, dayIndex } from '../../data/offline';
import { Attribution, Button, Card, Chip, Chips, Dot, ErrorState, Field, Loading, Row, Screen, SectionTitle, SourceNote, T, tap } from '../../ui/kit';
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

type PlanProgress = { day: number; lastDate: string };
type Last = { bookId: string; chapter: number };

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const bookById = (id: unknown) => BOOKS.find((b) => b[1] === id);

/** Progresso dos planos. Aceita o formato antigo (só o número do dia). */
async function loadPlans(): Promise<Record<string, PlanProgress>> {
  const raw = await load<Record<string, number | PlanProgress>>('bible:plans', {});
  const out: Record<string, PlanProgress> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = typeof v === 'number' ? { day: v, lastDate: '' } : { day: Number(v?.day) || 0, lastDate: String(v?.lastDate ?? '') };
  return out;
}

/** Grelha de capítulos: um toque abre o capítulo, sem passar por todos os anteriores. */
function ChapterGrid({ book, onPick }: { book: (typeof BOOKS)[number]; onPick: (chapter: number) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {Array.from({ length: book[2] }, (_, i) => i + 1).map((n) => (
        <Pressable key={n} onPress={() => { tap('select'); onPick(n); }} accessibilityRole="button" accessibilityLabel={`${book[0]}, capítulo ${n}`}
          style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.line, backgroundColor: pressed ? theme.line : 'transparent' })}>
          <T size={15}>{String(n)}</T>
        </Pressable>
      ))}
    </View>
  );
}

function BibleHome() {
  const { go } = useNav();
  const { theme } = useTheme();
  const openExternal = useExternalApp();
  const r = useVerseOfDay();
  const [q, setQ] = useState('');
  const [refError, setRefError] = useState(false);
  const [picked, setPicked] = useRouteState<string>('book', '');
  const [progress, setProgress] = useState<Record<string, PlanProgress>>({});
  const [last, setLast] = useState<Last | null>(null);
  useEffect(() => {
    loadPlans().then(setProgress);
    load<Last | null>('bible:last', null).then(setLast);
  }, []);

  const submit = () => {
    if (!q.trim()) return;
    const ref = parseRef(q);
    if (!ref) {
      // Só o nome do livro: abre a grelha de capítulos desse livro.
      const n = q.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const b = BOOKS.find(([pt]) => pt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === n);
      if (b) { setRefError(false); if (b[2] === 1) go('bible', 'chapter', { bookId: b[1], chapter: 1 }); else setPicked(b[1]); return; }
      setRefError(true);
      return;
    }
    setRefError(false);
    go('bible', 'chapter', { bookId: ref.book[1], chapter: ref.chapter, verse: ref.verse });
  };
  const pickedBook = bookById(picked);
  const lastBook = last ? bookById(last.bookId) : undefined;
  const pick = (id: string) => {
    const b = bookById(id);
    if (b && b[2] === 1) return go('bible', 'chapter', { bookId: id, chapter: 1 });
    setPicked(picked === id ? '' : id);
  };

  return (
    <Screen title="Bíblia" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {last && lastBook && (
        <Card onPress={() => go('bible', 'chapter', { bookId: last.bookId, chapter: Math.min(last.chapter, lastBook[2]) })} accessibilityLabel={`Continuar a ler ${lastBook[0]} ${last.chapter}`}>
          <T size={12} muted weight="600">Continuar a ler</T>
          <Dot size={22} style={{ marginTop: 4 }}>{`${lastBook[0]} ${Math.min(last.chapter, lastBook[2])}`}</Dot>
        </Card>
      )}
      <Card tone="invert"><VerseBody r={r} invert /></Card>
      <SourceNote source={r.source} onRetry={r.reload} />
      <Field placeholder="Ir para: João 3:16, Salmos 23" value={q} onChangeText={(v) => { setQ(v); if (refError) setRefError(false); }} onSubmitEditing={submit} returnKeyType="go" accessibilityLabel="Referência bíblica" />
      {refError && <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">Referência não reconhecida. Escreva o livro e o capítulo, por exemplo: João 3:16 ou Salmos 23.</T>}
      <SectionTitle>Planos de reflexão</SectionTitle>
      {PLANS.map((p) => {
        const pr = progress[p.id] ?? { day: 0, lastDate: '' };
        const book = bookById(p.book);
        if (!book) return null;
        const doneToday = pr.lastDate === todayKey();
        const finished = pr.day >= p.days;
        const chapter = Math.min(finished ? p.days : doneToday ? pr.day : pr.day + 1, book[2]);
        return (
          <Row key={p.id} title={p.name}
            subtitle={finished ? 'Plano concluído' : doneToday ? `Dia ${pr.day} de ${p.days} feito hoje. Volte amanhã.` : `Dia ${pr.day + 1} de ${p.days}`}
            onPress={() => go('bible', 'chapter', { bookId: p.book, chapter: Math.max(1, chapter), planId: p.id, planChapter: Math.max(1, chapter) })} />
        );
      })}
      <SectionTitle>Livros</SectionTitle>
      <T size={13} muted>Toque num livro para escolher o capítulo.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {BOOKS.map(([pt, id]) => <Chip key={id} label={pt} active={picked === id} onPress={() => pick(id)} />)}
      </View>
      {pickedBook && (
        <Card>
          <Dot size={20}>{pickedBook[0]}</Dot>
          <T size={13} muted style={{ marginTop: 4, marginBottom: 12 }}>{`${pickedBook[2]} capítulos`}</T>
          <ChapterGrid book={pickedBook} onPick={(n) => go('bible', 'chapter', { bookId: pickedBook[1], chapter: n })} />
        </Card>
      )}
      <Button kind="ghost" label="Outras traduções" onPress={() => { try { openExternal({ appId: 'youversion', deepLink: 'youversion://', webUrl: 'https://www.bible.com' }); } catch {} }} />
      <Attribution>Texto: Almeida Revista e Corrigida, edição de Lisboa de 1911, domínio público, via bible-api.com. Versículos offline: tradução de João Ferreira de Almeida.</Attribution>
    </Screen>
  );
}

function ChapterScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { replace, back } = useNav();
  const found = bookById(params.bookId);
  const book = found ?? BOOKS[42];
  const chapter: number = Math.min(Math.max(1, Number(params.chapter) || 1), book[2]);
  const r = useResource({ load: () => getChapter(book[1], chapter), cacheUrl: chapterUrl(book[1], chapter), deps: [book[1], chapter] });
  const [plan, setPlan] = useState<PlanProgress | null>(null);
  const isPlanDay = !!params.planId && params.planChapter === chapter;

  useEffect(() => { save('bible:last', { bookId: book[1], chapter }); }, [book, chapter]);
  useEffect(() => { if (params.planId) loadPlans().then((p) => setPlan(p[params.planId] ?? { day: 0, lastDate: '' })); }, [params.planId]);

  // Capítulo anterior e seguinte trocam o ecrã: voltar leva direito ao ecrã de onde veio.
  const openChapter = (n: number) => replace('bible', 'chapter', { bookId: book[1], chapter: n, planId: params.planId, planChapter: params.planChapter });

  const finishPlanDay = async () => {
    const p = await loadPlans();
    const cur = p[params.planId] ?? { day: 0, lastDate: '' };
    if (cur.lastDate === todayKey()) return back();
    p[params.planId] = { day: cur.day + 1, lastDate: todayKey() };
    await save('bible:plans', p);
    tap('success');
    back();
  };
  const doneToday = plan?.lastDate === todayKey();

  const nav = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button kind="ghost" label="Capítulo anterior" disabled={chapter <= 1} onPress={() => openChapter(chapter - 1)} style={{ flex: 1 }} />
      <Button kind="ghost" label="Capítulo seguinte" disabled={chapter >= book[2]} onPress={() => openChapter(chapter + 1)} style={{ flex: 1 }} />
    </View>
  );

  return (
    <Screen title={`${book[0]} ${chapter}`} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {!found && <T size={13} muted>Livro não reconhecido. A mostrar o Evangelho de João.</T>}
      {nav}
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label="A abrir o capítulo" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? 'O capítulo não carregou.'} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
      {r.data && (
        <View style={{ gap: 10 }}>
          {r.data.map((v) => (
            <T key={v.verse} size={18} style={{ lineHeight: 28, backgroundColor: v.verse === params.verse ? theme.line : 'transparent', borderRadius: 6 }}>
              <T size={12} style={{ color: theme.accent }} weight="700">{v.verse}  </T>{v.text}
            </T>
          ))}
        </View>
      )}
      {isPlanDay && r.data && plan && (doneToday
        ? <T size={14} muted style={{ textAlign: 'center' }}>Leitura de hoje já marcada. O plano avança amanhã.</T>
        : <Button label="Marcar leitura de hoje como feita" onPress={finishPlanDay} />)}
      {r.data && nav}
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
