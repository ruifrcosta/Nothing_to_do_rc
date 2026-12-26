import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, getText, qs } from '../../core/http';
import { env } from '../../core/env';
import { useResource } from '../../core/useResource';
import { useNav, useRouteState } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { getListenHistory, getSavedPositions, usePlayer, type Track } from '../../core/player';
import { Attribution, Button, Card, Chip, Chips, Dot, DotArt, EmptyState, ErrorState, Loading, Row, Screen, SearchField, SectionTitle, SourceNote, T, tap } from '../../ui/kit';

/*
 * NOTHING Música: música livre, podcasts, audiolivros e histórias, tudo no leitor próprio.
 * Fontes públicas e legais: Internet Archive (netlabels com licença Creative Commons ou domínio
 * público), Jamendo (opcional, com chave), iTunes Search (directório de podcasts; o áudio vem do
 * feed de cada podcast) e LibriVox (audiolivros de domínio público).
 */

type Tab = 'musica' | 'podcasts' | 'livros' | 'historias';
const TABS: { id: Tab; label: string }[] = [
  { id: 'musica', label: 'Música' }, { id: 'podcasts', label: 'Podcasts' }, { id: 'livros', label: 'Audiolivros' }, { id: 'historias', label: 'Histórias' },
];

const fmt = (s: number) => {
  if (!s || !isFinite(s)) return '0:00';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};

// ---- Internet Archive: álbuns de netlabels

type IAAlbum = { identifier: string; title: string; creator?: string | string[] };
const albumsUrl = (term: string) => `https://archive.org/advancedsearch.php?${qs({
  q: `mediatype:(audio) AND collection:(netlabels) AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain*)${term ? ` AND (title:(${term}) OR creator:(${term}))` : ''}`,
  rows: 30, output: 'json', 'sort[]': 'downloads desc',
})}&fl[]=identifier&fl[]=title&fl[]=creator`;

async function albums(term: string): Promise<IAAlbum[]> {
  const r = await getJson<{ response: { docs: IAAlbum[] } }>(albumsUrl(term.replace(/[()":]/g, ' ').trim()), { ttlMs: 6 * 3600000 });
  return r.response.docs;
}

async function albumTracks(id: string): Promise<{ tracks: Track[]; title: string; artist: string }> {
  const m = await getJson<{ metadata: { title?: string; creator?: string | string[] }; files: { name: string; format?: string; title?: string; length?: string }[] }>(`https://archive.org/metadata/${id}`, { ttlMs: 86400000 });
  const artist = Array.isArray(m.metadata.creator) ? m.metadata.creator[0] : m.metadata.creator ?? '';
  const art = `https://archive.org/services/img/${id}`;
  const files = m.files.filter((f) => /\.mp3$/i.test(f.name) && !/_64kb|sample/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    title: m.metadata.title ?? id,
    artist,
    tracks: files.map((f) => ({ id: `ia:${id}/${f.name}`, title: f.title || f.name.replace(/\.mp3$/i, '').replace(/[_-]+/g, ' '), subtitle: artist, uri: `https://archive.org/download/${id}/${encodeURIComponent(f.name)}`, kind: 'track', artwork: art, homepage: `https://archive.org/details/${id}` })),
  };
}

// ---- Podcasts

type Pod = { collectionId: number; collectionName: string; artistName: string; feedUrl?: string; artworkUrl600?: string };
const podsUrl = (term: string) => `https://itunes.apple.com/search?${qs({ media: 'podcast', limit: 30, term: term || 'Angola', country: 'PT' })}`;

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim();
const tag = (xml: string, name: string) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml); return m ? decode(m[1]) : ''; };

async function episodes(feed: string, show: string, art?: string): Promise<Track[]> {
  const xml = await getText(feed, 20000);
  const items = xml.split(/<item[\s>]/i).slice(1, 51);
  return items.map((it, i) => {
    const url = /<enclosure[^>]*url="([^"]+)"/i.exec(it)?.[1] ?? '';
    const date = tag(it, 'pubDate');
    return { id: `pod:${feed}#${i}`, title: tag(it, 'title') || `Episódio ${i + 1}`, subtitle: [show, date ? new Date(date).toLocaleDateString('pt-PT') : ''].filter(Boolean).join(', '), uri: url.replace(/&amp;/g, '&'), kind: 'podcast' as const, artwork: art };
  }).filter((t) => t.uri.startsWith('http'));
}

