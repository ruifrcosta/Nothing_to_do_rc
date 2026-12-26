import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, getText, qs } from '../../core/http';
import { useResource, type ResourceState } from '../../core/useResource';
import { useNav, useRouteState } from '../../core/nav';
import { getListenHistory, getSavedPositions, usePlayer, type Track } from '../../core/player';
import { Attribution, Button, Card, Chip, Chips, EmptyState, ErrorState, Loading, Screen, SearchField, SectionTitle, SourceNote, T } from '../../ui/kit';
import { Cover, fmt, Hero, MediaRow, NowDot, PlayButton } from './ui';
import { PlayerScreen } from './player';
import { MbAlbumScreen, MbArtistScreen } from './mbScreens';
import { AudioSettingsScreen, DzAlbumScreen, DzArtistScreen, LibraryScreen, PlaylistLocalScreen, TopsScreen, TrackRows, useLibrary } from './library';
import { ccmixter, ccmixterUrl, deezerSearch, deezerSearchArtists, getJamendoKey, jamendo, LUSO_GENRES, SAMPLE_LABEL } from './sources';
import {
  GENRES, genreLabel, playlistTracks, playlistTracksKey, searchKey, searchTracks, trending, trendingKey, trendingPlaylists, trendingPlaylistsKey,
  userTracks, userTracksKey, type AudiusPlaylist, type AudiusTrack,
} from './audius';

/*
 * NOTHING Música: música completa, podcasts, audiolivros e histórias, tudo no leitor próprio.
 * Fontes públicas e legais: Audius (música publicada pelos próprios artistas, sem chave),
 * Internet Archive (netlabels com licença Creative Commons ou domínio público), Jamendo
 * (só com chave configurada), iTunes Search (directório de podcasts; o áudio vem do feed de
 * cada podcast) e LibriVox (audiolivros de domínio público).
 */

type Tab = 'musica' | 'podcasts' | 'livros' | 'historias';
const TABS: { id: Tab; label: string }[] = [
  { id: 'musica', label: 'Música' }, { id: 'podcasts', label: 'Podcasts' }, { id: 'livros', label: 'Audiolivros' }, { id: 'historias', label: 'Histórias' },
];

const plays = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} M audições` : n >= 1e3 ? `${Math.round(n / 1e3)} mil audições` : n ? `${n} audições` : '');

// ---- Internet Archive: álbuns de netlabels

type IAAlbum = { identifier: string; title: string; creator?: string | string[] };
const albumsUrl = (term: string) => `https://archive.org/advancedsearch.php?${qs({
  q: `mediatype:(audio) AND collection:(netlabels) AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain*)${term ? ` AND (title:(${term}) OR creator:(${term}))` : ''}`,
  rows: 30, output: 'json', 'sort[]': 'downloads desc',
})}&fl[]=identifier&fl[]=title&fl[]=creator`;

async function albums(term: string): Promise<IAAlbum[]> {
  const r = await getJson<{ response?: { docs?: IAAlbum[] } }>(albumsUrl(term.replace(/[()":]/g, ' ').trim()), { ttlMs: 6 * 3600000 });
  return (r.response?.docs ?? []).filter((d) => d?.identifier).map((d) => ({ ...d, title: d.title ?? d.identifier }));
}
const albumArt = (id: string) => `https://archive.org/services/img/${id}`;
const firstOf = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? '';

async function albumTracks(id: string): Promise<{ tracks: Track[]; title: string; artist: string }> {
  const m = await getJson<{ metadata?: { title?: string; creator?: string | string[] }; files?: { name: string; title?: string }[] }>(`https://archive.org/metadata/${encodeURIComponent(id)}`, { ttlMs: 86400000 });
  const artist = firstOf(m.metadata?.creator);
  const files = (m.files ?? []).filter((f) => /\.mp3$/i.test(f.name) && !/_64kb|sample/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    title: m.metadata?.title ?? id,
    artist,
    tracks: files.map((f) => ({ id: `ia:${id}/${f.name}`, title: f.title || f.name.replace(/\.mp3$/i, '').replace(/[_-]+/g, ' '), subtitle: artist || 'Netlabel', uri: `https://archive.org/download/${id}/${encodeURIComponent(f.name)}`, kind: 'track', artwork: albumArt(id), homepage: `https://archive.org/details/${id}` })),
  };
}

// ---- Podcasts

