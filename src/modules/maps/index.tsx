import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, View } from 'react-native';
import * as Location from 'expo-location';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { useResource } from '../../core/useResource';
import { useNav, useRouteState } from '../../core/nav';
import { load, save } from '../../core/storage';
import { useTheme } from '../../core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Loading, Row, Screen, SearchField, SectionTitle, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';
import { getPlace, LUANDA, resetPlace, type Place } from './location';
import { describe, getWeather } from './weather';
import { MapView } from './MapView';

// Nominatim (OpenStreetMap): sem chave; no servidor público, no máximo 1 pedido por segundo,
// sem pesquisa a cada letra, identificação da app e atribuição "© colaboradores do OpenStreetMap".
type Hit = { place_id: number; display_name: string; lat: string; lon: string; type: string; name?: string };
let lastCall = 0;
async function nominatim(q: string, near?: Place, bounded = false): Promise<Hit[]> {
  const wait = 1100 - (Date.now() - lastCall);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const box = near ? { viewbox: `${near.lon - 0.08},${near.lat + 0.08},${near.lon + 0.08},${near.lat - 0.08}`, bounded: bounded ? 1 : 0 } : {};
  return getJson<Hit[]>(`https://nominatim.openstreetmap.org/search?${qs({ q, format: 'jsonv2', limit: 15, 'accept-language': 'pt', ...box })}`, { ttlMs: 60 * 60000 });
}

const NEARBY = [
  { label: 'Farmácias', q: 'pharmacy', tag: '"amenity"="pharmacy"' }, { label: 'Hospitais', q: 'hospital', tag: '"amenity"~"hospital|clinic"' },
  { label: 'Restaurantes', q: 'restaurant', tag: '"amenity"~"restaurant|cafe|fast_food"' }, { label: 'Multicaixa', q: 'atm', tag: '"amenity"~"atm|bank"' },
  { label: 'Combustível', q: 'fuel', tag: '"amenity"="fuel"' }, { label: 'Supermercados', q: 'supermarket', tag: '"shop"~"supermarket|convenience"' },
];

/** Lugares perto, pela API Overpass (OpenStreetMap): mais fiável do que a pesquisa por texto para categorias. */
async function overpass(tag: string, near: Place, radius = 3000): Promise<Hit[]> {
  const query = `[out:json][timeout:20];(node[${tag}](around:${radius},${near.lat},${near.lon});way[${tag}](around:${radius},${near.lat},${near.lon}););out center 40;`;
  const r = await getJson<{ elements: { id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] }>(
    `https://overpass-api.de/api/interpreter?${qs({ data: query })}`, { ttlMs: 30 * 60000, timeoutMs: 25000 });
  return r.elements
    .map((e) => {
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
      if (lat === undefined || lon === undefined) return null;
      const t = e.tags ?? {};
      const addr = [t['addr:street'], t['addr:housenumber'], t['addr:city'] ?? t['addr:suburb']].filter(Boolean).join(' ');
      const name = t.name || t.brand || t.operator || 'Sem nome';
      return { place_id: e.id, lat: String(lat), lon: String(lon), type: t.amenity || t.shop || '', name, display_name: [name, addr || 'Morada não indicada'].join(', ') } as Hit;
    })
    .filter(Boolean) as Hit[];
}

