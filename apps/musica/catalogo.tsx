import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { setQueueExtender, usePlayerState, type Track } from '@nothing/core/player';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Chip, Chips, EmptyState, ErrorState, Loading, Screen, SectionTitle, T, SwitchRow } from '@nothing/ui/componentes';
import { Cover, fmt, GenreTile, Grid, Hero, MediaRow, PlayButton, Shelf, Tile } from '@nothing/services/media/audioUi';
import * as cat from '@nothing/services/musica/catalogo';
import { toPlayerTrack, type CatAlbum, type CatTrack, type Page } from '@nothing/services/musica/esquema';
import { GENRES, IA_COLLECTIONS, MOODS, genreById, moodById } from '@nothing/services/musica/generos';
import { radioBatch } from '@nothing/services/musica/radio';
import { bytesLabel, limitLabel, LIMIT_OPTIONS, percent } from '@nothing/services/musica/transferencias';
import { canDownload } from '@nothing/core/playerLogic';
import { setRadioStarter, TrackRows } from './library';
import {
  downloadMany, exportToMusic, pauseDownload, redownload, removeDownload, resumeDownload, retryDownload, setDownloadSettings, useDownloads, withLocal,
} from './downloads';
import { tMusica } from './i18n';
import { formatNumber } from '@nothing/core/i18n';

/*
 * Catálogo completo de música aberta: explorar por género e estado de espírito, tops, colecções do Internet Archive,
 * todas as faixas de uma pesquisa, páginas de artista e álbum, e o ecrã Transferências.
 * Dados do catálogo unificado (packages/services/musica): função catalogo da Neon quando configurada, fontes directas sem ela.
 */

export const toTrack = (c: CatTrack): Track => toPlayerTrack(c) as Track;
const toTracks = (l: CatTrack[]) => l.map(toTrack);

// ---- páginas com "Mostrar mais"

type Paged<T> = { items: T[]; status: 'loading' | 'ready' | 'error'; error: string | null; hasMore: boolean; more: () => void; reload: () => void; total?: number; next?: string };

/** Lista paginada: junta páginas sem repetir e guarda o cursor da seguinte. */
export function usePaged<T extends { id: string }>(load: (cursor?: string) => Promise<Page<T>>, deps: unknown[]): Paged<T> {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState<number | undefined>(undefined);
  const run = useRef(0);
  const busy = useRef(false);
  const fetchPage = useCallback(async (cursor: string | undefined, reset: boolean) => {
    const id = reset ? ++run.current : run.current;
    busy.current = true;
    setStatus('loading'); setError(null);
    try {
      const p = await load(cursor);
      if (id !== run.current) return;
      setItems((cur) => {
        const base = reset ? [] : cur;
        const seen = new Set(base.map((x) => x.id));
        return [...base, ...p.items.filter((x) => !seen.has(x.id))];
      });
      setNext(p.next);
      setTotal(p.total);
      setStatus('ready');
    } catch (e: any) {
      if (id !== run.current) return;
      setError(e?.message ?? tMusica('catalogo.fontes_nao_responderam'));
      setStatus('error');
    } finally { busy.current = false; }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setItems([]); setNext(undefined); fetchPage(undefined, true); }, [fetchPage]);
  return {
    items, status, error, total, next, hasMore: !!next,
    more: () => { if (next && !busy.current) fetchPage(next, false); },
    reload: () => fetchPage(undefined, true),
  };
}

function MoreFooter<T>({ p, label = 'Mostrar mais' }: { p: Paged<T>; label?: string }) {
  if (p.status === 'loading') return <Loading label={p.items.length ? tMusica('catalogo.carregar_mais') : tMusica('catalogo.carregar')} />;
  if (p.status === 'error') return <ErrorState message={tMusica('catalogo.verifique_ligacao_tente_novo', { v: p.error ?? '' })} onRetry={p.items.length ? p.more : p.reload} />;
  if (p.hasMore) return <Button kind="ghost" label={p.total ? tMusica('catalogo.de', { label, itemsLength: p.items.length, total: formatNumber(p.total) }) : label} onPress={p.more} />;
  if (p.items.length) return <T size={13} muted style={{ textAlign: 'center' }}>{tMusica('catalogo.fim_lista_resultados', { itemsLength: p.items.length })}</T>;
  return null;
}