type Pod = { collectionId: number; collectionName: string; artistName: string; feedUrl?: string; artworkUrl600?: string };
const podsUrl = (term: string) => `https://itunes.apple.com/search?${qs({ media: 'podcast', limit: 30, term: term || 'Angola', country: 'PT' })}`;

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim();
const tag = (xml: string, name: string) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml); return m ? decode(m[1]) : ''; };

async function episodes(feed: string, show: string, art?: string): Promise<Track[]> {
  const xml = await getText(feed, 20000);
  const site = tag(xml.split(/<item[\s>]/i)[0] ?? '', 'link');
  const items = xml.split(/<item[\s>]/i).slice(1, 51);
  return items.map((it, i) => {
    const url = /<enclosure[^>]*url="([^"]+)"/i.exec(it)?.[1] ?? '';
    const date = tag(it, 'pubDate');
    const d = date ? new Date(date) : null;
    return { id: `pod:${feed}#${i}`, title: tag(it, 'title') || `Episódio ${i + 1}`, subtitle: [show, d && !isNaN(d.getTime()) ? d.toLocaleDateString('pt-PT') : ''].filter(Boolean).join(', '), uri: url.replace(/&amp;/g, '&'), kind: 'podcast' as const, artwork: art, homepage: site.startsWith('http') ? site : undefined };
  }).filter((t) => t.uri.startsWith('http'));
}

// ---- LibriVox: audiolivros e histórias de domínio público

type LvBook = { id: string; title: string; authors?: { first_name: string; last_name: string }[]; language?: string; totaltime?: string; url_librivox?: string; sections?: { section_number: string; title: string; listen_url: string; playtime: string }[] };
const lvUrl = (p: Record<string, string>) => `https://librivox.org/api/feed/audiobooks/?${qs({ format: 'json', limit: 30, extended: 1, ...p })}`;
async function books(p: Record<string, string>): Promise<LvBook[]> {
  const r = await getJson<{ books?: LvBook[] }>(lvUrl(p), { ttlMs: 86400000, timeoutMs: 25000 });
  return r.books ?? [];
}
const author = (b: LvBook) => b.authors?.map((a) => `${a.first_name} ${a.last_name}`.trim()).join(', ') ?? '';
const LANG: Record<string, string> = { English: 'Inglês', Portuguese: 'Português', Spanish: 'Espanhol', French: 'Francês', German: 'Alemão', Italian: 'Italiano', Latin: 'Latim', Dutch: 'Neerlandês', Russian: 'Russo', Chinese: 'Chinês', Japanese: 'Japonês', Multilingual: 'Várias línguas' };
const lang = (l?: string) => (l ? LANG[l] ?? l : '');
const bookTracks = (b: LvBook, kind: 'book' | 'story'): Track[] =>
  (b.sections ?? []).filter((s) => s.listen_url).map((s) => ({ id: `lv:${b.id}:${s.section_number}`, title: s.title || `Capítulo ${s.section_number}`, subtitle: `${b.title}, ${author(b)}`, uri: s.listen_url, kind, homepage: b.url_librivox }));

// ---- listas

/** Lista de faixas com capa, artista e duração; a que está a tocar fica marcada. Três pontos: favorita, listas. */
function TrackList({ tracks, numbered }: { tracks: AudiusTrack[] | Track[]; numbered?: boolean }) {
  return <TrackRows tracks={tracks as Track[]} numbered={numbered} />;
}

function PlaylistList({ items }: { items: AudiusPlaylist[] }) {
  const { go } = useNav();
  return (
    <View>
      {items.map((p, i) => (
        <MediaRow key={p.id} title={p.name} subtitle={[p.by, p.count ? `${p.count} faixas` : ''].filter(Boolean).join(', ')} last={i === items.length - 1}
          left={<Cover uri={p.artwork} seed={p.name} width={48} radius={12} />}
          onPress={() => go('audio', 'playlist', { id: p.id, name: p.name, by: p.by, art: p.artwork })} />
      ))}
    </View>
  );
}

function Status<T>({ r, label }: { r: ResourceState<T>; label: string }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={label} />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? ''} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
    </>
  );
}

/** Pesquisa com o termo guardado no ecrã, para não se perder ao abrir uma lista e voltar. */
function useSearch(name: string) {
  const [term, setTerm] = useRouteState<string>(name, '');
  const [q, setQ] = useState(term);
  return { q, setQ, term, setTerm };
}

// ---- separador Música

