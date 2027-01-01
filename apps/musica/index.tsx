import { useEffect } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { getJson } from '@nothing/core/http';
import { useResource } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { usePlayer, usePlayerState, type Track } from '@nothing/core/player';
import { Attribution, Button, Card, EmptyState, ErrorState, IconButton, Loading, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { useTheme } from '@nothing/core/theme';
import { Cover, fmt, Hero, MediaRow, NowDot, PlayButton } from '@nothing/services/media/audioUi';
import { PlayerScreen } from './player';
import { MbAlbumScreen, MbArtistScreen } from './mbScreens';
import { AudioSettingsScreen, DzAlbumScreen, DzArtistScreen, LibraryBody, LibraryScreen, PlaylistLocalScreen, TopsScreen, TrackRows } from './library';
import { BooksScreen, GenreScreen, HomeTab, plays, PodcastsScreen, SearchTab, Status } from './home';
import { downloadMany, syncAutoDownloads, useDownloads, withLocal } from './downloads';
import { canDownload } from '@nothing/core/playerLogic';
import { albumArt, albums, albumTracks, author, bookTracks, books, episodes, lang, podsUrl, type Pod } from './feeds';
import { playlistTracks, playlistTracksKey, searchTracks, userTracks, userTracksKey } from './audius';
import { usePlayerBridge } from './tools';
import { CatAlbumScreen, CatArtistScreen, CatGenreScreen, CatTopsScreen, CatTracksScreen, CollectionScreen, DownloadsScreen, ExploreScreen } from './catalogo';
import { useLibrary as useLib } from './library';
import { tMusica } from './i18n';

/*
 * Música do FDAIE: estrutura de app de música (Início, Pesquisa, Biblioteca) com o leitor único do FDAIE.
 * Fontes públicas e legais: Audius (música publicada pelos próprios artistas, sem chave),
 * Internet Archive (netlabels com licença Creative Commons ou domínio público), ccMixter, Jamendo
 * (só com chave configurada), Deezer (amostras oficiais de 30 segundos, sempre indicadas),
 * iTunes Search (directório de podcasts; o áudio vem do feed de cada podcast) e LibriVox (audiolivros de domínio público).
 */

// ---- ecrãs de detalhe

/** Cabeçalho dos ecrãs de lista: capa grande, título e botão para tocar tudo. */
function ListHead({ title, by, art, tracks, group }: { title: string; by?: string; art?: string; tracks: Track[]; group?: string }) {
  const player = usePlayer();
  const { go } = useNav();
  const D = useDownloads();
  const playingHere = !!player.track && tracks.some((t) => t.id === player.track!.id);
  const free = tracks.filter((t) => canDownload(t));
  const missing = free.filter((t) => !D.item(t.id)).length;
  return (
    <Hero label={tracks.length ? `${tracks.length} faixas` : tMusica('index.lista')} title={title} subtitle={by} art={<Cover uri={art} seed={title} width={112} radius={20} />}>
      {tracks.length > 0 && (
        <>
          <PlayButton playing={playingHere && player.playing} label={playingHere && player.playing ? tMusica('index.pausa') : tMusica('index.tocar_tudo')}
            onPress={() => (playingHere ? player.toggle() : player.playQueue(withLocal(tracks), 0))} />
          <Button kind="ghost" label={tMusica('index.abrir_leitor')} onPress={() => { if (!playingHere) player.playQueue(withLocal(tracks), 0); go('audio', 'player'); }} />
          {missing > 0 && <Button kind="ghost" label={missing === free.length ? tMusica('index.transferir_tudo') : tMusica('index.transferir_resto', { missing })} onPress={() => { downloadMany(free, group).catch(() => {}); }} />}
        </>
      )}
    </Hero>
  );
}

function Album({ params }: ScreenProps) {
  const r = useResource({ load: () => albumTracks(String(params.id)), deps: [params.id] });
  return (
    <Screen title={tMusica('index.album')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {r.status === 'loading' && !r.data && <Loading label={tMusica('index.abrir_album')} />}
      {r.status === 'error' && <ErrorState message={tMusica('index.tente_novo', { v: r.error ?? '' })} onRetry={r.reload} />}
      {r.data && (
        <>
          <ListHead title={r.data.title} by={r.data.artist} art={albumArt(String(params.id))} tracks={r.data.tracks} group={`ia:${params.id}`} />
          {r.data.tracks.length > 0 ? <TrackRows tracks={r.data.tracks} numbered /> : <EmptyState title={tMusica('index.sem_faixas_tocar')} hint={tMusica('index.este_album_nao_tem')} />}
          <Attribution>{tMusica('index.internet_archive_licenca_creative')}</Attribution>
        </>
      )}
    </Screen>
  );
}

function Playlist({ params }: ScreenProps) {
  const id = String(params.id);
  const r = useResource({ load: () => playlistTracks(id), cacheUrl: playlistTracksKey(id), deps: [id] });
  return (
    <Screen title={tMusica('index.lista')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <ListHead title={String(params.name ?? 'Lista')} by={params.by ? `De ${params.by}` : undefined} art={params.art} tracks={r.data ?? []} />
      <Status r={r} label={tMusica('index.carregar_faixas')} />
      {!!r.data?.length && <TrackRows tracks={r.data} numbered />}
      {r.data && !r.data.length && <EmptyState title={tMusica('index.lista_sem_faixas_disponiveis')} hint={tMusica('index.faixas_desta_lista_nao')} />}
      <Attribution>{tMusica('index.musica_audius_publicada_pelos')}</Attribution>
    </Screen>
  );
}

function Artist({ params }: ScreenProps) {
  const id = String(params.id);
  const r = useResource({ load: () => userTracks(id), cacheUrl: userTracksKey(id), deps: [id] });
  return (
    <Screen title={tMusica('index.artista')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <ListHead title={String(params.name ?? 'Artista')} by={r.data?.length ? plays(r.data.reduce((n, t) => n + t.plays, 0)) : undefined} art={r.data?.[0]?.artwork} tracks={r.data ?? []} />
      <Status r={r} label={tMusica('index.carregar_faixas_artista')} />
      {!!r.data?.length && <TrackRows tracks={r.data} />}
      {r.data && !r.data.length && <EmptyState title={tMusica('index.sem_faixas_disponiveis')} hint={tMusica('index.este_artista_nao_tem')} />}
      <Attribution>{tMusica('index.musica_audius_publicada_pelos')}</Attribution>
    </Screen>
  );
}

function Podcast({ params }: ScreenProps) {
  const r = useResource({ load: () => episodes(String(params.feed), String(params.name), params.art), deps: [params.feed] });
  return (
    <Screen title={tMusica('index.podcast')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <ListHead title={String(params.name)} by={params.by} art={params.art} tracks={r.data ?? []} group={`pod:${params.feed}`} />
      {r.status === 'loading' && !r.data && <Loading label={tMusica('index.ler_episodios')} />}
      {r.status === 'error' && <ErrorState message={tMusica('index.feed_podcast_pode_estar', { v: r.error ?? '' })} onRetry={r.reload} />}
      {!!r.data?.length && (
        <>
          <SectionTitle>{tMusica('index.episodios')}</SectionTitle>
          <TrackRows tracks={r.data} />
        </>
      )}
      {r.data && !r.data.length && <EmptyState title={tMusica('index.sem_episodios')} hint={tMusica('index.este_podcast_nao_tem')} action={{ get label() { return tMusica('index.tentar_novo'); }, onPress: r.reload }} />}
      <Attribution>{tMusica('index.audio_feed_publico_proprio')}</Attribution>
    </Screen>
  );
}

function Livro({ params }: ScreenProps) {
  const r = useResource({ load: () => books({ id: String(params.id) }).then((b) => b[0] ?? null), deps: [params.id] });
  const player = usePlayer();
  const kind = params.kind === 'story' ? 'story' : 'book';
  const tracks = r.data ? bookTracks(r.data, kind) : [];
  return (
    <Screen title={kind === 'story' ? tMusica('index.historia') : tMusica('index.audiolivro')}>
      {r.status === 'loading' && <Loading />}
      {r.status === 'error' && <ErrorState message={tMusica('index.tente_novo', { v: r.error ?? '' })} onRetry={r.reload} />}
      {r.status === 'ready' && !r.data && <EmptyState title={tMusica('index.titulo_nao_encontrado')} hint={tMusica('index.librivox_ja_nao_tem')} />}
      {r.data && (
        <>
          <ListHead title={r.data.title} by={[author(r.data), lang(r.data.language), r.data.totaltime].filter(Boolean).join(', ')} tracks={tracks} group={`lv:${r.data.id}`} />
          {tracks.length > 0 && <SectionTitle>{tMusica('index.capitulos')}</SectionTitle>}
          {tracks.map((t, i) => {
            const now = player.track?.id === t.id;
            const time = Number(r.data!.sections?.[i]?.playtime);
            return <MediaRow key={t.id} title={t.title} subtitle={time ? fmt(time) : undefined} active={now} right={now ? <NowDot /> : <T size={13} muted>{`${i + 1}`}</T>} last={i === tracks.length - 1} onPress={() => player.playQueue(withLocal(tracks), i)} />;
          })}
          {!tracks.length && <EmptyState title={tMusica('index.sem_capitulos')} hint={tMusica('index.este_titulo_ainda_nao')} />}
          <Attribution>{tMusica('index.librivox_dominio_publico')}</Attribution>
        </>
      )}
    </Screen>
  );
}


// ---- ecrã principal

type View_ = 'inicio' | 'pesquisa' | 'biblioteca';
const VIEWS: { id: View_; label: string }[] = [{ id: 'inicio', get label() { return tMusica('index.inicio'); } }, { id: 'pesquisa', get label() { return tMusica('index.pesquisa'); } }, { id: 'biblioteca', get label() { return tMusica('index.biblioteca'); } }];

/** Separadores grandes no topo: Início, Pesquisa, Biblioteca. */
function Segments({ value, onChange }: { value: View_; onChange: (v: View_) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: theme.card, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: theme.line }} accessibilityRole="tablist">
      {VIEWS.map((v) => {
        const on = v.id === value;
        return (
          <View key={v.id} style={{ flex: 1 }}>
            <Button kind={on ? 'solid' : 'ghost'} label={v.label} onPress={() => onChange(v.id)} style={{ minHeight: 40, borderWidth: 0 }} />
          </View>
        );
      })}
    </View>
  );
}

function SettingsGlyph() {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      {[10, 4, 14].map((x, i) => (
        <View key={i} style={{ width: 18, height: 2, backgroundColor: theme.ink, borderRadius: 1 }}>
          <View style={{ position: 'absolute', left: x - 3, top: -2, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.ink }} />
        </View>
      ))}
    </View>
  );
}

/** Transfere sozinho as favoritas com licença livre, quando a opção está ligada (por omissão, só em Wi-Fi). */
function useAutoDownloads() {
  const L = useLib();
  useEffect(() => { if (L.ready) syncAutoDownloads(L.favs).catch(() => {}); }, [L.ready, L.favs]);
}

function AudioHome({ params }: ScreenProps) {
  usePlayerBridge();
  useAutoDownloads();
  const { go } = useNav();
  // Compatibilidade: outros ecrãs abrem a Música com { tab: 'musica', musicaTerm } para procurar.
  const initial: View_ = params.view === 'biblioteca' ? 'biblioteca' : params.view === 'pesquisa' || params.musicaTerm ? 'pesquisa' : 'inicio';
  const [view, setView] = useRouteState<View_>('view', initial);
  // O que está a tocar aparece só no leitor flutuante e no ecrã A tocar: um único leitor à vista.
  return (
    <Screen title={tMusica('index.musica')} right={<IconButton label={tMusica('index.definicoes_musica')} onPress={() => go('audio', 'definicoes')}><SettingsGlyph /></IconButton>}>
      <Segments value={view} onChange={setView} />
      {view === 'inicio' && <HomeTab />}
      {view === 'pesquisa' && <SearchTab />}
      {view === 'biblioteca' && <LibraryBody />}
    </Screen>
  );
}

function AudioCard() {
  usePlayerBridge();
  const { go } = useNav();
  const player = usePlayerState();
  const t = player.track && player.track.kind !== 'radio' ? player.track : null;
  return (
    <Card onPress={() => go('audio', t ? 'player' : 'index')} accessibilityLabel={t ? tMusica('index.tocar_abrir_leitor', { tTitle: t.title }) : tMusica('index.abrir_musica')}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Cover uri={t?.artwork} seed={t?.title ?? 'FDAIE Música'} width={56} radius={14} />
        <View style={{ flex: 1 }}>
          <T size={13} muted weight="600">{t ? tMusica('index.tocar') : tMusica('index.musica')}</T>
          <T size={16} weight="600" numberOfLines={1}>{t?.title ?? tMusica('index.musica_podcasts_audiolivros')}</T>
          {!!t && <T size={13} muted numberOfLines={1}>{t.subtitle}</T>}
        </View>
        {!!t && <PlayButton playing={player.playing} label={player.playing ? tMusica('index.pausa') : tMusica('index.continuar')} onPress={player.toggle} size={44} />}
      </View>
    </Card>
  );
}

registerModule({
  id: 'audio',
  en: { title: "Music", tagline: "Music, podcasts, audiobooks and stories" },
  title: 'Música',
  glyph: 'M',
  tagline: 'Música, podcasts, audiolivros e histórias',
  order: 1,
  screens: {
    index: AudioHome, player: PlayerScreen, album: Album, playlist: Playlist, artist: Artist, podcast: Podcast, livro: Livro,
    genero: GenreScreen, podcasts: PodcastsScreen, livros: BooksScreen,
    biblioteca: LibraryScreen, lista: PlaylistLocalScreen, tops: TopsScreen, dzartist: DzArtistScreen, dzalbum: DzAlbumScreen, definicoes: AudioSettingsScreen, mbartist: MbArtistScreen, mbalbum: MbAlbumScreen,
    explorar: ExploreScreen, cgenero: CatGenreScreen, ctops: CatTopsScreen, colecao: CollectionScreen, calbum: CatAlbumScreen, cartista: CatArtistScreen, cfaixas: CatTracksScreen, transferencias: DownloadsScreen,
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
    { name: 'Audius', url: 'https://docs.audius.org/developers/api', licence: 'Sem chave; música publicada pelos artistas; faixas, artistas e listas; app_name=NOTHING em cada pedido' },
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
    { name: 'LRCLIB', url: 'https://lrclib.net/docs', licence: 'Sem chave; letras publicadas pela comunidade, pedidas só quando a pessoa abre a letra' },
  ],
});
