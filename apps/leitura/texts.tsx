import { useEffect, useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import { hasModule, type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { useResource, type ResourceState } from '@nothing/core/useResource';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, DotArt, EmptyState, ErrorState, Loading, Row, Screen, SectionTitle, SourceNote, T } from '@nothing/ui/componentes';
import { ReaderView } from '@nothing/ui/reader';
import { useExternalApp, useOpenInside } from '@nothing/services/ExternalAppSheet';
import {
  iaTexts, iaTextsUrl, librivox, librivoxUrl, loadText, openLibrary, openLibraryUrl, seKey, standardEbooks, wikisourceSearch, wikisourceSearchUrl, WS_AUTHORS,
  type BookItem, type TextSource,
} from './sources';
import type { LvBook } from './sources';
import { contarPagina } from './estantes';
import { erroComDica } from '@nothing/services/ui-apps/erro';

/*
 * Listas das outras bibliotecas (Wikisource, Open Library, Internet Archive, Standard Ebooks, LibriVox)
 * e o ecrã de leitura dos textos que se podem ler dentro do FDAIE.
 */

function Thumb({ uri, seed }: { uri?: string; seed: string }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return <DotArt seed={seed} size={40} dots={5} />;
  return <Image source={{ uri }} onError={() => setFailed(true)} accessibilityIgnoresInvertColors style={{ width: 40, height: 58, borderRadius: 10, backgroundColor: theme.line }} />;
}

function List({ children }: { children: React.ReactNode }) {
  return <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{children}</Card>;
}

function Status<T>({ r, label }: { r: ResourceState<T>; label: string }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={label} />}
      {r.status === 'error' && <ErrorState message={erroComDica(r.error, 'A biblioteca não respondeu.', 'Verifique a ligação e tente de novo.')} onRetry={r.reload} />}
    </>
  );
}

function BookRows({ items }: { items: BookItem[] }) {
  const { go } = useNav();
  const openExternal = useExternalApp();
  return (
    <List>
      {items.map((b) => (
        <Row key={b.key} left={<Thumb uri={b.cover} seed={b.title} />} title={b.title} subtitle={[b.author, b.year, b.note].filter(Boolean).join(', ')}
          onPress={() => (b.read ? go('reading', 'texto', { src: b.read.src, id: b.read.id, title: b.title }) : b.site ? openExternal({ appId: 'none', webUrl: b.site }) : undefined)} />
      ))}
    </List>
  );
}

export function WikisourcePanel({ term }: { term: string }) {
  const [author, setAuthor] = useState(WS_AUTHORS[0]);
  const query = term || author;
  const r = useResource({ load: () => wikisourceSearch(query), cacheUrl: wikisourceSearchUrl(query), deps: [query] });
  return (
    <>
      {!term && <Chips>{WS_AUTHORS.map((a) => <Chip key={a} label={a} active={author === a} onPress={() => setAuthor(a)} />)}</Chips>}
      <SectionTitle>{term ? `Na Wikisource: ${term}` : `Obras de ${author}`}</SectionTitle>
      <Status r={r} label="A procurar na Wikisource" />
      {!!r.data?.length && <BookRows items={r.data} />}
      {r.data && !r.data.length && <EmptyState title="Sem textos" hint="A Wikisource em português não tem textos com esse nome. Experimente o nome do autor." />}
      <Attribution>Textos da Wikisource em português, domínio público.</Attribution>
    </>
  );
}

export function OpenLibraryPanel({ term, pt }: { term: string; pt: boolean }) {
  const r = useResource({ load: () => openLibrary(term, pt), cacheUrl: openLibraryUrl(term, pt), deps: [term, pt] });
  return (
    <>
      <SectionTitle>{term ? `Na Open Library: ${term}` : 'Literatura portuguesa na Open Library'}</SectionTitle>
      <T size={13} muted>Os livros em domínio público abrem aqui. Os outros abrem a ficha ou o empréstimo no site da Open Library.</T>
      <Status r={r} label="A procurar na Open Library" />
      {!!r.data?.length && <BookRows items={r.data} />}
      {r.data && !r.data.length && <EmptyState title="Sem livros" hint="Experimente outro título ou autor." />}
      <Attribution>Open Library, Internet Archive. Fichas e capas de uso livre.</Attribution>
    </>
  );
}

