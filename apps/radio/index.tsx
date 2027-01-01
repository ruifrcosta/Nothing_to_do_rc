import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { getJson, qs } from '@nothing/core/http';
import { useResource, type ResourceState } from '@nothing/core/useResource';
import { getListenHistory, usePlayer, usePlayerState, type Track } from '@nothing/core/player';
import { useNav, useRouteState } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, EmptyState, ErrorState, IconButton, Loading, Screen, SearchField, SectionTitle, SourceNote, T, tap } from '@nothing/ui/componentes';
import { CloseGlyph, Cover, GenreTile, Grid, MediaRow, NowDot, PauseGlyph, PlayGlyph, Shelf, Tile } from '@nothing/services/media/audioUi';
import { hasModule } from '@nothing/core/registry';
import { escolherAoAcaso, estadoEmissao } from './logica';
import { distinctRecent, maxRetries, orderCountries } from '@nothing/core/playerLogic';
import { usePlayerBridge } from './tools';
import { erroComDica } from '@nothing/services/ui-apps/erro';

// Radio Browser: sem chave, dados das estações em domínio público, pede User-Agent próprio.
// Cada estação publica o seu próprio stream; o FDAIE só o reproduz.
const RB = 'https://all.api.radio-browser.info/json';

type Station = { stationuuid: string; name: string; url_resolved: string; tags: string; country: string; countrycode?: string; codec: string; bitrate: number; homepage: string; favicon?: string };

const COUNTRY: Record<string, string> = {
  AO: 'Angola', PT: 'Portugal', BR: 'Brasil', MZ: 'Moçambique', CV: 'Cabo Verde', ST: 'São Tomé e Príncipe', GW: 'Guiné-Bissau', TL: 'Timor-Leste',
  ZA: 'África do Sul', NA: 'Namíbia', CD: 'RD Congo', CG: 'Congo', NG: 'Nigéria', GH: 'Gana', KE: 'Quénia', SN: 'Senegal', CI: 'Costa do Marfim',
  US: 'Estados Unidos', CA: 'Canadá', GB: 'Reino Unido', IE: 'Irlanda', FR: 'França', ES: 'Espanha', DE: 'Alemanha', IT: 'Itália', NL: 'Países Baixos',
  BE: 'Bélgica', CH: 'Suíça', AT: 'Áustria', LU: 'Luxemburgo', PL: 'Polónia', GR: 'Grécia', MX: 'México', AR: 'Argentina', CO: 'Colômbia', CU: 'Cuba', JM: 'Jamaica',
};
const countryName = (s: Station) => (s.countrycode && COUNTRY[s.countrycode.toUpperCase()]) || s.country || '';
// O logótipo passa a https no Cover; se falhar, aparece arte em pontos.
const logo = (s: Station) => (s.favicon && /^https?:\/\//.test(s.favicon) ? s.favicon : undefined);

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

/** Estações favoritas, guardadas no telefone para abrir sem rede. Um só armazenamento para todos os ecrãs da Rádio. */
let favStore: Station[] = [];
let favLoaded = false;
const favListeners = new Set<() => void>();
const favEmit = () => favListeners.forEach((l) => l());
function ensureFavs() {
  if (favLoaded) return;
  favLoaded = true;
  load<Station[]>('music:favs', []).then((v) => { favStore = Array.isArray(v) ? v.filter((x) => x?.stationuuid) : []; favEmit(); }).catch(() => {});
}
function useFavourites() {
  useEffect(ensureFavs, []);
  const favs = useSyncExternalStore((l) => { favListeners.add(l); return () => { favListeners.delete(l); }; }, () => favStore, () => favStore);
  const toggle = useCallback((st: Station) => {
    favStore = favStore.some((x) => x.stationuuid === st.stationuuid) ? favStore.filter((x) => x.stationuuid !== st.stationuuid) : [st, ...favStore];
    save('music:favs', favStore);
    favEmit();
  }, []);
  return { favs, toggle, isFav: (id: string) => favs.some((x) => x.stationuuid === id) };
}

const playStation = (player: { play: (t: Track) => void }, st: Station) => { player.play(toTrack(st)); countClick(st.stationuuid); };

function FavMark({ on }: { on: boolean }) {
  const { theme } = useTheme();
  return <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: on ? theme.accentInk : theme.ink, backgroundColor: on ? theme.accentInk : 'transparent' }} />;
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
      {r.status === 'error' && <ErrorState message={erroComDica(r.error, 'A rádio não respondeu.', 'Verifique a ligação e tente de novo.')} onRetry={r.reload} />}
    </>
  );
}

