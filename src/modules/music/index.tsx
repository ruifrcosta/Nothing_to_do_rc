import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { useResource } from '../../core/useResource';
import { usePlayer, type Track } from '../../core/player';
import { useNav } from '../../core/nav';
import { load, save } from '../../core/storage';
import { useTheme } from '../../core/theme';
import { Attribution, Card, Chip, Chips, DotArt, EmptyState, ErrorState, IconButton, Loading, Row, Screen, SearchField, SourceNote, T, tap } from '../../ui/kit';

// Radio Browser: sem chave, dados das estações em domínio público, pede User-Agent próprio.
// Cada estação publica o seu próprio stream; o NOTHING só o reproduz.
const RB = 'https://all.api.radio-browser.info/json';

type Station = { stationuuid: string; name: string; url_resolved: string; tags: string; country: string; codec: string; bitrate: number; homepage: string };

const FILTERS = [
  { id: 'AO', label: 'Angola', q: { countrycode: 'AO' } },
  { id: 'PT', label: 'Portugal', q: { countrycode: 'PT' } },
  { id: 'BR', label: 'Brasil', q: { countrycode: 'BR' } },
  { id: 'kizomba', label: 'Kizomba', q: { tag: 'kizomba' } },
  { id: 'gospel', label: 'Gospel', q: { tag: 'gospel' } },
  { id: 'jazz', label: 'Jazz', q: { tag: 'jazz' } },
  { id: 'news', label: 'Informação', q: { tag: 'news' } },
  { id: 'top', label: 'Mais ouvidas', q: {} },
];

const stationsUrl = (q: Record<string, string>, limit = 40) =>
  `${RB}/stations/search?${qs({ ...q, hidebroken: 'true', order: 'clickcount', reverse: 'true', limit })}`;

export async function searchStations(q: Record<string, string>, limit?: number): Promise<Station[]> {
  const list = await getJson<Station[]>(stationsUrl(q, limit), { ttlMs: 10 * 60000 });
  return list.filter((s) => s.url_resolved?.startsWith('https://') || s.url_resolved?.startsWith('http://'));
}

export const toTrack = (s: Station): Track => ({ id: s.stationuuid, title: s.name.trim(), subtitle: [s.country, ...(s.tags?.split(',').slice(0, 2) ?? [])].filter(Boolean).join(', '), uri: s.url_resolved, kind: 'radio', homepage: s.homepage });

// Conta a audição, como o Radio Browser pede às apps clientes.
const countClick = (id: string) => getJson(`${RB}/url/${id}`, { ttlMs: 0, retries: 0 }).catch(() => {});

const FAVS = 'favs';

/** Estações favoritas, guardadas no telefone para abrir sem rede. */
function useFavourites() {
  const [favs, setFavs] = useState<Station[]>([]);
  useEffect(() => { load<Station[]>('music:favs', []).then(setFavs); }, []);
  const toggle = useCallback((st: Station) => {
    setFavs((cur) => {
      const next = cur.some((x) => x.stationuuid === st.stationuuid) ? cur.filter((x) => x.stationuuid !== st.stationuuid) : [st, ...cur];
      save('music:favs', next);
      return next;
    });
  }, []);
  return { favs, toggle, isFav: (id: string) => favs.some((x) => x.stationuuid === id) };
}

const playStation = (player: ReturnType<typeof usePlayer>, st: Station) => { player.play(toTrack(st)); countClick(st.stationuuid); };

function FavMark({ on }: { on: boolean }) {
  const { theme } = useTheme();
  return <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: on ? '#FFFFFF' : theme.ink, backgroundColor: on ? '#FFFFFF' : 'transparent' }} />;
}

function StationList({ stations, isFav, toggleFav }: { stations: Station[]; isFav: (id: string) => boolean; toggleFav: (s: Station) => void }) {
  const player = usePlayer();
  return (
    <View>
      {stations.map((s) => {
        const fav = isFav(s.stationuuid);
        const name = s.name.trim();
        return (
          <Row key={s.stationuuid} left={<DotArt seed={s.name} size={44} dots={5} />} title={name} subtitle={[s.country, s.codec && `${s.codec} ${s.bitrate || ''}`.trim()].filter(Boolean).join(', ')}
            right={(
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T size={13} weight="600">{player.track?.id === s.stationuuid && player.playing ? 'A tocar' : 'Ouvir'}</T>
                <IconButton label={fav ? `Tirar ${name} das favoritas` : `Guardar ${name} nas favoritas`} active={fav} onPress={() => toggleFav(s)} size={40}>
                  <FavMark on={fav} />
                </IconButton>
              </View>
            )}
            onPress={() => playStation(player, s)}
            onLongPress={() => toggleFav(s)} />
        );
      })}
    </View>
  );
}

