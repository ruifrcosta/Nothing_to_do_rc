import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { useResource, type ResourceState } from '../../core/useResource';
import { usePlayer, type Track } from '../../core/player';
import { useNav, useRouteState } from '../../core/nav';
import { load, save } from '../../core/storage';
import { useTheme } from '../../core/theme';
import { Attribution, Button, Card, Chip, Chips, EmptyState, ErrorState, IconButton, Loading, Screen, SearchField, SectionTitle, SourceNote, T } from '../../ui/kit';
import { Cover, Hero, MediaRow, NowDot, PlayButton } from '../audio/ui';

// Radio Browser: sem chave, dados das estações em domínio público, pede User-Agent próprio.
// Cada estação publica o seu próprio stream; o NOTHING só o reproduz.
const RB = 'https://all.api.radio-browser.info/json';

type Station = { stationuuid: string; name: string; url_resolved: string; tags: string; country: string; countrycode?: string; codec: string; bitrate: number; homepage: string; favicon?: string };

const COUNTRY: Record<string, string> = {
  AO: 'Angola', PT: 'Portugal', BR: 'Brasil', MZ: 'Moçambique', CV: 'Cabo Verde', ST: 'São Tomé e Príncipe', GW: 'Guiné-Bissau', TL: 'Timor-Leste',
  ZA: 'África do Sul', NA: 'Namíbia', CD: 'RD Congo', CG: 'Congo', NG: 'Nigéria', GH: 'Gana', KE: 'Quénia', SN: 'Senegal', CI: 'Costa do Marfim',
  US: 'Estados Unidos', CA: 'Canadá', GB: 'Reino Unido', IE: 'Irlanda', FR: 'França', ES: 'Espanha', DE: 'Alemanha', IT: 'Itália', NL: 'Países Baixos',
  BE: 'Bélgica', CH: 'Suíça', AT: 'Áustria', LU: 'Luxemburgo', PL: 'Polónia', GR: 'Grécia', MX: 'México', AR: 'Argentina', CO: 'Colômbia', CU: 'Cuba', JM: 'Jamaica',
};
const countryName = (s: Station) => (s.countrycode && COUNTRY[s.countrycode.toUpperCase()]) || s.country || '';
const logo = (s: Station) => (s.favicon?.startsWith('https://') ? s.favicon : undefined);

const GENRES = [
  { id: 'kizomba', label: 'Kizomba' },
  { id: 'semba', label: 'Semba' },
  { id: 'kuduro', label: 'Kuduro' },
  { id: 'fado', label: 'Fado' },
  { id: 'mpb', label: 'MPB' },
  { id: 'afrobeats', label: 'Afrobeats' },
  { id: 'gospel', label: 'Gospel' },
  { id: 'news', label: 'Informação' },
  { id: 'sports', label: 'Desporto' },
  { id: 'pop', label: 'Pop' },
  { id: 'hiphop', label: 'Hip-hop' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'classical', label: 'Clássica' },
  { id: 'talk', label: 'Programas falados' },
];
const PLACES = [{ id: 'BR', label: 'Brasil' }, { id: 'MZ', label: 'Moçambique' }, { id: 'CV', label: 'Cabo Verde' }, { id: 'ST', label: 'São Tomé e Príncipe' }, { id: 'GW', label: 'Guiné-Bissau' }];
const TOP = { id: 'top', label: 'Mais ouvidas no mundo' };

const stationsUrl = (q: Record<string, string>, limit = 40) =>
  `${RB}/stations/search?${qs({ ...q, hidebroken: 'true', order: 'clickcount', reverse: 'true', limit })}`;

export async function searchStations(q: Record<string, string>, limit?: number): Promise<Station[]> {
  const list = await getJson<Station[]>(stationsUrl(q, limit), { ttlMs: 10 * 60000 });
  return (Array.isArray(list) ? list : []).filter((s) => s?.stationuuid && (s.url_resolved?.startsWith('https://') || s.url_resolved?.startsWith('http://')));
}

export const toTrack = (s: Station): Track => ({
  id: s.stationuuid, title: s.name.trim(), subtitle: ['Rádio', countryName(s)].filter(Boolean).join(', '), uri: s.url_resolved, kind: 'radio',
  homepage: s.homepage || undefined, artwork: logo(s),
});

// Conta a audição, como o Radio Browser pede às apps clientes.
const countClick = (id: string) => getJson(`${RB}/url/${id}`, { ttlMs: 0, retries: 0 }).catch(() => {});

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

