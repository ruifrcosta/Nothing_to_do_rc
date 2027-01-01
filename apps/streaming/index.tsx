import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useResource, type ResourceState } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { usePlayer } from '@nothing/core/player';
import { useTheme } from '@nothing/core/theme';
import { chat, useLlm } from '@nothing/core/llm';
import { TV_CHANNELS, TV_GROUPS, type TvChannel } from '@nothing/services/offline';
import { Attribution, Button, Chip, Chips, Dot, EmptyState, ErrorState, Field, IconButton, Loading, Screen, SearchField, SectionTitle, SourceNote, T } from '@nothing/ui/componentes';
import { useOpenInside } from '@nothing/services/ExternalAppSheet';
import { cached } from '@nothing/services/net/net';
import { Cover, fmt, fmtLong, MediaRow } from '@nothing/services/media/audioUi';
import { VideoPlayerView, type VideoHandle } from './player';
import { FloatingVideo, floatAvailable, openFloat, closeFloat } from '@nothing/services/media/float';
import {
  airingToday, BLENDER_FILMS, byDecade, byDuration, commonsUrl, DECADES, DURATIONS, filmSource, filmsUrl, FILM_GENRES, findBlenderFile, getTmdbKey, IA_ORDERS,
  iaPage, looksEnglish, nasaUrl, providerSite, scheduleKey, searchCommons, searchFilms, searchNasa, searchShows, setTmdbKey, showById, showCast, showGenres,
  showsUrl, stripHtml, testTmdbKey, tmdbDetail, tmdbNew, tmdbSearch, tmdbTrending, TOPIC_ROWS,
  type FilmData, type IAOrder, type Show, type TmdbItem, type VideoItem, type VideoSourceId,
} from './sources';
import { FILM_CHANNELS, ANIME_CHANNELS, channelVideos, getYoutubeKey, manyChannels, setYoutubeKey, testYoutubeKey, uploadsList, type YtChannel, type YtVideo } from '@nothing/services/media/youtube';
import { forgetProgress, progressOf, recordProgress, resumeOf, toggleWatch, useLibrary, type LibItem, type LibRoute } from '@nothing/services/media/library';
import { Backdrop, BigPlay, CastRow, HeroCarousel, PosterRow, ProgressLine, type Slide, type Tile } from './ui';
import { viewerModule } from '@nothing/services/web/viewer';
import './tools';
import { erroComDica } from '@nothing/services/ui-apps/erro';
import { Filtros } from '@nothing/services/ui-apps/filtros';

export { FloatingVideo };

/*
 * Filmes e séries, com o aspecto de um serviço de streaming mas na identidade FDAIE:
 * destaques em carrossel, filas de capas por categoria, "Continuar a ver" e "A seguir" guardados no telefone,
 * fichas com fundo largo, sinopse, elenco e botão de ver no leitor do FDAIE, e pesquisa em todas as fontes.
 * Fontes legais: Internet Archive e Wikimedia Commons (licenças livres), NASA (domínio público), filmes abertos
 * da Blender, canais oficiais no YouTube dos próprios titulares (leitor incorporado oficial), TVmaze e, opcional, TMDB.
 */

// ---- partes comuns

