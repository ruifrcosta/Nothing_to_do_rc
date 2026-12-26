import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, getText, qs } from '../../core/http';
import { load, save } from '../../core/storage';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { READINGS } from '../../data/offline';
import { Attribution, Button, Card, Chip, Chips, DotArt, Dot, ErrorState, Field, Loading, Row, Screen, SectionTitle, SourceNote, T } from '../../ui/kit';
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

function ReadingHome() {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const [lang, setLang] = useState('pt');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [recent, setRecent] = useState<{ id: number; title: string; page: number; subject?: string }[]>([]);
  useEffect(() => { load('reading:recent', []).then(setRecent); }, []);
  const params: Record<string, string> = { languages: lang, ...(term ? { search: term } : {}) };
  const books = useResource({ load: () => searchBooks(params), cacheUrl: booksUrl(params), deps: [lang, term] });
  const topic = recent.find((r) => r.subject)?.subject;
  const recs = useResource({ load: () => searchBooks({ topic: topic!, languages: lang }), enabled: !!topic, deps: [topic, lang] });
  const art = useResource({ load: articleOfDay });

  return (
    <Screen title="Leitura">
      <Field placeholder="Procurar título ou autor" value={q} onChangeText={setQ} onSubmitEditing={() => setTerm(q.trim())} returnKeyType="search" />
      <Chips>{LANGS.map((l) => <Chip key={l.id} label={l.label} active={l.id === lang} onPress={() => setLang(l.id)} />)}</Chips>

      {recent.length > 0 && (
        <>
          <SectionTitle>Continuar a ler</SectionTitle>
          {recent.slice(0, 3).map((r) => <Row key={r.id} title={r.title} subtitle={`Página ${r.page + 1}`} onPress={() => go('reading', 'book', { id: r.id, title: r.title })} />)}
        </>
      )}

      <SectionTitle>Descobrir na Wikipedia</SectionTitle>
      {art.status === 'loading' && <Loading />}
      {art.data && (
        <Card onPress={() => art.data?.content_urls?.mobile?.page && openExternal({ appId: 'none', webUrl: art.data.content_urls.mobile.page })}>
          <Dot size={22}>{art.data.title}</Dot>
          <T muted style={{ marginTop: 6 }} numberOfLines={6}>{art.data.extract}</T>
          <T size={12} muted style={{ marginTop: 8 }}>Wikipedia, CC BY-SA</T>
        </Card>
      )}
      {art.status === 'error' && <ErrorState message={art.error ?? ''} onRetry={art.reload} />}

      {recs.data && recs.data.length > 0 && (
        <>
          <SectionTitle>Recomendados para si</SectionTitle>
          {recs.data.slice(0, 4).map((b) => <Row key={b.id} left={<DotArt seed={b.title} size={44} dots={5} />} title={b.title} subtitle={author(b)} onPress={() => go('reading', 'book', { id: b.id, title: b.title, book: b })} />)}
        </>
      )}

      <SectionTitle>Livros livres</SectionTitle>
      <SourceNote source={books.source} error={books.error} onRetry={books.reload} />
      {books.status === 'loading' && <Loading label="A abrir a biblioteca" />}
      {books.status === 'error' && <ErrorState message={books.error ?? ''} onRetry={books.reload} />}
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

function BookScreen({ params }: ScreenProps) {
  const openExternal = useExternalApp();
  const [page, setPage] = useState(0);
  const r = useResource({
    load: async () => {
      const b: Book = params.book ?? (await searchBooks({ ids: String(params.id) }))[0];
      const url = Object.entries(b.formats).find(([k]) => k.startsWith('text/plain'))?.[1];
      if (!url) throw new Error('Este livro não tem versão em texto simples.');
      const text = cleanGutenberg(await getText(url.replace('http://', 'https://')));
      return { book: b, pages: Array.from({ length: Math.ceil(text.length / PAGE) }, (_, i) => text.slice(i * PAGE, (i + 1) * PAGE)) };
    },
    deps: [params.id],
  });

  useEffect(() => {
    load<{ id: number; page: number }[]>('reading:recent', []).then((list) => setPage(list.find((x) => x.id === params.id)?.page ?? 0));
  }, [params.id]);

  const go = async (p: number) => {
    setPage(p);
    const list = await load<any[]>('reading:recent', []);
    const entry = { id: params.id, title: params.title, page: p, subject: r.data?.book.subjects?.[0]?.split(' -- ')[0] };
    save('reading:recent', [entry, ...list.filter((x) => x.id !== params.id)].slice(0, 10));
  };

  return (
    <Screen title={params.title}>
      {r.status === 'loading' && <Loading label="A abrir o livro" />}
      {r.status === 'error' && (
        <ErrorState message={r.error ?? ''} onRetry={r.reload}>
          <Button kind="ghost" label="Ler no Project Gutenberg" onPress={() => openExternal({ appId: 'none', webUrl: `https://www.gutenberg.org/ebooks/${params.id}` })} />
        </ErrorState>
      )}
      {r.data && (
        <>
          <T size={13} muted>{author(r.data.book)}, página {page + 1} de {r.data.pages.length}</T>
          <T size={18} style={{ lineHeight: 30 }}>{r.data.pages[page]}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="ghost" label="Anterior" disabled={page === 0} onPress={() => go(page - 1)} style={{ flex: 1 }} />
            <Button label="Seguinte" disabled={page + 1 >= r.data.pages.length} onPress={() => go(page + 1)} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </Screen>
  );
}

function OfflineReading({ params }: ScreenProps) {
  const r = READINGS.find((x) => x.id === params.id)!;
  return (
    <Screen title={r.title}>
      <T muted>{r.author}</T>
      <T size={19} style={{ lineHeight: 32 }}>{r.text}</T>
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