function StationList({ stations, isFav, toggleFav, showCountry = true }: { stations: Station[]; isFav: (id: string) => boolean; toggleFav: (s: Station) => void; showCountry?: boolean }) {
  const player = usePlayer();
  return (
    <View>
      {stations.map((s, i) => {
        const fav = isFav(s.stationuuid);
        const name = s.name.trim();
        const now = player.track?.id === s.stationuuid;
        const quality = s.bitrate ? `${s.bitrate} kbps` : '';
        return (
          <MediaRow key={s.stationuuid} title={name} subtitle={[showCountry ? countryName(s) : '', quality].filter(Boolean).join(', ') || 'Rádio'} active={now} last={i === stations.length - 1}
            left={<Cover uri={logo(s)} seed={name} width={48} radius={12} />}
            right={(
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {now && <NowDot />}
                <IconButton label={fav ? `Tirar ${name} das favoritas` : `Guardar ${name} nas favoritas`} active={fav} onPress={() => toggleFav(s)} size={40}>
                  <FavMark on={fav} />
                </IconButton>
              </View>
            )}
            accessibilityLabel={`${now && player.playing ? 'A tocar' : 'Ouvir'} ${name}`}
            onPress={() => playStation(player, s)}
            onLongPress={() => toggleFav(s)} />
        );
      })}
    </View>
  );
}

function Status<T>({ r }: { r: ResourceState<T> }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label="A sintonizar" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? ''} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
    </>
  );
}

const DEFAULT = 'destaques';
const isGenre = (id: string | null) => GENRES.some((g) => g.id === id);
const isPlace = (id: string | null) => PLACES.some((p) => p.id === id);