function distanceKm(a: Place, lat: number, lon: number) {
  const R = 6371, dLat = ((lat - a.lat) * Math.PI) / 180, dLon = ((lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Mini-mapa em grelha de pontos: posição relativa dos resultados, sem mosaicos externos. */
function DotMap({ origin, hits }: { origin: Place; hits: Hit[] }) {
  const { theme } = useTheme();
  const N = 15;
  const span = Math.max(0.01, ...hits.map((h) => Math.max(Math.abs(+h.lat - origin.lat), Math.abs(+h.lon - origin.lon)))) * 1.1;
  const cell = (lat: number, lon: number) => [Math.round(((lon - origin.lon) / span + 1) * (N - 1) / 2), Math.round(((origin.lat - lat) / span + 1) * (N - 1) / 2)];
  const marks = new Set(hits.map((h) => cell(+h.lat, +h.lon).join(',')));
  const me = cell(origin.lat, origin.lon).join(',');
  return (
    <View style={{ aspectRatio: 1, backgroundColor: theme.invert, borderRadius: 24, padding: 14, flexDirection: 'row', flexWrap: 'wrap' }} accessibilityLabel={`Mapa com ${hits.length} lugares à volta de ${origin.label}`}>
      {Array.from({ length: N * N }, (_, i) => {
        const k = `${i % N},${Math.floor(i / N)}`;
        const isMe = k === me, isHit = marks.has(k);
        return (
          <View key={i} style={{ width: `${100 / N}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: isMe || isHit ? '62%' : '22%', aspectRatio: 1, borderRadius: 99, backgroundColor: isMe ? theme.accent : theme.onInvert, opacity: isMe || isHit ? 1 : 0.18 }} />
          </View>
        );
      })}
    </View>
  );
}

/** Tempo no topo do Mapas: o widget do tempo abre esta app. */
function TempoAqui({ place }: { place: Place }) {
  const { theme } = useTheme();
  const w = useResource({ load: () => getWeather(place.lat, place.lon), deps: [place.lat, place.lon] });
  if (w.status === 'error') return <ErrorState message="Não consegui ler o tempo para este local. Verifique a ligação e tente de novo." onRetry={w.reload} />;
  return (
    <Card accessibilityLabel={w.data ? `Tempo: ${Math.round(w.data.temp)} graus, ${describe(w.data.code)}` : undefined}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T size={12} muted weight="600">{place.approximate ? `${place.label}, aproximada` : place.label}</T>
          <T size={16} weight="600">{w.data ? describe(w.data.code) : 'A ver o tempo'}</T>
          {w.data && (
            <>
              <T size={14} muted>{`Máxima ${Math.round(w.data.max)}°, mínima ${Math.round(w.data.min)}°`}</T>
              <T size={14} muted>{`Vento ${Math.round(w.data.wind)} km/h`}</T>
            </>
          )}
        </View>
        <Dot size={48} color={w.data ? theme.ink : theme.muted}>{w.data ? `${Math.round(w.data.temp)}°` : '--'}</Dot>
      </View>
    </Card>
  );
}

const RECENT_KEY = 'maps:recent';

function MapsHome() {
  const { go } = useNav();
  const [place, setPlace] = useState<Place | null>(null);
  const [query, setQuery] = useRouteState<{ q: string; bounded: boolean } | null>('query', null);
  const [q, setQ] = useState(query && !query.bounded ? query.q : '');
  const [recent, setRecent] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => { getPlace().then(setPlace).catch(() => setPlace(LUANDA)); load<string[]>(RECENT_KEY, []).then(setRecent); }, []);
  const r = useResource({
    load: () => {
      const cat = query!.bounded ? NEARBY.find((n) => n.q === query!.q) : undefined;
      return cat && place ? overpass(cat.tag, place) : nominatim(query!.q, place ?? undefined, query!.bounded);
    },
    enabled: !!query && !!place, deps: [query?.q, query?.bounded, place?.lat, place?.lon],
  });
  const hits = useMemo(() => (place && r.data ? [...r.data].sort((a, b) => distanceKm(place, +a.lat, +a.lon) - distanceKm(place, +b.lat, +b.lon)) : []), [r.data, place]);

  const search = (v: string) => {
    const t = v.trim();
    if (!t) { setQuery(null); return; }
    setQ(t);
    setQuery({ q: t, bounded: false });
    const next = [t, ...recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    setRecent(next);
    save(RECENT_KEY, next);
  };
  const clearRecent = () => { setRecent([]); save(RECENT_KEY, []); };

  const useMine = async () => {
    resetPlace();
    setPlace(null);
    const p = await getPlace().catch(() => LUANDA);
    setPlace(p);
    setTick((t) => t + 1);
    if (p === LUANDA) {
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (perm && perm.status !== 'granted' && perm.canAskAgain === false) {
        Alert.alert('Localização recusada', 'Para usar a sua posição, abra as definições da app e autorize a Localização.', [
          { text: 'Agora não', style: 'cancel' },
          { text: 'Abrir definições', onPress: () => { Linking.openSettings().catch(() => {}); } },
        ]);
      } else if (perm?.status === 'granted') {
        Alert.alert('Sem posição', 'Não consegui ler a posição do aparelho. Confirme que a localização está ligada e tente de novo.');
      }
    }
  };

  return (
    <Screen title="Mapas" onRefresh={() => { if (query) r.reload(); setTick((t) => t + 1); }}>
      <MapView center={place ?? LUANDA} me={place && !place.approximate ? place : null} markers={hits.slice(0, 30).map((h) => ({ lat: +h.lat, lon: +h.lon, label: h.name || h.display_name.split(',')[0] }))}
        height={340} onSelect={(i) => hits[i] && go('maps', 'place', { hit: hits[i] })} />
      {place ? <TempoAqui key={`${place.lat},${place.lon},${tick}`} place={place} /> : <Loading label="A obter localização" />}
      {place?.approximate && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T size={13} muted style={{ flex: 1 }}>{place === LUANDA ? 'Sem acesso à sua posição: os resultados são à volta de Luanda.' : 'Posição aproximada.'}</T>
          <Button kind="ghost" label="Usar a minha localização" onPress={useMine} />
        </View>
      )}
      <SearchField placeholder="Procurar lugar ou morada" value={q} onChangeText={setQ} onSubmit={search} />
      {recent.length > 0 && (
        <>
          <SectionTitle action={<Pressable onPress={clearRecent} accessibilityRole="button" hitSlop={12} style={{ minHeight: 32, justifyContent: 'center' }}><T size={13} weight="600">Limpar</T></Pressable>}>Pesquisas recentes</SectionTitle>
          <Chips>{recent.map((t) => <Chip key={t} label={t} active={query?.q === t && !query.bounded} onPress={() => search(t)} />)}</Chips>
        </>
      )}
      <SectionTitle>Perto de si</SectionTitle>
      <Chips>{NEARBY.map((n) => <Chip key={n.q} label={n.label} active={query?.q === n.q} onPress={() => setQuery({ q: n.q, bounded: true })} />)}</Chips>
      {r.status === 'loading' && query && <Loading label="A procurar" />}
      {r.status === 'error' && query && <ErrorState message={r.error ?? 'A pesquisa falhou. Tente de novo.'} onRetry={r.reload} />}
      {query && r.status === 'ready' && hits.length === 0 && <EmptyState title="Sem resultados nesta zona" hint="Experimente outro nome ou uma morada mais completa." />}
      {query && place && hits.map((h) => (
        <Row key={h.place_id} title={h.name || h.display_name.split(',')[0]} subtitle={`${distanceKm(place, +h.lat, +h.lon).toFixed(1)} km, ${h.display_name.split(',').slice(1, 3).join(',').trim()}`}
          onPress={() => go('maps', 'place', { hit: h })} />
      ))}
      <Attribution>Dados de mapa © colaboradores do OpenStreetMap (ODbL), mosaicos © CARTO, pesquisa por Nominatim e Overpass, rotas por OSRM. Tempo por Open-Meteo (CC BY 4.0).</Attribution>
    </Screen>
  );
}

const abrir = (url: string) => { Linking.openURL(url).catch(() => Alert.alert('Não foi possível abrir', 'Nenhuma app de mapas deste aparelho abriu o local.')); };

function PlaceScreen({ params }: ScreenProps) {
  const h = params.hit as Hit | undefined;
  const openExternal = useExternalApp();
  if (!h || !h.lat || !h.lon) {
    return <Screen title="Lugar"><EmptyState title="Lugar indisponível" hint="Volte à pesquisa e escolha o lugar de novo." /></Screen>;
  }
  const name = h.name || h.display_name.split(',')[0];
  const ll = `${h.lat},${h.lon}`;
  const osm = `https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lon}#map=17/${h.lat}/${h.lon}`;
  return (
    <Screen title={name}>
      <PlaceMap hit={h} />
      <Card><T selectable>{h.display_name}</T></Card>
      <Button label="Navegar com Google Maps" onPress={() => openExternal({ appId: 'googlemaps', deepLink: `comgooglemaps://?daddr=${ll}&directionsmode=driving`, androidDeepLink: `google.navigation:q=${ll}`, webUrl: `https://www.google.com/maps/dir/?api=1&destination=${ll}`, alternative: { label: 'Ver no OpenStreetMap', run: () => openExternal({ appId: 'none', webUrl: osm }) } })} />
      <Button kind="ghost" label="Navegar com Waze" onPress={() => openExternal({ appId: 'waze', deepLink: `waze://?ll=${ll}&navigate=yes`, webUrl: `https://www.waze.com/ul?ll=${ll}&navigate=yes`, alternative: { label: 'Ver no OpenStreetMap', run: () => openExternal({ appId: 'none', webUrl: osm }) } })} />
      {Platform.OS === 'ios' && <Button kind="ghost" label="Abrir no Mapas da Apple" onPress={() => abrir(`maps://?daddr=${ll}`)} />}
      {Platform.OS === 'android' && <Button kind="ghost" label="Escolher app de mapas" onPress={() => abrir(`geo:${ll}?q=${ll}(${encodeURIComponent(name)})`)} />}
      <Button kind="ghost" label="Ver no OpenStreetMap" onPress={() => openExternal({ appId: 'none', webUrl: osm })} />
    </Screen>
  );
}

/** Mapa do lugar com a rota de carro a partir da posição actual (OSRM, servidor público de demonstração). */
function PlaceMap({ hit }: { hit: Hit }) {
  const [me, setMe] = useState<Place | null>(null);
  useEffect(() => { getPlace().then((p) => setMe(p.approximate ? null : p)).catch(() => setMe(null)); }, []);
  const route = useResource({
    load: async () => {
      const r = await getJson<{ routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }>(
        `https://router.project-osrm.org/route/v1/driving/${me!.lon},${me!.lat};${hit.lon},${hit.lat}?overview=simplified&geometries=geojson`, { ttlMs: 10 * 60000, timeoutMs: 15000 });
      const best = r.routes?.[0];
      return best ? { km: best.distance / 1000, min: best.duration / 60, line: best.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]) } : null;
    },
    enabled: !!me, deps: [me?.lat, me?.lon, hit.lat, hit.lon],
  });
  return (
    <>
      <MapView center={{ lat: +hit.lat, lon: +hit.lon }} me={me} markers={[{ lat: +hit.lat, lon: +hit.lon, label: hit.name || hit.display_name.split(',')[0] }]} route={route.data?.line ?? null} zoom={16} height={300} />
      {route.data && <T size={14} muted>{`De carro: ${route.data.km.toFixed(1)} km, cerca de ${Math.max(1, Math.round(route.data.min))} min.`}</T>}
    </>
  );
}

function WeatherCard() {
  const { go } = useNav();
  const { theme } = useTheme();
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => { getPlace().then(setPlace).catch(() => setPlace(LUANDA)); }, []);
  const w = useResource({ load: () => getWeather(place!.lat, place!.lon), enabled: !!place, deps: [place?.lat] });
  return (
    <Card onPress={() => go('maps')} accessibilityLabel="Abrir o Mapas com o tempo">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T size={12} muted weight="600">{place?.label ?? 'Localização'}</T>
          <T size={15} style={{ marginTop: 4 }}>{w.data ? `${describe(w.data.code)}, ${Math.round(w.data.min)} a ${Math.round(w.data.max)} graus` : w.status === 'error' ? 'Tempo indisponível agora' : 'A ver o tempo'}</T>
        </View>
        <Dot size={44} color={w.data ? theme.ink : theme.muted}>{w.data ? `${Math.round(w.data.temp)}°` : '--'}</Dot>
      </View>
    </Card>
  );
}

registerModule({
  id: 'maps',
  title: 'Mapas',
  glyph: 'P',
  tagline: 'Lugares perto de si e navegação',
  order: 6,
  screens: { index: MapsHome, place: PlaceScreen },
  HomeCard: WeatherCard,
  search: async (q) => {
    const place = await getPlace();
    return (await nominatim(q, place)).slice(0, 4).map((h) => ({ id: `p-${h.place_id}`, moduleId: 'maps', title: h.name || h.display_name.split(',')[0], subtitle: h.display_name.split(',').slice(1, 3).join(',').trim(), screen: 'place', params: { hit: h } }));
  },
  sources: [
    { name: 'Nominatim (OpenStreetMap)', url: 'https://nominatim.org/', licence: 'Sem chave; 1 pedido/s no servidor público; ODbL; servidor próprio em produção' },
    { name: 'Open-Meteo', url: 'https://open-meteo.com/', licence: 'Sem chave; não comercial até 10 000/dia; CC BY 4.0' },
    { name: 'CARTO basemaps', url: 'https://carto.com/basemaps', licence: 'Mosaicos gratuitos com atribuição, uso moderado' },
    { name: 'Overpass API', url: 'https://overpass-api.de/', licence: 'Sem chave; uso moderado; ODbL' },
    { name: 'OSRM', url: 'https://project-osrm.org/', licence: 'Servidor de demonstração, uso leve; BSD-2' },
    { name: 'Leaflet', url: 'https://leafletjs.com/', licence: 'BSD-2-Clause' },
  ],
});
