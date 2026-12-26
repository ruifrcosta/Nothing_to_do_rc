import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, getText, qs } from '../../core/http';
import { load, save } from '../../core/storage';
import { useResource } from '../../core/useResource';
import { useNav, useRouteState } from '../../core/nav';
import { READINGS } from '../../data/offline';
import { Attribution, Button, Card, Chip, Chips, DotArt, Dot, EmptyState, ErrorState, Loading, Row, Screen, SearchField, SectionTitle, SourceNote, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';

// Gutendex: catálogo do Project Gutenberg (livros de domínio público), sem chave.
type Book = { id: number; title: string; authors: { name: string }[]; subjects: string[]; languages: string[]; formats: Record<string, string>; download_count: number };
const booksUrl = (p: Record<string, string>) => `https://gutendex.com/books/?${qs(p)}`;
const searchBooks = async (p: Record<string, string>) => (await getJson<{ results: Book[] }>(booksUrl(p), { ttlMs: 6 * 3600000 })).results;

// Wikipedia em português (CC BY-SA).
type Summary = { title: string; extract: string; content_urls?: { mobile?: { page: string } } };
// A Wikipedia em português não tem o feed de destaques do dia; usamos um artigo ao acaso.
const articleOfDay = () => getJson<Summary>('https://pt.wikipedia.org/api/rest_v1/page/random/summary', { ttlMs: 0 });

const author = (b: Book) => b.authors.map((a) => a.name.split(', ').reverse().join(' ')).join(', ') || 'Autor desconhecido';
const LANGS = [{ id: 'pt', label: 'Português' }, { id: 'en', label: 'Inglês' }, { id: 'es', label: 'Espanhol' }, { id: 'fr', label: 'Francês' }];

type Recent = { id: number; title: string; page: number; subject?: string };

function ReadingHome() {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const [lang, setLang] = useRouteState('lang', 'pt');
  const [term, setTerm] = useRouteState('term', '');
  const [q, setQ] = useState(term);
  const [recent, setRecent] = useState<Recent[]>([]);
  useEffect(() => { load<Recent[]>('reading:recent', []).then(setRecent); }, []);
  const params: Record<string, string> = { languages: lang, ...(term ? { search: term } : {}) };
  const books = useResource({ load: () => searchBooks(params), cacheUrl: booksUrl(params), deps: [lang, term] });
  const topic = recent.find((r) => r.subject)?.subject;
  const recs = useResource({ load: () => searchBooks({ topic: topic ?? '', languages: lang }), enabled: !!topic, deps: [topic, lang] });
  const art = useResource({ load: articleOfDay });
  const refresh = () => { books.reload(); art.reload(); if (topic) recs.reload(); };
  const openArticle = (url?: string) => {
    if (!url) return;
    try { openExternal({ appId: 'none', webUrl: url }); } catch {}
  };

  return (
    <Screen title="Leitura" onRefresh={refresh} refreshing={books.status === 'loading' && !!books.data}>
      <SearchField placeholder="Procurar título ou autor" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>{LANGS.map((l) => <Chip key={l.id} label={l.label} active={l.id === lang} onPress={() => setLang(l.id)} />)}</Chips>

      {recent.length > 0 && !term && (
        <>
          <SectionTitle>Continuar a ler</SectionTitle>
          {recent.slice(0, 3).map((r) => <Row key={r.id} title={r.title} subtitle={`Página ${r.page + 1}`} onPress={() => go('reading', 'book', { id: r.id, title: r.title })} />)}
        </>
      )}

      {!term && (
        <>
          <SectionTitle>Descobrir na Wikipedia</SectionTitle>
          {art.status === 'loading' && <Loading />}
          {art.data && (
            <Card onPress={() => openArticle(art.data?.content_urls?.mobile?.page)}>
              <Dot size={22}>{art.data.title}</Dot>
              <T muted style={{ marginTop: 6 }} numberOfLines={6}>{art.data.extract}</T>
              <T size={12} muted style={{ marginTop: 8 }}>Wikipedia, CC BY-SA</T>
            </Card>
          )}
          {art.status === 'error' && <ErrorState message={`${art.error ?? 'O artigo não carregou.'} Verifique a ligação e tente de novo.`} onRetry={art.reload} />}
        </>
      )}

      {!term && recs.data && recs.data.length > 0 && (
        <>
          <SectionTitle>Recomendados para si</SectionTitle>
          {recs.data.slice(0, 4).map((b) => <Row key={b.id} left={<DotArt seed={b.title} size={44} dots={5} />} title={b.title} subtitle={author(b)} onPress={() => go('reading', 'book', { id: b.id, title: b.title, book: b })} />)}
        </>
      )}

      <SectionTitle>{term ? `Resultados para ${term}` : 'Livros livres'}</SectionTitle>
      <SourceNote source={books.source} error={books.error} onRetry={books.reload} />
      {books.status === 'loading' && !books.data && <Loading label="A abrir a biblioteca" />}
      {books.status === 'error' && <ErrorState message={`${books.error ?? 'A biblioteca não respondeu.'} Verifique a ligação e tente de novo.`} onRetry={books.reload} />}
      {books.status === 'ready' && books.data?.length === 0 && (
        <EmptyState title="Nenhum livro encontrado" hint={term ? 'Experimente outro título, outro autor ou outra língua.' : 'Não há livros nesta língua de momento. Escolha outra língua.'}
          action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : undefined} />
      )}
      {books.data?.map((b) => <Row key={b.id} left={<DotArt seed={b.title} size={44} dots={5} />} title={b.title} subtitle={author(b)} onPress={() => go('reading', 'book', { id: b.id, title: b.title, book: b })} />)}

      <SectionTitle>Sempre disponível</SectionTitle>
      {READINGS.map((r) => <Row key={r.id} title={r.title} subtitle={r.author} onPress={() => go('reading', 'offline', { id: r.id })} />)}
      <Attribution>Livros: Project Gutenberg via Gutendex, domínio público. Artigos: Wikipedia, CC BY-SA.</Attribution>
    </Screen>
  );
}

