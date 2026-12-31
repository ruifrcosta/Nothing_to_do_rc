import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { getJson, getText, qs } from '@nothing/core/http';
import { load, save } from '@nothing/core/storage';
import { useResource } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { READINGS } from '@nothing/services/offline';
import { Attribution, Button, Card, Chip, Chips, DotArt, Dot, EmptyState, ErrorState, Loading, Row, Screen, SearchField, SectionTitle, SourceNote, T } from '@nothing/ui/componentes';
import { ReaderView } from '@nothing/ui/reader';
import { IaTextsPanel, LibrivoxPanel, loadRecentTexts, OpenLibraryPanel, StandardEbooksPanel, TextScreen, WikisourcePanel, type RecentText } from './texts';
import { wikisourceSearch } from './sources';
import { GoogleBookScreen, GoogleBooksPanel, GoogleKeyScreen } from './googleBooksUi';
import { viewerModule } from '@nothing/services/web/viewer';
import './tools';
import { erroComDica } from '@nothing/services/ui-apps/erro';

// Gutendex: catálogo do Project Gutenberg (livros de domínio público), sem chave.
type Book = { id: number; title: string; authors: { name: string }[]; subjects: string[]; languages: string[]; formats: Record<string, string>; download_count: number };
const booksUrl = (p: Record<string, string>) => `https://gutendex.com/books/?${qs(p)}`;
const searchBooks = async (p: Record<string, string>) => (await getJson<{ results: Book[] }>(booksUrl(p), { ttlMs: 6 * 3600000 })).results ?? [];

// Wikipédia em português (CC BY-SA).
const WIKI = 'https://pt.wikipedia.org';
type Summary = { title: string; extract: string };
const randomArticle = () => getJson<Summary>(`${WIKI}/api/rest_v1/page/random/summary`, { ttlMs: 0 });
type WikiHit = { title: string; snippet: string };
const wikiSearchUrl = (term: string) => `${WIKI}/w/api.php?${qs({ action: 'query', list: 'search', srsearch: term, srlimit: 5, format: 'json', origin: '*' })}`;
const wikiSearch = async (term: string) => (await getJson<{ query?: { search?: WikiHit[] } }>(wikiSearchUrl(term), { ttlMs: 3600000 })).query?.search ?? [];
const wikiTextUrl = (title: string) => `${WIKI}/w/api.php?${qs({ action: 'query', prop: 'extracts', explaintext: 1, exsectionformat: 'wiki', redirects: 1, format: 'json', origin: '*', titles: title })}`;
const stripHtml = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();

const author = (b: Book) => b.authors.map((a) => a.name.split(', ').reverse().join(' ')).join(', ') || 'Autor desconhecido';
const coverOf = (b?: Book | null) => (b?.formats?.['image/jpeg'] ?? '').replace('http://', 'https://') || undefined;
const subjectOf = (b?: Book | null) => b?.subjects?.[0]?.split(' -- ')[0];
const LANGS = [{ id: 'pt', label: 'Português' }, { id: 'todos', label: 'Todos' }];
const SOURCES = [
  { id: 'gutenberg', label: 'Gutenberg' }, { id: 'wikisource', label: 'Wikisource' }, { id: 'openlibrary', label: 'Open Library' },
  { id: 'arquivo', label: 'Internet Archive' }, { id: 'audiolivros', label: 'Audiolivros' }, { id: 'standard', label: 'Standard Ebooks' },
  { id: 'google', label: 'Google Livros' },
] as const;
type SourceId = (typeof SOURCES)[number]['id'];

type Recent = { id: number; title: string; page: number; total?: number; author?: string; cover?: string; subject?: string };

