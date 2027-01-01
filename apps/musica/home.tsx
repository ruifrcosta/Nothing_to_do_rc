import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { getJson } from '@nothing/core/http';
import { useResource, type ResourceState } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { getListenHistory, getSavedPositions, usePlayerState, type Track } from '@nothing/core/player';
import { Attribution, Button, Chip, Chips, EmptyState, ErrorState, Loading, Screen, SearchField, SectionTitle, SourceNote, T } from '@nothing/ui/componentes';
import { Cover, fmt, GenreTile, Grid, MediaRow, Shelf, Tile } from '@nothing/services/media/audioUi';
import { TrackRows, useLibrary } from './library';
import { erroComDica } from '@nothing/services/ui-apps/erro';
import { withLocal } from './downloads';
import { artistOf, distinctRecent, forYouSeeds, mergeTracks, rememberSearch } from '@nothing/core/playerLogic';
import { albumArt, albums, albumsUrl, author, books, firstOf, lang, lvUrl, podsUrl, type LvBook, type Pod } from './feeds';
import { ccmixter, ccmixterUrl, deezerSearch, deezerSearchAlbums, deezerSearchArtists, getJamendoKey, jamendo, LUSO_GENRES, SAMPLE_LABEL } from './sources';
import {
  GENRES, genreLabel, searchArtists, searchArtistsKey, searchKey, searchPlaylists, searchPlaylistsKey, searchTracks, trending, trendingKey,
  trendingPlaylists, trendingPlaylistsKey, type AudiusPlaylist, type AudiusTrack,
} from './audius';
import { tMusica } from './i18n';

/*
 * Início e Pesquisa da Música, ao jeito das apps de música: ouvir de novo, feito para si
 * (só com o histórico guardado no telefone), géneros com a lusofonia primeiro, e pesquisa
 * instantânea agrupada por faixas, artistas, álbuns e listas.
 */

/** Estado de uma secção. quiet: sem ligação a nenhuma fonte, o aviso único fica no topo e a secção não repete o erro. */
export function Status<T>({ r, label, quiet }: { r: ResourceState<T>; label: string; quiet?: boolean }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={label} />}
      {r.status === 'error' && !quiet && <ErrorState message={erroComDica(r.error, 'A fonte de música não respondeu.')} onRetry={r.reload} />}
    </>
  );
}