// ---- tocar e rádio

/** Toca uma lista e liga a fila sem fim com mais faixas da mesma fonte paginada. */
export function playEndless(player: ReturnType<typeof usePlayerState>, tracks: Track[], start: number, more: (cursor?: string) => Promise<Page<CatTrack>>, cursor?: string) {
  player.playQueue(withLocal(tracks), start);
  let cur = cursor;
  let ended = !cursor;
  setQueueExtender(async (queue) => {
    if (ended) return [];
    const p = await more(cur);
    cur = p.next;
    ended = !p.next;
    return withLocal(radioBatch(queue, toTracks(p.items), { limit: 20 }));
  });
}

/** Rádio a partir de uma faixa: mais do mesmo artista e do mesmo género, sem fim. */
export function startRadio(player: ReturnType<typeof usePlayerState>, seed: Track) {
  const s = { id: seed.id, artist: seed.subtitle.split(',')[0].trim(), artistId: seed.artistId ? (seed.id.startsWith('jam-') ? `jam:${seed.artistId.replace(/^jam:/, '')}` : seed.artistId) : undefined, genre: seed.genre, title: seed.title };
  // A tocar já esta faixa: não recomeça; a rádio junta faixas depois do que está na fila.
  if (player.track?.id !== seed.id) player.playQueue(withLocal([seed]), 0);
  let cur: string | undefined;
  let ended = false;
  setQueueExtender(async (queue) => {
    if (ended) return [];
    const p = await cat.radio(s, cur);
    cur = p.next;
    ended = !p.next;
    return withLocal(radioBatch(queue, toTracks(p.items), { limit: 15 }));
  });
}

setRadioStarter(startRadio);

// ---- Explorar

export function ExploreScreen() {
  const { go } = useNav();
  const player = usePlayerState();
  const tops = usePaged((c) => cat.charts({ time: 'week' }, c), []);
  const [allGenres, setAllGenres] = useState(false);
  const genres = allGenres ? GENRES : GENRES.slice(0, 8);
  return (
    <Screen title={tMusica('catalogo.explorar')} onRefresh={tops.reload} refreshing={false}>
      <T size={14} muted>{tMusica('catalogo.todo_catalogo_musica_aberta')}</T>

      <SectionTitle>{tMusica('catalogo.estados_espirito')}</SectionTitle>
      <Chips>{MOODS.map((m) => <Chip key={m.id} label={m.label} onPress={() => go('audio', 'cgenero', { mood: m.id })} />)}</Chips>

      <SectionTitle action={<Button kind="ghost" label={allGenres ? tMusica('catalogo.menos') : tMusica('catalogo.todos')} onPress={() => setAllGenres(!allGenres)} style={{ minHeight: 36, paddingHorizontal: 16 }} />}>{tMusica('catalogo.generos')}</SectionTitle>
      <Grid>{genres.map((g) => <GenreTile key={g.id} label={g.label} hint={g.luso ? tMusica('catalogo.lusofonia') : undefined} onPress={() => go('audio', 'cgenero', { genre: g.id })} />)}</Grid>

      <SectionTitle>{tMusica('catalogo.albuns_livres_coleccao')}</SectionTitle>
      <Shelf>{IA_COLLECTIONS.map((c) => <Tile key={c.id} title={c.label} subtitle={tMusica('catalogo.internet_archive')} seed={c.label} width={140} onPress={() => go('audio', 'colecao', { collection: c.id })} />)}</Shelf>

      <SectionTitle action={tops.items.length ? <Button kind="ghost" label={tMusica('catalogo.tocar_tudo')} style={{ minHeight: 36, paddingHorizontal: 16 }} onPress={() => { playEndless(player, toTracks(tops.items), 0, (c) => cat.charts({ time: 'week' }, c), tops.next); go('audio', 'player'); }} /> : undefined}>
        {tMusica('catalogo.alta_esta_semana')}</SectionTitle>
      {!!tops.items.length && <TrackRows tracks={toTracks(tops.items.slice(0, 12))} numbered />}
      {tops.items.length > 12 || tops.hasMore ? <Button kind="ghost" label={tMusica('catalogo.ver_top_completo')} onPress={() => go('audio', 'ctops')} /> : <MoreFooter p={tops} />}

      <SectionTitle>{tMusica('catalogo.mais_ouvir')}</SectionTitle>
      <View>
        <MediaRow title={tMusica('catalogo.audiolivros_dominio_publico')} subtitle={tMusica('catalogo.librivox')} left={<Cover seed="Audiolivros" width={48} radius={12} />} onPress={() => go('audio', 'livros', { kind: 'book' })} />
        <MediaRow title={tMusica('catalogo.podcasts')} subtitle={tMusica('catalogo.feeds_publicos_cada_podcast')} left={<Cover seed="Podcasts" width={48} radius={12} />} onPress={() => go('audio', 'podcasts')} />
        <MediaRow title={tMusica('catalogo.transferencias')} subtitle={tMusica('catalogo.faixas_telefone_espaco_opcoes')} left={<Cover seed="Transferências" width={48} radius={12} />} onPress={() => go('audio', 'transferencias')} last />
      </View>
      <Attribution>{tMusica('catalogo.musica_audius_artistas_jamendo')}</Attribution>
    </Screen>
  );
}