const PAGE = 2600;
function cleanGutenberg(text: string) {
  const start = text.search(/\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG[^\n]*\n/i);
  const end = text.search(/\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG/i);
  const body = text.slice(start >= 0 ? text.indexOf('\n', start) + 1 : 0, end > 0 ? end : undefined);
  return body.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** Tamanho da letra nos ecrãs de leitura, guardado no telefone. */
const SIZES = [14, 16, 18, 20, 22, 24, 26];
function useFontSize() {
  const [size, setSize] = useState(18);
  useEffect(() => { load<number>('reading:size', 18).then((v) => setSize(SIZES.includes(v) ? v : 18)); }, []);
  const change = (d: number) => {
    const next = SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(size) + d))];
    setSize(next);
    save('reading:size', next);
  };
  return { size, change };
}

function SizeChips({ size, change }: ReturnType<typeof useFontSize>) {
  return (
    <Chips>
      <Chip label="A-" active={false} onPress={size > SIZES[0] ? () => change(-1) : undefined} />
      <Chip label="A+" active={false} onPress={size < SIZES[SIZES.length - 1] ? () => change(1) : undefined} />
    </Chips>
  );
}

// Texto limpo guardado no telefone: abre sem descarregar de novo e funciona sem internet.
// Guarda só os últimos livros abertos para não encher o armazenamento.
type CachedBook = { book: Book; text: string };
const MAX_CACHED = 5;
async function cacheBook(id: number, entry: CachedBook) {
  const ids = await load<number[]>('reading:cached', []);
  const next = [id, ...ids.filter((x) => x !== id)];
  for (const old of next.slice(MAX_CACHED)) await save(`reading:text:${old}`, null);
  await save(`reading:text:${id}`, entry);
  await save('reading:cached', next.slice(0, MAX_CACHED));
}

const toPages = (text: string) => Array.from({ length: Math.ceil(text.length / PAGE) }, (_, i) => text.slice(i * PAGE, (i + 1) * PAGE));

async function rememberPage(id: number, title: string, page: number, subject?: string) {
  const pos = await load<Record<string, number>>('reading:pos', {});
  save('reading:pos', { ...pos, [id]: page });
  const list = await load<Recent[]>('reading:recent', []);
  const prev = list.find((x) => x.id === id);
  save('reading:recent', [{ id, title, page, subject: subject ?? prev?.subject }, ...list.filter((x) => x.id !== id)].slice(0, 10));
}