export function IaTextsPanel({ term, pt }: { term: string; pt: boolean }) {
  const r = useResource({ load: () => iaTexts(term, pt), cacheUrl: iaTextsUrl(term, pt), deps: [term, pt] });
  return (
    <>
      <SectionTitle>{term ? `No Internet Archive: ${term}` : pt ? 'Livros em português no Internet Archive' : 'Livros livres no Internet Archive'}</SectionTitle>
      <Status r={r} label="A abrir o Internet Archive" />
      {!!r.data?.length && <BookRows items={r.data} />}
      {r.data && !r.data.length && <EmptyState title="Sem livros" hint="Experimente outro título ou autor." />}
      <Attribution>Internet Archive, só livros em domínio público ou com licença Creative Commons.</Attribution>
    </>
  );
}

export function StandardEbooksPanel() {
  const r = useResource({ load: standardEbooks, cacheUrl: seKey });
  return (
    <>
      <SectionTitle>Novidades da Standard Ebooks</SectionTitle>
      <T size={13} muted>Edições cuidadas de clássicos em domínio público. Os textos estão em inglês.</T>
      <Status r={r} label="A abrir a Standard Ebooks" />
      {!!r.data?.length && <BookRows items={r.data} />}
      {r.data && !r.data.length && <EmptyState title="Sem novidades" hint="A Standard Ebooks não devolveu livros agora." />}
      <Attribution>Standard Ebooks, domínio público (CC0).</Attribution>
    </>
  );
}

const lvAuthor = (b: { authors?: { first_name: string; last_name: string }[] }) => b.authors?.map((a) => `${a.first_name} ${a.last_name}`.trim()).join(', ') ?? '';