function MusicaSearch({ term, clear }: { term: string; clear: () => void }) {
  const { go } = useNav();
  const found = useResource({ load: () => searchTracks(term), cacheUrl: searchKey(term), deps: [term] });
  const cc = useResource({ load: () => ccmixter('', term), cacheUrl: ccmixterUrl('', term), deps: [term] });
  const dz = useResource({ load: () => deezerSearch(term), deps: [term] });
  const artists = useResource({ load: () => deezerSearchArtists(term), deps: [term] });
  const jam = useResource({ load: () => jamendo({ search: term }), deps: [term] });
  const nothing = found.data && !found.data.length && cc.data && !cc.data.length && !jam.data?.length;
  return (
    <>
      <SectionTitle>Faixas completas no Audius</SectionTitle>
      <Status r={found} label="A procurar no Audius" />
      {!!found.data?.length && <TrackList tracks={found.data} />}
      {found.data && !found.data.length && <T size={14} muted>{`O Audius não tem faixas para "${term}".`}</T>}
      {!!jam.data?.length && (
        <>
          <SectionTitle>Jamendo, Creative Commons</SectionTitle>
          <TrackList tracks={jam.data} />
        </>
      )}
      {!!cc.data?.length && (
        <>
          <SectionTitle>ccMixter, Creative Commons</SectionTitle>
          <TrackList tracks={cc.data.slice(0, 10)} />
        </>
      )}
      {!!artists.data?.length && (
        <>
          <SectionTitle>Artistas no Deezer</SectionTitle>
          {artists.data.slice(0, 5).map((a, i, arr) => (
            <MediaRow key={a.id} title={a.title} subtitle={a.subtitle} last={i === arr.length - 1} left={<Cover uri={a.artwork} seed={a.title} width={48} radius={24} />}
              onPress={() => go('audio', 'dzartist', { id: a.id, name: a.title })} />
          ))}
        </>
      )}
      {!!dz.data?.length && (
        <>
          <SectionTitle>{`Deezer, ${SAMPLE_LABEL.toLowerCase()}`}</SectionTitle>
          <TrackList tracks={dz.data.slice(0, 10)} />
        </>
      )}
      {nothing && <EmptyState title="Nenhuma faixa encontrada" hint={`As fontes livres não têm faixas para "${term}". Experimente outro nome ou artista.`} action={{ label: 'Limpar pesquisa', onPress: clear }} />}
    </>
  );
}

/** Género lusófono: junta o Audius, o Jamendo (com chave) e as amostras do Deezer. */
function MusicaLuso({ id }: { id: string }) {
  const g = LUSO_GENRES.find((x) => x.id === id) ?? LUSO_GENRES[0];
  const au = useResource({ load: () => searchTracks(g.audius), cacheUrl: searchKey(g.audius), deps: [g.id] });
  const jam = useResource({ load: () => jamendo({ tags: g.jamendo }), deps: [g.id] });
  const dz = useResource({ load: () => deezerSearch(g.deezer), deps: [g.id] });
  return (
    <>
      <SectionTitle>{`${g.label}, faixas completas`}</SectionTitle>
      <Status r={au} label="A procurar no Audius" />
      {!!au.data?.length && <TrackList tracks={au.data} />}
      {au.data && !au.data.length && <T size={14} muted>O Audius não tem faixas deste género agora.</T>}
      {!!jam.data?.length && (
        <>
          <SectionTitle>Jamendo, Creative Commons</SectionTitle>
          <TrackList tracks={jam.data} />
        </>
      )}
      {!!dz.data?.length && (
        <>
          <SectionTitle>{`Mais ouvidas no Deezer, ${SAMPLE_LABEL.toLowerCase()}`}</SectionTitle>
          <TrackList tracks={dz.data.slice(0, 15)} />
        </>
      )}
    </>
  );
}

