import React, { useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useResource } from '@nothing/core/useResource';
import { load, save } from '@nothing/core/storage';
import { useTheme } from '@nothing/core/theme';
import { VERSES, dayIndex } from '@nothing/services/offline';
import { Attribution, aviso, Button, Card, Dot, EmptyState, ErrorState, Field, Loading, Row, Screen, SectionTitle, Segmented, Sheet, SourceNote, T, tap } from '@nothing/ui/componentes';
import { alternar, guardadosNoCapitulo, referencia, textoPartilha, useGuardados, type Guardado } from './guardados';
import { ReaderView } from '@nothing/ui/reader';
import { useExternalApp } from '@nothing/services/ExternalAppSheet';
import { BOOKS, parseRef } from './books';
import { chapterUrl, getChapter, getRandomVerse } from './api';
import './tools';
import { erroComDica } from '@nothing/services/ui-apps/erro';

const PLANS = [
  { id: 'joao21', name: 'Evangelho de João', days: 21, book: 'JHN' },
  { id: 'salmos30', name: 'Salmos de conforto', days: 30, book: 'PSA' },
  { id: 'proverbios31', name: 'Provérbios, um por dia', days: 31, book: 'PRO' },
];
/** Os primeiros 39 livros são do Antigo Testamento. */
const OT = BOOKS.slice(0, 39);
const NT = BOOKS.slice(39);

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
  if (r.status === 'loading' && !r.data) return <T style={{ color }} muted>A preparar o versículo do dia</T>;
  if (!r.data) return null;
  return (
    <View style={{ gap: 12 }}>
      <T size={13} style={{ color: theme.accent }} weight="600">Versículo do dia</T>
      <T size={21} style={{ color, lineHeight: 30 }}>{r.data.text}</T>
      <Dot size={18} color={color}>{r.data.ref}</Dot>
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
const chaptersLabel = (n: number) => (n === 1 ? '1 capítulo' : `${n} capítulos`);

/** Progresso dos planos. Aceita o formato antigo (só o número do dia). */
async function loadPlans(): Promise<Record<string, PlanProgress>> {
  const raw = await load<Record<string, number | PlanProgress>>('bible:plans', {});
  const out: Record<string, PlanProgress> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = typeof v === 'number' ? { day: v, lastDate: '' } : { day: Number(v?.day) || 0, lastDate: String(v?.lastDate ?? '') };
  return out;
}

/** Grupo de linhas dentro de um cartão, com separadores finos. */
function List({ children }: { children: React.ReactNode }) {
  return <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{children}</Card>;
}

function BibleHome() {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const r = useVerseOfDay();
  const [q, setQ] = useState('');
  const [refError, setRefError] = useState(false);
  const [testament, setTestament] = useRouteState<'at' | 'nt'>('testament', 'nt');
  const [progress, setProgress] = useState<Record<string, PlanProgress>>({});
  const [last, setLast] = useState<Last | null>(null);
  useEffect(() => {
    loadPlans().then(setProgress);
    load<Last | null>('bible:last', null).then(setLast);
  }, []);

  const openBook = (id: string) => {
    const b = bookById(id);
    if (!b) return;
    if (b[2] === 1) go('bible', 'chapter', { bookId: id, chapter: 1 });
    else go('bible', 'book', { bookId: id });
  };
  const submit = () => {
    if (!q.trim()) return;
    const ref = parseRef(q);
    if (!ref) {
      // Só o nome do livro: abre a lista de capítulos desse livro.
      const n = q.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const b = BOOKS.find(([pt]) => pt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === n);
      if (b) { setRefError(false); openBook(b[1]); return; }
      setRefError(true);
      return;
    }
    setRefError(false);
    go('bible', 'chapter', { bookId: ref.book[1], chapter: ref.chapter, verse: ref.verse });
  };
  const lastBook = last ? bookById(last.bookId) : undefined;
  const vodRef = r.data ? parseRef(r.data.ref) : null;
  const guardados = useGuardados();
  const tirarGuardado = (g: Guardado) => { alternar(g); aviso(`${referencia(g)} tirado dos guardados`, { label: 'Desfazer', run: () => { alternar(g); } }); };

  return (
    <Screen title="Bíblia" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <Card tone="invert" onPress={vodRef ? () => go('bible', 'chapter', { bookId: vodRef.book[1], chapter: vodRef.chapter, verse: vodRef.verse }) : undefined}
        accessibilityLabel={vodRef ? `Versículo do dia, abrir ${r.data?.ref}` : 'Versículo do dia'}>
        <VerseBody r={r} invert />
      </Card>
      <SourceNote source={r.source} onRetry={r.reload} />

      <Field placeholder="Ir para: João 3:16, Salmos 23" value={q} onChangeText={(v) => { setQ(v); if (refError) setRefError(false); }} onSubmitEditing={submit} returnKeyType="go" accessibilityLabel="Referência bíblica"
        error={refError ? 'Referência não reconhecida. Escreva o livro e o capítulo, por exemplo: João 3:16 ou Salmos 23.' : undefined} />

      {last && lastBook && (
        <>
          <SectionTitle>Continuar a ler</SectionTitle>
          <List>
            <Row title={`${lastBook[0]} ${Math.min(last.chapter, lastBook[2])}`} subtitle={`Capítulo ${Math.min(last.chapter, lastBook[2])} de ${lastBook[2]}`}
              onPress={() => go('bible', 'chapter', { bookId: last.bookId, chapter: Math.min(last.chapter, lastBook[2]) })} />
          </List>
        </>
      )}

      {guardados.length > 0 && (
        <>
          <SectionTitle>{`Versículos guardados, ${guardados.length}`}</SectionTitle>
          <List>
            {guardados.slice(0, 5).map((g) => (
              <Row key={`${g.bookId}.${g.chapter}.${g.verse}`} title={referencia(g)} subtitle={g.text}
                onPress={() => go('bible', 'chapter', { bookId: g.bookId, chapter: g.chapter, verse: g.verse })}
                onLongPress={() => tirarGuardado(g)} accessibilityHint="Toque longo para tirar dos guardados" />
            ))}
          </List>
          {guardados.length > 5 && <T size="nota" muted>{`Mais ${guardados.length - 5} no capítulo de cada um, marcados no texto.`}</T>}
        </>
      )}

      <SectionTitle>Planos de leitura</SectionTitle>
      <List>
        {PLANS.map((p) => {
          const pr = progress[p.id] ?? { day: 0, lastDate: '' };
          const book = bookById(p.book);
          if (!book) return null;
          const doneToday = pr.lastDate === todayKey();
          const finished = pr.day >= p.days;
          const chapter = Math.max(1, Math.min(finished ? p.days : doneToday ? pr.day : pr.day + 1, book[2]));
          return (
            <Row key={p.id} title={p.name}
              subtitle={finished ? 'Plano concluído' : doneToday ? `Dia ${pr.day} de ${p.days} feito hoje. Volte amanhã.` : `Dia ${pr.day + 1} de ${p.days}`}
              right={<T size={13} muted>{`${Math.round((Math.min(pr.day, p.days) / p.days) * 100)}%`}</T>}
              onPress={() => go('bible', 'chapter', { bookId: p.book, chapter, planId: p.id, planChapter: chapter })} />
          );
        })}
      </List>

      <SectionTitle>Livros</SectionTitle>
      <Segmented label="Testamento" options={[['at', 'Antigo Testamento'], ['nt', 'Novo Testamento']]} value={testament} onChange={setTestament} />
      <List>
        {(testament === 'at' ? OT : NT).map(([pt, id, n]) => <Row key={id} title={pt} subtitle={chaptersLabel(n)} onPress={() => openBook(id)} />)}
      </List>

      <Button kind="ghost" label="Outras traduções" onPress={() => { try { openExternal({ appId: 'none', webUrl: 'https://www.bible.com/pt', title: 'Bible.com' }); } catch {} }} />
      <Attribution>Texto: Almeida Revista e Corrigida, edição de Lisboa de 1911, domínio público, via bible-api.com. Versículos offline: tradução de João Ferreira de Almeida.</Attribution>
    </Screen>
  );
}

/** Grelha de capítulos de um livro: um toque abre o capítulo. */
function BookScreen({ params }: ScreenProps) {
  const { go, back } = useNav();
  const { theme } = useTheme();
  const book = bookById(params.bookId);
  const [last, setLast] = useState<Last | null>(null);
  useEffect(() => { load<Last | null>('bible:last', null).then(setLast); }, []);
  if (!book) {
    return (
      <Screen title="Bíblia">
        <EmptyState title="Livro não encontrado" hint="Volte à Bíblia e escolha outro livro." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }
  const lastHere = last?.bookId === book[1] ? last.chapter : 0;
  return (
    <Screen title={book[0]}>
      <View style={{ gap: 8, paddingTop: 4 }}>
        <Dot size={32}>{book[0]}</Dot>
        <T size={14} muted>{lastHere ? `${chaptersLabel(book[2])}. Parou no capítulo ${lastHere}.` : chaptersLabel(book[2])}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
        {Array.from({ length: book[2] }, (_, i) => i + 1).map((n) => {
          const isLast = n === lastHere;
          return (
            <Pressable key={n} onPress={() => { tap('select'); go('bible', 'chapter', { bookId: book[1], chapter: n }); }} accessibilityRole="button" accessibilityLabel={`${book[0]}, capítulo ${n}`}
              style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: isLast ? theme.accent : theme.line, backgroundColor: pressed ? theme.line : isLast ? theme.accent : 'transparent', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              <T size={15} weight={isLast ? '700' : undefined} style={isLast ? { color: theme.accentInk } : undefined}>{String(n)}</T>
            </Pressable>
          );
        })}
      </View>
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
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const marcados = guardadosNoCapitulo(useGuardados(), book[1], chapter);
  const isPlanDay = !!params.planId && params.planChapter === chapter;
  const title = `${book[0]} ${chapter}`;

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

  if (r.status === 'loading' && !r.data) return <Screen title={title}><Loading label="A abrir o capítulo" /></Screen>;
  if (!r.data) {
    return (
      <Screen title={title}>
        <ErrorState message={erroComDica(r.error, 'O capítulo não carregou.', 'Verifique a ligação e tente de novo.')} onRetry={r.reload} />
      </Screen>
    );
  }
  const verses = r.data;
  const hi = params.verse ? verses.findIndex((v) => v.verse === Number(params.verse)) : -1;
  const sel = escolhido !== null ? verses.find((v) => v.verse === escolhido) : undefined;
  const selG = sel ? { bookId: book[1], book: book[0], chapter, verse: sel.verse, text: sel.text } : null;

  return (
    <ReaderView
      title={title}
      subtitle={found ? 'Almeida Revista e Corrigida, 1911' : 'Livro não reconhecido. A mostrar o Evangelho de João.'}
      paragraphs={verses.map((v) => v.text)}
      renderParagraph={(text, i, style) => {
        const n = verses[i]?.verse ?? 0;
        const marcado = marcados.has(n);
        return (
          <Text style={[style, marcado ? { backgroundColor: theme.line } : null]} onLongPress={() => { tap('warn'); setEscolhido(n); }}
            accessibilityHint="Toque longo para guardar ou partilhar" accessibilityState={{ selected: marcado }}>
            <Text style={{ color: theme.accent, fontSize: Math.round((style.fontSize ?? 18) * 0.62), fontWeight: '700' }}>{`${n}  `}</Text>
            {text}
          </Text>
        );
      }}
      highlight={hi >= 0 ? hi : undefined}
      progress={chapter / book[2]}
      position={`Capítulo ${chapter} de ${book[2]}`}
      onPrev={chapter > 1 ? () => openChapter(chapter - 1) : undefined}
      onNext={chapter < book[2] ? () => openChapter(chapter + 1) : undefined}
      prevLabel="Capítulo anterior"
      nextLabel="Capítulo seguinte"
      footer={(
        <View style={{ gap: 12 }}>
          {r.source !== 'live' && <SourceNote source={r.source} error={r.error} onRetry={r.reload} />}
          {isPlanDay && plan && (doneToday
            ? <T size={14} muted style={{ textAlign: 'center' }}>Leitura de hoje já marcada. O plano avança amanhã.</T>
            : <Button kind="accent" label="Marcar leitura de hoje como feita" onPress={finishPlanDay} />)}
          <T size="nota" muted style={{ textAlign: 'center' }}>Toque longo num versículo para o guardar ou partilhar.</T>
          <Attribution>Almeida Revista e Corrigida, edição de Lisboa de 1911, domínio público.</Attribution>
          <Sheet visible={!!selG} onClose={() => setEscolhido(null)} title={selG ? referencia(selG) : ''} subtitle={selG?.text}>
            {!!selG && (
              <View>
                <Row title={marcados.has(selG.verse) ? 'Tirar dos guardados' : 'Guardar versículo'} onPress={() => { alternar(selG).then((on) => { tap(on ? 'success' : 'select'); aviso(on ? 'Versículo guardado' : 'Tirado dos guardados'); }); setEscolhido(null); }} />
                <Row title="Partilhar" onPress={() => { Share.share({ message: textoPartilha(selG) }).catch(() => {}); setEscolhido(null); }} />
              </View>
            )}
          </Sheet>
        </View>
      )}
    />
  );
}

registerModule({
  id: 'bible',
  en: { title: "Bible", tagline: "Reading, verse of the day and plans" },
  title: 'Bíblia',
  glyph: 'B',
  tagline: 'Leitura, versículo do dia e planos',
  order: 5,
  screens: { index: BibleHome, book: BookScreen, chapter: ChapterScreen },
  HomeCard: VerseCard,
  search: async (q) => {
    const ref = parseRef(q);
    if (ref) return [{ id: `ref-${q}`, moduleId: 'bible', title: `${ref.book[0]} ${ref.chapter}${ref.verse ? ':' + ref.verse : ''}`, subtitle: 'Abrir passagem', screen: 'chapter', params: { bookId: ref.book[1], chapter: ref.chapter, verse: ref.verse } }];
    const n = q.toLowerCase();
    return BOOKS.filter(([pt]) => pt.toLowerCase().includes(n)).slice(0, 4).map(([pt, id, ch]) => ({ id, moduleId: 'bible', title: pt, subtitle: 'Livro', screen: ch === 1 ? 'chapter' : 'book', params: { bookId: id, chapter: 1 } }));
  },
  sources: [{ name: 'bible-api.com', url: 'https://bible-api.com/', licence: 'Sem chave, 15 pedidos/30 s; tradução arc1911 (Almeida Revista e Corrigida, 1911) de domínio público' }],
});