// ---- LibriVox: audiolivros e histórias de domínio público

type LvBook = { id: string; title: string; authors?: { first_name: string; last_name: string }[]; language?: string; totaltime?: string; sections?: { section_number: string; title: string; listen_url: string; playtime: string }[] };
const lvUrl = (p: Record<string, string>) => `https://librivox.org/api/feed/audiobooks/?${qs({ format: 'json', limit: 30, extended: 1, ...p })}`;
async function books(p: Record<string, string>): Promise<LvBook[]> {
  const r = await getJson<{ books?: LvBook[] }>(lvUrl(p), { ttlMs: 86400000, timeoutMs: 25000 });
  return r.books ?? [];
}
const author = (b: LvBook) => b.authors?.map((a) => `${a.first_name} ${a.last_name}`.trim()).join(', ') ?? '';
const bookTracks = (b: LvBook, kind: 'book' | 'story'): Track[] =>
  (b.sections ?? []).map((s) => ({ id: `lv:${b.id}:${s.section_number}`, title: s.title || `Capítulo ${s.section_number}`, subtitle: `${b.title}, ${author(b)}`, uri: s.listen_url, kind }));

// ---- ecrãs

function Bars({ on }: { on: boolean }) {
  const { theme } = useTheme();
  const vals = useRef(Array.from({ length: 18 }, () => new Animated.Value(0.2))).current;
  useEffect(() => {
    if (!on) { vals.forEach((v) => v.setValue(0.2)); return; }
    const loops = vals.map((v, i) => Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.3 + ((i * 37) % 70) / 100, duration: 280 + ((i * 53) % 260), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.15, duration: 300 + ((i * 29) % 240), useNativeDriver: true }),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [on, vals]);
  return (
    <View style={{ height: 70, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {vals.map((v, i) => (
        <Animated.View key={i} style={{ width: 8, height: 70, borderRadius: 4, backgroundColor: i === 8 ? theme.accent : theme.ink, transform: [{ scaleY: v }], opacity: 0.9 }} />
      ))}
    </View>
  );
}

const LIVE_HINT = 'Nada a tocar. Escolha uma rádio, música, podcast ou audiolivro.';
const SEGMENTS = 40;

/** Barra de progresso em pontos; tocar num ponto salta para essa parte da faixa. */
function Progress() {
  const p = usePlayer();
  const { theme } = useTheme();
  const frac = p.duration ? Math.min(1, p.position / p.duration) : 0;
  const canSeek = p.duration > 0;
  return (
    <View style={{ gap: 6 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Posição na faixa"
        accessibilityValue={{ text: `${fmt(p.position)} de ${fmt(p.duration)}` }}
        accessibilityActions={[{ name: 'increment', label: 'Avançar 30 segundos' }, { name: 'decrement', label: 'Recuar 15 segundos' }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? p.seekBy(30) : p.seekBy(-15))}
        style={{ flexDirection: 'row', gap: 3 }}
      >
        {Array.from({ length: SEGMENTS }).map((_, i) => (
          <Pressable key={i} disabled={!canSeek} onPress={() => { tap('select'); p.seekTo((i / SEGMENTS) * p.duration); }} hitSlop={{ top: 16, bottom: 16 }}
            style={{ flex: 1, height: 28, justifyContent: 'center' }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: i / SEGMENTS < frac ? theme.accent : theme.line }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T size={12} muted>{fmt(p.position)}</T><T size={12} muted>{fmt(p.duration)}</T></View>
    </View>
  );
}

/** Temporizador: mostra quanto falta e actualiza sozinho, sem depender de outros renders. */
function SleepTimer() {
  const p = usePlayer();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!p.sleepAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [p.sleepAt]);
  const left = p.sleepAt ? Math.max(1, Math.ceil((p.sleepAt - now) / 60000)) : 0;
  return (
    <>
      <SectionTitle>Temporizador</SectionTitle>
      <Chips>
        {[15, 30, 60].map((m) => <Chip key={m} label={`${m} min`} onPress={() => p.setSleep(m)} />)}
        <Chip label="Desligado" active={!p.sleepAt} onPress={() => p.setSleep(null)} />
      </Chips>
      {!!p.sleepAt && <T size={14} muted>{`A reprodução pára dentro de ${left} min.`}</T>}
    </>
  );
}

function PlayerScreen() {
  const p = usePlayer();
  const { theme } = useTheme();
  if (!p.track) return <Screen title="A tocar"><EmptyState title="Nada a tocar" hint={LIVE_HINT} /></Screen>;
  const live = p.track.kind === 'radio';
  return (
    <Screen title="A tocar">
      <View style={{ alignItems: 'center', gap: 14, paddingTop: 8 }}>
        {p.track.artwork ? (
          <Image source={{ uri: p.track.artwork }} style={{ width: 240, height: 240, borderRadius: 32, backgroundColor: theme.card }} accessibilityIgnoresInvertColors />
        ) : <DotArt seed={p.track.title} size={240} dots={9} />}
        <Dot size={24} numberOfLines={2} style={{ textAlign: 'center' }}>{p.track.title}</Dot>
        <T muted numberOfLines={2} style={{ textAlign: 'center' }}>{p.track.subtitle}</T>
        <Bars on={p.playing} />
      </View>
      {!live && <Progress />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label="Anterior" onPress={p.previous} disabled={p.index === 0 && live} style={{ flex: 1 }} />
        <Button kind="accent" label={p.buffering ? 'A carregar' : p.playing ? 'Pausa' : 'Tocar'} onPress={p.toggle} style={{ flex: 1.3 }} />
        <Button kind="ghost" label="Seguinte" onPress={p.next} disabled={p.index + 1 >= p.queue.length} style={{ flex: 1 }} />
      </View>
      {!live && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label="Recuar 15 s" onPress={() => p.seekBy(-15)} style={{ flex: 1 }} />
          <Button kind="ghost" label="Avançar 30 s" onPress={() => p.seekBy(30)} style={{ flex: 1 }} />
        </View>
      )}
      {p.error && <ErrorState message={`${p.error} Tente de novo ou escolha outra faixa.`} onRetry={() => p.playQueue(p.queue, p.index)} />}
      <SleepTimer />
      {p.queue.length > 1 && (
        <>
          <SectionTitle>{`Fila, ${p.queue.length}`}</SectionTitle>
          {p.queue.map((t, i) => (
            <Row key={t.id} title={t.title} subtitle={i === p.index ? 'A tocar' : t.subtitle} onPress={() => p.playQueue(p.queue, i)} />
          ))}
        </>
      )}
      <Button kind="ghost" label="Parar" onPress={p.stop} />
    </Screen>
  );
}

/** Pesquisa com o termo guardado no ecrã, para não se perder ao abrir um álbum e voltar. */
function useSearch(name: string) {
  const [term, setTerm] = useRouteState<string>(name, '');
  const [q, setQ] = useState(term);
  return { q, setQ, term, setTerm };
}

function Musica() {
  const { go } = useNav();
  const { q, setQ, term, setTerm } = useSearch('musicaTerm');
  const r = useResource({ load: () => albums(term), cacheUrl: albumsUrl(term), deps: [term] });
  const player = usePlayer();
  const jam = useResource({
    load: () => getJson<{ results: { id: string; name: string; artist_name: string; audio: string; image: string }[] }>(`https://api.jamendo.com/v3.0/tracks/?${qs({ client_id: env.jamendoClientId, format: 'json', limit: 20, order: 'popularity_week', audioformat: 'mp32' })}`, { ttlMs: 30 * 60000 }).then((x) => x.results),
    enabled: !!env.jamendoClientId,
  });
  return (
    <>
      <SearchField placeholder="Procurar álbum ou artista" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label="A procurar música livre" />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data?.map((a) => (
        <Row key={a.identifier} left={<Image source={{ uri: `https://archive.org/services/img/${a.identifier}` }} style={{ width: 48, height: 48, borderRadius: 12 }} />} title={a.title} subtitle={Array.isArray(a.creator) ? a.creator[0] : a.creator ?? 'Netlabel'} onPress={() => go('audio', 'album', { id: a.identifier })} />
      ))}
      {r.data && !r.data.length && (
        <EmptyState title="Nenhum álbum encontrado" hint={term ? `Não há álbuns livres para "${term}". Experimente outro nome ou artista.` : 'O arquivo não devolveu álbuns. Tente de novo.'} action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : { label: 'Tentar de novo', onPress: r.reload }} />
      )}
      {!!jam.data?.length && (
        <>
          <SectionTitle>Jamendo, mais ouvidas</SectionTitle>
          {jam.data.map((t, i) => (
            <Row key={t.id} title={t.name} subtitle={t.artist_name} onPress={() => player.playQueue(jam.data!.map((x) => ({ id: `jam-${x.id}`, title: x.name, subtitle: x.artist_name, uri: x.audio, kind: 'track' as const, artwork: x.image })), i)} />
          ))}
        </>
      )}
      <Attribution>Música de netlabels no Internet Archive, com licenças Creative Commons ou de domínio público.</Attribution>
    </>
  );
}

function Album({ params }: ScreenProps) {
  const r = useResource({ load: () => albumTracks(String(params.id)), deps: [params.id] });
  const player = usePlayer();
  const { go } = useNav();
  return (
    <Screen title="Álbum">
      {r.status === 'loading' && <Loading />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data && (
        <>
          <Dot size={24}>{r.data.title}</Dot>
          <T muted>{r.data.artist}</T>
          {r.data.tracks.length > 0 && <Button kind="accent" label="Tocar tudo" onPress={() => { player.playQueue(r.data!.tracks, 0); go('audio', 'player'); }} />}
          {r.data.tracks.map((t, i) => <Row key={t.id} title={t.title} subtitle={`Faixa ${i + 1}`} onPress={() => player.playQueue(r.data!.tracks, i)} />)}
          {!r.data.tracks.length && <EmptyState title="Sem faixas para tocar" hint="Este álbum não tem faixas em MP3. Escolha outro álbum." />}
        </>
      )}
    </Screen>
  );
}

const POD_TOPICS = ['Angola', 'Tecnologia', 'Negócios', 'Fé', 'Saúde', 'Histórias'];

function Podcasts() {
  const { go } = useNav();
  const { q, setQ, term, setTerm } = useSearch('podTerm');
  const r = useResource({ load: () => getJson<{ results: Pod[] }>(podsUrl(term), { ttlMs: 6 * 3600000 }).then((x) => x.results.filter((p) => p.feedUrl)), cacheUrl: podsUrl(term), deps: [term] });
  return (
    <>
      <SearchField placeholder="Procurar podcast" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>{POD_TOPICS.map((c) => <Chip key={c} label={c} active={(term || 'Angola') === c} onPress={() => { setQ(''); setTerm(c); }} />)}</Chips>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label="A procurar podcasts" />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data?.map((p) => (
        <Row key={p.collectionId} left={p.artworkUrl600 ? <Image source={{ uri: p.artworkUrl600 }} style={{ width: 48, height: 48, borderRadius: 12 }} /> : <DotArt seed={p.collectionName} size={48} dots={5} />} title={p.collectionName} subtitle={p.artistName} onPress={() => go('audio', 'podcast', { feed: p.feedUrl, name: p.collectionName, art: p.artworkUrl600 })} />
      ))}
      {r.data && !r.data.length && (
        <EmptyState title="Nenhum podcast encontrado" hint={`Não há podcasts para "${term || 'Angola'}". Experimente outro termo ou um dos temas acima.`} action={{ label: 'Ver podcasts de Angola', onPress: () => { setQ(''); setTerm(''); } }} />
      )}
      <Attribution>Directório: iTunes Search. Cada episódio vem do feed público do próprio podcast.</Attribution>
    </>
  );
}

function Podcast({ params }: ScreenProps) {
  const r = useResource({ load: () => episodes(String(params.feed), String(params.name), params.art), deps: [params.feed] });
  const player = usePlayer();
  return (
    <Screen title="Podcast" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <Dot size={22}>{String(params.name)}</Dot>
      {r.status === 'loading' && !r.data && <Loading label="A ler os episódios" />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data?.map((t, i) => <Row key={t.id} title={t.title} subtitle={t.subtitle} onPress={() => player.playQueue(r.data!, i)} />)}
      {r.data && !r.data.length && <EmptyState title="Sem episódios" hint="Este podcast não tem episódios com áudio no feed." action={{ label: 'Tentar de novo', onPress: r.reload }} />}
    </Screen>
  );
}

const STORY_GENRE = "Children's Fiction";

function Livros({ kind }: { kind: 'book' | 'story' }) {
  const { go } = useNav();
  const { q, setQ, term, setTerm } = useSearch(kind === 'story' ? 'storyTerm' : 'bookTerm');
  // Nas histórias, a pesquisa mantém o género infantil.
  const p: Record<string, string> = { ...(kind === 'story' ? { genre: STORY_GENRE } : {}), ...(term ? { title: `^${term}` } : {}) };
  const r = useResource({ load: () => books(p), cacheUrl: lvUrl(p), deps: [term, kind] });
  return (
    <>
      <SearchField placeholder={kind === 'story' ? 'Procurar história pelo título' : 'Procurar audiolivro pelo título'} value={q} onChangeText={setQ} onSubmit={setTerm} />
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label="A procurar na LibriVox" />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data?.map((b) => (
        <Row key={b.id} left={<DotArt seed={b.title} size={48} dots={5} />} title={b.title} subtitle={[author(b), b.language, b.totaltime].filter(Boolean).join(', ')} onPress={() => go('audio', 'livro', { id: b.id, kind })} />
      ))}
      {r.data && !r.data.length && (
        <EmptyState title="Sem resultados" hint={term ? `Nenhum título começa por "${term}". A LibriVox tem sobretudo títulos em inglês.` : 'A LibriVox não devolveu títulos. Tente de novo.'} action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : { label: 'Tentar de novo', onPress: r.reload }} />
      )}
      <Attribution>Audiolivros de domínio público lidos por voluntários da LibriVox.</Attribution>
    </>
  );
}

function Livro({ params }: ScreenProps) {
  const r = useResource({ load: () => books({ id: String(params.id) }).then((b) => b[0]), deps: [params.id] });
  const player = usePlayer();
  const kind = params.kind === 'story' ? 'story' : 'book';
  const tracks = r.data ? bookTracks(r.data, kind) : [];
  return (
    <Screen title={kind === 'story' ? 'História' : 'Audiolivro'}>
      {r.status === 'loading' && <Loading />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.status === 'ready' && !r.data && <EmptyState title="Título não encontrado" hint="A LibriVox já não tem este título. Volte e escolha outro." />}
      {r.data && (
        <>
          <Dot size={24}>{r.data.title}</Dot>
          <T muted>{[author(r.data), r.data.language, r.data.totaltime].filter(Boolean).join(', ')}</T>
          {tracks.length > 0 && <Button kind="accent" label="Ouvir desde o início" onPress={() => player.playQueue(tracks, 0)} />}
          {tracks.map((t, i) => <Row key={t.id} title={t.title} subtitle={r.data!.sections?.[i]?.playtime ? fmt(Number(r.data!.sections![i].playtime)) : ''} onPress={() => player.playQueue(tracks, i)} />)}
          {!tracks.length && <EmptyState title="Sem capítulos" hint="Este título ainda não tem capítulos gravados." />}
        </>
      )}
    </Screen>
  );
}

const TAB_KIND: Record<Tab, Track['kind']> = { musica: 'track', podcasts: 'podcast', livros: 'book', historias: 'story' };

function AudioHome() {
  const [tab, setTab] = useRouteState<Tab>('tab', 'musica');
  const { go } = useNav();
  const player = usePlayer();
  const [history, setHistory] = useState<Track[]>([]);
  const [positions, setPositions] = useState<Record<string, number>>({});
  useEffect(() => {
    getListenHistory().then(setHistory);
    getSavedPositions().then(setPositions);
  }, [player.track?.id]);
  const recent = history.filter((t) => t.kind === TAB_KIND[tab]).slice(0, 4);
  return (
    <Screen title="Música">
      <Chips>{TABS.map((t) => <Chip key={t.id} label={t.label} active={tab === t.id} onPress={() => setTab(t.id)} />)}</Chips>
      {player.track && (
        <Card onPress={() => go('audio', 'player')} tone="invert" accessibilityLabel={`A tocar: ${player.track.title}. Abrir o leitor`}>
          <T size={12} style={{ letterSpacing: 1, opacity: 0.7 }}>A TOCAR</T>
          <T size={16} weight="600" numberOfLines={1}>{player.track.title}</T>
        </Card>
      )}
      {recent.length > 0 && (
        <>
          <SectionTitle>Continuar a ouvir</SectionTitle>
          {recent.map((t) => (
            <Row key={t.id} title={t.title} subtitle={positions[t.id] ? `${t.subtitle}, parou em ${fmt(positions[t.id])}` : t.subtitle} onPress={() => { player.play(t); go('audio', 'player'); }} />
          ))}
        </>
      )}
      {tab === 'musica' && <Musica />}
      {tab === 'podcasts' && <Podcasts />}
      {tab === 'livros' && <Livros kind="book" />}
      {tab === 'historias' && <Livros kind="story" />}
    </Screen>
  );
}

function AudioCard() {
  const { go } = useNav();
  const player = usePlayer();
  return (
    <Card onPress={() => go('audio', player.track ? 'player' : 'index')} accessibilityLabel="Abrir Música">
      <T size={12} muted style={{ letterSpacing: 1 }}>{player.track ? 'A TOCAR' : 'MÚSICA'}</T>
      <T size={16} weight="600" numberOfLines={1} style={{ marginTop: 4 }}>{player.track?.title ?? 'Música, podcasts e audiolivros'}</T>
      {player.track && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button label={player.playing ? 'Pausa' : 'Continuar'} onPress={player.toggle} />
          <Button kind="ghost" label="Seguinte" onPress={player.next} disabled={player.index + 1 >= player.queue.length} />
        </View>
      )}
    </Card>
  );
}