function Musica({ genre, setGenre, hot }: { genre: string; setGenre: (g: string) => void; hot: ResourceState<AudiusTrack[]> }) {
  const { go } = useNav();
  const player = usePlayer();
  const L = useLibrary();
  const { q, setQ, term, setTerm } = useSearch('musicaTerm');
  const [luso, setLuso] = useRouteState<string>('luso', '');
  const [jamKey, setJamKey] = useState<string | null>(null);
  useEffect(() => { getJamendoKey().then(setJamKey); }, []);
  const plain = !term && !luso;
  const lists = useResource({ load: trendingPlaylists, cacheUrl: trendingPlaylistsKey, enabled: plain && !genre });
  const free = useResource({ load: () => albums(term), cacheUrl: albumsUrl(term), deps: [term], enabled: !luso });
  const cc = useResource({ load: () => ccmixter(), cacheUrl: ccmixterUrl(), enabled: plain && !genre });
  const jam = useResource({ load: () => jamendo({}), enabled: plain && !genre && !!jamKey, deps: [jamKey] });
  const clear = () => { setQ(''); setTerm(''); };
  const pickLuso = (id: string) => { clear(); setLuso(id); setGenre(''); };
  const pickGenre = (id: string) => { clear(); setLuso(''); setGenre(id); };

  return (
    <>
      <SearchField placeholder="Procurar faixa ou artista" value={q} onChangeText={setQ} onSubmit={(v) => { setLuso(''); setTerm(v); }} />
      <Chips>
        {LUSO_GENRES.map((g) => <Chip key={g.id} label={g.label} active={!term && luso === g.id} onPress={() => pickLuso(g.id)} />)}
        {GENRES.map((g) => <Chip key={g.id || 'all'} label={g.label} active={!term && !luso && genre === g.id} onPress={() => pickGenre(g.id)} />)}
      </Chips>

      {term ? <MusicaSearch term={term} clear={clear} /> : luso ? <MusicaLuso id={luso} /> : (
        <>
          <View>
            <MediaRow title="A minha música" subtitle={`${L.favs.length} favoritas, ${L.lists.length} listas, ouvidas recentemente`} left={<Cover seed="A minha música" width={48} radius={12} />} onPress={() => go('audio', 'biblioteca')} />
            <MediaRow title="Tops do momento" subtitle={`Faixas, álbuns e artistas do Deezer, ${SAMPLE_LABEL.toLowerCase()}`} left={<Cover seed="Tops do momento" width={48} radius={12} />} onPress={() => go('audio', 'tops')} last />
          </View>
          <SectionTitle action={hot.data?.length ? <Button kind="ghost" label="Tocar tudo" onPress={() => { player.playQueue(hot.data!, 0); go('audio', 'player'); }} /> : undefined}>
            {genre ? `Em alta, ${genreLabel(genre)}` : 'Em alta esta semana'}
          </SectionTitle>
          <Status r={hot} label="A carregar as faixas em alta" />
          {!!hot.data?.length && <TrackList tracks={hot.data.slice(0, 20)} numbered />}
          {hot.data && !hot.data.length && <EmptyState title="Sem faixas neste género" hint="O Audius não tem faixas em alta neste género esta semana. Escolha outro." action={{ label: 'Ver todos os géneros', onPress: () => setGenre('') }} />}

          {!genre && (
            <>
              <SectionTitle>Listas em alta</SectionTitle>
              <Status r={lists} label="A carregar as listas" />
              {!!lists.data?.length && <PlaylistList items={lists.data.slice(0, 10)} />}
              {lists.data && !lists.data.length && <T size={14} muted>Sem listas em alta de momento.</T>}

              <SectionTitle>ccMixter, remisturas livres</SectionTitle>
              <Status r={cc} label="A abrir o ccMixter" />
              {!!cc.data?.length && <TrackList tracks={cc.data.slice(0, 10)} />}
              {cc.data && !cc.data.length && <T size={14} muted>O ccMixter não devolveu faixas agora.</T>}

              {jamKey ? (
                <>
                  <SectionTitle>Jamendo, mais ouvidas</SectionTitle>
                  <Status r={jam} label="A abrir o Jamendo" />
                  {!!jam.data?.length && <TrackList tracks={jam.data} />}
                </>
              ) : (
                <MediaRow title="Jamendo, música completa com licença livre" subtitle="Opcional: escreva a sua chave gratuita nas definições" onPress={() => go('audio', 'definicoes')} last />
              )}
            </>
          )}
        </>
      )}

      {!luso && (
        <>
          <SectionTitle>Álbuns de música livre</SectionTitle>
          <Status r={free} label="A procurar álbuns livres" />
          {free.data?.slice(0, term ? 20 : 8).map((a, i, arr) => (
            <MediaRow key={a.identifier} title={a.title} subtitle={firstOf(a.creator) || 'Netlabel'} last={i === arr.length - 1}
              left={<Cover uri={albumArt(a.identifier)} seed={a.title} width={48} radius={12} />} onPress={() => go('audio', 'album', { id: a.identifier })} />
          ))}
          {free.data && !free.data.length && <T size={14} muted>{term ? `Sem álbuns livres para "${term}".` : 'O arquivo não devolveu álbuns. Puxe para actualizar.'}</T>}
        </>
      )}

      <Attribution>Música completa: Audius (publicada pelos próprios artistas), ccMixter e Jamendo (Creative Commons), netlabels do Internet Archive. Amostras de 30 segundos: Deezer.</Attribution>
    </>
  );
}