/** Capa do livro: imagem da Gutendex quando existe, senão arte em pontos. */
function Cover({ uri, seed, width }: { uri?: string; seed: string; width: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return <DotArt seed={seed} size={width} dots={width > 60 ? 7 : 5} />;
  return <Image source={{ uri }} onError={() => setFailed(true)} accessibilityIgnoresInvertColors
    style={{ width, height: Math.round(width * 1.45), borderRadius: width > 60 ? 16 : 10, backgroundColor: theme.line }} />;
}

/** Grupo de linhas dentro de um cartão, com separadores finos. */
function List({ children }: { children: React.ReactNode }) {
  return <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{children}</Card>;
}

function ProgressLine({ value }: { value: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden' }}>
      <View style={{ height: 4, width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`, backgroundColor: theme.accent }} />
    </View>
  );
}

function ReadingHome() {
  const { go } = useNav();
  const [langRaw, setLang] = useRouteState('lang', 'pt');
  const lang = langRaw === 'todos' ? 'todos' : 'pt';
  const [term, setTerm] = useRouteState('term', '');
  const [more, setMore] = useRouteState('more', false);
  const [fonte, setFonte] = useRouteState<SourceId>('fonte', 'gutenberg');
  const [recentTexts, setRecentTexts] = useState<RecentText[]>([]);
  useEffect(() => { loadRecentTexts().then(setRecentTexts); }, []);
  const [q, setQ] = useState(term);
  const [recent, setRecent] = useState<Recent[]>([]);
  useEffect(() => { load<Recent[]>('reading:recent', []).then(setRecent); }, []);

  const params: Record<string, string> = { ...(lang === 'pt' ? { languages: 'pt' } : {}), ...(term ? { search: term } : {}) };
  const books = useResource({ load: () => searchBooks(params), cacheUrl: booksUrl(params), deps: [lang, term], enabled: fonte === 'gutenberg' || !recent.length });
  const topic = recent.find((r) => r.subject)?.subject;
  const recParams: Record<string, string> = { topic: topic ?? '', ...(lang === 'pt' ? { languages: 'pt' } : {}) };
  const recs = useResource({ load: () => searchBooks(recParams), cacheUrl: booksUrl(recParams), enabled: !!topic && !term, deps: [topic, lang, term] });
  const art = useResource({ load: randomArticle, enabled: !term, deps: [term] });
  const wiki = useResource({ load: () => wikiSearch(term), cacheUrl: wikiSearchUrl(term), enabled: !!term, deps: [term] });
  const refresh = () => { if (fonte === 'gutenberg') books.reload(); if (term) wiki.reload(); else { art.reload(); if (topic) recs.reload(); } };

  const open = (b: Book) => go('reading', 'book', { id: b.id, title: b.title, book: b });
  const hero = recent[0];
  const starter = !hero ? books.data?.[0] : undefined;
  const recentIds = new Set(recent.map((r) => r.id));
  const recList = (recs.data ?? []).filter((b) => !recentIds.has(b.id)).slice(0, 5);
  const list = books.data ?? [];
  const shown = more ? list : list.slice(0, 10);
  const bookRow = (b: Book) => <Row key={b.id} left={<Cover uri={coverOf(b)} seed={b.title} width={40} />} title={b.title} subtitle={author(b)} onPress={() => open(b)} />;

  return (
    <Screen title="Leitura" onRefresh={refresh} refreshing={books.status === 'loading' && !!books.data}>
      {!term && hero && (
        <Card onPress={() => go('reading', 'book', { id: hero.id, title: hero.title })} accessibilityLabel={`Continuar a ler ${hero.title}`}>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Cover uri={hero.cover} seed={hero.title} width={92} />
            <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
              <T size={13} muted>Continuar a ler</T>
              <Dot size={24} numberOfLines={3} style={{ letterSpacing: 0 }}>{hero.title}</Dot>
              {!!hero.author && <T size={14} muted numberOfLines={1}>{hero.author}</T>}
              {!!hero.total && (
                <View style={{ marginTop: 8, gap: 8 }}>
                  <ProgressLine value={(hero.page + 1) / hero.total} />
                  <T size={13} muted>{`Página ${hero.page + 1} de ${hero.total}`}</T>
                </View>
              )}
            </View>
          </View>
        </Card>
      )}
      {!term && starter && (
        <Card onPress={() => open(starter)} accessibilityLabel={`Começar a ler ${starter.title}`}>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Cover uri={coverOf(starter)} seed={starter.title} width={92} />
            <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
              <T size={13} muted>Para começar</T>
              <Dot size={24} numberOfLines={3} style={{ letterSpacing: 0 }}>{starter.title}</Dot>
              <T size={14} muted numberOfLines={1}>{author(starter)}</T>
            </View>
          </View>
        </Card>
      )}

      <SearchField placeholder="Procurar título ou autor" value={q} onChangeText={setQ} onSubmit={(v) => { setTerm(v); setMore(false); }} />
      <Chips>{LANGS.map((l) => <Chip key={l.id} label={l.label} active={l.id === lang} onPress={() => { setLang(l.id); setMore(false); }} />)}</Chips>
      <Chips>{SOURCES.filter((x) => x.id !== 'standard' || lang === 'todos').map((x) => <Chip key={x.id} label={x.label} active={x.id === fonte} onPress={() => setFonte(x.id)} />)}</Chips>

      {!term && recentTexts.length > 0 && (
        <>
          <SectionTitle>Outros textos recentes</SectionTitle>
          <List>
            {recentTexts.slice(0, 5).map((r) => <Row key={r.key} left={<DotArt seed={r.title} size={40} dots={5} />} title={r.title}
              subtitle={`Página ${r.page + 1} de ${r.total}`} onPress={() => go('reading', 'texto', { src: r.src, id: r.id, title: r.title })} />)}
          </List>
        </>
      )}

      {fonte === 'wikisource' && <WikisourcePanel term={term} />}
      {fonte === 'openlibrary' && <OpenLibraryPanel term={term} pt={lang === 'pt'} />}
      {fonte === 'arquivo' && <IaTextsPanel term={term} pt={lang === 'pt'} />}
      {fonte === 'audiolivros' && <LibrivoxPanel term={term} pt={lang === 'pt'} />}
      {fonte === 'standard' && lang === 'todos' && <StandardEbooksPanel />}
      {fonte === 'google' && <GoogleBooksPanel term={term} pt={lang === 'pt'} />}

      {!term && recent.length > 1 && (
        <>
          <SectionTitle>Recentes</SectionTitle>
          <List>
            {recent.slice(1, 6).map((r) => <Row key={r.id} left={<Cover uri={r.cover} seed={r.title} width={40} />} title={r.title}
              subtitle={r.total ? `Página ${r.page + 1} de ${r.total}` : `Página ${r.page + 1}`} onPress={() => go('reading', 'book', { id: r.id, title: r.title })} />)}
          </List>
        </>
      )}

      {!term && recList.length > 0 && (
        <>
          <SectionTitle>Recomendados</SectionTitle>
          <List>{recList.map(bookRow)}</List>
        </>
      )}

      {fonte === 'gutenberg' && (
        <>
      <SectionTitle>{term ? `Resultados para ${term}` : lang === 'pt' ? 'Livros em português' : 'Livros mais lidos'}</SectionTitle>
      <SourceNote source={books.source} error={books.error} onRetry={books.reload} />
      {books.status === 'loading' && !books.data && <Loading label="A abrir a biblioteca" />}
      {books.status === 'error' && <ErrorState message={erroComDica(books.error, 'A biblioteca não respondeu.', 'Verifique a ligação e tente de novo.')} onRetry={books.reload} />}
      {books.status === 'ready' && list.length === 0 && (
        <EmptyState title="Nenhum livro encontrado" hint={term ? (lang === 'pt' ? 'Experimente outro título ou escolha Todos para ver livros noutras línguas.' : 'Experimente outro título ou outro autor.') : 'A biblioteca não devolveu livros. Puxe para actualizar.'}
          action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : undefined} />
      )}
      {list.length > 0 && <List>{shown.map(bookRow)}</List>}
      {list.length > 10 && <Button kind="ghost" label={more ? 'Mostrar menos' : `Mostrar todos (${list.length})`} onPress={() => setMore(!more)} />}
        </>
      )}

      {term ? (
        <>
          <SectionTitle>Na Wikipédia</SectionTitle>
          {wiki.status === 'loading' && !wiki.data && <Loading label="A procurar artigos" />}
          {wiki.status === 'error' && <ErrorState message={erroComDica(wiki.error, 'A Wikipédia não respondeu.', 'Tente de novo.')} onRetry={wiki.reload} />}
          {wiki.data && wiki.data.length === 0 && <EmptyState title="Sem artigos com esse nome" hint="Experimente outra palavra." />}
          {!!wiki.data?.length && <List>{wiki.data.map((h) => <Row key={h.title} title={h.title} subtitle={stripHtml(h.snippet)} onPress={() => go('reading', 'article', { title: h.title })} />)}</List>}
        </>
      ) : (
        <>
          <SectionTitle action={<Button kind="ghost" label="Outro artigo" onPress={art.reload} style={{ minHeight: 36, paddingHorizontal: 16 }} />}>Wikipédia</SectionTitle>
          {art.status === 'loading' && !art.data && <Loading label="A escolher um artigo" />}
          {art.status === 'error' && <ErrorState message={erroComDica(art.error, 'O artigo não carregou.', 'Verifique a ligação e tente de novo.')} onRetry={art.reload} />}
          {art.data && <List><Row title={art.data.title} subtitle={art.data.extract} onPress={() => art.data && go('reading', 'article', { title: art.data.title })} /></List>}
        </>
      )}

      {!term && (
        <>
          <SectionTitle>Sempre disponível</SectionTitle>
          <List>{READINGS.map((r) => <Row key={r.id} left={<DotArt seed={r.title} size={40} dots={5} />} title={r.title} subtitle={r.author} onPress={() => go('reading', 'offline', { id: r.id })} />)}</List>
        </>
      )}
      <Attribution>Livros: Project Gutenberg via Gutendex, Wikisource, Open Library, Internet Archive, Standard Ebooks e LibriVox, em domínio público ou com licença livre. Artigos: Wikipédia em português, CC BY-SA.</Attribution>
    </Screen>
  );
}

function cleanGutenberg(text: string) {
  const start = text.search(/\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG[^\n]*\n/i);
  const end = text.search(/\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG/i);
  const body = text.slice(start >= 0 ? text.indexOf('\n', start) + 1 : 0, end > 0 ? end : undefined);
  return body.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Parágrafos a partir do texto do Gutenberg: junta as linhas partidas a 70 caracteres,
 * mas mantém as quebras em poesia (linhas curtas).
 */
function toParagraphs(text: string) {
  return text.split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    const avg = lines.reduce((n, l) => n + l.length, 0) / lines.length;
    return avg < 45 && lines.length > 1 ? lines.join('\n') : lines.join(' ');
  }).filter(Boolean);
}

/** Páginas de cerca de 3000 caracteres, sem cortar parágrafos. */
function toPages(paragraphs: string[]) {
  const pages: string[][] = [];
  let cur: string[] = [];
  let size = 0;
  for (const p of paragraphs) {
    if (size > 0 && size + p.length > 3000) { pages.push(cur); cur = []; size = 0; }
    cur.push(p);
    size += p.length;
  }
  if (cur.length) pages.push(cur);
  return pages;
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

async function rememberPage(entry: Recent) {
  const pos = await load<Record<string, number>>('reading:pos', {});
  save('reading:pos', { ...pos, [entry.id]: entry.page });
  const list = await load<Recent[]>('reading:recent', []);
  const prev = list.find((x) => x.id === entry.id);
  save('reading:recent', [{ ...prev, ...entry, subject: entry.subject ?? prev?.subject }, ...list.filter((x) => x.id !== entry.id)].slice(0, 10));
}

function BookScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const [page, setPage] = useState(0);
  const [posReady, setPosReady] = useState(false);
  const id = Number(params.id);
  const r = useResource({
    load: async () => {
      const cached = await load<CachedBook | null>(`reading:text:${id}`, null);
      if (cached?.text) return cached;
      const b: Book | undefined = params.book ?? (await searchBooks({ ids: String(id) }))[0];
      if (!b) throw new Error('Este livro já não está no catálogo.');
      const url = Object.entries(b.formats).find(([k]) => k.startsWith('text/plain'))?.[1];
      if (!url) throw new Error('Este livro não tem versão em texto simples.');
      const text = cleanGutenberg(await getText(url.replace('http://', 'https://'), 30000));
      cacheBook(id, { book: b, text });
      return { book: b, text };
    },
    deps: [id],
  });
  const pages = useMemo(() => (r.data ? toPages(toParagraphs(r.data.text)) : []), [r.data]);
  const title: string = r.data?.book.title ?? params.title ?? 'Livro';
  const total = pages.length;
  const current = Math.min(page, Math.max(0, total - 1));
  const entry = (p: number): Recent => ({ id, title, page: p, total, author: r.data ? author(r.data.book) : undefined, cover: coverOf(r.data?.book), subject: subjectOf(r.data?.book) });

  useEffect(() => {
    load<Record<string, number>>('reading:pos', {}).then(async (pos) => {
      const list = pos[id] === undefined ? await load<Recent[]>('reading:recent', []) : [];
      setPage(pos[id] ?? list.find((x) => x.id === id)?.page ?? 0);
      setPosReady(true);
    });
  }, [id]);

  // Entra em "Continuar a ler" logo ao abrir, não só depois de virar a página.
  useEffect(() => {
    if (r.data && posReady && total) rememberPage(entry(current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.data, posReady, total]);

  const turnTo = (p: number) => { setPage(p); rememberPage(entry(p)); };
  const site = () => go(viewerModule(), 'pagina', { url: `https://www.gutenberg.org/ebooks/${id}` });

  if (r.status === 'loading' && !r.data) return <Screen title={title}><Loading label="A abrir o livro" /></Screen>;
  if (!r.data) {
    return (
      <Screen title={title}>
        <ErrorState message={erroComDica(r.error, 'O livro não abriu.', 'Tente de novo ou leia no site do Project Gutenberg.')} onRetry={r.reload}>
          <Button kind="ghost" label="Abrir no navegador" onPress={site} />
        </ErrorState>
      </Screen>
    );
  }
  if (!total) return <Screen title={title}><EmptyState title="Livro sem texto" hint="A versão em texto deste livro está vazia. Experimente outro livro." action={{ label: 'Abrir no navegador', onPress: site }} /></Screen>;

  return (
    <ReaderView
      title={title}
      subtitle={current === 0 ? author(r.data.book) : `${author(r.data.book)}, página ${current + 1}`}
      paragraphs={pages[current]}
      progress={(current + 1) / total}
      position={`Página ${current + 1} de ${total}`}
      onPrev={current > 0 ? () => turnTo(current - 1) : undefined}
      onNext={current + 1 < total ? () => turnTo(current + 1) : undefined}
      prevLabel="Página anterior"
      nextLabel="Página seguinte"
      footer={<Attribution>Project Gutenberg, domínio público.</Attribution>}
    />
  );
}

const STOP_SECTIONS = ['referencias', 'ligacoes externas', 'bibliografia', 'ver tambem', 'notas', 'notas e referencias', 'leitura adicional', 'fontes'];
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Texto limpo do artigo: secções como linhas próprias, sem referências nem ligações externas. */
function wikiParagraphs(extract: string) {
  const out: { text: string; heading: boolean }[] = [];
  for (const raw of extract.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^(=+)\s*(.*?)\s*\1$/);
    if (h) {
      if (STOP_SECTIONS.includes(norm(h[2]))) break;
      if (h[2]) out.push({ text: h[2], heading: true });
      continue;
    }
    out.push({ text: line, heading: false });
  }
  // Retira títulos de secção sem texto a seguir.
  return out.filter((p, i) => !p.heading || (out[i + 1] && !out[i + 1].heading));
}

function ArticleScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const { theme } = useTheme();
  const title = String(params.title ?? '');
  const r = useResource({
    load: async () => {
      const res = await getJson<{ query?: { pages?: Record<string, { title?: string; extract?: string; missing?: string }> } }>(wikiTextUrl(title), { ttlMs: 24 * 3600000 });
      const page = Object.values(res.query?.pages ?? {})[0];
      if (!page || page.missing !== undefined || !page.extract) throw new Error('Artigo não encontrado na Wikipédia em português.');
      return { title: page.title ?? title, paras: wikiParagraphs(page.extract) };
    },
    deps: [title],
  });
  const url = `${WIKI}/wiki/${encodeURIComponent((r.data?.title ?? title).replace(/ /g, '_'))}`;
  const openSite = () => go(viewerModule(), 'pagina', { url });

  if (r.status === 'loading' && !r.data) return <Screen title={title}><Loading label="A abrir o artigo" /></Screen>;
  if (!r.data || !r.data.paras.length) {
    return (
      <Screen title={title}>
        <ErrorState message={erroComDica(r.error, 'O artigo não tem texto.', 'Tente de novo ou abra no navegador.')} onRetry={r.reload}>
          <Button kind="ghost" label="Abrir no navegador" onPress={openSite} />
        </ErrorState>
      </Screen>
    );
  }
  const paras = r.data.paras;
  return (
    <ReaderView
      title={r.data.title}
      subtitle="Wikipédia em português"
      paragraphs={paras.map((p) => p.text)}
      renderParagraph={(text, i, style) => paras[i]?.heading
        ? <Text style={[style, { fontWeight: '700', fontSize: (style.fontSize ?? 18) + 2, marginTop: 8 }]} accessibilityRole="header">{text}</Text>
        : <Text style={style} selectable>{text}</Text>}
      footer={(
        <View style={{ gap: 12, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <Attribution>Texto da Wikipédia, CC BY-SA. Tabelas e imagens só aparecem no original.</Attribution>
          <Button kind="ghost" label="Abrir no navegador" onPress={openSite} />
        </View>
      )}
    />
  );
}

function OfflineReading({ params }: ScreenProps) {
  const { back } = useNav();
  const r = READINGS.find((x) => x.id === params.id);
  if (!r) {
    return (
      <Screen title="Leitura">
        <EmptyState title="Texto não encontrado" hint="Volte à Leitura e escolha outro texto." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }
  return <ReaderView title={r.title} subtitle={r.author} paragraphs={r.text.split(/\n\s*\n/)} footer={<Attribution>Texto de domínio público.</Attribution>} />;
}

registerModule({
  id: 'reading',
  title: 'Leitura',
  glyph: 'L',
  tagline: 'Livros livres, artigos e recomendações',
  order: 4,
  screens: { index: ReadingHome, book: BookScreen, article: ArticleScreen, offline: OfflineReading, texto: TextScreen, gbook: GoogleBookScreen, googlechave: GoogleKeyScreen },
  search: async (q) => {
    const [g, w] = await Promise.allSettled([searchBooks({ search: q }), wikisourceSearch(q)]);
    return [
      ...(g.status === 'fulfilled' ? g.value.slice(0, 4).map((b) => ({ id: `book-${b.id}`, moduleId: 'reading', title: b.title, subtitle: author(b), screen: 'book', params: { id: b.id, title: b.title, book: b } })) : []),
      ...(w.status === 'fulfilled' ? w.value.slice(0, 3).map((b) => ({ id: b.key, moduleId: 'reading', title: b.title, subtitle: 'Wikisource', screen: 'texto', params: { src: 'wikisource', id: b.read?.id, title: b.title } })) : []),
    ];
  },
  sources: [
    { name: 'Gutendex (Project Gutenberg)', url: 'https://gutendex.com/', licence: 'Sem chave; livros de domínio público; servidor próprio recomendado em produção' },
    { name: 'Wikipédia em português', url: 'https://pt.wikipedia.org/w/api.php', licence: 'Sem chave; CC BY-SA; identificar a app' },
    { name: 'Wikisource em português', url: 'https://pt.wikisource.org/w/api.php', licence: 'Sem chave; textos em domínio público' },
    { name: 'Open Library', url: 'https://openlibrary.org/developers/api', licence: 'Sem chave; empréstimos abrem no site' },
    { name: 'Internet Archive, textos', url: 'https://archive.org/developers/', licence: 'Sem chave; domínio público ou Creative Commons' },
    { name: 'Standard Ebooks', url: 'https://standardebooks.org/feeds', licence: 'Feed público de novidades; domínio público (CC0)' },
    { name: 'LibriVox', url: 'https://librivox.org/api/info', licence: 'Sem chave; audiolivros em domínio público' },
    { name: 'Google Books', url: 'https://developers.google.com/books/docs/v1/using', licence: 'Sem chave para pouco uso; chave opcional do utilizador; só metadados e ligação para a página oficial' },
  ],
});
