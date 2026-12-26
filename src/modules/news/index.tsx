import React, { useState } from 'react';
import { registerModule } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { env } from '../../core/env';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { Attribution, Card, Chip, Chips, Dot, ErrorState, Loading, Row, Screen, SourceNote, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';

type Item = { id: string; title: string; source: string; url: string; at?: string };

const strip = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const ymd = () => {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
};

type Feed = { id: string; label: string; needsKey?: boolean; load: () => Promise<Item[]>; url?: string };

const FEEDS: Feed[] = [
  {
    id: 'angola', label: 'Angola', needsKey: true,
    // GNews: chave gratuita (plano de programador); definir EXPO_PUBLIC_GNEWS_KEY.
    load: async () => (await getJson<{ articles: any[] }>(`https://gnews.io/api/v4/search?${qs({ q: 'Angola', lang: 'pt', max: 20, apikey: env.gnewsKey })}`, { ttlMs: 30 * 60000 })).articles.map((a, i) => ({ id: `g${i}${a.url}`, title: a.title, source: a.source?.name ?? 'GNews', url: a.url, at: a.publishedAt })),
  },
  {
    id: 'mundo', label: 'Mundo',
    // Wikipedia, secção "Em destaque nas notícias" (CC BY-SA), sem chave.
    url: `https://en.wikipedia.org/api/rest_v1/feed/featured/${ymd()}`,
    load: async () => {
      const f = await getJson<{ news?: { story: string; links: { content_urls?: { mobile?: { page: string } } }[] }[] }>(`https://en.wikipedia.org/api/rest_v1/feed/featured/${ymd()}`, { ttlMs: 60 * 60000 });
      return (f.news ?? []).map((n, i) => ({ id: `w${i}`, title: strip(n.story), source: 'Wikipedia, em inglês', url: n.links[0]?.content_urls?.mobile?.page ?? 'https://en.wikipedia.org/wiki/Portal:Current_events' }));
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
    url: 'https://api.spaceflightnewsapi.net/v4/articles/?limit=20',
    load: async () => (await getJson<{ results: any[] }>('https://api.spaceflightnewsapi.net/v4/articles/?limit=20', { ttlMs: 30 * 60000 })).results.map((a) => ({ id: `s${a.id}`, title: a.title, source: a.news_site, url: a.url, at: a.published_at })),
  },
];

const ago = (iso?: string) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};

function NewsHome({ params }: { params: Record<string, any> }) {
  const [feedId, setFeedId] = useState<string>(params.feed ?? (env.gnewsKey ? 'angola' : 'mundo'));
  const feed = FEEDS.find((f) => f.id === feedId)!;
  const openExternal = useExternalApp();
  const blocked = feed.needsKey && !env.gnewsKey;
  const r = useResource({ load: feed.load, cacheUrl: feed.url, deps: [feedId], enabled: !blocked });
  return (
    <Screen title="Notícias">
      <Chips>{FEEDS.map((f) => <Chip key={f.id} label={f.label} active={f.id === feedId} onPress={() => setFeedId(f.id)} />)}</Chips>
      {blocked ? (
        <Card>
          <Dot size={20}>Notícias de Angola</Dot>
          <T muted size={14} style={{ marginTop: 6 }}>Esta secção usa a GNews, que pede uma chave gratuita. Defina EXPO_PUBLIC_GNEWS_KEY para activar. As outras secções funcionam sem chave.</T>
        </Card>
      ) : (
        <>
          <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
          {r.status === 'loading' && <Loading label="A recolher notícias" />}
          {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
          {r.data?.map((n) => <Row key={n.id} title={n.title} subtitle={[n.source, ago(n.at)].filter(Boolean).join(', ')} onPress={() => openExternal({ appId: 'none', webUrl: n.url })} />)}
        </>
      )}
      <Attribution>Cada notícia abre no site de origem. Fontes: Wikipedia (CC BY-SA), Hacker News, Spaceflight News e, com chave, GNews.</Attribution>
    </Screen>
  );
}

function NewsCard() {
  const { go } = useNav();
  const r = useResource({ load: FEEDS[1].load, cacheUrl: FEEDS[1].url });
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