// ---- separador Podcasts

const POD_TOPICS = ['Angola', 'Tecnologia', 'Negócios', 'Fé', 'Saúde', 'Histórias', 'Desporto', 'Educação'];

function Podcasts() {
  const { go } = useNav();
  const { q, setQ, term, setTerm } = useSearch('podTerm');
  const r = useResource({ load: () => getJson<{ results?: Pod[] }>(podsUrl(term), { ttlMs: 6 * 3600000 }).then((x) => (x.results ?? []).filter((p) => p.feedUrl)), cacheUrl: podsUrl(term), deps: [term] });
  return (
    <>
      <SearchField placeholder="Procurar podcast" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>{POD_TOPICS.map((c) => <Chip key={c} label={c} active={(term || 'Angola') === c} onPress={() => { setQ(''); setTerm(c); }} />)}</Chips>
      <Status r={r} label="A procurar podcasts" />
      {r.data?.map((p, i, arr) => (
        <MediaRow key={p.collectionId} title={p.collectionName} subtitle={p.artistName} last={i === arr.length - 1}
          left={<Cover uri={p.artworkUrl600} seed={p.collectionName} width={56} radius={14} />}
          onPress={() => go('audio', 'podcast', { feed: p.feedUrl, name: p.collectionName, by: p.artistName, art: p.artworkUrl600 })} />
      ))}
      {r.data && !r.data.length && (
        <EmptyState title="Nenhum podcast encontrado" hint={`Não há podcasts para "${term || 'Angola'}". Experimente outro termo ou um dos temas acima.`} action={{ label: 'Ver podcasts de Angola', onPress: () => { setQ(''); setTerm(''); } }} />
      )}
      <Attribution>Directório: iTunes Search. Cada episódio vem do feed público do próprio podcast.</Attribution>
    </>
  );
}

// ---- separadores Audiolivros e Histórias

const STORY_GENRE = "Children's Fiction";

function Livros({ kind }: { kind: 'book' | 'story' }) {
  const { go } = useNav();
  const { q, setQ, term, setTerm } = useSearch(kind === 'story' ? 'storyTerm' : 'bookTerm');
  const [pt, setPt] = useRouteState<boolean>(kind === 'story' ? 'storyPt' : 'bookPt', false);
  // Nas histórias, a pesquisa mantém o género infantil.
  const p: Record<string, string> = { ...(kind === 'story' ? { genre: STORY_GENRE } : {}), ...(term ? { title: `^${term}` } : {}), ...(pt ? { language: 'Portuguese' } : {}) };
  const r = useResource({ load: () => books(p), cacheUrl: lvUrl(p), deps: [term, kind, pt] });
  return (
    <>
      <SearchField placeholder={kind === 'story' ? 'Procurar história pelo título' : 'Procurar audiolivro pelo título'} value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>
        <Chip label="Todas as línguas" active={!pt} onPress={() => setPt(false)} />
        <Chip label="Em português" active={pt} onPress={() => setPt(true)} />
      </Chips>
      <Status r={r} label="A procurar na LibriVox" />
      {r.data?.map((b, i, arr) => (
        <MediaRow key={b.id} title={b.title} subtitle={[author(b), lang(b.language), b.totaltime].filter(Boolean).join(', ')} last={i === arr.length - 1}
          left={<Cover seed={b.title} width={48} radius={12} />} onPress={() => go('audio', 'livro', { id: b.id, kind })} />
      ))}
      {r.data && !r.data.length && (
        <EmptyState title="Sem resultados" hint={term ? `Nenhum título começa por "${term}". A LibriVox tem sobretudo títulos em inglês.` : 'A LibriVox não devolveu títulos com estes filtros.'}
          action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : pt ? { label: 'Ver todas as línguas', onPress: () => setPt(false) } : { label: 'Tentar de novo', onPress: r.reload }} />
      )}
      <Attribution>Audiolivros de domínio público lidos por voluntários da LibriVox.</Attribution>
    </>
  );
}

// ---- ecrãs de detalhe

/** Cabeçalho dos ecrãs de lista: capa grande, título e botão para tocar tudo. */
function ListHead({ title, by, art, tracks }: { title: string; by?: string; art?: string; tracks: Track[] }) {
  const player = usePlayer();
  const { go } = useNav();
  const playingHere = !!player.track && tracks.some((t) => t.id === player.track!.id);
  return (
    <Hero label={tracks.length ? `${tracks.length} faixas` : 'Lista'} title={title} subtitle={by} art={<Cover uri={art} seed={title} width={112} radius={20} />}>
      {tracks.length > 0 && (
        <>
          <PlayButton playing={playingHere && player.playing} label={playingHere && player.playing ? 'Pausa' : 'Tocar tudo'}
            onPress={() => (playingHere ? player.toggle() : player.playQueue(tracks, 0))} />
          <Button kind="ghost" label="Abrir o leitor" onPress={() => { if (!playingHere) player.playQueue(tracks, 0); go('audio', 'player'); }} />
        </>
      )}
    </Hero>
  );
}