// ---- género, estado de espírito e tops

export function CatGenreScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const player = usePlayerState();
  const g = genreById(params.genre ? String(params.genre) : null);
  const m = moodById(params.mood ? String(params.mood) : null);
  const key = g ? `g:${g.id}` : `m:${m?.id}`;
  const load = (c?: string) => cat.browse({ genre: g?.id, mood: m?.id }, c);
  const p = usePaged(load, [key]);
  const tracks = toTracks(p.items);
  if (!g && !m) return <Screen title={tMusica('catalogo.explorar')}><EmptyState title={tMusica('catalogo.genero_desconhecido')} hint={tMusica('catalogo.volte_escolha_outro_genero')} /></Screen>;
  return (
    <Screen title={g?.label ?? m!.label} onRefresh={p.reload} refreshing={false}>
      {tracks.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button kind="accent" label={tMusica('catalogo.tocar_sem_fim')} onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />
          <Button kind="ghost" label={tMusica('catalogo.misturar')} onPress={() => { const s = tracks.slice().sort(() => Math.random() - 0.5); playEndless(player, s, 0, load, p.next); go('audio', 'player'); }} />
        </View>
      )}
      {g && <Button kind="ghost" label={tMusica('catalogo.albuns_livres_deste_genero')} onPress={() => go('audio', 'colecao', { genre: g.id })} />}
      {!!tracks.length && <TrackRows tracks={tracks} />}
      {p.status === 'ready' && !tracks.length && <EmptyState title={tMusica('catalogo.sem_faixas_agora')} hint={tMusica('catalogo.fontes_nao_devolveram_faixas')} />}
      <MoreFooter p={p} />
      <Attribution>{tMusica('catalogo.audius_jamendo_chave_ccmixter')}</Attribution>
    </Screen>
  );
}

const TIMES: { id: 'week' | 'month' | 'year' | 'allTime'; label: string }[] = [{ id: 'week', get label() { return tMusica('catalogo.semana'); } }, { id: 'month', get label() { return tMusica('catalogo.mes'); } }, { id: 'year', get label() { return tMusica('catalogo.ano'); } }, { id: 'allTime', get label() { return tMusica('catalogo.sempre'); } }];