/** Estações ouvidas recentemente, do histórico do leitor (guardado no telefone). */
function useRecentRadio() {
  const player = usePlayerState();
  const [list, setList] = useState<Track[]>([]);
  useEffect(() => { getListenHistory().then((h) => setList(distinctRecent(h, 'radio', 12))).catch(() => {}); }, [player.track?.id]);
  return list;
}

/** Cartão grande de estação para as favoritas: logótipo, nome e país. */
function StationShelf({ stations, onLong, big }: { stations: Station[]; onLong?: (s: Station) => void; big?: boolean }) {
  const player = usePlayerState();
  return (
    <Shelf>
      {stations.map((s) => {
        const name = s.name.trim();
        const now = player.track?.id === s.stationuuid;
        return (
          <Tile key={s.stationuuid} title={name} subtitle={countryName(s) || 'Rádio'} uri={logo(s)} width={big ? 148 : 112} active={now}
            accessibilityLabel={`${now && player.playing ? 'A tocar' : 'Ouvir'} ${name}`}
            onPress={() => playStation(player, s)} onLongPress={onLong ? () => onLong(s) : undefined} />
        );
      })}
    </Shelf>
  );
}

/**
 * Cartão da estação quando a emissão falha ou está a sintonizar: estado, pausa e parar.
 * A tocar sem problemas, o leitor flutuante já mostra a estação; o cartão não o repete.
 */