function Album({ params }: ScreenProps) {
  const r = useResource({ load: () => albumTracks(String(params.id)), deps: [params.id] });
  return (
    <Screen title="Álbum" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {r.status === 'loading' && !r.data && <Loading label="A abrir o álbum" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? ''} Tente de novo.`} onRetry={r.reload} />}
      {r.data && (
        <>
          <ListHead title={r.data.title} by={r.data.artist} art={albumArt(String(params.id))} tracks={r.data.tracks} />
          {r.data.tracks.length > 0 ? <TrackList tracks={r.data.tracks} numbered /> : <EmptyState title="Sem faixas para tocar" hint="Este álbum não tem faixas em MP3. Escolha outro álbum." />}
          <Attribution>Internet Archive. Licença Creative Commons ou domínio público, indicada na página do álbum.</Attribution>
        </>
      )}
    </Screen>
  );
}

function Playlist({ params }: ScreenProps) {
  const id = String(params.id);
  const r = useResource({ load: () => playlistTracks(id), cacheUrl: playlistTracksKey(id), deps: [id] });
  return (
    <Screen title="Lista" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <ListHead title={String(params.name ?? 'Lista')} by={params.by ? `De ${params.by}` : undefined} art={params.art} tracks={r.data ?? []} />
      <Status r={r} label="A carregar as faixas" />
      {!!r.data?.length && <TrackList tracks={r.data} numbered />}
      {r.data && !r.data.length && <EmptyState title="Lista sem faixas disponíveis" hint="As faixas desta lista não podem ser tocadas fora do Audius." />}
      <Attribution>Música: Audius, publicada pelos próprios artistas.</Attribution>
    </Screen>
  );
}

function Artist({ params }: ScreenProps) {
  const id = String(params.id);
  const r = useResource({ load: () => userTracks(id), cacheUrl: userTracksKey(id), deps: [id] });
  return (
    <Screen title="Artista" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <ListHead title={String(params.name ?? 'Artista')} by={r.data?.length ? plays(r.data.reduce((n, t) => n + t.plays, 0)) : undefined} art={r.data?.[0]?.artwork} tracks={r.data ?? []} />
      <Status r={r} label="A carregar as faixas do artista" />
      {!!r.data?.length && <TrackList tracks={r.data} />}
      {r.data && !r.data.length && <EmptyState title="Sem faixas disponíveis" hint="Este artista não tem faixas que se possam tocar aqui." />}
      <Attribution>Música: Audius, publicada pelos próprios artistas.</Attribution>
    </Screen>
  );
}

function Podcast({ params }: ScreenProps) {
  const r = useResource({ load: () => episodes(String(params.feed), String(params.name), params.art), deps: [params.feed] });
  return (
    <Screen title="Podcast" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <ListHead title={String(params.name)} by={params.by} art={params.art} tracks={r.data ?? []} />
      {r.status === 'loading' && !r.data && <Loading label="A ler os episódios" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? ''} O feed do podcast pode estar em baixo. Tente de novo.`} onRetry={r.reload} />}
      {!!r.data?.length && (
        <>
          <SectionTitle>Episódios</SectionTitle>
          <TrackList tracks={r.data} />
        </>
      )}
      {r.data && !r.data.length && <EmptyState title="Sem episódios" hint="Este podcast não tem episódios com áudio no feed." action={{ label: 'Tentar de novo', onPress: r.reload }} />}
      <Attribution>Áudio do feed público do próprio podcast.</Attribution>
    </Screen>
  );
}