export function CatTopsScreen() {
  const { go } = useNav();
  const player = usePlayerState();
  const [time, setTime] = useRouteState<'week' | 'month' | 'year' | 'allTime'>('time', 'week');
  const [genre, setGenre] = useRouteState<string>('genre', '');
  const load = (c?: string) => cat.charts({ time, genre: genre || null }, c);
  const p = usePaged(load, [time, genre]);
  const tracks = toTracks(p.items);
  return (
    <Screen title={tMusica('catalogo.tops')} onRefresh={p.reload} refreshing={false}>
      <Chips>{TIMES.map((t) => <Chip key={t.id} label={t.label} active={time === t.id} onPress={() => setTime(t.id)} />)}</Chips>
      <Chips>
        <Chip label={tMusica('catalogo.todos')} active={!genre} onPress={() => setGenre('')} />
        {GENRES.map((g) => <Chip key={g.id} label={g.label} active={genre === g.id} onPress={() => setGenre(g.id)} />)}
      </Chips>
      {tracks.length > 0 && <Button kind="accent" label={tMusica('catalogo.tocar_top')} onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />}
      {!!tracks.length && <TrackRows tracks={tracks} numbered />}
      {p.status === 'ready' && !tracks.length && <EmptyState title={tMusica('catalogo.top_vazio')} hint={tMusica('catalogo.experimente_outro_periodo_ou')} />}
      <MoreFooter p={p} />
      <Attribution>{tMusica('catalogo.audius_alta_jamendo_mais')}</Attribution>
    </Screen>
  );
}

// ---- álbuns

function AlbumRows({ items }: { items: CatAlbum[] }) {
  const { go } = useNav();
  return (
    <View>
      {items.map((a, i) => (
        <MediaRow key={a.id} title={a.title} subtitle={[a.artist, a.year, a.licence?.label].filter(Boolean).join(', ')} last={i === items.length - 1}
          left={<Cover uri={a.artwork} seed={a.title} width={56} radius={14} />} onPress={() => go('audio', 'calbum', { id: a.id, title: a.title })} />
      ))}
    </View>
  );
}

export function CollectionScreen({ params }: ScreenProps) {
  const [collection, setCollection] = useRouteState<string>('collection', String(params.collection ?? ''));
  const [genre, setGenre] = useRouteState<string>('genre', String(params.genre ?? ''));
  const p = usePaged((c) => cat.albums({ collection: collection || null, genre: genre || null }, c), [collection, genre]);
  const title = IA_COLLECTIONS.find((c) => c.id === collection)?.label ?? 'Álbuns livres';
  return (
    <Screen title={title} onRefresh={p.reload} refreshing={false}>
      <Chips>
        <Chip label={tMusica('catalogo.todas_coleccoes')} active={!collection} onPress={() => setCollection('')} />
        {IA_COLLECTIONS.map((c) => <Chip key={c.id} label={c.label} active={collection === c.id} onPress={() => setCollection(c.id)} />)}
      </Chips>
      <Chips>
        <Chip label={tMusica('catalogo.todos_generos')} active={!genre} onPress={() => setGenre('')} />
        {GENRES.map((g) => <Chip key={g.id} label={g.label} active={genre === g.id} onPress={() => setGenre(g.id)} />)}
      </Chips>
      {!!p.items.length && <AlbumRows items={p.items} />}
      {p.status === 'ready' && !p.items.length && <EmptyState title={tMusica('catalogo.sem_albuns')} hint={tMusica('catalogo.esta_combinacao_nao_tem')} />}
      <MoreFooter p={p} />
      <Attribution>{tMusica('catalogo.internet_archive_so_itens')}</Attribution>
    </Screen>
  );
}

