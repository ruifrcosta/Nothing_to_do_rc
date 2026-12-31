import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { setQueueExtender, usePlayerState, type Track } from '@nothing/core/player';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Chip, Chips, EmptyState, ErrorState, Loading, Screen, SectionTitle, T } from '@nothing/ui/kit';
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
      setError(e?.message ?? 'As fontes não responderam.');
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
  if (p.status === 'loading') return <Loading label={p.items.length ? 'A carregar mais' : 'A carregar'} />;
  if (p.status === 'error') return <ErrorState message={`${p.error ?? ''} Verifique a ligação e tente de novo.`} onRetry={p.items.length ? p.more : p.reload} />;
  if (p.hasMore) return <Button kind="ghost" label={p.total ? `${label}, ${p.items.length} de ${p.total.toLocaleString('pt-PT')}` : label} onPress={p.more} />;
  if (p.items.length) return <T size={13} muted style={{ textAlign: 'center' }}>{`Fim da lista, ${p.items.length} resultados.`}</T>;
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
    <Screen title="Explorar" onRefresh={tops.reload} refreshing={false}>
      <T size={14} muted>Todo o catálogo de música aberta: Audius, Jamendo, ccMixter, Internet Archive e LibriVox. Cada faixa mostra a licença; as que a licença deixa guardar podem ficar no telefone.</T>

      <SectionTitle>Estados de espírito</SectionTitle>
      <Chips>{MOODS.map((m) => <Chip key={m.id} label={m.label} onPress={() => go('audio', 'cgenero', { mood: m.id })} />)}</Chips>

      <SectionTitle action={<Button kind="ghost" label={allGenres ? 'Menos' : 'Todos'} onPress={() => setAllGenres(!allGenres)} style={{ minHeight: 36, paddingHorizontal: 14 }} />}>Géneros</SectionTitle>
      <Grid>{genres.map((g) => <GenreTile key={g.id} label={g.label} hint={g.luso ? 'Lusofonia' : undefined} onPress={() => go('audio', 'cgenero', { genre: g.id })} />)}</Grid>

      <SectionTitle>Álbuns livres por colecção</SectionTitle>
      <Shelf>{IA_COLLECTIONS.map((c) => <Tile key={c.id} title={c.label} subtitle="Internet Archive" seed={c.label} width={140} onPress={() => go('audio', 'colecao', { collection: c.id })} />)}</Shelf>

      <SectionTitle action={tops.items.length ? <Button kind="ghost" label="Tocar tudo" style={{ minHeight: 36, paddingHorizontal: 14 }} onPress={() => { playEndless(player, toTracks(tops.items), 0, (c) => cat.charts({ time: 'week' }, c), tops.next); go('audio', 'player'); }} /> : undefined}>
        Em alta esta semana
      </SectionTitle>
      {!!tops.items.length && <TrackRows tracks={toTracks(tops.items.slice(0, 12))} numbered />}
      {tops.items.length > 12 || tops.hasMore ? <Button kind="ghost" label="Ver o top completo" onPress={() => go('audio', 'ctops')} /> : <MoreFooter p={tops} />}

      <SectionTitle>Mais para ouvir</SectionTitle>
      <View>
        <MediaRow title="Audiolivros de domínio público" subtitle="LibriVox" left={<Cover seed="Audiolivros" width={48} radius={12} />} onPress={() => go('audio', 'livros', { kind: 'book' })} />
        <MediaRow title="Podcasts" subtitle="Feeds públicos de cada podcast" left={<Cover seed="Podcasts" width={48} radius={12} />} onPress={() => go('audio', 'podcasts')} />
        <MediaRow title="Transferências" subtitle="Faixas no telefone, espaço e opções" left={<Cover seed="Transferências" width={48} radius={12} />} onPress={() => go('audio', 'transferencias')} last />
      </View>
      <Attribution>Música: Audius (artistas), Jamendo e ccMixter (Creative Commons), Internet Archive (netlabels, concertos ao vivo autorizados, Free Music Archive, Musopen), LibriVox (domínio público).</Attribution>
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
  if (!g && !m) return <Screen title="Explorar"><EmptyState title="Género desconhecido" hint="Volte e escolha outro género." /></Screen>;
  return (
    <Screen title={g?.label ?? m!.label} onRefresh={p.reload} refreshing={false}>
      {tracks.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button kind="accent" label="Tocar sem fim" onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />
          <Button kind="ghost" label="Misturar" onPress={() => { const s = tracks.slice().sort(() => Math.random() - 0.5); playEndless(player, s, 0, load, p.next); go('audio', 'player'); }} />
        </View>
      )}
      {g && <Button kind="ghost" label="Álbuns livres deste género" onPress={() => go('audio', 'colecao', { genre: g.id })} />}
      {!!tracks.length && <TrackRows tracks={tracks} />}
      {p.status === 'ready' && !tracks.length && <EmptyState title="Sem faixas agora" hint="As fontes não devolveram faixas. Puxe para actualizar ou escolha outro." />}
      <MoreFooter p={p} />
      <Attribution>Audius, Jamendo (com chave) e ccMixter. A licença de cada faixa aparece na linha da faixa.</Attribution>
    </Screen>
  );
}