function BookScreen({ params }: ScreenProps) {
  const openExternal = useExternalApp();
  const scrollRef = useRef<any>(null);
  const font = useFontSize();
  const [page, setPage] = useState(0);
  const [posReady, setPosReady] = useState(false);
  const id = Number(params.id);
  const r = useResource({
    load: async () => {
      const cached = await load<CachedBook | null>(`reading:text:${id}`, null);
      if (cached?.text) return { book: cached.book, pages: toPages(cached.text) };
      const b: Book | undefined = params.book ?? (await searchBooks({ ids: String(id) }))[0];
      if (!b) throw new Error('Este livro já não está no catálogo.');
      const url = Object.entries(b.formats).find(([k]) => k.startsWith('text/plain'))?.[1];
      if (!url) throw new Error('Este livro não tem versão em texto simples.');
      const text = cleanGutenberg(await getText(url.replace('http://', 'https://')));
      cacheBook(id, { book: b, text });
      return { book: b, pages: toPages(text) };
    },
    deps: [id],
  });
  const title: string = params.title ?? r.data?.book.title ?? 'Livro';

  useEffect(() => {
    load<Record<string, number>>('reading:pos', {}).then(async (pos) => {
      const list = pos[id] === undefined ? await load<Recent[]>('reading:recent', []) : [];
      setPage(pos[id] ?? list.find((x) => x.id === id)?.page ?? 0);
      setPosReady(true);
    });
  }, [id]);

  // Entra em "Continuar a ler" logo ao abrir, não só depois de virar a página.
  useEffect(() => {
    if (r.data && posReady && r.data.pages.length) rememberPage(id, title, Math.min(page, r.data.pages.length - 1), r.data.book.subjects?.[0]?.split(' -- ')[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.data, posReady]);

  const turnTo = (p: number) => {
    setPage(p);
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    rememberPage(id, title, p, r.data?.book.subjects?.[0]?.split(' -- ')[0]);
  };

  const total = r.data?.pages.length ?? 0;
  const current = Math.min(page, Math.max(0, total - 1));
  return (
    <Screen title={title} scrollRef={scrollRef}>
      {r.status === 'loading' && <Loading label="A abrir o livro" />}
      {r.status === 'error' && (
        <ErrorState message={`${r.error ?? 'O livro não abriu.'} Tente de novo ou leia no site do Project Gutenberg.`} onRetry={r.reload}>
          <Button kind="ghost" label="Ler no Project Gutenberg" onPress={() => { try { openExternal({ appId: 'none', webUrl: `https://www.gutenberg.org/ebooks/${id}` }); } catch {} }} />
        </ErrorState>
      )}
      {r.data && total === 0 && <EmptyState title="Livro sem texto" hint="A versão em texto deste livro está vazia. Experimente outro livro." />}
      {r.data && total > 0 && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <T size={13} muted style={{ flex: 1 }}>{author(r.data.book)}, página {current + 1} de {total}</T>
            <SizeChips {...font} />
          </View>
          <T size={font.size} style={{ lineHeight: Math.round(font.size * 1.65) }}>{r.data.pages[current]}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="ghost" label="Anterior" disabled={current === 0} onPress={() => turnTo(current - 1)} style={{ flex: 1 }} />
            <Button label="Seguinte" disabled={current + 1 >= total} onPress={() => turnTo(current + 1)} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </Screen>
  );
}

function OfflineReading({ params }: ScreenProps) {
  const { back } = useNav();
  const font = useFontSize();
  const r = READINGS.find((x) => x.id === params.id);
  if (!r) {
    return (
      <Screen title="Leitura">
        <EmptyState title="Texto não encontrado" hint="Volte à Leitura e escolha outro texto." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }
  return (
    <Screen title={r.title}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <T muted style={{ flex: 1 }}>{r.author}</T>
        <SizeChips {...font} />
      </View>
      <T size={font.size} style={{ lineHeight: Math.round(font.size * 1.65) }}>{r.text}</T>
      <Attribution>Texto de domínio público.</Attribution>
    </Screen>
  );
}

registerModule({
  id: 'reading',
  title: 'Leitura',
  glyph: 'L',
  tagline: 'Livros livres, artigos e recomendações',
  order: 4,
  screens: { index: ReadingHome, book: BookScreen, offline: OfflineReading },
  search: async (q) => (await searchBooks({ search: q })).slice(0, 5).map((b) => ({ id: `book-${b.id}`, moduleId: 'reading', title: b.title, subtitle: author(b), screen: 'book', params: { id: b.id, title: b.title, book: b } })),
  sources: [
    { name: 'Gutendex (Project Gutenberg)', url: 'https://gutendex.com/', licence: 'Sem chave; livros de domínio público; servidor próprio recomendado em produção' },
    { name: 'Wikipedia REST', url: 'https://pt.wikipedia.org/api/rest_v1/', licence: 'Sem chave; CC BY-SA; identificar a app' },
  ],
});