export function CatAlbumScreen({ params }: ScreenProps) {
  const id = String(params.id ?? '');
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; data?: Awaited<ReturnType<typeof cat.album>>; error?: string }>({ status: 'loading' });
  const [msg, setMsg] = useState('');
  const player = usePlayerState();
  const { go } = useNav();
  const D = useDownloads();
  const load = useCallback(() => {
    setState({ status: 'loading' });
    cat.album(id).then((data) => setState({ status: 'ready', data })).catch((e) => setState({ status: 'error', error: e?.message }));
  }, [id]);
  useEffect(load, [load]);
  const a = state.data?.album;
  const tracks = toTracks(state.data?.tracks ?? []);
  const free = tracks.filter((t) => canDownload(t));
  const saved = tracks.filter((t) => D.has(t.id)).length;
  const getAll = async () => {
    setMsg('');
    try {
      const r = await downloadMany(tracks, id);
      setMsg(r.added ? `${r.added} faixas na fila de transferência.${r.skipped ? ` ${r.skipped} já estavam no telefone ou não têm licença para guardar.` : ''}` : 'Todas as faixas com licença para guardar já estão no telefone.');
    } catch (e: any) { setMsg(e?.message ?? 'A transferência falhou.'); }
  };
  return (
    <Screen title={tMusica('catalogo.album')} onRefresh={load} refreshing={false}>
      {state.status === 'loading' && <Loading label={tMusica('catalogo.abrir_album')} />}
      {state.status === 'error' && <ErrorState message={tMusica('catalogo.tente_novo', { v: state.error ?? '' })} onRetry={load} />}
      {a && (
        <>
          <Hero label={[tracks.length ? `${tracks.length} faixas` : '', a.year].filter(Boolean).join(', ') || tMusica('catalogo.album')} title={a.title} subtitle={a.artist} art={<Cover uri={a.artwork} seed={a.title} width={112} radius={20} />}>
            {tracks.length > 0 && <PlayButton playing={false} label={tMusica('catalogo.tocar_album')} onPress={() => { player.playQueue(withLocal(tracks), 0); go('audio', 'player'); }} />}
            {free.length > 0 && saved < free.length && <Button kind="ghost" label={saved ? tMusica('catalogo.transferir_resto', { v: free.length - saved }) : tMusica('catalogo.transferir_album')} onPress={getAll} />}
            {saved > 0 && <Button kind="ghost" label={tMusica('catalogo.apagar_telefone', { saved })} onPress={() => { tracks.forEach((t) => { if (D.item(t.id)) removeDownload(t.id); }); setMsg('Faixas apagadas do telefone.'); }} />}
          </Hero>
          {!!msg && <T size={14} muted>{msg}</T>}
          {a.licence && <T size={13} muted>{tMusica('catalogo.licenca', { licenceLabel: a.licence.label, v: free.length < tracks.length ? tMusica('catalogo.algumas_faixas_so_podem') : '' })}</T>}
          {tracks.length ? <TrackRows tracks={tracks} numbered /> : <EmptyState title={tMusica('catalogo.sem_faixas_tocar')} hint={tMusica('catalogo.este_album_nao_tem')} />}
          <Attribution>{tMusica('catalogo.fonte', { aTitle: a.title, v: a.artist ? tMusica('catalogo.de_2', { artist: a.artist }) : '', v2: a.licence?.label ?? '', v3: a.source === 'ia' ? tMusica('catalogo.internet_archive') : a.source === 'jamendo' ? tMusica('catalogo.jamendo') : a.source === 'librivox' ? tMusica('catalogo.librivox') : a.source })}</Attribution>
        </>
      )}
    </Screen>
  );
}

// ---- artista

export function CatArtistScreen({ params }: ScreenProps) {
  const id = String(params.id ?? '');
  const player = usePlayerState();
  const { go } = useNav();
  const [head, setHead] = useState<{ name: string; artwork?: string; albums: CatAlbum[] } | null>(null);
  const load = (c?: string) => cat.artist(id, c).then((r) => { if (!c) setHead({ name: r.artist.name, artwork: r.artist.artwork, albums: r.albums }); return r.tracks; });
  const p = usePaged(load, [id]);
  const tracks = toTracks(p.items);
  const name = head?.name ?? String(params.name ?? 'Artista');
  return (
    <Screen title={tMusica('catalogo.artista')} onRefresh={p.reload} refreshing={false}>
      <Hero label={tMusica('catalogo.artista')} title={name} art={<Cover uri={head?.artwork ?? tracks[0]?.artwork} seed={name} width={112} radius={56} />}>
        {tracks.length > 0 && <PlayButton playing={false} label={tMusica('catalogo.tocar')} onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />}
        {tracks.length > 0 && <Button kind="ghost" label={tMusica('catalogo.radio_artista')} onPress={() => { startRadio(player, tracks[0]); go('audio', 'player'); }} />}
      </Hero>
      {!!head?.albums.length && (
        <>
          <SectionTitle>{tMusica('catalogo.albuns')}</SectionTitle>
          <Shelf>{head.albums.map((a) => <Tile key={a.id} title={a.title} subtitle={a.year} uri={a.artwork} onPress={() => go('audio', 'calbum', { id: a.id, title: a.title })} />)}</Shelf>
        </>
      )}
      <SectionTitle>{tMusica('catalogo.faixas')}</SectionTitle>
      {!!tracks.length && <TrackRows tracks={tracks} />}
      {p.status === 'ready' && !tracks.length && <EmptyState title={tMusica('catalogo.sem_faixas_disponiveis')} hint={tMusica('catalogo.este_artista_nao_tem')} />}
      <MoreFooter p={p} />
    </Screen>
  );
}