function NowCard({ onOpen }: { onOpen?: () => void }) {
  const { theme } = useTheme();
  const player = usePlayerState();
  const t = player.track?.kind === 'radio' ? player.track : null;
  if (!t || (!player.reconnecting && !player.buffering)) return null;
  const estado = estadoEmissao(player, maxRetries('radio'));
  return (
    <Card onPress={onOpen} accessibilityLabel={`${t.title}, ${estado}${onOpen ? '. Abrir o leitor' : ''}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Cover uri={t.artwork} seed={t.title} width={56} radius={14} />
        <View style={{ flex: 1, gap: 4 }}>
          <T size="legenda" muted weight="600">A tocar</T>
          <T size="destaque" weight="700" numberOfLines={1}>{t.title}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLiveRegion="polite">
            {player.playing && !player.reconnecting && <NowDot />}
            <T size="nota" muted numberOfLines={2} style={{ flex: 1 }}>{estado}</T>
          </View>
        </View>
        <IconButton label={player.playing ? 'Pausa' : 'Tocar'} active onPress={player.toggle}>
          {player.playing ? <PauseGlyph size={18} color={theme.accentInk} /> : <PlayGlyph size={18} color={theme.accentInk} />}
        </IconButton>
        <IconButton label="Parar a rádio" onPress={player.stop}><CloseGlyph color={theme.muted} size={12} /></IconButton>
      </View>
    </Card>
  );
}

const NEAR = orderCountries(Object.keys(COUNTRY), (c) => COUNTRY[c] ?? c);

function MusicHome({ params }: ScreenProps) {
  usePlayerBridge();
  const { go, setParams } = useNav();
  const player = usePlayerState();
  const { favs, toggle, isFav } = useFavourites();
  const recent = useRecentRadio();
  const [country, setCountryState] = useState<string | null>(null);
  const [term, setTerm] = useRouteState<string>('term', '');
  const [q, setQ] = useState(term);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // País escolhido em "Perto de si"; Angola por defeito. Até ser lido, não se pede nada à rede.
  useEffect(() => {
    load<string>('radio:country', 'AO').then((c) => setCountryState(COUNTRY[c] ? c : 'AO')).catch(() => setCountryState('AO'));
  }, []);
  const setCountry = (c: string) => { setCountryState(c); save('radio:country', c); };

  // Resultado da pesquisa global: toca a estação ao abrir, uma só vez.
  useEffect(() => {
    const st = params.station as Station | undefined;
    if (st?.stationuuid && st.url_resolved) {
      playStation(player, st);
      setParams({ station: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onType = (v: string) => {
    setQ(v);
    if (timer.current) clearTimeout(timer.current);
    const clean = v.trim();
    if (!clean) { setTerm(''); return; }
    if (clean.length < 2) return;
    timer.current = setTimeout(() => setTerm(clean), 400);
  };

  const near = useResource({ load: () => searchStations({ countrycode: country ?? 'AO' }, 25), cacheUrl: stationsUrl({ countrycode: country ?? 'AO' }, 25), deps: [country], enabled: !!country && !term });
  const found = useResource({ load: () => searchStations({ name: term }), cacheUrl: stationsUrl({ name: term }), deps: [term], enabled: !!term });
  const reload = () => (term ? found.reload() : near.reload());
  const refreshing = term ? found.status === 'loading' && !!found.data : near.status === 'loading' && !!near.data;

  const t = player.track?.kind === 'radio' ? player.track : null;
  const surpresa = () => {
    const st = escolherAoAcaso(near.data ?? [], player.track?.id, recent.map((r) => r.id));
    if (st) { tap('success'); playStation(player, st); }
  };

  return (
    <Screen title="Rádio" onRefresh={reload} refreshing={refreshing}>
      <NowCard onOpen={hasModule('audio') ? () => go('audio', 'player') : undefined} />

      {player.error && t && (
        <ErrorState message={`${player.error} Tente de novo ou escolha outra estação.`} onRetry={player.toggle} />
      )}

      <SearchField placeholder="Procurar estação pelo nome" value={q} onChangeText={onType} onSubmit={(v) => { if (timer.current) clearTimeout(timer.current); setTerm(v); }} />

      {term ? (
        <>
          <SectionTitle>{`Resultados para "${term}"`}</SectionTitle>
          <Status r={found} />
          {!!found.data?.length && <StationList stations={found.data} isFav={isFav} toggleFav={toggle} />}
          {found.data && !found.data.length && (
            <EmptyState title="Nenhuma estação encontrada" hint={`Não há estações com o nome "${term}". Experimente outro nome.`} action={{ label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } }} />
          )}
        </>
      ) : (
        <>
          <SectionTitle>Favoritas</SectionTitle>
          {favs.length ? <StationShelf stations={favs} big onLong={toggle} /> : (
            <T size={14} muted>Toque no círculo ao lado de uma estação, ou mantenha-a premida, para a guardar aqui.</T>
          )}

          {recent.length > 0 && (
            <>
              <SectionTitle>Ouvidas recentemente</SectionTitle>
              <Shelf>
                {recent.map((r) => (
                  <Tile key={r.id} title={r.title} subtitle={r.subtitle.replace(/^Rádio,?\s*/, '') || 'Rádio'} uri={r.artwork} width={104} active={player.track?.id === r.id}
                    onPress={() => { player.play(r); countClick(r.id); }} />
                ))}
              </Shelf>
            </>
          )}

          <SectionTitle action={country ? <Button kind="ghost" label="Ver mais" style={{ minHeight: 36, paddingHorizontal: 16 }} onPress={() => go('music', 'lista', { kind: 'country', id: country, label: COUNTRY[country] ?? country })} /> : undefined}>
            Perto de si
          </SectionTitle>
          <Chips>{NEAR.map((c) => <Chip key={c} label={COUNTRY[c] ?? c} active={country === c} onPress={() => setCountry(c)} />)}</Chips>
          {!!near.data?.length && (
            <Button kind="ghost" size="s" label="Sintonizar uma ao acaso" accessibilityHint={`Toca uma estação de ${COUNTRY[country ?? 'AO'] ?? 'este país'} que ainda não ouviu`} onPress={surpresa} style={{ alignSelf: 'flex-start' }} />
          )}
          {!country && <Loading label="A sintonizar" />}
          {!!country && <Status r={near} />}
          {!!near.data?.length && <StationList stations={near.data} isFav={isFav} toggleFav={toggle} showCountry={false} />}
          {near.data && !near.data.length && <T size={14} muted>{`Sem estações de ${COUNTRY[country ?? 'AO'] ?? 'este país'} disponíveis agora. Escolha outro país.`}</T>}

          <SectionTitle>Géneros</SectionTitle>
          <Grid>
            {GENRES.map((g) => <GenreTile key={g.id} label={g.label} onPress={() => go('music', 'lista', { kind: 'tag', id: g.id, label: g.label })} />)}
          </Grid>

          <View>
            <MediaRow title={TOP.label} subtitle="As estações com mais audições no Radio Browser" left={<Cover seed="Mundo" width={48} radius={12} />} onPress={() => go('music', 'lista', { kind: 'top', id: 'top', label: TOP.label })} last />
          </View>
        </>
      )}

      <Attribution>Rádios: Radio Browser (dados de domínio público). Cada estação transmite o seu próprio sinal.</Attribution>
    </Screen>
  );
}

/** Lista completa: país, género ou as mais ouvidas no mundo. */
function StationListScreen({ params }: ScreenProps) {
  usePlayerBridge();
  const { toggle, isFav } = useFavourites();
  const kind = String(params.kind ?? 'top');
  const id = String(params.id ?? '');
  const query: Record<string, string> = kind === 'country' ? { countrycode: id } : kind === 'tag' ? { tag: id } : {};
  const key = JSON.stringify(query);
  const r = useResource({ load: () => searchStations(query, 80), cacheUrl: stationsUrl(query, 80), deps: [key] });
  return (
    <Screen title={String(params.label ?? 'Rádio')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <Status r={r} />
      {!!r.data?.length && <StationList stations={r.data} isFav={isFav} toggleFav={toggle} showCountry={kind !== 'country'} />}
      {r.data && !r.data.length && <EmptyState title="Lista vazia" hint="O Radio Browser não devolveu estações para esta escolha. Puxe para actualizar ou volte e escolha outra." action={{ label: 'Tentar de novo', onPress: r.reload }} />}
      <Attribution>Rádios: Radio Browser (dados de domínio público). Cada estação transmite o seu próprio sinal.</Attribution>
    </Screen>
  );
}

function NowPlayingCard() {
  usePlayerBridge();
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
      {!top.data && <T size={15} muted style={{ marginTop: 8 }}>{top.status === 'loading' ? 'A sintonizar' : 'Abra para procurar estações'}</T>}
    </Card>
  );
}

registerModule({
  id: 'music',
  en: { title: "Radio", tagline: "Radio stations from Angola, Portugal and the world" },
  title: 'Rádio',
  glyph: 'R',
  tagline: 'Rádios de Angola, Portugal e do mundo',
  order: 2,
  screens: { index: MusicHome, lista: StationListScreen },
  HomeCard: NowPlayingCard,
  search: async (q) =>
    (await searchStations({ name: q }, 5)).map((s) => ({ id: s.stationuuid, moduleId: 'music', title: s.name.trim(), subtitle: ['Rádio', countryName(s)].filter(Boolean).join(', '), screen: 'index', params: { station: s } })),
  sources: [
    { name: 'Radio Browser', url: 'https://api.radio-browser.info/', licence: 'Sem chave; dados de domínio público; User-Agent próprio; Angola (AO) e Portugal (PT) primeiro' },
  ],
});
