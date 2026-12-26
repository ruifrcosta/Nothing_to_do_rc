import React, { useState } from 'react';
import { View } from 'react-native';
import { registerModule } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { env } from '../../core/env';
import { useResource } from '../../core/useResource';
import { usePlayer, type Track } from '../../core/player';
import { useNav } from '../../core/nav';
import { Attribution, Button, Card, Chip, Chips, DotArt, Dot, ErrorState, Field, Loading, Row, Screen, SectionTitle, SourceNote, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';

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

const toTrack = (s: Station): Track => ({ id: s.stationuuid, title: s.name.trim(), subtitle: [s.country, ...(s.tags?.split(',').slice(0, 2) ?? [])].filter(Boolean).join(', '), uri: s.url_resolved, kind: 'radio', homepage: s.homepage });

// Conta a audição, como o Radio Browser pede às apps clientes.
const countClick = (id: string) => getJson(`${RB}/url/${id}`, { ttlMs: 0, retries: 0 }).catch(() => {});

type JamendoTrack = { id: string; name: string; artist_name: string; audio: string; license_ccurl: string; shareurl: string };
const jamendoUrl = () => `https://api.jamendo.com/v3.0/tracks/?${qs({ client_id: env.jamendoClientId, format: 'json', limit: 20, order: 'popularity_week', audioformat: 'mp32' })}`;

function StationList({ stations }: { stations: Station[] }) {
  const player = usePlayer();
  return (
    <View>
      {stations.map((s) => (
        <Row key={s.stationuuid} left={<DotArt seed={s.name} size={44} dots={5} />} title={s.name.trim()} subtitle={[s.country, s.codec && `${s.codec} ${s.bitrate || ''}`.trim()].filter(Boolean).join(', ')}
          right={<T size={13} weight="600">{player.track?.id === s.stationuuid && player.playing ? 'A tocar' : 'Ouvir'}</T>}
          onPress={() => { player.play(toTrack(s)); countClick(s.stationuuid); }} />
      ))}
    </View>
  );
}

function MusicHome() {
  const [filter, setFilter] = useState(FILTERS[0]);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const openExternal = useExternalApp();
  const params: Record<string, string> = query ? { name: query } : (filter.q as Record<string, string>);
  const r = useResource({ load: () => searchStations(params), cacheUrl: stationsUrl(params), deps: [filter.id, query] });
  const jam = useResource({ load: () => getJson<{ results: JamendoTrack[] }>(jamendoUrl(), { ttlMs: 30 * 60000 }).then((x) => x.results), enabled: !!env.jamendoClientId });
  const player = usePlayer();

  return (
    <Screen title="Música">
      <Field placeholder="Procurar rádio pelo nome" value={q} onChangeText={setQ} onSubmitEditing={() => setQuery(q.trim())} returnKeyType="search" accessibilityLabel="Procurar rádio" />
      <Chips>{FILTERS.map((f) => <Chip key={f.id} label={f.label} active={!query && f.id === filter.id} onPress={() => { setQuery(''); setQ(''); setFilter(f); }} />)}</Chips>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && <Loading label="A sintonizar" />}
      {r.status === 'error' && (
        <ErrorState message={r.error ?? ''} onRetry={r.reload}>
          <Button kind="ghost" label="Ouvir no Spotify" onPress={() => openExternal({ appId: 'spotify', deepLink: 'spotify://', webUrl: 'https://open.spotify.com' })} />
        </ErrorState>
      )}
      {r.data && (r.data.length ? <StationList stations={r.data} /> : <T muted>Nenhuma estação encontrada.</T>)}
      {player.error && <T style={{ color: '#E5322D' }}>{player.error}</T>}

      <SectionTitle>Música livre</SectionTitle>
      {!env.jamendoClientId ? (
        <Card>
          <T size={14} muted>Faixas com licença Creative Commons do Jamendo. Para activar, defina EXPO_PUBLIC_JAMENDO_CLIENT_ID com uma chave gratuita de programador.</T>
        </Card>
      ) : jam.status === 'loading' ? <Loading /> : jam.data ? (
        jam.data.map((t) => (
          <Row key={t.id} left={<DotArt seed={t.name} size={44} dots={5} />} title={t.name} subtitle={t.artist_name}
            onPress={() => player.play({ id: `jam-${t.id}`, title: t.name, subtitle: t.artist_name, uri: t.audio, kind: 'track', homepage: t.shareurl })} />
        ))
      ) : <ErrorState message={jam.error ?? ''} onRetry={jam.reload} />}

      <Button kind="ghost" label="Procurar no Spotify" onPress={() => openExternal({ appId: 'spotify', deepLink: `spotify:search:${encodeURIComponent(query || filter.label)}`, webUrl: `https://open.spotify.com/search/${encodeURIComponent(query || filter.label)}` })} />
      <Attribution>Rádios: Radio Browser (dados de domínio público). Cada estação transmite o seu próprio sinal. Faixas: Jamendo, licenças Creative Commons.</Attribution>
    </Screen>
  );
}

function NowPlayingCard() {
  const player = usePlayer();
  const { go } = useNav();
  const top = useResource({ load: () => searchStations({ countrycode: 'AO' }, 3), cacheUrl: stationsUrl({ countrycode: 'AO' }, 3), enabled: !player.track });
  if (player.track) {
    return (
      <Card onPress={() => go('music')}>
        <T size={12} muted weight="600">A tocar</T>
        <Dot size={22} numberOfLines={1} style={{ marginTop: 4 }}>{player.track.title}</Dot>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button label={player.playing ? 'Pausa' : 'Continuar'} onPress={player.toggle} />
          <Button kind="ghost" label="Parar" onPress={player.stop} />
        </View>
      </Card>
    );
  }
  return (
    <Card onPress={() => go('music')}>
      <T size={12} muted weight="600">Rádios de Angola</T>
      {top.data?.slice(0, 3).map((s) => <T key={s.stationuuid} size={16} numberOfLines={1} style={{ marginTop: 6 }}>{s.name.trim()}</T>)}
      {!top.data && <T size={15} muted style={{ marginTop: 6 }}>{top.status === 'loading' ? 'A sintonizar' : 'Abra para procurar estações'}</T>}
    </Card>
  );
}

registerModule({
  id: 'music',
  title: 'Música',
  glyph: 'M',
  tagline: 'Rádios do mundo e música livre',
  order: 1,
  screens: { index: MusicHome },
  HomeCard: NowPlayingCard,
  search: async (q) =>
    (await searchStations({ name: q }, 5)).map((s) => ({ id: s.stationuuid, moduleId: 'music', title: s.name.trim(), subtitle: `Rádio, ${s.country}`, screen: 'index', params: {} })),
  sources: [
    { name: 'Radio Browser', url: 'https://api.radio-browser.info/', licence: 'Sem chave; dados de domínio público; User-Agent próprio' },
    { name: 'Jamendo (opcional)', url: 'https://developer.jamendo.com/v3.0/docs', licence: 'client_id gratuito; faixas Creative Commons' },
  ],
});