function Livro({ params }: ScreenProps) {
  const r = useResource({ load: () => books({ id: String(params.id) }).then((b) => b[0] ?? null), deps: [params.id] });
  const player = usePlayer();
  const kind = params.kind === 'story' ? 'story' : 'book';
  const tracks = r.data ? bookTracks(r.data, kind) : [];
  return (
    <Screen title={kind === 'story' ? 'História' : 'Audiolivro'}>
      {r.status === 'loading' && <Loading />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? ''} Tente de novo.`} onRetry={r.reload} />}
      {r.status === 'ready' && !r.data && <EmptyState title="Título não encontrado" hint="A LibriVox já não tem este título. Volte e escolha outro." />}
      {r.data && (
        <>
          <ListHead title={r.data.title} by={[author(r.data), lang(r.data.language), r.data.totaltime].filter(Boolean).join(', ')} tracks={tracks} />
          {tracks.length > 0 && <SectionTitle>Capítulos</SectionTitle>}
          {tracks.map((t, i) => {
            const now = player.track?.id === t.id;
            const time = Number(r.data!.sections?.[i]?.playtime);
            return <MediaRow key={t.id} title={t.title} subtitle={time ? fmt(time) : undefined} active={now} right={now ? <NowDot /> : <T size={13} muted>{`${i + 1}`}</T>} last={i === tracks.length - 1} onPress={() => player.playQueue(tracks, i)} />;
          })}
          {!tracks.length && <EmptyState title="Sem capítulos" hint="Este título ainda não tem capítulos gravados." />}
          <Attribution>LibriVox, domínio público.</Attribution>
        </>
      )}
    </Screen>
  );
}

// ---- ecrã principal

const TAB_KIND: Record<Tab, Track['kind']> = { musica: 'track', podcasts: 'podcast', livros: 'book', historias: 'story' };

function AudioHome() {
  const [tab, setTab] = useRouteState<Tab>('tab', 'musica');
  const [genre, setGenre] = useRouteState<string>('genre', '');
  const { go } = useNav();
  const player = usePlayer();
  const hot = useResource({ load: () => trending(genre), cacheUrl: trendingKey(genre), deps: [genre] });
  const [history, setHistory] = useState<Track[]>([]);
  const [positions, setPositions] = useState<Record<string, number>>({});
  useEffect(() => {
    getListenHistory().then(setHistory);
    getSavedPositions().then(setPositions);
  }, [player.track?.id]);
  const recent = history.filter((t) => t.kind === TAB_KIND[tab] && t.id !== player.track?.id).slice(0, 4);
  const t = player.track;
  const featured = hot.data?.[0];

  return (
    <Screen title="Música" onRefresh={hot.reload} refreshing={hot.status === 'loading' && !!hot.data}
      right={<Button kind="ghost" label="Definições" onPress={() => go('audio', 'definicoes')} style={{ minHeight: 36, paddingHorizontal: 14 }} />}>
      {t ? (
        <Hero label="A tocar" title={t.title} subtitle={t.subtitle} art={<Cover uri={t.artwork} seed={t.title} width={112} radius={20} />}
          onPress={() => go('audio', 'player')} accessibilityLabel={`A tocar: ${t.title}. Abrir o leitor`}>
          <PlayButton playing={player.playing} label={player.playing ? 'Pausa' : 'Continuar'} onPress={player.toggle} />
          <Button kind="ghost" label="Abrir o leitor" onPress={() => go('audio', 'player')} />
        </Hero>
      ) : featured ? (
        <Hero label="Em destaque" title={featured.title} subtitle={[featured.subtitle, plays(featured.plays)].filter(Boolean).join(', ')} art={<Cover uri={featured.artwork} seed={featured.title} width={112} radius={20} />}>
          <PlayButton playing={false} label={`Tocar ${featured.title}`} onPress={() => player.playQueue(hot.data!, 0)} />
          <Button kind="ghost" label="Abrir o leitor" onPress={() => { player.playQueue(hot.data!, 0); go('audio', 'player'); }} />
        </Hero>
      ) : null}

      <Chips>{TABS.map((x) => <Chip key={x.id} label={x.label} active={tab === x.id} onPress={() => setTab(x.id)} />)}</Chips>

      {recent.length > 0 && (
        <>
          <SectionTitle>Continuar a ouvir</SectionTitle>
          <View>
            {recent.map((x, i) => (
              <MediaRow key={x.id} title={x.title} subtitle={positions[x.id] ? `${x.subtitle}, parou em ${fmt(positions[x.id])}` : x.subtitle} last={i === recent.length - 1}
                left={<Cover uri={x.artwork} seed={x.title} width={48} radius={12} />} onPress={() => { player.play(x); go('audio', 'player'); }} />
            ))}
          </View>
        </>
      )}

      {tab === 'musica' && <Musica genre={genre} setGenre={setGenre} hot={hot} />}
      {tab === 'podcasts' && <Podcasts />}
      {tab === 'livros' && <Livros kind="book" />}
      {tab === 'historias' && <Livros kind="story" />}
    </Screen>
  );
}

function AudioCard() {
  const { go } = useNav();
  const player = usePlayer();
  const t = player.track;
  return (
    <Card onPress={() => go('audio', t ? 'player' : 'index')} accessibilityLabel={t ? `A tocar: ${t.title}. Abrir o leitor` : 'Abrir a Música'}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Cover uri={t?.artwork} seed={t?.title ?? 'NOTHING Música'} width={56} radius={14} />
        <View style={{ flex: 1 }}>
          <T size={13} muted weight="600">{t ? 'A tocar' : 'Música'}</T>
          <T size={16} weight="600" numberOfLines={1}>{t?.title ?? 'Música, podcasts e audiolivros'}</T>
          {!!t && <T size={13} muted numberOfLines={1}>{t.subtitle}</T>}
        </View>
        {!!t && <PlayButton playing={player.playing} label={player.playing ? 'Pausa' : 'Continuar'} onPress={player.toggle} size={44} />}
      </View>
    </Card>
  );
}

registerModule({
  id: 'audio',
  title: 'Música',
  glyph: 'M',
  tagline: 'Música, podcasts, audiolivros e histórias',
  order: 1,
  screens: {
    index: AudioHome, player: PlayerScreen, album: Album, playlist: Playlist, artist: Artist, podcast: Podcast, livro: Livro,
    biblioteca: LibraryScreen, lista: PlaylistLocalScreen, tops: TopsScreen, dzartist: DzArtistScreen, dzalbum: DzAlbumScreen, definicoes: AudioSettingsScreen, mbartist: MbArtistScreen, mbalbum: MbAlbumScreen,
  },
  HomeCard: AudioCard,
  search: async (q) => {
    const [t, a, p] = await Promise.allSettled([searchTracks(q), albums(q), getJson<{ results?: Pod[] }>(podsUrl(q)).then((x) => x.results ?? [])]);
    return [
      ...(t.status === 'fulfilled' ? t.value.slice(0, 4).map((x) => ({ id: `tr:${x.id}`, moduleId: 'audio', title: x.title, subtitle: `Faixa, ${x.subtitle}`, screen: 'player', params: { track: x } })) : []),
      ...(a.status === 'fulfilled' ? a.value.slice(0, 2).map((x) => ({ id: `al:${x.identifier}`, moduleId: 'audio', title: x.title, subtitle: 'Álbum livre', screen: 'album', params: { id: x.identifier } })) : []),
      ...(p.status === 'fulfilled' ? p.value.filter((x) => x.feedUrl).slice(0, 3).map((x) => ({ id: `pd:${x.collectionId}`, moduleId: 'audio', title: x.collectionName, subtitle: 'Podcast', screen: 'podcast', params: { feed: x.feedUrl, name: x.collectionName, by: x.artistName, art: x.artworkUrl600 } })) : []),
    ];
  },
  sources: [
    { name: 'Audius', url: 'https://docs.audius.org/developers/api', licence: 'Sem chave; música publicada pelos artistas; app_name=NOTHING em cada pedido' },
    { name: 'Internet Archive, netlabels', url: 'https://archive.org/details/netlabels', licence: 'Creative Commons ou domínio público, por álbum' },
    { name: 'iTunes Search (podcasts)', url: 'https://performance-partners.apple.com/search-api', licence: 'Directório; áudio dos feeds públicos de cada podcast' },
    { name: 'LibriVox', url: 'https://librivox.org/api/info', licence: 'Domínio público' },
    { name: 'Jamendo', url: 'https://developer.jamendo.com/v3.0/docs', licence: 'Opcional; chave gratuita do utilizador; Creative Commons' },
    { name: 'ccMixter', url: 'https://ccmixter.org/query-api', licence: 'Sem chave; Creative Commons' },
    { name: 'Deezer', url: 'https://developers.deezer.com/api', licence: 'Sem chave; dados e amostras oficiais de 30 segundos' },
    { name: 'MusicBrainz', url: 'https://musicbrainz.org/doc/MusicBrainz_API', licence: 'Sem chave; dados CC0; 1 pedido por segundo; User-Agent próprio' },
    { name: 'Cover Art Archive', url: 'https://coverartarchive.org/', licence: 'Sem chave; capas dos lançamentos' },
    { name: 'ListenBrainz', url: 'https://listenbrainz.readthedocs.io/', licence: 'Sem chave; estatísticas públicas de audições' },
    { name: 'Last.fm', url: 'https://www.last.fm/api', licence: 'Opcional; chave gratuita do utilizador; artistas semelhantes' },
  ],
});