const TIMES: { id: 'week' | 'month' | 'year' | 'allTime'; label: string }[] = [{ id: 'week', label: 'Semana' }, { id: 'month', label: 'Mês' }, { id: 'year', label: 'Ano' }, { id: 'allTime', label: 'Sempre' }];

export function CatTopsScreen() {
  const { go } = useNav();
  const player = usePlayerState();
  const [time, setTime] = useRouteState<'week' | 'month' | 'year' | 'allTime'>('time', 'week');
  const [genre, setGenre] = useRouteState<string>('genre', '');
  const load = (c?: string) => cat.charts({ time, genre: genre || null }, c);
  const p = usePaged(load, [time, genre]);
  const tracks = toTracks(p.items);
  return (
    <Screen title="Tops" onRefresh={p.reload} refreshing={false}>
      <Chips>{TIMES.map((t) => <Chip key={t.id} label={t.label} active={time === t.id} onPress={() => setTime(t.id)} />)}</Chips>
      <Chips>
        <Chip label="Todos" active={!genre} onPress={() => setGenre('')} />
        {GENRES.map((g) => <Chip key={g.id} label={g.label} active={genre === g.id} onPress={() => setGenre(g.id)} />)}
      </Chips>
      {tracks.length > 0 && <Button kind="accent" label="Tocar o top" onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />}
      {!!tracks.length && <TrackRows tracks={tracks} numbered />}
      {p.status === 'ready' && !tracks.length && <EmptyState title="Top vazio" hint="Experimente outro período ou género." />}
      <MoreFooter p={p} />
      <Attribution>Audius (em alta), Jamendo (mais ouvidas), ccMixter (mais bem classificadas).</Attribution>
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
        <Chip label="Todas as colecções" active={!collection} onPress={() => setCollection('')} />
        {IA_COLLECTIONS.map((c) => <Chip key={c.id} label={c.label} active={collection === c.id} onPress={() => setCollection(c.id)} />)}
      </Chips>
      <Chips>
        <Chip label="Todos os géneros" active={!genre} onPress={() => setGenre('')} />
        {GENRES.map((g) => <Chip key={g.id} label={g.label} active={genre === g.id} onPress={() => setGenre(g.id)} />)}
      </Chips>
      {!!p.items.length && <AlbumRows items={p.items} />}
      {p.status === 'ready' && !p.items.length && <EmptyState title="Sem álbuns" hint="Esta combinação não tem álbuns com licença livre. Escolha outra colecção ou género." />}
      <MoreFooter p={p} />
      <Attribution>Internet Archive: só itens com licença Creative Commons, domínio público ou concertos de bandas que autorizam a partilha.</Attribution>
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
    <Screen title="Álbum" onRefresh={load} refreshing={false}>
      {state.status === 'loading' && <Loading label="A abrir o álbum" />}
      {state.status === 'error' && <ErrorState message={`${state.error ?? ''} Tente de novo.`} onRetry={load} />}
      {a && (
        <>
          <Hero label={[tracks.length ? `${tracks.length} faixas` : '', a.year].filter(Boolean).join(', ') || 'Álbum'} title={a.title} subtitle={a.artist} art={<Cover uri={a.artwork} seed={a.title} width={112} radius={20} />}>
            {tracks.length > 0 && <PlayButton playing={false} label="Tocar o álbum" onPress={() => { player.playQueue(withLocal(tracks), 0); go('audio', 'player'); }} />}
            {free.length > 0 && saved < free.length && <Button kind="ghost" label={saved ? `Transferir o resto (${free.length - saved})` : 'Transferir o álbum'} onPress={getAll} />}
            {saved > 0 && <Button kind="ghost" label={`Apagar do telefone (${saved})`} onPress={() => { tracks.forEach((t) => { if (D.item(t.id)) removeDownload(t.id); }); setMsg('Faixas apagadas do telefone.'); }} />}
          </Hero>
          {!!msg && <T size={14} muted>{msg}</T>}
          {a.licence && <T size={13} muted>{`Licença: ${a.licence.label}.${free.length < tracks.length ? ' Algumas faixas só se podem ouvir.' : ''}`}</T>}
          {tracks.length ? <TrackRows tracks={tracks} numbered /> : <EmptyState title="Sem faixas para tocar" hint="Este álbum não tem ficheiros de áudio abertos." />}
          <Attribution>{`${a.title}${a.artist ? `, de ${a.artist}` : ''}. ${a.licence?.label ?? ''}. Fonte: ${a.source === 'ia' ? 'Internet Archive' : a.source === 'jamendo' ? 'Jamendo' : a.source === 'librivox' ? 'LibriVox' : a.source}.`}</Attribution>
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
    <Screen title="Artista" onRefresh={p.reload} refreshing={false}>
      <Hero label="Artista" title={name} art={<Cover uri={head?.artwork ?? tracks[0]?.artwork} seed={name} width={112} radius={56} />}>
        {tracks.length > 0 && <PlayButton playing={false} label="Tocar" onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />}
        {tracks.length > 0 && <Button kind="ghost" label="Rádio do artista" onPress={() => { startRadio(player, tracks[0]); go('audio', 'player'); }} />}
      </Hero>
      {!!head?.albums.length && (
        <>
          <SectionTitle>Álbuns</SectionTitle>
          <Shelf>{head.albums.map((a) => <Tile key={a.id} title={a.title} subtitle={a.year} uri={a.artwork} onPress={() => go('audio', 'calbum', { id: a.id, title: a.title })} />)}</Shelf>
        </>
      )}
      <SectionTitle>Faixas</SectionTitle>
      {!!tracks.length && <TrackRows tracks={tracks} />}
      {p.status === 'ready' && !tracks.length && <EmptyState title="Sem faixas disponíveis" hint="Este artista não tem faixas que se possam tocar aqui." />}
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
    <Screen title={term ? `"${term}"` : 'Faixas'} onRefresh={p.reload} refreshing={false}>
      {tracks.length > 0 && <Button kind="accent" label="Tocar tudo" onPress={() => { playEndless(player, tracks, 0, load, p.next); go('audio', 'player'); }} />}
      {!!tracks.length && <TrackRows tracks={tracks} />}
      {p.status === 'ready' && !tracks.length && <EmptyState title="Nada encontrado" hint={`As fontes abertas não têm faixas para "${term}".`} />}
      <MoreFooter p={p} />
      <Attribution>Audius, Jamendo (com chave) e ccMixter, por ordem de relevância de cada fonte.</Attribution>
    </Screen>
  );
}

// ---- Transferências

const STATUS_LABEL: Record<string, string> = { fila: 'Na fila', transferir: 'A transferir', pausada: 'Em pausa', concluida: 'No telefone', falhou: 'Falhou' };

function Bar({ value }: { value: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden', marginTop: 6 }}>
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
    <Screen title="Transferências">
      <T size={14} muted>{`${saved.length} faixas no telefone, ${bytesLabel(D.totalBytes)} de ${limitLabel(s.limitBytes).toLowerCase()}. Só ficam no telefone faixas cuja licença o permite.`}</T>
      {!!msg && <T size={14}>{msg}</T>}

      {pending.length > 0 && (
        <>
          <SectionTitle>Em curso</SectionTitle>
          <View>
            {pending.map((it, i) => (
              <MediaRow key={it.id} title={it.track.title} last={i === pending.length - 1}
                subtitle={`${it.track.subtitle.split(',')[0]}, ${it.status === 'fila' ? D.waiting(it) ?? STATUS_LABEL.fila : it.status === 'falhou' ? `${STATUS_LABEL.falhou}: ${it.error ?? ''}` : `${STATUS_LABEL[it.status]}, ${percent(it)}%`}`}
                left={<View style={{ width: 48 }}><Cover uri={it.track.artwork} seed={it.track.title} width={48} radius={12} />{(it.status === 'transferir' || it.status === 'pausada') && <Bar value={percent(it)} />}</View>}
                right={it.status === 'transferir' ? <Button kind="ghost" label="Pausa" onPress={() => act(pauseDownload(it.id))} style={{ minHeight: 36, paddingHorizontal: 12 }} />
                  : it.status === 'pausada' ? <Button kind="ghost" label="Retomar" onPress={() => resumeDownload(it.id)} style={{ minHeight: 36, paddingHorizontal: 12 }} />
                    : it.status === 'falhou' ? <Button kind="ghost" label="Repetir" onPress={() => retryDownload(it.id)} style={{ minHeight: 36, paddingHorizontal: 12 }} />
                      : <Button kind="ghost" label="Tirar" onPress={() => act(removeDownload(it.id))} style={{ minHeight: 36, paddingHorizontal: 12 }} />} />
            ))}
          </View>
        </>
      )}

      <SectionTitle action={saved.length ? <Button kind="ghost" label="Tocar tudo" style={{ minHeight: 36, paddingHorizontal: 14 }} onPress={() => { player.playQueue(withLocal(saved.map((x) => x.track)), 0); go('audio', 'player'); }} /> : undefined}>No telefone</SectionTitle>
      {saved.length ? (
        <View>
          {saved.map((it, i) => (
            <View key={it.id}>
              <MediaRow title={it.track.title} last={i === saved.length - 1 && open !== it.id} active={player.track?.id === it.id}
                subtitle={[it.track.subtitle.split(',')[0], it.track.licence, it.bytes ? bytesLabel(it.bytes) : '', (it.track as Track).duration ? fmt((it.track as Track).duration!) : '', it.exported ? 'exportada' : ''].filter(Boolean).join(', ')}
                left={<Cover uri={it.track.artwork} seed={it.track.title} width={48} radius={12} />}
                onPress={() => player.playQueue(withLocal(saved.map((x) => x.track)), i)} onLongPress={() => setOpen(open === it.id ? null : it.id)}
                right={<Button kind="ghost" label={open === it.id ? 'Fechar' : 'Opções'} onPress={() => setOpen(open === it.id ? null : it.id)} style={{ minHeight: 36, paddingHorizontal: 12 }} />} />
              {open === it.id && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>
                  <Button kind="ghost" label="Exportar para a pasta Música" onPress={() => act(exportToMusic(it.id), 'Cópia guardada na pasta escolhida.')} />
                  <Button kind="ghost" label="Transferir de novo" onPress={() => act(redownload(it.id), 'A transferir de novo.')} />
                  <Button kind="ghost" label="Apagar do telefone" onPress={() => { setOpen(null); act(removeDownload(it.id), 'Faixa apagada do telefone.'); }} />
                </View>
              )}
            </View>
          ))}
        </View>
      ) : <EmptyState title="Nada no telefone" hint="Nos três pontos de uma faixa com licença livre, escolha Transferir. Num álbum, use Transferir o álbum." action={{ label: 'Explorar o catálogo', onPress: () => go('audio', 'explorar') }} />}

      <SectionTitle>Opções</SectionTitle>
      <T size={15} weight="600">Transferir as favoritas sozinho</T>
      <Chips>
        <Chip label="Ligado" active={s.autoLiked} onPress={() => setDownloadSettings({ autoLiked: true })} />
        <Chip label="Desligado" active={!s.autoLiked} onPress={() => setDownloadSettings({ autoLiked: false })} />
      </Chips>
      <T size={15} weight="600">Transferências automáticas</T>
      <Chips>
        <Chip label="Só em Wi-Fi" active={s.wifiOnly} onPress={() => setDownloadSettings({ wifiOnly: true })} />
        <Chip label="Também com dados móveis" active={!s.wifiOnly} onPress={() => setDownloadSettings({ wifiOnly: false })} />
      </Chips>
      <T size={15} weight="600">Espaço máximo</T>
      <Chips>{LIMIT_OPTIONS.map((n) => <Chip key={n} label={limitLabel(n)} active={s.limitBytes === n} onPress={() => setDownloadSettings({ limitBytes: n })} />)}</Chips>
      <T size={15} weight="600">Ao mesmo tempo</T>
      <Chips>{[1, 2, 3].map((n) => <Chip key={n} label={`${n}`} active={s.parallel === n} onPress={() => setDownloadSettings({ parallel: n })} />)}</Chips>
      <Attribution>Os ficheiros ficam na pasta privada da app. Exportar copia para uma pasta do telefone que escolher; a licença de cada faixa continua a aplicar-se.</Attribution>
    </Screen>
  );
}