// ---- todas as faixas de uma pesquisa

export function CatTracksScreen({ params }: ScreenProps) {
  const term = String(params.q ?? '');
  const player = usePlayerState();
  const { go } = useNav();
  const load = (c?: string) => cat.search(term, c).then((r) => r.tracks);
  const p = usePaged(load, [term]);
  const tracks = toTracks(p.items);
  return (
    <Screen title={term ? `"${term}"` : tMusica('catalogo.faixas')} onRefresh={p.reload} refreshing={false}>
      {tracks.length > 0 && <Button kind="accent" label={tMusica('catalogo.tocar_tudo')} onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />}
      {!!tracks.length && <TrackRows tracks={tracks} />}
      {p.status === 'ready' && !tracks.length && <EmptyState title={tMusica('catalogo.nada_encontrado')} hint={tMusica('catalogo.fontes_abertas_nao_tem', { term })} />}
      <MoreFooter p={p} />
      <Attribution>{tMusica('catalogo.audius_jamendo_chave_ccmixter_2')}</Attribution>
    </Screen>
  );
}

// ---- Transferências

const STATUS_LABEL: Record<string, string> = { fila: 'Na fila', transferir: 'A transferir', pausada: 'Em pausa', concluida: 'No telefone', falhou: 'Falhou' };

function Bar({ value }: { value: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden', marginTop: 8 }}>
      <View style={{ width: `${Math.max(2, value)}%`, height: 4, backgroundColor: theme.accent }} />
    </View>
  );
}

