import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { APP_AGENT } from '../../core/env';
import { HttpError } from '../../core/http';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { load, save } from '../../core/storage';
import { Attribution, Button, Card, Chip, Chips, EmptyState, ErrorState, Loading, Screen, SourceNote, T, tap } from '../../ui/kit';
import { DUR, EASE_OUT } from '../../ui/motion';
import { ReaderView } from '../../ui/reader';

/*
 * Notícias em português a partir de RSS públicos, sem chave e sem dependências.
 * Endereços confirmados em Dezembro de 2026. Jornal de Angola, Novo Jornal, ANGOP e DW África
 * ficaram de fora por não haver endereço RSS oficial confirmado.
 */
type Item = { id: string; title: string; source: string; url: string; at?: string; image?: string; summary?: string };
type Src = { name: string; url: string };

const SRC = {
  opais: { name: 'O País', url: 'https://www.opais.ao/feed/' },
  noticiasAngola: { name: 'Notícias de Angola', url: 'https://noticiasdeangola.co.ao/feed/' },
  rtp: { name: 'RTP Notícias', url: 'https://www.rtp.pt/noticias/rss' },
  observador: { name: 'Observador', url: 'https://observador.pt/feed/' },
  publico: { name: 'Público', url: 'https://feeds.feedburner.com/PublicoRSS' },
  bbc: { name: 'BBC News Brasil', url: 'https://feeds.bbci.co.uk/portuguese/rss.xml' },
} satisfies Record<string, Src>;

type Feed = { id: string; label: string; sources: Src[] };
const FEEDS: Feed[] = [
  { id: 'angola', label: 'Angola', sources: [SRC.opais, SRC.noticiasAngola] },
  { id: 'portugal', label: 'Portugal', sources: [SRC.rtp, SRC.observador, SRC.publico] },
  { id: 'mundo', label: 'Mundo', sources: [SRC.bbc] },
  { id: 'todas', label: 'Todas', sources: Object.values(SRC) },
];

/** Pedido de texto (RSS ou HTML) com tempo limite e mensagens em português. */
async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8', ...(Platform.OS === 'web' ? {} : { 'User-Agent': APP_AGENT }) },
    });
    if (!res.ok) throw new HttpError(`A fonte respondeu com erro ${res.status}.`, res.status);
    return await res.text();
  } catch (e: any) {
    if (e instanceof HttpError) throw e;
    if (e?.name === 'AbortError') throw new HttpError('A fonte demorou demasiado a responder.', undefined, 'timeout');
    throw new HttpError('Sem ligação à fonte. Verifique a internet.', undefined, 'network');
  } finally {
    clearTimeout(timer);
  }
}

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', ndash: '-', mdash: '-', laquo: '"', raquo: '"',
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', ordm: 'º', ordf: 'ª', euro: '€', middot: ',',
  aacute: 'á', agrave: 'à', acirc: 'â', atilde: 'ã', eacute: 'é', ecirc: 'ê', iacute: 'í', oacute: 'ó', ocirc: 'ô', otilde: 'õ', uacute: 'ú', ccedil: 'ç',
  Aacute: 'Á', Agrave: 'À', Acirc: 'Â', Atilde: 'Ã', Eacute: 'É', Ecirc: 'Ê', Iacute: 'Í', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Uacute: 'Ú', Ccedil: 'Ç',
};
/** Descodifica entidades HTML e troca travessões e aspas angulares por sinais simples. */
function decode(s: string) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n] ?? m)
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u00AB\u00BB]/g, '"')
    .replace(/\u00B7/g, ',');
}
const unCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const textOf = (html: string) => decode(unCdata(html).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
function tag(block: string, name: string) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? unCdata(m[1]).trim() : '';
}
const attr = (re: RegExp, s: string) => { const m = s.match(re); return m ? decode(m[1]) : undefined; };

