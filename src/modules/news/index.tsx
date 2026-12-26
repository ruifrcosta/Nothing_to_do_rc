import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { registerModule } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { env } from '../../core/env';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { load, save } from '../../core/storage';
import { Attribution, Card, Chip, Chips, Dot, EmptyState, ErrorState, Loading, Row, Screen, SourceNote, T } from '../../ui/kit';

type Item = { id: string; title: string; source: string; url: string; at?: string };

const strip = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const ymd = () => {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
};

/** url é uma função: a data do dia tem de ser calculada no momento, não ao abrir a app. */
type Feed = { id: string; label: string; needsKey?: boolean; load: () => Promise<Item[]>; url?: () => string };

const FEEDS: Feed[] = [
  {
    id: 'angola', label: 'Angola', needsKey: true,
    // GNews: chave gratuita (plano de programador); definir EXPO_PUBLIC_GNEWS_KEY.
    load: async () => (await getJson<{ articles: any[] }>(`https://gnews.io/api/v4/search?${qs({ q: 'Angola', lang: 'pt', max: 20, apikey: env.gnewsKey })}`, { ttlMs: 30 * 60000 })).articles.map((a, i) => ({ id: `g${i}${a.url}`, title: a.title, source: a.source?.name ?? 'GNews', url: a.url, at: a.publishedAt })),
  },
  {
    id: 'mundo', label: 'Mundo',
    // Wikipedia, secção "Em destaque nas notícias" (CC BY-SA), sem chave.
    url: () => `https://en.wikipedia.org/api/rest_v1/feed/featured/${ymd()}`,
    load: async () => {
      const f = await getJson<{ news?: { story: string; links: { content_urls?: { mobile?: { page: string } } }[] }[] }>(`https://en.wikipedia.org/api/rest_v1/feed/featured/${ymd()}`, { ttlMs: 60 * 60000 });
      return (f.news ?? []).map((n, i) => ({ id: `w${ymd()}${i}`, title: strip(n.story), source: 'Wikipedia, em inglês', url: n.links[0]?.content_urls?.mobile?.page ?? 'https://en.wikipedia.org/wiki/Portal:Current_events' }));
    },
  },
  {
    id: 'tech', label: 'Tecnologia',
    // Hacker News (API Firebase oficial), sem chave.
    load: async () => {
      const ids = (await getJson<number[]>('https://hacker-news.firebaseio.com/v0/topstories.json', { ttlMs: 10 * 60000 })).slice(0, 15);
      const items = await Promise.all(ids.map((id) => getJson<any>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { ttlMs: 60 * 60000 }).catch(() => null)));
      return items.filter(Boolean).map((it) => ({ id: `hn${it.id}`, title: it.title, source: 'Hacker News', url: it.url ?? `https://news.ycombinator.com/item?id=${it.id}`, at: new Date(it.time * 1000).toISOString() }));
    },
  },
  {
    id: 'ciencia', label: 'Espaço',
    // Spaceflight News API v4, sem chave.
    url: () => 'https://api.spaceflightnewsapi.net/v4/articles/?limit=20',
    load: async () => (await getJson<{ results: any[] }>('https://api.spaceflightnewsapi.net/v4/articles/?limit=20', { ttlMs: 30 * 60000 })).results.map((a) => ({ id: `s${a.id}`, title: a.title, source: a.news_site, url: a.url, at: a.published_at })),
  },
];

const ago = (iso?: string) => {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!isFinite(t)) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};