export function LibrivoxPanel({ term, pt }: { term: string; pt: boolean }) {
  const { go } = useNav();
  const inside = useOpenInside();
  // No FDAIE o audiolivro toca na Música; a app autónoma Leitura abre a página do livro na LibriVox, dentro da app.
  const listen = (b: LvBook) => {
    if (hasModule('audio')) go('audio', 'livro', { id: b.id, kind: 'book' });
    else inside(b.url_librivox && /^https:\/\/librivox\.org\//.test(b.url_librivox) ? b.url_librivox : 'https://librivox.org/', { title: b.title });
  };
  const r = useResource({ load: () => librivox(term, pt), cacheUrl: librivoxUrl(term, pt), deps: [term, pt] });
  return (
    <>
      <SectionTitle>{pt ? 'Audiolivros em português' : 'Audiolivros'}</SectionTitle>
      <Status r={r} label="A procurar na LibriVox" />
      {!!r.data?.length && (
        <List>
          {r.data.map((b) => <Row key={b.id} left={<DotArt seed={b.title} size={40} dots={5} />} title={b.title} subtitle={[lvAuthor(b), b.totaltime].filter(Boolean).join(', ')} onPress={() => listen(b)} />)}
        </List>
      )}
      {r.data && !r.data.length && <EmptyState title="Sem audiolivros" hint={term ? `Nenhum título começa por "${term}".` : 'A LibriVox não devolveu títulos.'} />}
      <Attribution>Audiolivros de domínio público lidos por voluntários da LibriVox. Tocam no leitor da Música.</Attribution>
    </>
  );
}

// ---- leitura

type CachedText = Awaited<ReturnType<typeof loadText>>;
const MAX_CACHED = 5;
const textKey = (src: string, id: string) => `${src}:${id}`;

async function cacheText(key: string, data: CachedText) {
  const ids = await load<string[]>('reading:textCached', []);
  const next = [key, ...ids.filter((x) => x !== key)];
  for (const old of next.slice(MAX_CACHED)) await save(`reading:t:${old}`, null);
  await save(`reading:t:${key}`, data);
  await save('reading:textCached', next.slice(0, MAX_CACHED));
}

export type RecentText = { key: string; src: TextSource; id: string; title: string; page: number; total: number };
export const loadRecentTexts = () => load<RecentText[]>('reading:recentTexts', []);
async function rememberText(entry: RecentText) {
  const list = await loadRecentTexts();
  save('reading:recentTexts', [entry, ...list.filter((x) => x.key !== entry.key)].slice(0, 10));
}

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

export function TextScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const src = (['wikisource', 'ia', 'se'].includes(String(params.src)) ? params.src : 'wikisource') as TextSource;
  const id = String(params.id ?? '');
  const key = textKey(src, id);
  const [page, setPage] = useState(0);
  const r = useResource({
    load: async () => {
      const cached = await load<CachedText | null>(`reading:t:${key}`, null);
      if (cached?.paragraphs?.length) return cached;
      const data = await loadText(src, id);
      if (data.paragraphs.length > 3) cacheText(key, data);
      return data;
    },
    deps: [key],
    enabled: !!id,
  });
  const pages = useMemo(() => (r.data ? toPages(r.data.paragraphs) : []), [r.data]);
  const total = pages.length;
  const current = Math.min(page, Math.max(0, total - 1));
  const title = r.data?.title ?? String(params.title ?? 'Texto');

  useEffect(() => {
    loadRecentTexts().then((list) => { const p = list.find((x) => x.key === key)?.page; if (p) setPage(p); });
  }, [key]);
  useEffect(() => {
    if (r.data && total) rememberText({ key, src, id, title, page: current, total });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.data, total, current]);

  if (!id) return <Screen title="Texto"><EmptyState title="Texto não encontrado" hint="Volte à Leitura e escolha outro texto." /></Screen>;
  if (r.status === 'loading' && !r.data) return <Screen title={title}><Loading label="A abrir o texto" /></Screen>;
  if (!r.data) {
    return (
      <Screen title={title}>
        <ErrorState message={erroComDica(r.error, 'O texto não abriu.', 'Tente de novo ou abra no site da fonte.')} onRetry={r.reload} />
      </Screen>
    );
  }
  const data = r.data;
  const site = () => openExternal({ appId: 'none', webUrl: data.site });
  // Obra dividida em capítulos (comum na Wikisource): mostra o índice.
  if (data.chapters.length && data.paragraphs.join(' ').length < 2500) {
    return (
      <Screen title={title}>
        <SectionTitle>Capítulos</SectionTitle>
        <List>{data.chapters.map((c) => <Row key={c.id} title={c.title} onPress={() => go('reading', 'texto', { src, id: c.id, title: c.title })} />)}</List>
        <Button kind="ghost" label={`Abrir no site da ${data.sourceName}`} onPress={site} />
        <Attribution>{`${data.sourceName}. ${data.licence}.`}</Attribution>
      </Screen>
    );
  }
  if (!total) return <Screen title={title}><EmptyState title="Texto vazio" hint="Esta fonte não tem texto para ler aqui." action={{ label: 'Abrir no site', onPress: site }} /></Screen>;
  return (
    <ReaderView
      title={title}
      subtitle={current === 0 ? data.author : `${data.author ? `${data.author}, ` : ''}página ${current + 1}`}
      paragraphs={pages[current]}
      progress={(current + 1) / total}
      position={`Página ${current + 1} de ${total}`}
      onPrev={current > 0 ? () => setPage(current - 1) : undefined}
      onNext={current + 1 < total ? () => { setPage(current + 1); contarPagina().catch(() => {}); } : undefined}
      prevLabel="Página anterior"
      nextLabel="Página seguinte"
      footer={(
        <View style={{ gap: 12 }}>
          {data.chapters.length > 0 && current + 1 === total && (
            <List>{data.chapters.slice(0, 40).map((c) => <Row key={c.id} title={c.title} onPress={() => go('reading', 'texto', { src, id: c.id, title: c.title })} />)}</List>
          )}
          <Attribution>{`${data.sourceName}. ${data.licence}.`}</Attribution>
        </View>
      )}
    />
  );
}