function imageOf(block: string) {
  const media = attr(/<media:content[^>]*?url="([^"]+)"[^>]*?(?:medium="image"|type="image)/i, block)
    ?? attr(/<media:content[^>]*?(?:medium="image"|type="image[^"]*")[^>]*?url="([^"]+)"/i, block)
    ?? attr(/<media:content[^>]*?url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i, block)
    ?? attr(/<media:thumbnail[^>]*?url="([^"]+)"/i, block)
    ?? attr(/<enclosure[^>]*?url="([^"]+)"[^>]*?type="image/i, block)
    ?? attr(/<enclosure[^>]*?type="image[^"]*"[^>]*?url="([^"]+)"/i, block);
  if (media) return media;
  const html = decode(unCdata(tag(block, 'content:encoded') || tag(block, 'description')));
  return attr(/<img[^>]*?src="([^"]+)"/i, html);
}

function toIso(s: string) {
  if (!s) return undefined;
  const t = new Date(s.trim()).getTime();
  return isFinite(t) ? new Date(t).toISOString() : undefined;
}

/** Leitura simples de RSS 2.0 e Atom com expressões regulares. */
function parseFeed(xml: string, src: Src): Item[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  return blocks.map((b) => {
    let title = textOf(tag(b, 'title'));
    if (src === SRC.rtp) title = title.replace(/^\d{1,2}h\s+(?=\S)/, '');
    const link = textOf(tag(b, 'link')) || attr(/<link[^>]*?href="([^"]+)"/i, b) || textOf(tag(b, 'guid'));
    const image = imageOf(b);
    const summary = textOf(tag(b, 'description') || tag(b, 'summary')).slice(0, 280);
    const at = toIso(tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'published') || tag(b, 'updated'));
    return { id: `${src.name}|${link}`, title, source: src.name, url: link, at, image: image?.startsWith('http') ? image.replace(/^http:\/\//, 'https://') : undefined, summary };
  });
}