/** Texto descritivo; se vier em inglês, diz-o e oferece tradução no telefone quando o modelo do FDAIE está pronto. */
function Description({ text, english }: { text: string; english: boolean }) {
  const llm = useLlm();
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const translate = async () => {
    setBusy(true); setErr(null); setOut('');
    try {
      const r = await chat([
        { role: 'system', content: 'Traduz o texto do utilizador para português europeu, com a ortografia anterior ao Acordo Ortográfico de 1990. Mantém nomes próprios e títulos. Responde só com a tradução.' },
        { role: 'user', content: text.slice(0, 2400) },
      ], setOut);
      setOut(r);
    } catch {
      setOut(null);
      setErr('Não foi possível traduzir agora. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };
  const shown = out ?? text;
  return (
    <View style={{ gap: 8 }}>
      {english && !out && <T size={13} muted weight="600">Sinopse original em inglês</T>}
      {!!out && <T size={13} muted weight="600">{busy ? 'A traduzir no telefone' : 'Tradução automática feita no telefone'}</T>}
      <T size={16} style={{ lineHeight: 26 }} numberOfLines={open ? undefined : 6} selectable>{shown}</T>
      {!!err && <T size={13} muted>{err}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {shown.length > 300 && <Button kind="ghost" label={open ? 'Mostrar menos' : 'Ler tudo'} onPress={() => setOpen(!open)} />}
        {english && llm.status === 'ready' && !out && <Button kind="ghost" label={busy ? 'A traduzir' : 'Traduzir'} disabled={busy} onPress={translate} />}
        {english && !!out && !busy && <Button kind="ghost" label="Ver o original" onPress={() => setOut(null)} />}
      </View>
      {english && llm.status !== 'ready' && !out && <T size={13} muted>Para traduzir no telefone, descarregue o modelo no assistente FDAIE.</T>}
    </View>
  );
}

function Status<T>({ r, label }: { r: ResourceState<T>; label: string }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={label} />}
      {r.status === 'error' && <ErrorState message={erroComDica(r.error, 'A fonte não respondeu.', 'Verifique a ligação e tente de novo.')} onRetry={r.reload} />}
    </>
  );
}

/** Ao abrir um vídeo, a música pára para não tocar por cima. */
function usePauseAudio(active: boolean) {
  const audio = usePlayer();
  useEffect(() => { if (active && audio.playing) audio.toggle(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Chave do TMDB guardada no telefone; volta a ler sempre que o ecrã é montado. */
function useTmdbKey() {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => { getTmdbKey().then(setKey).catch(() => setKey('')); }, []);
  return key;
}

/** Valor que só muda depois de uma pausa na escrita. */
function useDebounced<V>(value: V, ms = 450): V {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function GearGlyph() {
  const { theme } = useTheme();
  return (
    <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.ink }} />
    </View>
  );
}

function SearchGlyph() {
  const { theme } = useTheme();
  return (
    <View style={{ width: 18, height: 18 }}>
      <View style={{ width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: theme.ink }} />
      <View style={{ position: 'absolute', right: 1, bottom: 2, width: 7, height: 2, borderRadius: 1, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

const yearOf = (d?: string) => (d ? d.slice(0, 4) : '');
const ytYear = (v: YtVideo) => v.published.slice(0, 4);

type Go = ReturnType<typeof useNav>['go'];
const openRoute = (go: Go, r: LibRoute) => go(r.module, r.screen, r.params);

// ---- rotas e itens da biblioteca

const filmRoute = (f: { src: VideoSourceId; id: string; title: string }): LibRoute => ({ module: 'streaming', screen: 'film', params: { src: f.src, id: f.id, title: f.title } });
const ytParams = (v: YtVideo) => ({ videoId: v.videoId, title: v.title, thumb: v.thumb, channel: v.channel, channelId: v.channelId, published: v.published, description: v.description.slice(0, 1500) });
const ytRoute = (v: YtVideo): LibRoute => ({ module: 'streaming', screen: 'yt', params: ytParams(v) });
const showRoute = (s: Show): LibRoute => ({ module: 'streaming', screen: 'show', params: { id: s.id, title: s.name } });
const tmdbRoute = (x: TmdbItem): LibRoute => ({ module: 'streaming', screen: 'tmdb', params: { type: x.type, id: x.id, title: x.title } });

const ytLib = (v: YtVideo): LibItem => ({ key: `yt:${v.videoId}`, title: v.title, thumb: v.thumb, subtitle: v.channel, route: ytRoute(v), at: Date.now() });
const showLib = (s: Show): LibItem => ({ key: `show:${s.id}`, title: s.name, thumb: s.image?.medium, subtitle: 'Série', route: showRoute(s), at: Date.now() });
const tmdbLib = (x: TmdbItem): LibItem => ({ key: `tmdb:${x.type}:${x.id}`, title: x.title || x.original, thumb: x.poster, subtitle: x.type === 'tv' ? 'Série' : 'Filme', route: tmdbRoute(x), at: Date.now() });

/** Botão "A seguir" das fichas: junta ou tira o título da lista. */
function WatchButton({ item }: { item: LibItem }) {
  const lib = useLibrary();
  const on = lib.watch.some((x) => x.key === item.key);
  return <Button kind="ghost" label={on ? 'Tirar de A seguir' : 'Juntar a A seguir'} onPress={() => { toggleWatch(item).catch(() => {}); }} />;
}

// ---- capas

const filmTile = (go: Go, f: VideoItem): Tile => ({ key: `${f.src}:${f.id}`, title: f.title, subtitle: [f.year, f.tags?.[0]].filter(Boolean).join(', '), image: f.thumb, onPress: () => openRoute(go, filmRoute(f)) });
const ytTile = (go: Go, v: YtVideo): Tile => ({ key: v.videoId, title: v.title, subtitle: [v.channel, ytYear(v)].filter(Boolean).join(', '), image: v.thumb, onPress: () => openRoute(go, ytRoute(v)) });
const showTile = (go: Go, s: Show): Tile => ({ key: `s${s.id}`, title: s.name, subtitle: [s.premiered?.slice(0, 4), showGenres(s.genres)[0]].filter(Boolean).join(', '), image: s.image?.medium, badge: s.status === 'Running' ? 'No ar' : undefined, onPress: () => openRoute(go, showRoute(s)) });
const tmdbTile = (go: Go, x: TmdbItem): Tile => ({ key: `${x.type}${x.id}`, title: x.title || x.original, subtitle: [yearOf(x.date), x.type === 'tv' ? 'Série' : 'Filme'].filter(Boolean).join(', '), image: x.poster, onPress: () => openRoute(go, tmdbRoute(x)) });
const libTile = (go: Go, x: LibItem, wide: boolean): Tile => ({
  key: x.key, title: x.title, subtitle: x.pos ? `Parou em ${fmt(x.pos)}` : x.subtitle, image: x.thumb, progress: wide ? progressOf(x) || 0.02 : undefined, onPress: () => openRoute(go, x.route),
});

// ---- filas do Início

function IaRow({ title, genre = '', order = 'recentes' }: { title: string; genre?: string; order?: IAOrder }) {
  const { go } = useNav();
  const r = useResource({ load: () => searchFilms('', genre, order), cacheUrl: filmsUrl('', genre, order), deps: [genre, order] });
  return <PosterRow title={title} tiles={(r.data ?? []).slice(0, 20).map((f) => filmTile(go, f))} loading={r.status === 'loading'} error={r.status === 'error' ? r.error : null} onRetry={r.reload} />;
}

function YtRow({ channel, title, hint }: { channel: YtChannel; title: string; hint?: string }) {
  const { go } = useNav();
  const r = useResource({ load: () => channelVideos(channel), cacheUrl: `yt:feed:${channel.id}`, deps: [channel.id] });
  return <PosterRow title={title} hint={hint} wide tiles={(r.data ?? []).map((v) => ytTile(go, v))} loading={r.status === 'loading'} error={r.status === 'error' ? 'O canal oficial não respondeu.' : null} onRetry={r.reload} />;
}

function NasaRow() {
  const { go } = useNav();
  const r = useResource({ load: () => searchNasa(''), cacheUrl: nasaUrl(''), deps: [] });
  return <PosterRow title="Espaço, da NASA" wide tiles={(r.data ?? []).slice(0, 15).map((f) => filmTile(go, f))} loading={r.status === 'loading'} error={r.status === 'error' ? r.error : null} onRetry={r.reload} />;
}

function TodayRow() {
  const { go } = useNav();
  const r = useResource({ load: airingToday, cacheUrl: scheduleKey(), deps: [] });
  return <PosterRow title="Séries no ar hoje" tiles={(r.data ?? []).slice(0, 30).map((s) => showTile(go, s))} loading={r.status === 'loading'} error={r.status === 'error' ? r.error : null} onRetry={r.reload} />;
}

function TmdbRow({ type, fresh }: { type: 'movie' | 'tv'; fresh?: boolean }) {
  const { go } = useNav();
  const r = useResource({ load: () => (fresh ? tmdbNew(type) : tmdbTrending(type)), deps: [type, fresh] });
  const title = fresh ? (type === 'movie' ? 'Estreias nos cinemas' : 'Séries com episódios novos') : type === 'movie' ? 'Filmes em alta esta semana' : 'Séries em alta esta semana';
  return <PosterRow title={title} hint="Ficha e onde ver no serviço oficial" tiles={(r.data ?? []).slice(0, 20).map((x) => tmdbTile(go, x))} loading={r.status === 'loading'} error={r.status === 'error' ? r.error : null} onRetry={r.reload} />;
}

function BlenderRow() {
  const { go } = useNav();
  const tiles = BLENDER_FILMS.map((f): Tile => ({ key: f.title, title: f.title, subtitle: `${f.year}, animação`, onPress: () => go('streaming', 'film', { src: 'commons', blender: f.title, page: f.page, title: f.title }) }));
  return <PosterRow title="Animação aberta da Blender" wide tiles={tiles} />;
}

function ContinueRow() {
  const { go } = useNav();
  const lib = useLibrary();
  return <PosterRow title="Continuar a ver" wide tiles={lib.cont.slice(0, 20).map((x) => libTile(go, x, true))} />;
}

function WatchRow() {
  const { go } = useNav();
  const lib = useLibrary();
  return <PosterRow title="A seguir" tiles={lib.watch.slice(0, 30).map((x) => libTile(go, x, false))} />;
}

type Feature = { key: string; title: string; label: string; meta: string; image?: string; date: string; route: LibRoute; play?: LibRoute };

/** Destaques: filmes livres e envios dos canais oficiais de filmes e documentários, os mais recentes primeiro. */
async function featured(): Promise<Feature[]> {
  const [ia, yt] = await Promise.allSettled([searchFilms('', '', 'recentes'), manyChannels(FILM_CHANNELS.filter((c) => c.name !== 'NASA'))]);
  const a: Feature[] = ia.status === 'fulfilled' ? ia.value.filter((f) => f.thumb).slice(0, 5).map((f) => ({
    key: `ia:${f.id}`, title: f.title, label: 'Filme livre recente', meta: [f.year, f.tags?.[0], f.licence].filter(Boolean).join(', '), image: f.thumb,
    date: f.date ?? f.year ?? '', route: filmRoute(f), play: { ...filmRoute(f), params: { ...filmRoute(f).params, autoplay: true } },
  })) : [];
  const b: Feature[] = yt.status === 'fulfilled' ? yt.value.slice(0, 5).map((v) => ({
    key: `yt:${v.videoId}`, title: v.title, label: `Novo em ${v.channel}`, meta: 'Canal oficial, leitor do YouTube', image: v.thumb,
    date: v.published, route: ytRoute(v), play: { module: viewerModule(), screen: 'video', params: { videoId: v.videoId, title: v.title, channel: v.channel } },
  })) : [];
  if (!a.length && !b.length) throw new Error('As fontes de destaques não responderam.');
  return [...a, ...b].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 8);
}

function Inicio({ tmdbKey }: { tmdbKey: string | null }) {
  const { go } = useNav();
  const hero = useResource({ load: () => cached('streaming:destaques', 3 * 3600000, featured), cacheUrl: 'streaming:destaques', deps: [] });
  const slides: Slide[] = useMemo(() => (hero.data ?? []).map((f) => ({
    key: f.key, title: f.title, label: f.label, meta: f.meta, image: f.image, onPress: () => openRoute(go, f.route), onPlay: f.play ? () => openRoute(go, f.play!) : undefined,
  })), [hero.data, go]);
  return (
    <>
      {hero.status === 'loading' && !hero.data ? <Loading label="A escolher os destaques" />
        : hero.status === 'error' && !hero.data ? (
          <ErrorState title="Sem ligação às fontes de filmes" message="Os destaques e as filas aparecem quando a ligação voltar. O que guardou em Continuar a ver e A minha lista continua aqui." onRetry={hero.reload} />
        ) : <HeroCarousel slides={slides} />}
      <ContinueRow />
      <WatchRow />
      <IaRow title="Filmes livres recentes" />
      <YtRow channel={FILM_CHANNELS[2]} title="Documentários completos" hint="DW Documentary, canal oficial" />
      <YtRow channel={FILM_CHANNELS[1]} title="Curtas e documentários do NFB" hint="National Film Board do Canadá, canal oficial" />
      <BlenderRow />
      <TodayRow />
      {!!tmdbKey && <TmdbRow type="movie" />}
      <IaRow title="Comédia" genre="comedy" order="vistos" />
      <IaRow title="Ficção científica" genre="science fiction" order="vistos" />
      <IaRow title="Animação" genre="animation" order="vistos" />
      <IaRow title="Terror" genre="horror" order="vistos" />
      <NasaRow />
      {!tmdbKey && (
        <MediaRow title="Filmes e séries em alta, com onde ver" subtitle="Opcional: escreva a sua chave gratuita do TMDB nas definições" last onPress={() => go('streaming', 'definicoes')} />
      )}
      <Attribution>Filmes com licença livre (Internet Archive, Wikimedia Commons), NASA em domínio público, filmes abertos da Blender e canais oficiais dos titulares no YouTube. Séries: TVmaze, CC BY-SA.</Attribution>
    </>
  );
}

// ---- Filmes

type FilmSource = 'arquivo' | 'canais' | 'blender' | 'nasa' | 'commons' | 'tmdb' | 'servicos';

/** Serviços oficiais com filmes gratuitos e legais, vistos dentro do FDAIE no próprio site. */
const FREE_SERVICES: { name: string; url: string; note: string }[] = [
  { name: 'RTP Play', url: 'https://www.rtp.pt/play', note: 'Filmes, séries e programas da RTP, gratuitos' },
  { name: 'RTP Arquivos', url: 'https://arquivos.rtp.pt', note: 'Arquivo histórico da televisão pública portuguesa' },
  { name: 'Pluto TV', url: 'https://pluto.tv', note: 'Gratuito com anúncios; o catálogo depende do país' },
  { name: 'Plex', url: 'https://watch.plex.tv', note: 'Filmes gratuitos com anúncios; o catálogo depende do país' },
  { name: 'Blender Studio', url: 'https://studio.blender.org/films/', note: 'Página oficial dos filmes abertos da Blender' },
];

function VideoList({ items, empty }: { items: VideoItem[]; empty?: React.ReactNode }) {
  const { go } = useNav();
  if (!items.length) return <>{empty}</>;
  return (
    <View>
      {items.map((f, i) => (
        <MediaRow key={`${f.src}:${f.id}`} title={f.title} subtitle={[f.year, f.duration ? fmtLong(f.duration) : '', f.tags?.[0], f.licence].filter(Boolean).join(', ')} last={i === items.length - 1}
          left={<Cover uri={f.thumb} seed={f.title} width={f.src === 'ia' ? 52 : 72} ratio={f.src === 'ia' ? 3 / 4 : 16 / 9} radius={12} />}
          onPress={() => openRoute(go, filmRoute(f))} />
      ))}
    </View>
  );
}

function YtList({ items }: { items: YtVideo[] }) {
  const { go } = useNav();
  return (
    <View>
      {items.map((v, i) => (
        <MediaRow key={v.videoId} title={v.title} subtitle={[v.channel, ytYear(v)].filter(Boolean).join(', ')} last={i === items.length - 1}
          left={<Cover uri={v.thumb} seed={v.title} width={88} ratio={16 / 9} radius={12} />} onPress={() => openRoute(go, ytRoute(v))} />
      ))}
    </View>
  );
}

function TmdbList({ items }: { items: TmdbItem[] }) {
  const { go } = useNav();
  return (
    <View>
      {items.map((x, i) => (
        <MediaRow key={`${x.type}-${x.id}`} title={x.title || x.original} subtitle={[yearOf(x.date), x.type === 'tv' ? 'Série' : 'Filme', x.rating ? `Nota ${x.rating.toFixed(1).replace('.', ',')}` : ''].filter(Boolean).join(', ')}
          last={i === items.length - 1} left={<Cover uri={x.poster} seed={x.title} width={48} ratio={2 / 3} radius={12} />}
          onPress={() => openRoute(go, tmdbRoute(x))} />
      ))}
    </View>
  );
}

function Arquivo() {
  const [genre, setGenre] = useRouteState<string>('filmGenre', '');
  const [order, setOrder] = useRouteState<IAOrder>('filmOrder', 'recentes');
  const [decade, setDecade] = useRouteState<string>('filmDecade', '');
  const [dur, setDur] = useRouteState<string>('filmDur', '');
  const films = useResource({ load: () => searchFilms('', genre, order, decade), cacheUrl: filmsUrl('', genre, order, decade), deps: [genre, order, decade] });
  const list = films.data ? byDuration(films.data, dur) : null;
  const reset = () => { setGenre(''); setDecade(''); setDur(''); };
  return (
    <>
      <Filtros grupos={[
        { titulo: 'Ordenar', opcoes: IA_ORDERS, valor: order, onChange: (id) => setOrder(id as IAOrder), omissao: 'recentes' },
        { titulo: 'Género', opcoes: FILM_GENRES, valor: genre, onChange: setGenre },
        { titulo: 'Década', opcoes: DECADES, valor: decade, onChange: setDecade },
        { titulo: 'Duração', opcoes: DURATIONS, valor: dur, onChange: setDur },
      ]} />
      <SectionTitle>{IA_ORDERS.find((o) => o.id === order)?.label ?? 'Filmes'}</SectionTitle>
      <Status r={films} label="A abrir o arquivo" />
      {list && (
        <VideoList items={list} empty={(
          <EmptyState title="Nenhum filme com estes filtros" hint={dur ? 'Muitos filmes do arquivo não indicam a duração. Experimente sem o filtro de duração.' : 'Não há filmes livres com estes filtros. Escolha outro género ou década.'}
            action={{ label: 'Limpar filtros', onPress: reset }} />
        )} />
      )}
      <Attribution>Filmes: Internet Archive, apenas itens com licença de domínio público ou Creative Commons.</Attribution>
    </>
  );
}

function Canais() {
  const { go } = useNav();
  const recent = useResource({ load: () => manyChannels(FILM_CHANNELS), deps: [] });
  return (
    <>
      <SectionTitle>Canais oficiais</SectionTitle>
      <View>
        {FILM_CHANNELS.map((c, i) => (
          <MediaRow key={c.id} title={c.name} subtitle={c.note} last={i === FILM_CHANNELS.length - 1} left={<Cover seed={c.name} width={48} radius={24} />}
            onPress={() => go('streaming', 'canal', { id: c.id, title: c.name })} />
        ))}
      </View>
      <SectionTitle>Publicados recentemente</SectionTitle>
      <Status r={recent} label="A abrir os canais oficiais" />
      {recent.data && (recent.data.length ? <YtList items={recent.data.slice(0, 30)} /> : <EmptyState title="Sem vídeos novos" hint="Os canais oficiais não publicaram nada recentemente." />)}
      <Attribution>Vídeos dos canais oficiais dos titulares dos direitos, vistos com o leitor incorporado oficial do YouTube.</Attribution>
    </>
  );
}

function Blender() {
  const { go } = useNav();
  return (
    <>
      <SectionTitle>Filmes abertos da Blender</SectionTitle>
      <View>
        {BLENDER_FILMS.map((f, i) => (
          <MediaRow key={f.title} title={f.title} subtitle={`${f.year}, animação, Creative Commons`} last={i === BLENDER_FILMS.length - 1}
            left={<Cover seed={f.title} width={72} ratio={16 / 9} radius={12} />}
            onPress={() => go('streaming', 'film', { src: 'commons', blender: f.title, page: f.page, title: f.title })} />
        ))}
      </View>
      <Attribution>Filmes da Blender Foundation com licença Creative Commons. O ficheiro de vídeo vem do Wikimedia Commons.</Attribution>
    </>
  );
}

function Nasa() {
  const r = useResource({ load: () => searchNasa(''), cacheUrl: nasaUrl(''), deps: [] });
  return (
    <>
      <SectionTitle>Vídeos recentes da NASA</SectionTitle>
      <Status r={r} label="A abrir a biblioteca da NASA" />
      {r.data && <VideoList items={r.data} empty={<EmptyState title="Sem vídeos" hint="A NASA não devolveu vídeos. Tente de novo mais tarde." action={{ label: 'Tentar de novo', onPress: r.reload }} />} />}
      <Attribution>NASA Image and Video Library. Conteúdo da NASA em domínio público.</Attribution>
    </>
  );
}

function Commons() {
  const r = useResource({ load: () => searchCommons(''), cacheUrl: commonsUrl(''), deps: [] });
  return (
    <>
      <SectionTitle>Acabados de publicar no Commons</SectionTitle>
      <Status r={r} label="A abrir o Wikimedia Commons" />
      {r.data && <VideoList items={r.data} empty={<EmptyState title="Sem vídeos" hint="O Commons não devolveu vídeos." action={{ label: 'Tentar de novo', onPress: r.reload }} />} />}
      <Attribution>Vídeos do Wikimedia Commons com licenças livres. A licença de cada vídeo aparece na sua ficha.</Attribution>
    </>
  );
}

function TmdbFilms() {
  const trending = useResource({ load: () => tmdbTrending('movie'), deps: [] });
  const fresh = useResource({ load: () => tmdbNew('movie'), deps: [] });
  return (
    <>
      <SectionTitle>Em alta esta semana</SectionTitle>
      <Status r={trending} label="A carregar o TMDB" />
      {!!trending.data?.length && <TmdbList items={trending.data.slice(0, 15)} />}
      <SectionTitle>Nos cinemas e estreias</SectionTitle>
      <Status r={fresh} label="A carregar as estreias" />
      {!!fresh.data?.length && <TmdbList items={fresh.data.slice(0, 15)} />}
      <Attribution>Este produto usa a API do TMDB mas não é endossado nem certificado pelo TMDB.</Attribution>
    </>
  );
}

function Servicos() {
  const inside = useOpenInside();
  return (
    <>
      <SectionTitle>Ver no serviço oficial</SectionTitle>
      <View>
        {FREE_SERVICES.map((s, i) => (
          <MediaRow key={s.name} title={s.name} subtitle={s.note} last={i === FREE_SERVICES.length - 1} left={<Cover seed={s.name} width={48} radius={12} />}
            onPress={() => inside(s.url, { title: s.name })} />
        ))}
      </View>
      <Attribution>Serviços gratuitos e legais. Cada um abre dentro do FDAIE, no seu próprio site.</Attribution>
    </>
  );
}

function Filmes({ tmdbKey }: { tmdbKey: string | null }) {
  const [source, setSource] = useRouteState<FilmSource>('filmSource', 'arquivo');
  const sources: { id: FilmSource; label: string }[] = [
    { id: 'arquivo', label: 'Arquivo livre' },
    { id: 'canais', label: 'Canais oficiais' },
    { id: 'blender', label: 'Animação aberta' },
    { id: 'nasa', label: 'NASA' },
    { id: 'commons', label: 'Commons' },
    ...(tmdbKey ? [{ id: 'tmdb' as const, label: 'Em alta' }] : []),
    { id: 'servicos', label: 'Serviços oficiais' },
  ];
  const active = source === 'tmdb' && !tmdbKey ? 'arquivo' : source;
  return (
    <>
      <Chips>{sources.map((s) => <Chip key={s.id} label={s.label} active={active === s.id} onPress={() => setSource(s.id)} />)}</Chips>
      {active === 'arquivo' && <Arquivo />}
      {active === 'canais' && <Canais />}
      {active === 'blender' && <Blender />}
      {active === 'nasa' && <Nasa />}
      {active === 'commons' && <Commons />}
      {active === 'tmdb' && <TmdbFilms />}
      {active === 'servicos' && <Servicos />}
    </>
  );
}

// ---- Séries

function TopicRow({ id, label }: { id: string; label: string }) {
  const { go } = useNav();
  const r = useResource({ load: () => searchShows(id, true), cacheUrl: showsUrl(id), deps: [id] });
  return <PosterRow title={label} tiles={(r.data ?? []).map((s) => showTile(go, s))} loading={r.status === 'loading'} error={r.status === 'error' ? r.error : null} onRetry={r.reload} />;
}

function Series({ tmdbKey }: { tmdbKey: string | null }) {
  const { go } = useNav();
  const today = useResource({ load: airingToday, cacheUrl: scheduleKey(), deps: [] });
  const slides: Slide[] = useMemo(() => (today.data ?? []).filter((s) => s.image?.original || s.image?.medium).slice(0, 6).map((s) => ({
    key: `s${s.id}`, title: s.name, label: `Hoje em ${s.webChannel?.name ?? s.network?.name ?? 'televisão'}`,
    meta: [s.premiered?.slice(0, 4), showGenres(s.genres).slice(0, 2).join(', ')].filter(Boolean).join(', '), image: s.image?.original ?? s.image?.medium,
    onPress: () => openRoute(go, showRoute(s)),
  })), [today.data, go]);
  return (
    <>
      {today.status === 'loading' && !today.data ? <Loading label="A ver a programação de hoje" /> : <HeroCarousel slides={slides} />}
      {today.status === 'error' && <ErrorState message={erroComDica(today.error, 'O TVmaze não respondeu.', 'Tente de novo.')} onRetry={today.reload} />}
      <PosterRow title="No ar hoje em Portugal, no Brasil e em streaming" tiles={(today.data ?? []).slice(6, 40).map((s) => showTile(go, s))} />
      {!!tmdbKey && <TmdbRow type="tv" />}
      {TOPIC_ROWS.map((t) => <TopicRow key={t.id} id={t.id} label={t.label} />)}
      <Attribution>Informação de séries: TVmaze, licença CC BY-SA. O FDAIE mostra onde a série passa e abre o serviço oficial.</Attribution>
    </>
  );
}

// ---- TV em directo

/**
 * TV em directo: só as emissões que cada canal publica no seu próprio site ou no seu canal oficial do YouTube.
 * O FDAIE não junta nem reproduz sinais de listas de terceiros.
 */
function TvLive() {
  const inside = useOpenInside();
  const { go } = useNav();
  const [group, setGroup] = useRouteState<string>('tvGroup', '');
  const groups = TV_GROUPS.filter((g) => !group || g === group);
  const open = (c: TvChannel) => {
    if (c.youtubeId) go(viewerModule(), 'video', { channelId: c.youtubeId, title: c.name });
    else inside(c.youtube ? `https://www.youtube.com/${c.youtube}/live` : c.web, { title: c.name });
  };
  return (
    <>
      <Chips>
        <Chip label="Todos" active={!group} onPress={() => setGroup('')} />
        {TV_GROUPS.map((g) => <Chip key={g} label={g} active={group === g} onPress={() => setGroup(g)} />)}
      </Chips>
      {groups.map((g) => {
        const list = TV_CHANNELS.filter((c) => c.group === g);
        if (!list.length) return null;
        return (
          <View key={g}>
            <SectionTitle>{g}</SectionTitle>
            {list.map((c, i) => (
              <MediaRow key={c.id} title={c.name} subtitle={c.note ?? (c.youtubeId ? 'Em directo no canal oficial, dentro do FDAIE' : c.youtube ? 'Canal oficial no YouTube' : 'Site oficial da emissora')} last={i === list.length - 1}
                left={<Cover seed={c.name} width={48} radius={12} />} right={c.youtubeId ? <LiveMark /> : undefined} onPress={() => open(c)} />
            ))}
          </View>
        );
      })}
      <Attribution>Cada emissão abre dentro do FDAIE, no leitor oficial do YouTube ou no site da própria emissora. Algumas emissoras limitam a emissão ao seu país.</Attribution>
    </>
  );
}

function LiveMark() {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLabel="Em directo no leitor do FDAIE">
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
      <T size={12} muted weight="600">Directo</T>
    </View>
  );
}

// ---- A minha lista

function Mine() {
  const { go } = useNav();
  const lib = useLibrary();
  if (!lib.ready) return <Loading label="A abrir a sua lista" />;
  return (
    <>
      <SectionTitle>Continuar a ver</SectionTitle>
      {lib.cont.length ? (
        <View>
          {lib.cont.map((x, i) => (
            <MediaRow key={x.key} title={x.title} subtitle={x.pos ? `Parou em ${fmt(x.pos)}${x.dur ? ` de ${fmt(x.dur)}` : ''}` : x.subtitle} last={i === lib.cont.length - 1}
              left={<View style={{ width: 88, gap: 4 }}><Cover uri={x.thumb} seed={x.title} width={88} ratio={16 / 9} radius={12} /><ProgressLine value={progressOf(x)} /></View>}
              onPress={() => openRoute(go, x.route)} onLongPress={() => { forgetProgress(x.key).catch(() => {}); }} />
          ))}
        </View>
      ) : <EmptyState title="Nada a meio" hint="Os filmes e vídeos que começar a ver aparecem aqui, com o ponto onde parou." />}
      {!!lib.cont.length && <T size={13} muted>Toque sem largar num item para o tirar de Continuar a ver.</T>}
      <SectionTitle>A seguir</SectionTitle>
      {lib.watch.length ? (
        <View>
          {lib.watch.map((x, i) => (
            <MediaRow key={x.key} title={x.title} subtitle={x.subtitle} last={i === lib.watch.length - 1}
              left={<Cover uri={x.thumb} seed={x.title} width={48} ratio={2 / 3} radius={12} />}
              onPress={() => openRoute(go, x.route)} onLongPress={() => { toggleWatch(x).catch(() => {}); }} />
          ))}
        </View>
      ) : <EmptyState title="A lista A seguir está vazia" hint="Na ficha de um filme ou série, toque em Juntar a A seguir." />}
      {!!lib.watch.length && <T size={13} muted>Toque sem largar num item para o tirar de A seguir.</T>}
      <Attribution>A lista fica só neste telefone.</Attribution>
    </>
  );
}

// ---- ecrã principal

const TABS = ['Início', 'Filmes', 'Séries', 'TV em directo', 'A minha lista'] as const;
type TabId = (typeof TABS)[number];

function StreamingHome() {
  const { go } = useNav();
  const [tabRaw, setTab] = useRouteState<string>('tab', 'Início');
  const tab: TabId = (TABS as readonly string[]).includes(tabRaw) ? (tabRaw as TabId) : tabRaw === 'Canais de TV' ? 'TV em directo' : 'Início';
  const tmdbKey = useTmdbKey();
  // Puxar para actualizar volta a montar o separador, que pede as listas de novo.
  const [round, setRound] = useState(0);
  return (
    <Screen title="Filmes e séries" onRefresh={() => setRound((n) => n + 1)} refreshing={false}
      right={(
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <IconButton label="Procurar em todas as fontes" onPress={() => go('streaming', 'procurar')}><SearchGlyph /></IconButton>
          <IconButton label="Definições dos Filmes e séries" onPress={() => go('streaming', 'definicoes')}><GearGlyph /></IconButton>
        </View>
      )}>
      <Chips>{TABS.map((t) => <Chip key={t} label={t} active={t === tab} onPress={() => setTab(t)} />)}</Chips>
      {tab === 'Início' && <Inicio key={`i${round}`} tmdbKey={tmdbKey} />}
      {tab === 'Filmes' && <Filmes key={`f${round}`} tmdbKey={tmdbKey} />}
      {tab === 'Séries' && <Series key={`s${round}`} tmdbKey={tmdbKey} />}
      {tab === 'TV em directo' && <TvLive key={`c${round}`} />}
      {tab === 'A minha lista' && <Mine />}
    </Screen>
  );
}

// ---- pesquisa em todas as fontes

type Kind = 'tudo' | 'filmes' | 'series' | 'canais';
const KINDS: { id: Kind; label: string }[] = [{ id: 'tudo', label: 'Tudo' }, { id: 'filmes', label: 'Filmes livres' }, { id: 'series', label: 'Séries' }, { id: 'canais', label: 'Canais oficiais' }];

function SearchScreen() {
  const [q, setQ] = useRouteState<string>('q', '');
  const [kind, setKind] = useRouteState<Kind>('kind', 'tudo');
  const [genre, setGenre] = useRouteState<string>('genre', '');
  const [decade, setDecade] = useRouteState<string>('decade', '');
  const [dur, setDur] = useRouteState<string>('dur', '');
  const term = useDebounced(q.trim(), 450);
  const tmdbKey = useTmdbKey();
  const on = term.length >= 2;
  const films = useResource({ load: () => searchFilms(term, genre, 'vistos', decade), cacheUrl: filmsUrl(term, genre, 'vistos', decade), deps: [term, genre, decade], enabled: on && (kind === 'tudo' || kind === 'filmes') });
  const commons = useResource({ load: () => searchCommons(term, 'relevancia'), deps: [term], enabled: on && (kind === 'tudo' || kind === 'filmes') });
  const nasa = useResource({ load: () => searchNasa(term), deps: [term], enabled: on && (kind === 'tudo' || kind === 'filmes') });
  const shows = useResource({ load: () => searchShows(term), cacheUrl: showsUrl(term), deps: [term], enabled: on && (kind === 'tudo' || kind === 'series') });
  const yt = useResource({ load: () => manyChannels([...FILM_CHANNELS, ...ANIME_CHANNELS]), deps: [], enabled: on && (kind === 'tudo' || kind === 'canais') });
  const tm = useResource({ load: () => tmdbSearch('movie', term), deps: [term, tmdbKey], enabled: on && !!tmdbKey && (kind === 'tudo' || kind === 'filmes') });
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  const ytHits = (yt.data ?? []).filter((v) => words.every((w) => v.title.toLowerCase().includes(w)));
  const showHits = byDecade((shows.data ?? []).map((s) => ({ ...s, year: s.premiered?.slice(0, 4) })), decade);
  const filmHits = films.data ? byDuration(films.data, dur) : [];
  const commonsHits = byDecade(commons.data ?? [], decade);
  const nasaHits = byDecade(nasa.data ?? [], decade);
  const show = (k: Kind) => kind === 'tudo' || kind === k;
  const busy = [films, commons, nasa, shows, yt, tm].some((r) => r.status === 'loading' && !r.data);
  const nothing = on && !busy && !filmHits.length && !commonsHits.length && !nasaHits.length && !showHits.length && !ytHits.length && !(tm.data ?? []).length;
  return (
    <Screen title="Procurar" subtitle="Filmes, séries e canais oficiais">
      <SearchField placeholder="Título, por exemplo Sintel ou Lupin" value={q} onChangeText={setQ} onSubmit={setQ} />
      <Chips>{KINDS.map((k) => <Chip key={k.id} label={k.label} active={kind === k.id} onPress={() => setKind(k.id)} />)}</Chips>
      <Filtros grupos={[
        { titulo: 'Género', opcoes: FILM_GENRES, valor: genre, onChange: setGenre, oculto: !show('filmes') },
        { titulo: 'Década', opcoes: DECADES, valor: decade, onChange: setDecade },
        { titulo: 'Duração', opcoes: DURATIONS, valor: dur, onChange: setDur, oculto: !show('filmes') },
      ]} />
      {!on && <EmptyState title="Escreva pelo menos duas letras" hint="A pesquisa corre no arquivo livre, no Commons, na NASA, nas séries do TVmaze, nos canais oficiais e, com a chave, no TMDB. Os títulos estão sobretudo na língua original." />}
      {on && busy && <Loading label="A procurar em todas as fontes" />}
      {nothing && <EmptyState title="Nada encontrado" hint="Experimente o título original, menos palavras ou tire os filtros." action={{ label: 'Limpar filtros', onPress: () => { setGenre(''); setDecade(''); setDur(''); } }} />}
      {on && show('filmes') && !!tm.data?.length && (<><SectionTitle>No TMDB, com onde ver</SectionTitle><TmdbList items={tm.data.slice(0, 6)} /></>)}
      {on && show('filmes') && !!filmHits.length && (<><SectionTitle>Filmes livres</SectionTitle><VideoList items={filmHits.slice(0, 15)} /></>)}
      {on && show('canais') && !!ytHits.length && (<><SectionTitle>Nos canais oficiais</SectionTitle><YtList items={ytHits.slice(0, 15)} /></>)}
      {on && show('series') && !!showHits.length && (<><SectionTitle>Séries</SectionTitle><ShowRows shows={showHits.slice(0, 15)} /></>)}
      {on && show('filmes') && !!commonsHits.length && (<><SectionTitle>Wikimedia Commons</SectionTitle><VideoList items={commonsHits.slice(0, 10)} /></>)}
      {on && show('filmes') && !!nasaHits.length && (<><SectionTitle>NASA</SectionTitle><VideoList items={nasaHits.slice(0, 10)} /></>)}
      {on && show('canais') && <T size={13} muted>Nos canais oficiais a pesquisa cobre os envios mais recentes de cada canal.</T>}
      {on && !!dur && <T size={13} muted>O filtro de duração só se aplica aos filmes do arquivo que indicam a duração.</T>}
    </Screen>
  );
}

function ShowRows({ shows }: { shows: Show[] }) {
  const { go } = useNav();
  return (
    <View>
      {shows.map((s, i) => (
        <MediaRow key={s.id} title={s.name} subtitle={[s.premiered?.slice(0, 4), s.status === 'Running' ? 'Em exibição' : '', showGenres(s.genres).slice(0, 2).join(', '), s.network?.name ?? s.webChannel?.name].filter(Boolean).join(', ')}
          last={i === shows.length - 1} left={<Cover uri={s.image?.medium} seed={s.name} width={48} ratio={2 / 3} radius={12} />} onPress={() => openRoute(go, showRoute(s))} />
      ))}
    </View>
  );
}

// ---- definições

function KeyBox({ label, intro, placeholder, getKey, setKey, test, link, okMsg }: {
  label: string; intro: string; placeholder: string; getKey: () => Promise<string>; setKey: (v: string) => Promise<void>; test: (v: string) => Promise<void>; link: { label: string; url: string }; okMsg: string;
}) {
  const inside = useOpenInside();
  const [key, setK] = useState('');
  const [saved, setSaved] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; msg?: string }>({ kind: 'idle' });
  useEffect(() => { getKey().then((k) => { setK(k); setSaved(k); }).catch(() => {}); }, [getKey]);
  const check = async () => {
    const k = key.trim();
    if (!k) return;
    setState({ kind: 'busy' });
    try {
      await test(k);
      await setKey(k);
      setSaved(k);
      setState({ kind: 'ok', msg: okMsg });
    } catch (e: any) {
      setState({ kind: 'error', msg: `${e?.message ?? 'Não foi possível confirmar a chave.'} Confirme que copiou a chave completa.` });
    }
  };
  const remove = async () => { await setKey(''); setK(''); setSaved(''); setState({ kind: 'ok', msg: 'Chave apagada do telefone.' }); };
  return (
    <>
      <SectionTitle>{label}</SectionTitle>
      <T size={14} muted>{intro}</T>
      <Field value={key} onChangeText={setK} placeholder={placeholder} autoCapitalize="none" autoCorrect={false} secureTextEntry={!!saved && key === saved} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={state.kind === 'busy' ? 'A confirmar' : 'Confirmar e guardar'} disabled={!key.trim() || state.kind === 'busy'} onPress={check} />
        {!!saved && <Button kind="ghost" label="Apagar a chave" onPress={remove} />}
        <Button kind="ghost" label={link.label} onPress={() => inside(link.url, { title: link.label })} />
      </View>
      {!!state.msg && <T size={14} muted>{state.msg}</T>}
    </>
  );
}

function SettingsScreen() {
  const [autoFloat, setAutoFloat] = useState(true);
  useEffect(() => { load<boolean>('streaming:autoFloat', true).then(setAutoFloat).catch(() => {}); }, []);
  const toggleFloat = (v: boolean) => { setAutoFloat(v); save('streaming:autoFloat', v); };
  return (
    <Screen title="Definições" subtitle="Filmes e séries">
      <KeyBox label="TMDB, opcional" placeholder="Cole aqui a chave do TMDB" getKey={getTmdbKey} setKey={setTmdbKey} test={testTmdbKey}
        intro="Com uma chave gratuita do TMDB, o FDAIE mostra filmes e séries em alta, com títulos, sinopses e elenco em português, e onde ver cada um em Angola e Portugal. A chave fica só neste telefone. Sem ela, a app continua a funcionar."
        link={{ label: 'Pedir uma chave no TMDB', url: 'https://www.themoviedb.org/settings/api' }} okMsg="Chave válida e guardada. As novidades e o onde ver já aparecem nos Filmes e séries." />
      <KeyBox label="YouTube, opcional" placeholder="Cole aqui a chave da API de dados do YouTube" getKey={getYoutubeKey} setKey={setYoutubeKey} test={testYoutubeKey}
        intro="Com uma chave gratuita da API de dados do YouTube (Google Cloud), a pesquisa dentro dos canais oficiais de anime e filmes vai além dos envios mais recentes. A chave fica só neste telefone."
        link={{ label: 'Criar uma chave na Google Cloud', url: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com' }} okMsg="Chave válida e guardada. A pesquisa nos canais oficiais já a usa." />

      <SectionTitle>Vídeo</SectionTitle>
      <T size={14} muted>Ao sair de um filme a tocar, o vídeo continua numa janela pequena que pode arrastar.</T>
      <Chips>
        <Chip label="Janela pequena ligada" active={autoFloat} onPress={() => toggleFloat(true)} />
        <Chip label="Desligada" active={!autoFloat} onPress={() => toggleFloat(false)} />
      </Chips>
      <Attribution>Este produto usa a API do TMDB mas não é endossado nem certificado pelo TMDB. Dados de onde ver: JustWatch.</Attribution>
    </Screen>
  );
}

// ---- filme (arquivo, Commons, NASA, Blender)

function FilmScreen({ params }: ScreenProps) {
  const src = (['ia', 'commons', 'nasa'].includes(String(params.src)) ? params.src : 'ia') as VideoSourceId;
  const blender = params.blender ? String(params.blender) : '';
  const idParam = String(params.id ?? '');
  const r = useResource({
    load: async () => {
      const file = idParam || (blender ? await findBlenderFile(blender) : '');
      if (!file) throw new Error('Filme não encontrado.');
      return { id: file, data: await filmSource(src, file) };
    },
    deps: [src, blender, idParam],
    enabled: !!idParam || !!blender,
  });
  const inside = useOpenInside();
  const page = r.data?.data.page ?? (params.page ? String(params.page) : src === 'ia' && idParam ? iaPage(idParam) : 'https://studio.blender.org/films/');
  // Ao abrir um filme, a janela pequena fecha para não haver dois vídeos.
  useEffect(() => { closeFloat(); }, []);
  if (!idParam && !blender) return <Screen title="Filme"><EmptyState title="Filme não encontrado" hint="Volte à lista e escolha outro filme." /></Screen>;
  return (
    <Screen title={String(params.title ?? 'Filme')}>
      {r.status === 'loading' && <Loading label="A preparar o filme" />}
      {r.status === 'error' && (
        <ErrorState message={erroComDica(r.error, 'O filme não abriu.', 'Tente de novo ou abra a página oficial.')} onRetry={r.reload}>
          <Button kind="ghost" label="Abrir a página oficial" onPress={() => inside(page)} />
        </ErrorState>
      )}
      {r.data && <Film data={r.data.data} src={src} id={r.data.id} blender={blender} startAt={Number(params.startAt) || 0} autoplay={!!params.autoplay || Number(params.startAt) > 0} />}
    </Screen>
  );
}

function Film({ data, src, id, blender, startAt, autoplay }: { data: FilmData; src: VideoSourceId; id: string; blender: string; startAt: number; autoplay: boolean }) {
  const inside = useOpenInside();
  const key = `${src}:${id}`;
  const [resume, setResume] = useState<number>(startAt);
  const [playing, setPlaying] = useState(autoplay);
  const [from, setFrom] = useState(startAt);
  useEffect(() => {
    if (startAt > 5) return;
    resumeOf(key).then((s) => setResume(s >= 10 ? s : 0)).catch(() => {});
  }, [key, startAt]);
  const lib: LibItem = {
    key, title: data.title, thumb: data.thumb, subtitle: [data.year, data.sourceName].filter(Boolean).join(', '),
    route: { module: 'streaming', screen: 'film', params: blender ? { src, blender, id, title: data.title } : { src, id, title: data.title } }, at: Date.now(),
  };
  const play = (at: number) => { setFrom(at); setPlaying(true); };
  return (
    <>
      {playing ? <FilmPlayer data={data} src={src} id={id} lib={lib} startAt={from} /> : (
        <Backdrop uri={data.thumb} seed={data.title}>
          <BigPlay label={resume ? `Continuar a ver em ${fmt(resume)}` : `Ver ${data.title}`} onPress={() => play(resume)} />
        </Backdrop>
      )}
      <View style={{ gap: 8 }}>
        <Dot size={30} accessibilityRole="header" style={{ letterSpacing: 0 }}>{data.title}</Dot>
        <T size={14} muted>{[data.year, fmtLong(data.duration), data.subjects.slice(0, 2).join(', ')].filter(Boolean).join(', ')}</T>
      </View>
      {!playing && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button kind="accent" label={resume ? `Continuar em ${fmt(resume)}` : 'Ver agora'} onPress={() => play(resume)} />
          {!!resume && <Button kind="ghost" label="Ver do início" onPress={() => { forgetProgress(key).catch(() => {}); setResume(0); play(0); }} />}
          <WatchButton item={lib} />
        </View>
      )}
      {playing && <WatchButton item={lib} />}
      <Description text={data.description} english={data.english} />
      <T size={13} muted>{`Licença: ${data.licence}`}</T>
      <MediaRow title={`Página no ${data.sourceName}`} subtitle="Abre dentro do FDAIE" last onPress={() => inside(data.page)} />
      <Attribution>{`Vídeo: ${data.sourceName}.`}</Attribution>
    </>
  );
}

function FilmPlayer({ data, src, id, lib, startAt }: { data: FilmData; src: VideoSourceId; id: string; lib: LibItem; startAt: number }) {
  const inside = useOpenInside();
  const handle = useRef<VideoHandle>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [mini, setMini] = useState(floatAvailable());
  const autoFloat = useRef(true);
  const leaving = useRef(false);
  const libRef = useRef(lib);
  libRef.current = lib;
  const { back } = useNav();
  usePauseAudio(true);

  useEffect(() => {
    setMini(floatAvailable());
    load<boolean>('streaming:autoFloat', true).then((v) => { autoFloat.current = v; }).catch(() => {});
  }, []);

  // Lê o estado a cada segundo (no fim do ecrã o leitor já pode ter sido libertado), grava a posição a cada 15 s
  // e, ao sair do ecrã, grava e passa o vídeo para a janela pequena se estiver a tocar.
  const snap = useRef({ pos: startAt, dur: data.duration, playing: false });
  useEffect(() => {
    let ticks = 0;
    const persist = () => {
      const { pos, dur } = snap.current;
      if (pos < 10) return;
      recordProgress({ ...libRef.current, pos, dur: dur || undefined, at: Date.now() }).catch(() => {});
    };
    const t = setInterval(() => {
      const h = handle.current;
      if (h) { try { snap.current = { pos: h.currentTime(), dur: h.player.duration || snap.current.dur, playing: h.playing() }; } catch {} }
      if (++ticks % 15 === 0) persist();
    }, 1000);
    return () => {
      clearInterval(t);
      persist();
      if ((leaving.current || (autoFloat.current && snap.current.playing)) && floatAvailable()) {
        openFloat({ uri: data.uri, title: data.title, src, id, position: snap.current.pos });
      }
    };
  }, [data.uri, data.title, src, id]);

  const toMini = () => {
    const h = handle.current;
    if (h) { try { snap.current = { ...snap.current, pos: h.currentTime(), playing: true }; } catch {} }
    leaving.current = true;
    back();
  };

  return (
    <>
      <VideoPlayerView key={`${data.uri}-${round}`} ref={handle} uri={data.uri} title={data.title} startAt={startAt}
        onError={() => setFailed(true)} onReady={() => setFailed(false)} onMini={mini ? toMini : undefined} />
      {failed && (
        <ErrorState message="O vídeo não abriu. O servidor da fonte pode estar lento. Tente de novo ou abra a página oficial." onRetry={() => { setFailed(false); setRound((n) => n + 1); }}>
          <Button kind="ghost" label="Abrir a página oficial" onPress={() => inside(data.page)} />
        </ErrorState>
      )}
      {startAt > 5 && <T size={13} muted>{`Retomado em ${fmt(startAt)}, onde tinha ficado.`}</T>}
      <T size={13} muted>Dois toques à esquerda ou à direita do vídeo recuam ou avançam 10 segundos. O botão dos quatro cantos abre o ecrã inteiro na horizontal.</T>
    </>
  );
}

// ---- vídeo de um canal oficial

function YtScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const videoId = typeof params.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(params.videoId) ? params.videoId : '';
  const [resume, setResume] = useState(0);
  useEffect(() => { if (videoId) resumeOf(`yt:${videoId}`).then((s) => setResume(s >= 10 ? s : 0)).catch(() => {}); }, [videoId]);
  if (!videoId) return <Screen title="Vídeo"><EmptyState title="Vídeo não encontrado" hint="Volte à lista e escolha outro vídeo." /></Screen>;
  const v: YtVideo = {
    videoId, title: String(params.title ?? 'Vídeo'), thumb: String(params.thumb ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`), channel: String(params.channel ?? ''),
    channelId: String(params.channelId ?? ''), published: String(params.published ?? ''), description: String(params.description ?? ''),
  };
  const ch = [...FILM_CHANNELS, ...ANIME_CHANNELS].find((c) => c.id === v.channelId);
  const play = (start: number) => go(viewerModule(), 'video', { videoId, title: v.title, channel: v.channel, start });
  const desc = v.description.replace(/https?:\/\/\S+/g, '').trim();
  return (
    <Screen title={v.channel || 'Vídeo'}>
      <Backdrop uri={v.thumb} seed={v.title}>
        <BigPlay label={resume ? `Continuar a ver em ${fmt(resume)}` : `Ver ${v.title}`} onPress={() => play(resume)} />
      </Backdrop>
      <View style={{ gap: 8 }}>
        <Dot size={28} accessibilityRole="header" style={{ letterSpacing: 0 }}>{v.title}</Dot>
        <T size={14} muted>{[v.channel, ytYear(v), 'canal oficial'].filter(Boolean).join(', ')}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={resume ? `Continuar em ${fmt(resume)}` : 'Ver agora'} onPress={() => play(resume)} />
        {!!resume && <Button kind="ghost" label="Ver do início" onPress={() => { forgetProgress(`yt:${videoId}`).catch(() => {}); setResume(0); play(1); }} />}
        <WatchButton item={ytLib(v)} />
      </View>
      {!!desc && (<><SectionTitle>Sobre</SectionTitle><Description text={desc.slice(0, 1200)} english={looksEnglish(desc)} /></>)}
      {ch && <MediaRow title={ch.name} subtitle={ch.note} last left={<Cover seed={ch.name} width={44} radius={22} />} onPress={() => go('streaming', 'canal', { id: ch.id, title: ch.name })} />}
      <T size={13} muted>Toca no leitor incorporado oficial do YouTube, dentro do FDAIE. A disponibilidade pode depender do país.</T>
      <Attribution>{`Vídeo publicado por ${v.channel || 'um canal oficial'} no YouTube.`}</Attribution>
    </Screen>
  );
}

function ChannelScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const inside = useOpenInside();
  const ch = [...FILM_CHANNELS, ...ANIME_CHANNELS].find((c) => c.id === params.id);
  const r = useResource({ load: () => (ch ? channelVideos(ch) : Promise.resolve([] as YtVideo[])), deps: [ch?.id], enabled: !!ch });
  if (!ch) return <Screen title="Canal"><EmptyState title="Canal não encontrado" hint="Volte e escolha outro canal." /></Screen>;
  const list = uploadsList(ch.id);
  return (
    <Screen title={ch.name} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <T size={14} muted>{ch.note}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!!list && <Button kind="accent" label="Tocar tudo" onPress={() => go(viewerModule(), 'video', { list, title: ch.name })} />}
        <Button kind="ghost" label="Ver o canal completo" onPress={() => inside(`https://m.youtube.com/channel/${ch.id}/videos`, { title: ch.name })} />
      </View>
      <SectionTitle>Envios recentes</SectionTitle>
      <Status r={r} label="A abrir o canal oficial" />
      {r.data && (r.data.length ? <YtList items={r.data} /> : <EmptyState title="Sem vídeos recentes" hint="O canal não publicou nada recentemente. Veja o canal completo." />)}
      <Attribution>Canal oficial no YouTube. Os vídeos tocam no leitor incorporado oficial, dentro do FDAIE.</Attribution>
    </Screen>
  );
}

// ---- série

function ShowScreen({ params }: ScreenProps) {
  const given = params.show as Show | undefined;
  const id = Number(given?.id ?? params.id) || 0;
  const r = useResource({ load: () => (given?.id ? Promise.resolve(given) : showById(id)), deps: [id], enabled: !!id });
  if (!id) return <Screen title="Série"><EmptyState title="Série não encontrada" hint="Volte à lista e escolha outra série." /></Screen>;
  return (
    <Screen title="Série" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {r.status === 'loading' && !r.data && <Loading label="A abrir a série" />}
      {r.status === 'error' && <ErrorState message={erroComDica(r.error, 'O TVmaze não respondeu.', 'Tente de novo.')} onRetry={r.reload} />}
      {r.data && <ShowBody s={r.data} />}
    </Screen>
  );
}

function ShowBody({ s }: { s: Show }) {
  const { go } = useNav();
  const inside = useOpenInside();
  const tmdbKey = useTmdbKey();
  const cast = useResource({ load: () => showCast(s.id), deps: [s.id] });
  const match = useResource({ load: () => tmdbSearch('tv', s.name), enabled: !!tmdbKey, deps: [tmdbKey, s.id] });
  const where = s.webChannel?.name ?? s.network?.name;
  const years = [s.premiered?.slice(0, 4), s.ended?.slice(0, 4)].filter(Boolean).join(' a ');
  const summary = stripHtml(s.summary);
  const hit = match.data?.find((x) => yearOf(x.date) === s.premiered?.slice(0, 4)) ?? match.data?.[0];
  return (
    <>
      <Backdrop uri={hit?.backdrop ?? s.image?.original ?? s.image?.medium} seed={s.name} />
      <View style={{ gap: 8 }}>
        <Dot size={30} accessibilityRole="header" style={{ letterSpacing: 0 }}>{s.name}</Dot>
        <T size={14} muted>{[years, s.status === 'Running' ? 'Em exibição' : '', where, showGenres(s.genres).join(', '), s.rating?.average ? `Nota ${String(s.rating.average).replace('.', ',')}` : ''].filter(Boolean).join(', ')}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!!s.officialSite && <Button kind="accent" label="Ver no serviço oficial" onPress={() => inside(s.officialSite!, { title: s.name })} />}
        {!!hit && <Button kind="ghost" label="Onde ver" onPress={() => openRoute(go, tmdbRoute(hit))} />}
        <WatchButton item={showLib(s)} />
      </View>
      <SectionTitle>Sinopse</SectionTitle>
      {hit?.overview ? <T style={{ lineHeight: 26 }}>{hit.overview}</T> : summary ? <Description text={summary} english={looksEnglish(summary)} /> : <T size={14} muted>Ainda não há sinopse para esta série.</T>}
      {!!cast.data?.length && (<><SectionTitle>Elenco</SectionTitle><CastRow people={cast.data} /></>)}
      <MediaRow title="Ficha no TVmaze" subtitle="Abre dentro do FDAIE" last onPress={() => inside(s.url)} />
      <Attribution>{`Dados: TVmaze, CC BY-SA.${hit ? ' Sinopse e imagem: TMDB.' : ''}`}</Attribution>
    </>
  );
}

// ---- TMDB: ficha com elenco e "Onde ver"

const REGION_LABEL: Record<'AO' | 'PT' | 'BR', string> = { AO: 'Onde ver em Angola', PT: 'Onde ver em Portugal', BR: 'Onde ver no Brasil' };

function TmdbScreen({ params }: ScreenProps) {
  const type = params.type === 'tv' ? 'tv' : 'movie';
  const id = Number(params.id);
  const inside = useOpenInside();
  const r = useResource({ load: () => tmdbDetail(type, id), deps: [type, id], enabled: !!id });
  if (!id) return <Screen title="Ficha"><EmptyState title="Ficha não encontrada" hint="Volte à lista e escolha outro título." /></Screen>;
  const d = r.data;
  const regions = d ? (['AO', 'PT', 'BR'] as const).filter((k) => d.regions[k].providers.length) : [];
  return (
    <Screen title={type === 'tv' ? 'Série' : 'Filme'} onRefresh={r.reload} refreshing={r.status === 'loading' && !!d}>
      {r.status === 'loading' && !d && <Loading label="A abrir a ficha" />}
      {r.status === 'error' && <ErrorState message={erroComDica(r.error, 'O TMDB não respondeu.', 'Tente de novo.')} onRetry={r.reload} />}
      {d && (
        <>
          <Backdrop uri={d.backdrop ?? d.poster} seed={d.title} />
          <View style={{ gap: 8 }}>
            <Dot size={30} accessibilityRole="header" style={{ letterSpacing: 0 }}>{d.title || d.original}</Dot>
            <T size={14} muted>{[yearOf(d.date), d.genres.slice(0, 2).join(', '), d.runtime ? fmtLong(d.runtime * 60) : '', d.seasons ? `${d.seasons} temporadas` : ''].filter(Boolean).join(', ')}</T>
            {!!d.original && d.original !== d.title && <T size={13} muted>{`Título original: ${d.original}`}</T>}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {!!d.homepage && <Button kind="accent" label="Site oficial" onPress={() => inside(d.homepage!, { title: d.title })} />}
            <WatchButton item={tmdbLib(d)} />
          </View>
          <SectionTitle>Sinopse</SectionTitle>
          <T style={{ lineHeight: 26 }}>{d.overview || 'Ainda não há sinopse em português para este título.'}</T>
          {!!d.cast.length && (<><SectionTitle>Elenco</SectionTitle><CastRow people={d.cast} /></>)}
          {regions.map((k) => (
            <View key={k}>
              <SectionTitle>{REGION_LABEL[k]}</SectionTitle>
              {d.regions[k].providers.map((p, i, arr) => {
                const site = providerSite(p.name) ?? d.regions[k].link;
                return (
                  <MediaRow key={`${k}-${p.name}`} title={p.name} subtitle={site ? `${p.kind}, abrir o serviço oficial` : p.kind} last={i === arr.length - 1}
                    left={p.logo ? <Image source={{ uri: p.logo }} style={{ width: 44, height: 44, borderRadius: 12 }} accessibilityIgnoresInvertColors /> : <Cover seed={p.name} width={44} radius={12} />}
                    onPress={site ? () => inside(site, { title: p.name }) : undefined} />
                );
              })}
            </View>
          ))}
          {!regions.length && <EmptyState title="Sem serviços conhecidos" hint="O TMDB não indica onde ver este título em Angola, Portugal ou no Brasil." />}
          <Attribution>Este produto usa a API do TMDB mas não é endossado nem certificado pelo TMDB. Dados de onde ver: JustWatch.</Attribution>
        </>
      )}
    </Screen>
  );
}

registerModule({
  id: 'streaming',
  en: { title: "Films and series", tagline: "Free films, official channels, series and live TV" },
  title: 'Filmes e séries',
  glyph: 'F',
  tagline: 'Filmes livres, canais oficiais, séries e TV em directo',
  order: 2,
  screens: { index: StreamingHome, film: FilmScreen, yt: YtScreen, canal: ChannelScreen, show: ShowScreen, tmdb: TmdbScreen, procurar: SearchScreen, definicoes: SettingsScreen },
  search: async (q) => {
    const key = await getTmdbKey().catch(() => '');
    const [shows, films, tm] = await Promise.allSettled([searchShows(q), searchFilms(q, '', 'vistos'), key ? tmdbSearch('movie', q) : Promise.resolve([] as TmdbItem[])]);
    return [
      ...(tm.status === 'fulfilled' ? tm.value.slice(0, 3).map((x) => ({ id: `tmdb-${x.id}`, moduleId: 'streaming', title: x.title, subtitle: ['Filme', yearOf(x.date)].filter(Boolean).join(', '), screen: 'tmdb', params: { type: 'movie', id: x.id, title: x.title } })) : []),
      ...(films.status === 'fulfilled' ? films.value.slice(0, 3).map((f) => ({ id: f.id, moduleId: 'streaming', title: f.title, subtitle: ['Filme livre', f.licence?.toLowerCase()].filter(Boolean).join(', '), screen: 'film', params: { src: 'ia', id: f.id, title: f.title } })) : []),
      ...(shows.status === 'fulfilled' ? shows.value.slice(0, 3).map((s) => ({ id: `show-${s.id}`, moduleId: 'streaming', title: s.name, subtitle: 'Série', screen: 'show', params: { id: s.id, title: s.name } })) : []),
    ];
  },
  sources: [
    { name: 'Internet Archive', url: 'https://archive.org/developers/', licence: 'Sem chave; filmes com licença de domínio público ou Creative Commons' },
    { name: 'Wikimedia Commons', url: 'https://commons.wikimedia.org/w/api.php', licence: 'Sem chave; vídeos com licenças livres, indicadas em cada ficha' },
    { name: 'NASA Image and Video Library', url: 'https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf', licence: 'Sem chave; domínio público' },
    { name: 'Blender Studio', url: 'https://studio.blender.org/films/', licence: 'Filmes abertos com licença Creative Commons' },
    { name: 'Canais oficiais no YouTube', url: 'https://developers.google.com/youtube/player_parameters', licence: 'Feed público de cada canal e leitor incorporado oficial; só canais dos titulares dos direitos' },
    { name: 'API de dados do YouTube', url: 'https://developers.google.com/youtube/v3', licence: 'Opcional; chave gratuita do utilizador guardada no telefone' },
    { name: 'TVmaze', url: 'https://www.tvmaze.com/api', licence: 'Sem chave; CC BY-SA; pelo menos 20 pedidos por 10 s' },
    { name: 'TMDB', url: 'https://developer.themoviedb.org/docs', licence: 'Opcional; chave gratuita do utilizador guardada no telefone; onde ver: JustWatch' },
  ],
});