export function DownloadsScreen() {
  const D = useDownloads();
  const player = usePlayerState();
  const { go } = useNav();
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const s = D.settings;
  const pending = D.all.filter((x) => x.status !== 'concluida');
  const saved = D.all.filter((x) => x.status === 'concluida');
  const act = (p: Promise<unknown> | void, ok?: string) => Promise.resolve(p).then(() => ok && setMsg(ok)).catch((e: any) => setMsg(e?.message ?? 'Não foi possível.'));
  return (
    <Screen title={tMusica('catalogo.transferencias')}>
      <T size={14} muted>{tMusica('catalogo.faixas_telefone_so_ficam', { savedLength: saved.length, v: bytesLabel(D.totalBytes), v2: limitLabel(s.limitBytes).toLowerCase() })}</T>
      {!!msg && <T size={14}>{msg}</T>}

      {pending.length > 0 && (
        <>
          <SectionTitle>{tMusica('catalogo.curso')}</SectionTitle>
          <View>
            {pending.map((it, i) => (
              <MediaRow key={it.id} title={it.track.title} last={i === pending.length - 1}
                subtitle={`${it.track.subtitle.split(',')[0]}, ${it.status === 'fila' ? D.waiting(it) ?? STATUS_LABEL.fila : it.status === 'falhou' ? `${STATUS_LABEL.falhou}: ${it.error ?? ''}` : `${STATUS_LABEL[it.status]}, ${percent(it)}%`}`}
                left={<View style={{ width: 48 }}><Cover uri={it.track.artwork} seed={it.track.title} width={48} radius={12} />{(it.status === 'transferir' || it.status === 'pausada') && <Bar value={percent(it)} />}</View>}
                right={it.status === 'transferir' ? <Button kind="ghost" label={tMusica('catalogo.pausa')} onPress={() => act(pauseDownload(it.id))} style={{ minHeight: 36, paddingHorizontal: 12 }} />
                  : it.status === 'pausada' ? <Button kind="ghost" label={tMusica('catalogo.retomar')} onPress={() => resumeDownload(it.id)} style={{ minHeight: 36, paddingHorizontal: 12 }} />
                    : it.status === 'falhou' ? <Button kind="ghost" label={tMusica('catalogo.repetir')} onPress={() => retryDownload(it.id)} style={{ minHeight: 36, paddingHorizontal: 12 }} />
                      : <Button kind="ghost" label={tMusica('catalogo.tirar')} onPress={() => act(removeDownload(it.id))} style={{ minHeight: 36, paddingHorizontal: 12 }} />} />
            ))}
          </View>
        </>
      )}

      <SectionTitle action={saved.length ? <Button kind="ghost" label={tMusica('catalogo.tocar_tudo')} style={{ minHeight: 36, paddingHorizontal: 16 }} onPress={() => { player.playQueue(withLocal(saved.map((x) => x.track)), 0); go('audio', 'player'); }} /> : undefined}>{tMusica('catalogo.telefone')}</SectionTitle>
      {saved.length ? (
        <View>
          {saved.map((it, i) => (
            <View key={it.id}>
              <MediaRow title={it.track.title} last={i === saved.length - 1 && open !== it.id} active={player.track?.id === it.id}
                subtitle={[it.track.subtitle.split(',')[0], it.track.licence, it.bytes ? bytesLabel(it.bytes) : '', (it.track as Track).duration ? fmt((it.track as Track).duration!) : '', it.exported ? 'exportada' : ''].filter(Boolean).join(', ')}
                left={<Cover uri={it.track.artwork} seed={it.track.title} width={48} radius={12} />}
                onPress={() => player.playQueue(withLocal(saved.map((x) => x.track)), i)} onLongPress={() => setOpen(open === it.id ? null : it.id)}
                right={<Button kind="ghost" label={open === it.id ? tMusica('catalogo.fechar') : tMusica('catalogo.opcoes')} onPress={() => setOpen(open === it.id ? null : it.id)} style={{ minHeight: 36, paddingHorizontal: 12 }} />} />
              {open === it.id && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>
                  <Button kind="ghost" label={tMusica('catalogo.exportar_pasta_musica')} onPress={() => act(exportToMusic(it.id), 'Cópia guardada na pasta escolhida.')} />
                  <Button kind="ghost" label={tMusica('catalogo.transferir_novo')} onPress={() => act(redownload(it.id), 'A transferir de novo.')} />
                  <Button kind="ghost" label={tMusica('catalogo.apagar_telefone_2')} onPress={() => { setOpen(null); act(removeDownload(it.id), 'Faixa apagada do telefone.'); }} />
                </View>
              )}
            </View>
          ))}
        </View>
      ) : <EmptyState title={tMusica('catalogo.nada_telefone')} hint={tMusica('catalogo.nos_tres_pontos_faixa')} action={{ get label() { return tMusica('catalogo.explorar_catalogo'); }, onPress: () => go('audio', 'explorar') }} />}

      <SectionTitle>{tMusica('catalogo.opcoes')}</SectionTitle>
      <SwitchRow title={tMusica('catalogo.transferir_favoritas_sozinho')} subtitle={tMusica('catalogo.faixas_licenca_livre_marcar')} value={s.autoLiked} onValueChange={(v) => setDownloadSettings({ autoLiked: v })} />
      <T size={15} weight="600">{tMusica('catalogo.transferencias_automaticas')}</T>
      <Chips>
        <Chip label={tMusica('catalogo.so_wi_fi')} active={s.wifiOnly} onPress={() => setDownloadSettings({ wifiOnly: true })} />
        <Chip label={tMusica('catalogo.tambem_dados_moveis')} active={!s.wifiOnly} onPress={() => setDownloadSettings({ wifiOnly: false })} />
      </Chips>
      <T size={15} weight="600">{tMusica('catalogo.espaco_maximo')}</T>
      <Chips>{LIMIT_OPTIONS.map((n) => <Chip key={n} label={limitLabel(n)} active={s.limitBytes === n} onPress={() => setDownloadSettings({ limitBytes: n })} />)}</Chips>
      <T size={15} weight="600">{tMusica('catalogo.ao_mesmo_tempo')}</T>
      <Chips>{[1, 2, 3].map((n) => <Chip key={n} label={`${n}`} active={s.parallel === n} onPress={() => setDownloadSettings({ parallel: n })} />)}</Chips>
      <Attribution>{tMusica('catalogo.ficheiros_ficam_pasta_privada')}</Attribution>
    </Screen>
  );
}