/** Só itens com título e endereço válidos aparecem. */
const clean = (list: Item[]) => list.filter((n) => typeof n.title === 'string' && n.title.trim() && typeof n.url === 'string' && /^https?:\/\//.test(n.url));

async function loadFeed(feed: Feed): Promise<Item[]> {
  const results = await Promise.allSettled(feed.sources.map(async (s) => parseFeed(await fetchText(s.url), s)));
  const ok = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  if (!ok.length) {
    const fail = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
    throw fail?.reason instanceof Error ? fail.reason : new Error('As fontes não devolveram notícias.');
  }
  const seen = new Set<string>();
  const items = clean(ok).filter((n) => (seen.has(n.url) ? false : (seen.add(n.url), true)))
    .sort((a, b) => (b.at ? Date.parse(b.at) : 0) - (a.at ? Date.parse(a.at) : 0))
    .slice(0, 60);
  // Guarda a última versão: useResource mostra-a quando não há ligação.
  save(`http:GET:${cacheKey(feed)}`, { at: Date.now(), data: items });
  return items;
}
const cacheKey = (f: Feed) => `rss:${f.id}`;

const ago = (iso?: string) => {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!isFinite(t)) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};
const fullDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (!isFinite(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const MAX_READ = 300;
const readKey = (n: Pick<Item, 'url'>) => n.url;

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

function Thumb({ uri, size }: { uri?: string; size: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return null;
  return <Image source={{ uri }} onError={() => setFailed(true)} accessibilityIgnoresInvertColors style={{ width: size, height: size, borderRadius: 14, backgroundColor: theme.line }} />;
}

/** Linha de notícia: título, fonte e hora, imagem pequena à direita. */
function NewsRow({ n, read, last, onPress }: { n: Item; read: boolean; last: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.timing(scale, { toValue: v, duration: DUR.press, easing: EASE_OUT, useNativeDriver: true }).start();
  const meta = [n.source, ago(n.at), read ? 'Lida' : ''].filter(Boolean).join(', ');
  return (
    <Pressable onPress={() => { tap(); onPress(); }} onPressIn={() => to(0.98)} onPressOut={() => to(1)} accessibilityRole="button" accessibilityLabel={`${n.title}. ${meta}`}>
      <Animated.View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 14, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: read ? 0.5 : 1, transform: [{ scale }] }}>
        <View style={{ flex: 1, gap: 4 }}>
          <T size={16} weight="600" numberOfLines={3}>{n.title}</T>
          <T size={13} muted numberOfLines={1}>{meta}</T>
        </View>
        <Thumb uri={n.image} size={72} />
      </Animated.View>
    </Pressable>
  );
}

function NewsHome({ params }: ScreenProps) {
  const { go } = useNav();
  const { theme } = useTheme();
  const [feedId, setFeedIdState] = useState<string | null>(FEEDS.some((f) => f.id === params.feed) ? params.feed : null);
  // Feed escolhido da última vez; sem preferência, Angola.
  useEffect(() => {
    if (feedId) return;
    load<string | null>('news:feed', null).then((id) => setFeedIdState(id && FEEDS.some((f) => f.id === id) ? id : 'angola'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setFeedId = (id: string) => { setFeedIdState(id); save('news:feed', id); };
  const feed = FEEDS.find((f) => f.id === feedId) ?? FEEDS[0];
  const r = useResource({ load: () => loadFeed(feed), cacheUrl: cacheKey(feed), deps: [feed.id], enabled: feedId !== null });
  const items = r.data ? clean(r.data) : null;
  const { read, mark } = useRead();
  const open = (n: Item) => { mark(readKey(n)); go('news', 'article', { item: n }); };
  const hero = items?.find((n) => n.image) ?? items?.[0];
  const rest = items?.filter((n) => n !== hero) ?? [];

  return (
    <Screen title="Notícias" onRefresh={feedId === null ? undefined : r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <Chips>{FEEDS.map((f) => <Chip key={f.id} label={f.label} active={f.id === feedId} onPress={() => setFeedId(f.id)} />)}</Chips>
      {feedId === null ? <Loading label="A recolher notícias" /> : (
        <>
          <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
          {r.status === 'loading' && !r.data && <Loading label="A recolher notícias" />}
          {r.status === 'error' && <ErrorState message={`${r.error ?? 'As fontes não responderam.'} Puxe para actualizar ou tente de novo.`} onRetry={r.reload} />}
          {hero && (
            <Card onPress={() => open(hero)} accessibilityLabel={`${hero.title}. ${hero.source}`} style={{ padding: 0, overflow: 'hidden' }}>
              {!!hero.image && <Image source={{ uri: hero.image }} accessibilityIgnoresInvertColors style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.line }} />}
              <View style={{ padding: 20, gap: 8, opacity: read.includes(readKey(hero)) ? 0.6 : 1 }}>
                <T size={13} muted>{[hero.source, ago(hero.at)].filter(Boolean).join(', ')}</T>
                <T size={21} weight="700" style={{ lineHeight: 28 }} numberOfLines={4}>{hero.title}</T>
                {!!hero.summary && hero.summary !== hero.title && <T size={14} muted numberOfLines={3}>{hero.summary}</T>}
              </View>
            </Card>
          )}
          {rest.length > 0 && (
            <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
              {rest.map((n, i) => <NewsRow key={n.id} n={n} read={read.includes(readKey(n))} last={i === rest.length - 1} onPress={() => open(n)} />)}
            </Card>
          )}
          {items && !items.length && <EmptyState title="Sem notícias de momento" hint="As fontes não devolveram notícias. Puxe para actualizar ou tente daqui a pouco." action={{ label: 'Tentar de novo', onPress: r.reload }} />}
        </>
      )}
      <Attribution>{`Fontes: ${feed.sources.map((s) => s.name).join(', ')}. Cada notícia abre em modo de leitura, com ligação ao original.`}</Attribution>
    </Screen>
  );
}

const BOILERPLATE = /cookies|subscrev|assine|assinatura|newsletter|todos os direitos|publicidade|inicie sess|leia também|siga-nos|partilhe/i;

/**
 * Modo de leitura: os parágrafos com mais de 60 caracteres dentro de <article>
 * ou, se não houver, em toda a página.
 */
function extractParagraphs(html: string): string[] {
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(nav|footer|aside|form|figcaption)[\s\S]*?<\/\1>/gi, '');
  const paras = (block: string) => {
    const out: string[] = [];
    for (const m of block.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)) {
      const t = textOf(m[1]);
      if (t.length <= 60) continue;
      if (t.length < 200 && BOILERPLATE.test(t)) continue;
      if (out[out.length - 1] !== t) out.push(t);
    }
    return out;
  };
  const size = (ps: string[]) => ps.reduce((n, p) => n + p.length, 0);
  const articles = body.match(/<article[\s\S]*?<\/article>/gi) ?? [];
  const best = articles.map(paras).sort((a, b) => size(b) - size(a))[0] ?? [];
  return best.length >= 2 ? best : paras(body);
}

function ArticleScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const { theme } = useTheme();
  const item: Item | undefined = params.item && typeof params.item.url === 'string' ? params.item : undefined;
  const r = useResource({
    load: async () => extractParagraphs(await fetchText(item?.url ?? '', 20000)),
    deps: [item?.url],
    enabled: !!item,
  });
  if (!item) {
    return (
      <Screen title="Notícias">
        <EmptyState title="Notícia não encontrada" hint="Volte às Notícias e escolha outra." action={{ label: 'Voltar às notícias', onPress: () => go('news') }} />
      </Screen>
    );
  }
  const browse = () => go('browser', 'pagina', { url: item.url, title: item.title });
  const meta = [item.source, fullDate(item.at)].filter(Boolean).join(', ');

  if (r.status === 'loading' && !r.data) return <Screen title={item.source}><Loading label="A preparar o modo de leitura" /></Screen>;
  if (!r.data || r.data.length === 0) {
    return (
      <Screen title={item.source}>
        <T size={21} weight="700" style={{ lineHeight: 28 }}>{item.title}</T>
        <T size={13} muted>{meta}</T>
        {!!item.summary && item.summary !== item.title && <T size={16} style={{ lineHeight: 26 }}>{item.summary}</T>}
        {r.status === 'error'
          ? <ErrorState message={`${r.error ?? 'O artigo não abriu.'} Tente de novo ou abra no navegador.`} onRetry={r.reload}><Button kind="ghost" label="Abrir no navegador" onPress={browse} /></ErrorState>
          : <EmptyState title="Modo de leitura indisponível" hint="Este site não deixa extrair o texto. Abra o artigo no navegador para o ler." action={{ label: 'Abrir no navegador', onPress: browse }} />}
      </Screen>
    );
  }
  return (
    <ReaderView
      title={item.title}
      subtitle={meta}
      paragraphs={r.data}
      header={item.image ? <Image source={{ uri: item.image }} accessibilityIgnoresInvertColors style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 20, marginBottom: 20, backgroundColor: theme.line }} /> : undefined}
      footer={(
        <View style={{ gap: 12, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <Attribution>{`Texto de ${item.source}, extraído para leitura. Pode faltar conteúdo que só aparece no original.`}</Attribution>
          <Button kind="ghost" label="Abrir no navegador" onPress={browse} />
        </View>
      )}
    />
  );
}

function NewsCard() {
  const { go } = useNav();
  const feed = FEEDS[0];
  const r = useResource({ load: () => loadFeed(feed), cacheUrl: cacheKey(feed), deps: [] });
  return (
    <Card onPress={() => go('news')}>
      <T size={12} muted weight="600">Notícias de Angola</T>
      {r.data?.slice(0, 2).map((n) => <T key={n.id} size={15} numberOfLines={2} style={{ marginTop: 8 }}>{n.title}</T>)}
      {!r.data && <T muted size={15} style={{ marginTop: 6 }}>{r.status === 'loading' ? 'A recolher' : 'Abra para ver as notícias'}</T>}
    </Card>
  );
}

registerModule({
  id: 'news',
  title: 'Notícias',
  glyph: 'N',
  tagline: 'Angola, Portugal e mundo, em português',
  order: 7,
  screens: { index: NewsHome, article: ArticleScreen },
  HomeCard: NewsCard,
  sources: Object.values(SRC).map((s) => ({ name: s.name, url: s.url, licence: 'RSS público; texto e imagens do respectivo jornal, com ligação ao original' })),
});