function MusicHome({ params }: ScreenProps) {
  const { setParams } = useNav();
  const player = usePlayer();
  const { favs, toggle, isFav } = useFavourites();
  const [filterId, setFilterIdState] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');

  // Último filtro escolhido; até ser lido, não se pede nada à rede.
  useEffect(() => { load<string>('music:filter', FILTERS[0].id).then((id) => setFilterIdState(id === FAVS || FILTERS.some((f) => f.id === id) ? id : FILTERS[0].id)); }, []);
  const setFilter = (id: string) => { setFilterIdState(id); save('music:filter', id); };

  // Resultado da pesquisa global: toca a estação ao abrir, uma só vez.
  useEffect(() => {
    const st = params.station as Station | undefined;
    if (st?.stationuuid && st.url_resolved) {
      playStation(player, st);
      setParams({ station: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filter = FILTERS.find((f) => f.id === filterId) ?? FILTERS[0];
  const showFavs = !query && filterId === FAVS;
  const q2: Record<string, string> = query ? { name: query } : (filter.q as Record<string, string>);
  const r = useResource({ load: () => searchStations(q2), cacheUrl: stationsUrl(q2), deps: [filter.id, query], enabled: filterId !== null && !showFavs });
  const list = showFavs ? favs : r.data;

  return (
    <Screen title="Rádio" onRefresh={showFavs ? undefined : r.reload} refreshing={!showFavs && r.status === 'loading' && !!r.data}>
      <SearchField placeholder="Procurar rádio pelo nome" value={q} onChangeText={setQ} onSubmit={setQuery} />
      <Chips>
        <Chip label="Favoritas" active={showFavs} onPress={() => { setQuery(''); setQ(''); setFilter(FAVS); }} />
        {FILTERS.map((f) => <Chip key={f.id} label={f.label} active={!query && f.id === filterId} onPress={() => { setQuery(''); setQ(''); setFilter(f.id); }} />)}
      </Chips>
      {!showFavs && (
        <>
          <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
          {(filterId === null || (r.status === 'loading' && !r.data)) && <Loading label="A sintonizar" />}
          {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
        </>
      )}
      {list && list.length > 0 && <StationList stations={list} isFav={isFav} toggleFav={toggle} />}
      {showFavs && !favs.length && (
        <EmptyState title="Ainda sem favoritas" hint="Toque no círculo ao lado de uma estação, ou mantenha-a premida, para a guardar aqui." action={{ label: 'Ver rádios de Angola', onPress: () => setFilter(FILTERS[0].id) }} />
      )}
      {!showFavs && r.data && !r.data.length && (
        <EmptyState title="Nenhuma estação encontrada" hint={query ? `Não há estações com o nome "${query}". Experimente outro nome.` : 'Esta lista está vazia de momento. Escolha outro filtro.'} action={query ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setQuery(''); } } : undefined} />
      )}
      {player.error && player.track?.kind === 'radio' && (
        <ErrorState message={`${player.error} A estação pode estar fora do ar. Tente de novo ou escolha outra.`} onRetry={() => player.track && player.play(player.track)} />
      )}

      <Attribution>Rádios: Radio Browser (dados de domínio público). Cada estação transmite o seu próprio sinal.</Attribution>
    </Screen>
  );
}

function NowPlayingCard() {
  const { go } = useNav();
  const player = usePlayer();
  const top = useResource({ load: () => searchStations({ countrycode: 'AO' }, 3), cacheUrl: stationsUrl({ countrycode: 'AO' }, 3) });
  return (
    <Card onPress={() => go('music')}>
      <T size={12} muted weight="600">Rádios de Angola</T>
      {top.data?.slice(0, 3).map((s) => (
        <Pressable key={s.stationuuid} onPress={() => { tap(); playStation(player, s); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Ouvir ${s.name.trim()}`}>
          <T size={16} numberOfLines={1} style={{ marginTop: 6 }}>{s.name.trim()}</T>
        </Pressable>
      ))}
      {!top.data && <T size={15} muted style={{ marginTop: 6 }}>{top.status === 'loading' ? 'A sintonizar' : 'Abra para procurar estações'}</T>}
    </Card>
  );
}

registerModule({
  id: 'music',
  title: 'Rádio',
  glyph: 'R',
  tagline: 'Rádios de Angola e do mundo',
  order: 2,
  screens: { index: MusicHome },
  HomeCard: NowPlayingCard,
  search: async (q) =>
    (await searchStations({ name: q }, 5)).map((s) => ({ id: s.stationuuid, moduleId: 'music', title: s.name.trim(), subtitle: `Rádio, ${s.country}`, screen: 'index', params: { station: s } })),
  sources: [
    { name: 'Radio Browser', url: 'https://api.radio-browser.info/', licence: 'Sem chave; dados de domínio público; User-Agent próprio' },
  ],
});