registerModule({
  id: 'audio',
  title: 'Música',
  glyph: 'M',
  tagline: 'Música, podcasts, audiolivros e histórias',
  order: 1,
  screens: { index: AudioHome, player: PlayerScreen, album: Album, podcast: Podcast, livro: Livro },
  HomeCard: AudioCard,
  search: async (q) => {
    const [a, p] = await Promise.allSettled([albums(q), getJson<{ results: Pod[] }>(podsUrl(q)).then((x) => x.results)]);
    return [
      ...(a.status === 'fulfilled' ? a.value.slice(0, 3).map((x) => ({ id: `al:${x.identifier}`, moduleId: 'audio', title: x.title, subtitle: 'Álbum', screen: 'album', params: { id: x.identifier } })) : []),
      ...(p.status === 'fulfilled' ? p.value.filter((x) => x.feedUrl).slice(0, 3).map((x) => ({ id: `pd:${x.collectionId}`, moduleId: 'audio', title: x.collectionName, subtitle: 'Podcast', screen: 'podcast', params: { feed: x.feedUrl, name: x.collectionName, art: x.artworkUrl600 } })) : []),
    ];
  },
  sources: [
    { name: 'Internet Archive, netlabels', url: 'https://archive.org/details/netlabels', licence: 'Creative Commons ou domínio público, por álbum' },
    { name: 'iTunes Search (podcasts)', url: 'https://performance-partners.apple.com/search-api', licence: 'Directório; áudio dos feeds públicos de cada podcast' },
    { name: 'LibriVox', url: 'https://librivox.org/api/info', licence: 'Domínio público' },
    { name: 'Jamendo (opcional)', url: 'https://developer.jamendo.com/v3.0/docs', licence: 'Creative Commons' },
  ],
});