const MAX_READ = 300;
/** Chave estável de leitura: o endereço mais o início do título (a Wikipedia repete endereços). */
const readKey = (n: Item) => `${n.url}#${n.title.slice(0, 40)}`;
/** Só itens com título e endereço válidos aparecem. */
const clean = (list: Item[]) => list.filter((n) => typeof n.title === 'string' && n.title.trim() && typeof n.url === 'string' && /^https?:\/\//.test(n.url));

function useRead() {
  const [read, setRead] = useState<string[]>([]);
  useEffect(() => { load<string[]>('news:read', []).then(setRead); }, []);
  const mark = useCallback((key: string) => {
    setRead((cur) => {
      if (cur.includes(key)) return cur;
      const next = [...cur, key].slice(-MAX_READ);
      save('news:read', next);
      return next;
    });
  }, []);
  return { read, mark };
}

function NewsHome({ params }: { params: Record<string, any> }) {
  const { go } = useNav();
  const [feedId, setFeedIdState] = useState<string | null>(params.feed ?? null);
  // Feed escolhido da última vez; sem preferência, Angola se houver chave, senão Mundo.
  useEffect(() => {
    if (params.feed) return;
    load<string | null>('news:feed', null).then((id) => setFeedIdState(id && FEEDS.some((f) => f.id === id) ? id : env.gnewsKey ? 'angola' : 'mundo'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setFeedId = (id: string) => { setFeedIdState(id); save('news:feed', id); };
  const feed = FEEDS.find((f) => f.id === feedId) ?? FEEDS[0];
  const blocked = !!feed.needsKey && !env.gnewsKey;
  const day = ymd();
  const r = useResource({ load: async () => clean(await feed.load()), cacheUrl: feed.url?.(), deps: [feed.id, day], enabled: feedId !== null && !blocked });
  const items = r.data ? clean(r.data) : null;
  const { read, mark } = useRead();
  const open = (n: Item) => { mark(readKey(n)); go('browser', 'index', { url: n.url }); };

  return (
    <Screen title="Notícias" onRefresh={blocked || feedId === null ? undefined : r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <Chips>{FEEDS.map((f) => <Chip key={f.id} label={f.label} active={f.id === feedId} onPress={() => setFeedId(f.id)} />)}</Chips>
      {feedId === null ? <Loading label="A recolher notícias" /> : blocked ? (
        <Card>
          <Dot size={20}>Notícias de Angola</Dot>
          <T muted size={14} style={{ marginTop: 6 }}>Esta secção usa a GNews, que pede uma chave gratuita. Defina EXPO_PUBLIC_GNEWS_KEY para activar. As outras secções funcionam sem chave.</T>
        </Card>
      ) : (
        <>
          <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
          {r.status === 'loading' && !r.data && <Loading label="A recolher notícias" />}
          {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
          {items?.map((n) => (
            <View key={n.id} style={{ opacity: read.includes(readKey(n)) ? 0.5 : 1 }}>
              <Row title={n.title} subtitle={[n.source, ago(n.at), read.includes(readKey(n)) ? 'Lida' : ''].filter(Boolean).join(', ')} onPress={() => open(n)} />
            </View>
          ))}
          {items && !items.length && <EmptyState title="Sem notícias de momento" hint="A fonte não devolveu notícias. Puxe para baixo ou tente de novo daqui a pouco." action={{ label: 'Tentar de novo', onPress: r.reload }} />}
        </>
      )}
      <Attribution>Cada notícia abre no navegador do NOTHING, no site de origem. Fontes: Wikipedia (CC BY-SA), Hacker News, Spaceflight News e, com chave, GNews.</Attribution>
    </Screen>
  );
}

function NewsCard() {
  const { go } = useNav();
  const r = useResource({ load: async () => clean(await FEEDS[1].load()), cacheUrl: FEEDS[1].url?.(), deps: [ymd()] });
  return (
    <Card onPress={() => go('news')}>
      <T size={12} muted weight="600">Notícias do mundo</T>
      {r.data?.slice(0, 2).map((n) => <T key={n.id} size={15} numberOfLines={2} style={{ marginTop: 8 }}>{n.title}</T>)}
      {!r.data && <T muted size={15} style={{ marginTop: 6 }}>{r.status === 'loading' ? 'A recolher' : 'Abra para ver as notícias'}</T>}
    </Card>
  );
}

registerModule({
  id: 'news',
  title: 'Notícias',
  glyph: 'N',
  tagline: 'Angola, mundo, tecnologia e espaço',
  order: 7,
  screens: { index: NewsHome },
  HomeCard: NewsCard,
  sources: [
    { name: 'Wikipedia (destaques)', url: 'https://en.wikipedia.org/api/rest_v1/', licence: 'Sem chave; CC BY-SA' },
    { name: 'Hacker News', url: 'https://github.com/HackerNews/API', licence: 'Sem chave' },
    { name: 'Spaceflight News', url: 'https://spaceflightnewsapi.net', licence: 'Sem chave' },
    { name: 'GNews (opcional)', url: 'https://gnews.io/', licence: 'Chave gratuita, plano de programador com limite diário' },
  ],
});