const plays = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} M audições` : n >= 1e3 ? `${Math.round(n / 1e3)} mil audições` : n ? `${n} audições` : '');

function PlaylistShelf({ items }: { items: AudiusPlaylist[] }) {
  const { go } = useNav();
  return (
    <Shelf>
      {items.map((p) => (
        <Tile key={p.id} title={p.name} subtitle={[p.by, p.count ? `${p.count} faixas` : ''].filter(Boolean).join(', ')} uri={p.artwork}
          onPress={() => go('audio', 'playlist', { id: p.id, name: p.name, by: p.by, art: p.artwork })} />
      ))}
    </Shelf>
  );
}

// ---- Feito para si

type Mix = { id: string; title: string; subtitle: string; art?: string; tracks: Track[] };

/** Misturas a partir do que se ouviu no telefone. Nada sai do telefone além das pesquisas às fontes. */
async function buildMixes(seeds: { artists: string[]; genres: string[] }): Promise<Mix[]> {
  const jobs: Promise<Mix | null>[] = [];
  for (const name of seeds.artists.slice(0, 2)) {
    jobs.push(searchTracks(name).then((list) => {
      const by = list.filter((t) => artistOf(t).toLowerCase() === name.toLowerCase());
      const rest = list.filter((t) => !by.includes(t));
      const tracks = [...by, ...rest].slice(0, 25);
      return tracks.length ? { id: `a:${name}`, title: `Mistura de ${name}`, get subtitle() { return tMusica('home.partir_ouve'); }, art: tracks[0].artwork, tracks } : null;
    }).catch(() => null));
  }
  for (const g of seeds.genres.slice(0, 1)) {
    jobs.push(trending(g).then((tracks) => (tracks.length ? { id: `g:${g}`, title: `${genreLabel(g) ?? g} para si`, get subtitle() { return tMusica('home.seu_genero_mais_ouvido'); }, art: tracks[0].artwork, tracks: tracks.slice(0, 25) } : null)).catch(() => null));
  }
  jobs.push(Promise.all([searchTracks('kizomba'), searchTracks('semba'), searchTracks('kuduro')]).then((ls) => {
    const tracks = mergeTracks(ls, 30);
    return tracks.length ? { id: 'luso', get title() { return tMusica('home.descobertas_angola'); }, get subtitle() { return tMusica('home.kizomba_semba_kuduro'); }, art: tracks[0].artwork, tracks } : null;
  }).catch(() => null));
  const out = (await Promise.all(jobs)).filter((m): m is Mix => !!m);
  if (!out.length) throw new Error('As fontes de música não responderam.');
  return out;
}

// ---- Início

export function HomeTab() {
  const { go } = useNav();
  const player = usePlayerState();
  const L = useLibrary();
  const [history, setHistory] = useState<Track[]>([]);
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [allGenres, setAllGenres] = useState(false);
  const [jamKey, setJamKey] = useState<string | null>(null);
  useEffect(() => { getJamendoKey().then(setJamKey).catch(() => setJamKey('')); }, []);
  useEffect(() => {
    getListenHistory().then(setHistory).catch(() => {});
    getSavedPositions().then(setPositions).catch(() => {});
  }, [player.track?.id]);

  const again = distinctRecent(history, 'track', 12);
  const longOnes = [...distinctRecent(history, 'podcast', 3), ...distinctRecent(history, 'book', 3), ...distinctRecent(history, 'story', 2)]
    .filter((t) => positions[t.id] && t.id !== player.track?.id).slice(0, 4);
  const seeds = useMemo(() => forYouSeeds(history, L.favs), [history, L.favs]);
  const seedKey = JSON.stringify(seeds);
  const mixes = useResource({ load: () => buildMixes(seeds), deps: [seedKey] });
  const hot = useResource({ load: () => trending(''), cacheUrl: trendingKey('') });
  const lists = useResource({ load: trendingPlaylists, cacheUrl: trendingPlaylistsKey });
  const free = useResource({ load: () => albums(''), cacheUrl: albumsUrl('') });
  const cc = useResource({ load: () => ccmixter(), cacheUrl: ccmixterUrl() });
  const jam = useResource({ load: () => jamendo({}), enabled: !!jamKey, deps: [jamKey] });
  const genres = allGenres ? [...LUSO_GENRES.map((g) => ({ id: g.id, label: g.label, luso: true })), ...GENRES.filter((g) => g.id).map((g) => ({ ...g, luso: false }))]
    : LUSO_GENRES.slice(0, 6).map((g) => ({ id: g.id, label: g.label, luso: true }));
  const playMix = (m: Mix) => { player.playQueue(withLocal(m.tracks), 0); go('audio', 'player'); };
  // Sem ligação a nenhuma fonte: um só aviso no topo, com as transferências à mão, em vez de um erro por secção.
  const offline = [hot, lists, free, cc].every((r) => r.status === 'error' && !r.data);
  const retryAll = () => { [hot, lists, free, cc, mixes].forEach((r) => r.reload()); if (jamKey) jam.reload(); };
  const hasSeeds = seeds.artists.length > 0 || seeds.genres.length > 0;

  return (
    <>
      {offline && (
        <ErrorState title={tMusica('home.sem_ligacao_fontes_musica')} message={tMusica('home.quando_ligacao_voltar_faixas')} onRetry={retryAll}>
          <Button kind="ghost" label={tMusica('home.abrir_transferencias')} onPress={() => go('audio', 'transferencias')} />
        </ErrorState>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button kind="ghost" label={tMusica('home.explorar_catalogo')} onPress={() => go('audio', 'explorar')} /></View>
        <View style={{ flex: 1 }}><Button kind="ghost" label={tMusica('home.transferencias')} onPress={() => go('audio', 'transferencias')} /></View>
      </View>
      {again.length > 0 && (
        <>
          <SectionTitle>{tMusica('home.ouvir_novo')}</SectionTitle>
          <Shelf>
            {again.map((t) => (
              <Tile key={t.id} title={t.title} subtitle={artistOf(t)} uri={t.artwork} active={player.track?.id === t.id} width={124}
                onPress={() => { player.playQueue(withLocal(again), again.indexOf(t)); go('audio', 'player'); }} />
            ))}
          </Shelf>
        </>
      )}

      {longOnes.length > 0 && (
        <>
          <SectionTitle>{tMusica('home.continuar_ouvir')}</SectionTitle>
          <View>
            {longOnes.map((x, i) => (
              <MediaRow key={x.id} title={x.title} subtitle={tMusica('home.parou', { subtitle: x.subtitle, v: fmt(positions[x.id]) })} last={i === longOnes.length - 1}
                left={<Cover uri={x.artwork} seed={x.title} width={48} radius={12} />} onPress={() => { player.play(withLocal([x])[0]); go('audio', 'player'); }} />
            ))}
          </View>
        </>
      )}

      {!(offline && !mixes.data) && <SectionTitle>{tMusica('home.feito_si')}</SectionTitle>}
      {!hasSeeds && !offline && <T size={14} muted>{tMusica('home.quanto_mais_ouvir_melhores')}</T>}
      {mixes.status === 'loading' && !mixes.data && <Loading label={tMusica('home.preparar_suas_misturas')} />}
      {mixes.status === 'error' && !offline && <ErrorState message={erroComDica(mixes.error, 'As fontes de música não responderam.')} onRetry={mixes.reload} />}
      {!!mixes.data?.length && (
        <Shelf>
          {mixes.data.map((m) => <Tile key={m.id} title={m.title} subtitle={`${m.tracks.length} faixas, ${m.subtitle.toLowerCase()}`} uri={m.art} width={152} onPress={() => playMix(m)} accessibilityLabel={tMusica('home.tocar', { mTitle: m.title })} />)}
        </Shelf>
      )}

      <SectionTitle action={<Button kind="ghost" label={allGenres ? tMusica('home.menos') : tMusica('home.todos')} onPress={() => setAllGenres(!allGenres)} style={{ minHeight: 36, paddingHorizontal: 16 }} />}>{tMusica('home.generos')}</SectionTitle>
      <Grid>
        {genres.map((g) => <GenreTile key={`${g.luso ? 'l' : 'g'}:${g.id}`} label={g.label} hint={g.luso && allGenres ? tMusica('home.lusofonia') : undefined} onPress={() => go('audio', 'genero', { id: g.id, luso: g.luso, label: g.label })} />)}
      </Grid>

      <SectionTitle action={hot.data?.length ? <Button kind="ghost" label={tMusica('home.tocar_tudo')} style={{ minHeight: 36, paddingHorizontal: 16 }} onPress={() => { player.playQueue(hot.data!, 0); go('audio', 'player'); }} /> : undefined}>
        {tMusica('home.alta_esta_semana')}</SectionTitle>
      <Status r={hot} label={tMusica('home.carregar_faixas_alta')} quiet={offline} />
      {!!hot.data?.length && <TrackRows tracks={hot.data.slice(0, 10)} numbered />}
      {hot.data && !hot.data.length && <T size={14} muted>{tMusica('home.audius_nao_tem_faixas')}</T>}

      <SectionTitle>{tMusica('home.listas_alta')}</SectionTitle>
      <Status r={lists} label={tMusica('home.carregar_listas')} quiet={offline} />
      {!!lists.data?.length && <PlaylistShelf items={lists.data.slice(0, 12)} />}

      <SectionTitle>{tMusica('home.albuns_musica_livre')}</SectionTitle>
      <Status r={free} label={tMusica('home.procurar_albuns_livres')} quiet={offline} />
      {!!free.data?.length && (
        <Shelf>
          {free.data.slice(0, 12).map((a) => <Tile key={a.identifier} title={a.title} subtitle={firstOf(a.creator) || tMusica('home.netlabel')} uri={albumArt(a.identifier)} onPress={() => go('audio', 'album', { id: a.identifier })} />)}
        </Shelf>
      )}

      {jamKey ? (
        <>
          <SectionTitle>{tMusica('home.jamendo_mais_ouvidas')}</SectionTitle>
          <Status r={jam} label={tMusica('home.abrir_jamendo')} />
          {!!jam.data?.length && <TrackRows tracks={jam.data.slice(0, 8)} />}
        </>
      ) : null}

      <SectionTitle>{tMusica('home.remisturas_livres_ccmixter')}</SectionTitle>
      <Status r={cc} label={tMusica('home.abrir_ccmixter')} quiet={offline} />
      {!!cc.data?.length && <TrackRows tracks={cc.data.slice(0, 6)} />}

      <SectionTitle>{tMusica('home.mais_ouvir')}</SectionTitle>
      <View>
        <MediaRow title={tMusica('home.podcasts')} subtitle={tMusica('home.episodios_feeds_publicos_cada')} left={<Cover seed="Podcasts" width={48} radius={12} />} onPress={() => go('audio', 'podcasts')} />
        <MediaRow title={tMusica('home.audiolivros')} subtitle={tMusica('home.dominio_publico_librivox')} left={<Cover seed="Audiolivros" width={48} radius={12} />} onPress={() => go('audio', 'livros', { kind: 'book' })} />
        <MediaRow title={tMusica('home.historias_criancas')} subtitle={tMusica('home.dominio_publico_librivox')} left={<Cover seed="Histórias" width={48} radius={12} />} onPress={() => go('audio', 'livros', { kind: 'story' })} />
        <MediaRow title={tMusica('home.tops_momento')} subtitle={tMusica('home.deezer', { SAMPLE_LABEL: SAMPLE_LABEL().toLowerCase() })} left={<Cover seed="Tops do momento" width={48} radius={12} />} onPress={() => go('audio', 'tops')} last={!!jamKey} />
        {!jamKey && <MediaRow title={tMusica('home.jamendo_musica_completa_licenca')} subtitle={tMusica('home.opcional_escreva_sua_chave')} left={<Cover seed="Jamendo" width={48} radius={12} />} onPress={() => go('audio', 'definicoes')} last />}
      </View>

      <Attribution>{tMusica('home.musica_completa_audius_publicada')}</Attribution>
    </>
  );
}

// ---- Pesquisa

const SEARCHES = 'audio:searches';

/** Dados guardados por versões antigas podem ter outra forma: só listas chegam aos ecrãs. */
function lista<T>(v: T[] | null | undefined): T[] { return Array.isArray(v) ? v : []; }

function SearchResults({ term }: { term: string }) {
  const { go } = useNav();
  const [more, setMore] = useState(false);
  const [jamKey, setJamKey] = useState<string | null>(null);
  useEffect(() => { getJamendoKey().then(setJamKey).catch(() => setJamKey('')); }, []);
  const au = useResource({ load: () => searchTracks(term), cacheUrl: searchKey(term), deps: [term] });
  const cc = useResource({ load: () => ccmixter('', term), cacheUrl: ccmixterUrl('', term), deps: [term] });
  const jam = useResource({ load: () => jamendo({ search: term }), deps: [term, jamKey], enabled: !!jamKey });
  const artists = useResource({ load: () => searchArtists(term), cacheUrl: searchArtistsKey(term), deps: [term] });
  const dzArtists = useResource({ load: () => deezerSearchArtists(term), deps: [term] });
  const ia = useResource({ load: () => albums(term), cacheUrl: albumsUrl(term), deps: [term] });
  const dzAlbums = useResource({ load: () => deezerSearchAlbums(term), deps: [term] });
  const lists = useResource({ load: () => searchPlaylists(term), cacheUrl: searchPlaylistsKey(term), deps: [term] });
  const dz = useResource({ load: () => deezerSearch(term), deps: [term] });

  const tracks = mergeTracks([lista(au.data), lista(jam.data), lista(cc.data)], 40);
  const loading = [au, cc, artists, ia, lists].some((r) => r.status === 'loading' && !r.data);
  const anything = tracks.length || lista(artists.data).length || lista(dzArtists.data).length || lista(ia.data).length || lista(dzAlbums.data).length || lista(lists.data).length || lista(dz.data).length;

  return (
    <>
      {loading && !anything && <Loading label={tMusica('home.procurar', { term })} />}

      {tracks.length > 0 && (
        <>
          <SectionTitle action={tracks.length > 8 ? <Button kind="ghost" label={more ? tMusica('home.menos') : tMusica('home.ver_mais')} style={{ minHeight: 36, paddingHorizontal: 16 }} onPress={() => setMore(!more)} /> : undefined}>{tMusica('home.faixas_completas')}</SectionTitle>
          <TrackRows tracks={tracks.slice(0, more ? 40 : 8)} />
          <Button kind="ghost" label={tMusica('home.todas_faixas_todas_fontes')} onPress={() => go('audio', 'cfaixas', { q: term })} />
        </>
      )}

      {(!!lista(artists.data).length || !!lista(dzArtists.data).length) && (
        <>
          <SectionTitle>{tMusica('home.artistas')}</SectionTitle>
          <Shelf>
            {(lista(artists.data)).slice(0, 8).map((a) => (
              <Tile key={`au:${a.id}`} round width={104} title={a.name} subtitle={`${a.tracks} faixas`} uri={a.artwork} onPress={() => go('audio', 'artist', { id: a.id, name: a.name })} />
            ))}
            {(lista(dzArtists.data)).slice(0, 6).map((a) => (
              <Tile key={`dz:${a.id}`} round width={104} title={a.title} subtitle={tMusica('home.amostras_deezer')} uri={a.artwork} onPress={() => go('audio', 'dzartist', { id: a.id, name: a.title })} />
            ))}
          </Shelf>
        </>
      )}

      {(!!lista(ia.data).length || !!lista(dzAlbums.data).length) && (
        <>
          <SectionTitle>{tMusica('home.albuns')}</SectionTitle>
          <Shelf>
            {(lista(ia.data)).slice(0, 8).map((a) => (
              <Tile key={`ia:${a.identifier}`} title={a.title} subtitle={tMusica('home.livre', { v: firstOf(a.creator) || tMusica('home.netlabel') })} uri={albumArt(a.identifier)} onPress={() => go('audio', 'album', { id: a.identifier })} />
            ))}
            {(lista(dzAlbums.data)).slice(0, 6).map((a) => (
              <Tile key={`dz:${a.id}`} title={a.title} subtitle={tMusica('home.amostras', { subtitle: a.subtitle })} uri={a.artwork} onPress={() => go('audio', 'dzalbum', { id: a.id, title: a.title })} />
            ))}
          </Shelf>
        </>
      )}

      {!!lista(lists.data).length && (
        <>
          <SectionTitle>{tMusica('home.listas')}</SectionTitle>
          <PlaylistShelf items={lista(lists.data).slice(0, 10)} />
        </>
      )}

      {!!lista(dz.data).length && (
        <>
          <SectionTitle>{tMusica('home.deezer', { SAMPLE_LABEL: SAMPLE_LABEL().toLowerCase() })}</SectionTitle>
          <TrackRows tracks={lista(dz.data).slice(0, 6)} />
        </>
      )}

      {!loading && !anything && (
        <EmptyState title={tMusica('home.nada_encontrado')} hint={tMusica('home.fontes_nao_tem_resultados', { term })} action={{ get label() { return tMusica('home.tentar_novo'); }, onPress: () => { au.reload(); artists.reload(); ia.reload(); lists.reload(); dz.reload(); } }} />
      )}
      {au.status === 'error' && !au.data && <ErrorState message={tMusica('home.audius_nao_respondeu_outras', { v: au.error ?? '' })} onRetry={au.reload} />}
    </>
  );
}

/** Pesquisa instantânea: começa a procurar quando a pessoa pára de escrever. */
export function SearchTab() {
  const { go } = useNav();
  const [term, setTerm] = useRouteState<string>('musicaTerm', '');
  const [q, setQ] = useState(term);
  const [recent, setRecent] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { load<string[]>(SEARCHES, []).then((v) => setRecent(Array.isArray(v) ? v : [])).catch(() => {}); }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // Guarda o termo nas pesquisas recentes quando fica parado uns segundos.
  useEffect(() => {
    if (term.trim().length < 3) return;
    const t = setTimeout(() => setRecent((cur) => { const n = rememberSearch(cur, term); save(SEARCHES, n); return n; }), 2500);
    return () => clearTimeout(t);
  }, [term]);
  const onType = (v: string) => {
    setQ(v);
    if (timer.current) clearTimeout(timer.current);
    const clean = v.trim();
    if (!clean) { setTerm(''); return; }
    if (clean.length < 2) return;
    timer.current = setTimeout(() => setTerm(clean), 400);
  };
  const pick = (v: string) => { setQ(v); setTerm(v); };
  return (
    <>
      <SearchField placeholder={tMusica('home.faixas_artistas_albuns_ou')} value={q} onChangeText={onType} onSubmit={(v) => { if (timer.current) clearTimeout(timer.current); setTerm(v); }} />
      {term ? <SearchResults term={term} /> : (
        <>
          {recent.length > 0 && (
            <>
              <SectionTitle action={<Button kind="ghost" label={tMusica('home.limpar')} style={{ minHeight: 36, paddingHorizontal: 16 }} onPress={() => { setRecent([]); save(SEARCHES, []); }} />}>{tMusica('home.pesquisas_recentes')}</SectionTitle>
              <View>{recent.map((r, i) => <MediaRow key={r} title={r} last={i === recent.length - 1} onPress={() => pick(r)} />)}</View>
            </>
          )}
          <Button kind="ghost" label={tMusica('home.explorar_estado_espirito_tops')} onPress={() => go('audio', 'explorar')} />
          <SectionTitle>{tMusica('home.explorar_genero')}</SectionTitle>
          <Grid>
            {LUSO_GENRES.map((g) => <GenreTile key={`l:${g.id}`} label={g.label} hint={tMusica('home.lusofonia')} onPress={() => go('audio', 'genero', { id: g.id, luso: true, label: g.label })} />)}
            {GENRES.filter((g) => g.id).map((g) => <GenreTile key={`g:${g.id}`} label={g.label} onPress={() => go('audio', 'genero', { id: g.id, luso: false, label: g.label })} />)}
          </Grid>
        </>
      )}
    </>
  );
}

// ---- Género

export function GenreScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const player = usePlayerState();
  const luso = params.luso === true || params.luso === 'true';
  const id = String(params.id ?? '');
  const g = luso ? LUSO_GENRES.find((x) => x.id === id) : undefined;
  const label = String(params.label ?? g?.label ?? genreLabel(id) ?? 'Género');
  const [jamKey, setJamKey] = useState<string | null>(null);
  useEffect(() => { getJamendoKey().then(setJamKey).catch(() => setJamKey('')); }, []);
  const au = useResource<AudiusTrack[]>({ load: () => (g ? searchTracks(g.audius) : trending(id)), cacheUrl: g ? searchKey(g.audius) : trendingKey(id), deps: [id, luso] });
  const cc = useResource({ load: () => ccmixter(g?.cc ?? id.toLowerCase().replace(/[^a-z]+/g, '_')), cacheUrl: ccmixterUrl(g?.cc ?? id.toLowerCase().replace(/[^a-z]+/g, '_')), deps: [id] });
  const jam = useResource({ load: () => jamendo({ tags: g?.jamendo ?? id.toLowerCase() }), deps: [id, jamKey], enabled: !!jamKey });
  const dz = useResource({ load: () => deezerSearch(g?.deezer ?? id), deps: [id], enabled: luso });
  const full = mergeTracks([au.data ?? [], jam.data ?? [], cc.data ?? []], 60);
  const reload = () => { au.reload(); cc.reload(); jam.reload(); dz.reload(); };
  return (
    <Screen title={label} onRefresh={reload} refreshing={au.status === 'loading' && !!au.data}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {full.length > 0 && <Button kind="accent" label={tMusica('home.tocar_tudo')} onPress={() => { player.playQueue(withLocal(full), 0); go('audio', 'player'); }} />}
        {full.length > 1 && <Button kind="ghost" label={tMusica('home.misturar')} onPress={() => { const s = full.slice().sort(() => Math.random() - 0.5); player.playQueue(withLocal(s), 0); go('audio', 'player'); }} />}
      </View>
      <SectionTitle>{tMusica('home.faixas_completas')}</SectionTitle>
      <Status r={au} label={tMusica('home.procurar_faixas')} />
      {full.length > 0 && <TrackRows tracks={full} />}
      {au.data && !full.length && <EmptyState title={tMusica('home.sem_faixas_deste_genero')} hint={tMusica('home.fontes_livres_nao_devolveram')} />}
      {!!dz.data?.length && (
        <>
          <SectionTitle>{tMusica('home.mais_ouvidas_deezer', { SAMPLE_LABEL: SAMPLE_LABEL().toLowerCase() })}</SectionTitle>
          <TrackRows tracks={dz.data.slice(0, 12)} />
        </>
      )}
      <Attribution>{tMusica('home.audius_ccmixter_jamendo_chave')}</Attribution>
    </Screen>
  );
}

// ---- Podcasts

const POD_TOPICS = ['Angola', 'Tecnologia', 'Negócios', 'Fé', 'Saúde', 'Histórias', 'Desporto', 'Educação'];

export function PodcastsScreen() {
  const { go } = useNav();
  const [term, setTerm] = useRouteState<string>('podTerm', '');
  const [q, setQ] = useState(term);
  const r = useResource({ load: () => getJson<{ results?: Pod[] }>(podsUrl(term), { ttlMs: 6 * 3600000 }).then((x) => (x.results ?? []).filter((p) => p.feedUrl)), cacheUrl: podsUrl(term), deps: [term] });
  return (
    <Screen title={tMusica('home.podcasts')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <SearchField placeholder={tMusica('home.procurar_podcast')} value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>{POD_TOPICS.map((c) => <Chip key={c} label={c} active={(term || 'Angola') === c} onPress={() => { setQ(''); setTerm(c); }} />)}</Chips>
      <Status r={r} label={tMusica('home.procurar_podcasts')} />
      {!!r.data?.length && (
        <View>
          {r.data.map((p, i, arr) => (
            <MediaRow key={p.collectionId} title={p.collectionName} subtitle={p.artistName} last={i === arr.length - 1}
              left={<Cover uri={p.artworkUrl600} seed={p.collectionName} width={56} radius={14} />}
              onPress={() => go('audio', 'podcast', { feed: p.feedUrl, name: p.collectionName, by: p.artistName, art: p.artworkUrl600 })} />
          ))}
        </View>
      )}
      {r.data && !r.data.length && (
        <EmptyState title={tMusica('home.nenhum_podcast_encontrado')} hint={tMusica('home.nao_ha_podcasts_experimente', { v: term || tMusica('home.angola') })} action={{ get label() { return tMusica('home.ver_podcasts_angola'); }, onPress: () => { setQ(''); setTerm(''); } }} />
      )}
      <Attribution>{tMusica('home.directorio_itunes_search_cada')}</Attribution>
    </Screen>
  );
}

// ---- Audiolivros e histórias

const STORY_GENRE = "Children's Fiction";

export function BooksScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const kind: 'book' | 'story' = params.kind === 'story' ? 'story' : 'book';
  const [term, setTerm] = useRouteState<string>('bookTerm', '');
  const [q, setQ] = useState(term);
  const [pt, setPt] = useRouteState<boolean>('bookPt', false);
  const p: Record<string, string> = { ...(kind === 'story' ? { genre: STORY_GENRE } : {}), ...(term ? { title: `^${term}` } : {}), ...(pt ? { language: 'Portuguese' } : {}) };
  const r = useResource<LvBook[]>({ load: () => books(p), cacheUrl: lvUrl(p), deps: [term, kind, pt] });
  return (
    <Screen title={kind === 'story' ? tMusica('home.historias') : tMusica('home.audiolivros')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <SearchField placeholder={kind === 'story' ? tMusica('home.procurar_historia_pelo_titulo') : tMusica('home.procurar_audiolivro_pelo_titulo')} value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>
        <Chip label={tMusica('home.todas_linguas')} active={!pt} onPress={() => setPt(false)} />
        <Chip label={tMusica('home.portugues')} active={pt} onPress={() => setPt(true)} />
      </Chips>
      <Status r={r} label={tMusica('home.procurar_librivox')} />
      {!!r.data?.length && (
        <View>
          {r.data.map((b, i, arr) => (
            <MediaRow key={b.id} title={b.title} subtitle={[author(b), lang(b.language), b.totaltime].filter(Boolean).join(', ')} last={i === arr.length - 1}
              left={<Cover seed={b.title} width={48} radius={12} />} onPress={() => go('audio', 'livro', { id: b.id, kind })} />
          ))}
        </View>
      )}
      {r.data && !r.data.length && (
        <EmptyState title={tMusica('home.sem_resultados')} hint={term ? tMusica('home.nenhum_titulo_comeca_librivox', { term }) : tMusica('home.librivox_nao_devolveu_titulos')}
          action={term ? { get label() { return tMusica('home.limpar_pesquisa'); }, onPress: () => { setQ(''); setTerm(''); } } : pt ? { get label() { return tMusica('home.ver_todas_linguas'); }, onPress: () => setPt(false) } : { get label() { return tMusica('home.tentar_novo'); }, onPress: r.reload }} />
      )}
      <Attribution>{tMusica('home.audiolivros_dominio_publico_lidos')}</Attribution>
    </Screen>
  );
}

export { plays };