function MusicHome({ params }: ScreenProps) {
  const { go, setParams } = useNav();
  const player = usePlayer();
  const { favs, toggle, isFav } = useFavourites();
  const [filterId, setFilterIdState] = useState<string | null>(null);
  const [term, setTerm] = useRouteState<string>('term', '');
  const [q, setQ] = useState(term);

  // Último filtro escolhido; até ser lido, não se pede nada à rede.
  useEffect(() => {
    load<string>('music:filter', DEFAULT).then((id) => setFilterIdState(isGenre(id) || isPlace(id) || id === TOP.id ? id : DEFAULT));
  }, []);
  const setFilter = (id: string) => { setFilterIdState(id); save('music:filter', id); setQ(''); setTerm(''); };

  // Resultado da pesquisa global: toca a estação ao abrir, uma só vez.
  useEffect(() => {
    const st = params.station as Station | undefined;
    if (st?.stationuuid && st.url_resolved) {
      playStation(player, st);
      setParams({ station: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ready = filterId !== null;
  const home = !term && filterId === DEFAULT;
  const listQ: Record<string, string> | null = term ? { name: term }
    : filterId === TOP.id ? {}
      : isGenre(filterId) ? { tag: filterId! }
        : isPlace(filterId) ? { countrycode: filterId! } : null;
  const listKey = JSON.stringify(listQ);
  const ao = useResource({ load: () => searchStations({ countrycode: 'AO' }, 20), cacheUrl: stationsUrl({ countrycode: 'AO' }, 20), enabled: ready && home });
  const pt = useResource({ load: () => searchStations({ countrycode: 'PT' }, 15), cacheUrl: stationsUrl({ countrycode: 'PT' }, 15), enabled: ready && home });
  const list = useResource({ load: () => searchStations(listQ ?? {}), cacheUrl: stationsUrl(listQ ?? {}), deps: [listKey], enabled: ready && !home && !!listQ });
  const reload = () => { if (home) { ao.reload(); pt.reload(); } else list.reload(); };
  const refreshing = home ? ao.status === 'loading' && !!ao.data : list.status === 'loading' && !!list.data;

  const t = player.track?.kind === 'radio' ? player.track : null;
  const pick = favs[0] ?? ao.data?.[0];
  const label = term ? `Resultados para "${term}"` : [...GENRES, ...PLACES, TOP].find((f) => f.id === filterId)?.label ?? '';

  return (
    <Screen title="Rádio" onRefresh={reload} refreshing={refreshing}>
      {t ? (
        <Hero label={player.playing ? 'A tocar agora' : 'Em pausa'} title={t.title} subtitle={t.subtitle} art={<Cover uri={t.artwork} seed={t.title} width={96} radius={20} />}
          onPress={() => go('audio', 'player')} accessibilityLabel={`${t.title}. Abrir o leitor`}>
          <PlayButton playing={player.playing} label={player.playing ? 'Pausa' : 'Continuar'} onPress={player.toggle} />
          <Button kind="ghost" label="Abrir o leitor" onPress={() => go('audio', 'player')} />
        </Hero>
      ) : pick ? (
        <Hero label={favs[0] ? 'A sua favorita' : 'Em destaque'} title={pick.name.trim()} subtitle={['Rádio', countryName(pick)].filter(Boolean).join(', ')}
          art={<Cover uri={logo(pick)} seed={pick.name} width={96} radius={20} />}>
          <PlayButton playing={false} label={`Ouvir ${pick.name.trim()}`} onPress={() => playStation(player, pick)} />
        </Hero>
      ) : null}

      <SearchField placeholder="Procurar rádio pelo nome" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>
        <Chip label="Destaques" active={!term && filterId === DEFAULT} onPress={() => setFilter(DEFAULT)} />
        {GENRES.map((g) => <Chip key={g.id} label={g.label} active={!term && filterId === g.id} onPress={() => setFilter(g.id)} />)}
        {PLACES.map((p) => <Chip key={p.id} label={p.label} active={!term && filterId === p.id} onPress={() => setFilter(p.id)} />)}
        <Chip label={TOP.label} active={!term && filterId === TOP.id} onPress={() => setFilter(TOP.id)} />
      </Chips>

      {!ready && <Loading label="A sintonizar" />}

      {home && (
        <>
          <SectionTitle>Favoritas</SectionTitle>
          {favs.length ? <StationList stations={favs} isFav={isFav} toggleFav={toggle} /> : (
            <T size={14} muted>Toque no círculo ao lado de uma estação, ou mantenha-a premida, para a guardar aqui.</T>
          )}
          <SectionTitle>Angola</SectionTitle>
          <Status r={ao} />
          {!!ao.data?.length && <StationList stations={ao.data} isFav={isFav} toggleFav={toggle} showCountry={false} />}
          {ao.data && !ao.data.length && <T size={14} muted>Sem estações de Angola disponíveis agora.</T>}
          <SectionTitle>Portugal</SectionTitle>
          <Status r={pt} />
          {!!pt.data?.length && <StationList stations={pt.data} isFav={isFav} toggleFav={toggle} showCountry={false} />}
          {pt.data && !pt.data.length && <T size={14} muted>Sem estações de Portugal disponíveis agora.</T>}
        </>
      )}

      {ready && !home && (
        <>
          <SectionTitle>{label}</SectionTitle>
          <Status r={list} />
          {!!list.data?.length && <StationList stations={list.data} isFav={isFav} toggleFav={toggle} showCountry={!!term || !isPlace(filterId)} />}
          {list.data && !list.data.length && (
            <EmptyState title="Nenhuma estação encontrada" hint={term ? `Não há estações com o nome "${term}". Experimente outro nome.` : 'Esta lista está vazia de momento. Escolha outro filtro.'}
              action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : { label: 'Ver destaques', onPress: () => setFilter(DEFAULT) }} />
          )}
        </>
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
    <Card onPress={() => go('music')} accessibilityLabel="Abrir a Rádio">
      <T size={13} muted weight="600">Rádios de Angola</T>
      <View style={{ marginTop: 4 }}>
        {top.data?.slice(0, 3).map((s, i, arr) => (
          <MediaRow key={s.stationuuid} title={s.name.trim()} active={player.track?.id === s.stationuuid} last={i === arr.length - 1}
            left={<Cover uri={logo(s)} seed={s.name} width={36} radius={10} />}
            accessibilityLabel={`Ouvir ${s.name.trim()}`} onPress={() => playStation(player, s)} />
        ))}
      </View>
      {!top.data && <T size={15} muted style={{ marginTop: 6 }}>{top.status === 'loading' ? 'A sintonizar' : 'Abra para procurar estações'}</T>}
    </Card>
  );
}

registerModule({
  id: 'music',
  title: 'Rádio',
  glyph: 'R',
  tagline: 'Rádios de Angola, Portugal e do mundo',
  order: 2,
  screens: { index: MusicHome },
  HomeCard: NowPlayingCard,
  search: async (q) =>
    (await searchStations({ name: q }, 5)).map((s) => ({ id: s.stationuuid, moduleId: 'music', title: s.name.trim(), subtitle: ['Rádio', countryName(s)].filter(Boolean).join(', '), screen: 'index', params: { station: s } })),
  sources: [
    { name: 'Radio Browser', url: 'https://api.radio-browser.info/', licence: 'Sem chave; dados de domínio público; User-Agent próprio; Angola (AO) e Portugal (PT) primeiro' },
  ],
});
