import React, { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, ErrorState, Field, Loading, Row, Screen, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';
import { getPlace, type Place } from './location';
import { describe, getWeather } from './weather';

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
  { label: 'Farmácias', q: 'pharmacy' }, { label: 'Hospitais', q: 'hospital' }, { label: 'Restaurantes', q: 'restaurant' },
  { label: 'Multicaixa', q: 'atm' }, { label: 'Combustível', q: 'fuel' }, { label: 'Supermercados', q: 'supermarket' },
];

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

function MapsHome() {
  const { go } = useNav();
  const [place, setPlace] = useState<Place | null>(null);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState<{ q: string; bounded: boolean } | null>(null);
  useEffect(() => { getPlace().then(setPlace); }, []);
  const r = useResource({ load: () => nominatim(query!.q, place ?? undefined, query!.bounded), enabled: !!query && !!place, deps: [query?.q, query?.bounded, place?.lat] });

  return (
    <Screen title="Mapas">
      <T size={13} muted>{place ? `${place.label}${place.approximate ? ', localização aproximada' : ''}` : 'A obter localização'}</T>
      <Field placeholder="Procurar lugar ou morada" value={q} onChangeText={setQ} onSubmitEditing={() => q.trim() && setQuery({ q: q.trim(), bounded: false })} returnKeyType="search" />
      <Chips>{NEARBY.map((n) => <Chip key={n.q} label={n.label} active={query?.q === n.q} onPress={() => setQuery({ q: n.q, bounded: true })} />)}</Chips>
      {place && <DotMap origin={place} hits={r.data ?? []} />}
      {r.status === 'loading' && query && <Loading label="A procurar" />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data?.length === 0 && <T muted>Sem resultados nesta zona.</T>}
      {place && r.data?.map((h) => (
        <Row key={h.place_id} title={h.name || h.display_name.split(',')[0]} subtitle={`${distanceKm(place, +h.lat, +h.lon).toFixed(1)} km, ${h.display_name.split(',').slice(1, 3).join(',').trim()}`}
          onPress={() => go('maps', 'place', { hit: h })} />
      ))}
      <Attribution>Dados de mapa © colaboradores do OpenStreetMap (ODbL), pesquisa por Nominatim.</Attribution>
    </Screen>
  );
}

function PlaceScreen({ params }: ScreenProps) {
  const h: Hit = params.hit;
  const openExternal = useExternalApp();
  const name = h.name || h.display_name.split(',')[0];
  const ll = `${h.lat},${h.lon}`;
  const osm = `https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lon}#map=17/${h.lat}/${h.lon}`;
  return (
    <Screen title={name}>
      <Card><T>{h.display_name}</T></Card>
      <Button label="Navegar com Google Maps" onPress={() => openExternal({ appId: 'googlemaps', deepLink: `comgooglemaps://?daddr=${ll}&directionsmode=driving`, androidDeepLink: `google.navigation:q=${ll}`, webUrl: `https://www.google.com/maps/dir/?api=1&destination=${ll}`, alternative: { label: 'Ver no OpenStreetMap', run: () => openExternal({ appId: 'none', webUrl: osm }) } })} />
      <Button kind="ghost" label="Navegar com Waze" onPress={() => openExternal({ appId: 'waze', deepLink: `waze://?ll=${ll}&navigate=yes`, webUrl: `https://www.waze.com/ul?ll=${ll}&navigate=yes`, alternative: { label: 'Ver no OpenStreetMap', run: () => openExternal({ appId: 'none', webUrl: osm }) } })} />
      {Platform.OS === 'ios' && <Button kind="ghost" label="Abrir no Mapas da Apple" onPress={() => Linking.openURL(`maps://?daddr=${ll}`)} />}
      {Platform.OS === 'android' && <Button kind="ghost" label="Escolher app de mapas" onPress={() => Linking.openURL(`geo:${ll}?q=${ll}(${encodeURIComponent(name)})`)} />}
      <Button kind="ghost" label="Ver no OpenStreetMap" onPress={() => openExternal({ appId: 'none', webUrl: osm })} />
    </Screen>
  );
}

function WeatherCard() {
  const { go } = useNav();
  const { theme } = useTheme();
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => { getPlace().then(setPlace); }, []);
  const w = useResource({ load: () => getWeather(place!.lat, place!.lon), enabled: !!place, deps: [place?.lat] });
  return (
    <Card onPress={() => go('maps')}>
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
  ],
});
