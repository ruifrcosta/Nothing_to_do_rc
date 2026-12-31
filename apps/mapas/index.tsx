import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Linking, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { getJson, qs } from '@nothing/core/http';
import { useResource } from '@nothing/core/useResource';
import { runBackInterceptors, useBackIntercept, useNav, useRouteState } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, EmptyState, ErrorState, ESPACO, Glass, IconButton, Loading, Row, SectionTitle, Segmented, T, tap, usePlayerInset, SoloSettingsButton, useSoloHome, alerta, aviso, BackGlyph } from '@nothing/ui/componentes';
import { SPRING, isReduced, rubberband } from '@nothing/ui/motion';
import { useAskApp, useOpenInside } from '@nothing/services/ExternalAppSheet';
import { getPlace, LUANDA, resetPlace, type Place } from '@nothing/services/geo/location';
import { describe, getWeather } from '@nothing/services/geo/weather';
import { MapView, type LatLon, type MapHandle } from './MapView';
import { MODOS, MODO_FRASE, alternarGuardado, detalhesDeTags, estaGuardado, fmtMin, geoUri, limparGuardados, routeUrl, type Guardado, type Modo } from './logica';
import './tools';

/*
 * Nominatim (OpenStreetMap): sem chave; no servidor público, no máximo 1 pedido por segundo,
 * sem pesquisa a cada letra, identificação da app e atribuição. Os pedidos passam por uma fila
 * para nunca saírem dois no mesmo segundo, mesmo com a pesquisa global a correr ao mesmo tempo.
 */
export type Hit = { place_id: number; display_name: string; lat: string; lon: string; type: string; name?: string; tags?: Record<string, string>; extratags?: Record<string, string> | null };
const AGENT = { 'User-Agent': 'NOTHING-launcher/1.0 (Android)' };
let nomChain: Promise<unknown> = Promise.resolve();
let lastCall = 0;
export function nominatim(q: string, near?: LatLon, bounded = false): Promise<Hit[]> {
  const run = nomChain.then(async () => {
    const wait = 1100 - (Date.now() - lastCall);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    const box = near ? { viewbox: `${near.lon - 0.08},${near.lat + 0.08},${near.lon + 0.08},${near.lat - 0.08}`, bounded: bounded ? 1 : 0 } : {};
    return getJson<Hit[]>(`https://nominatim.openstreetmap.org/search?${qs({ q, format: 'jsonv2', limit: 15, extratags: 1, 'accept-language': 'pt', ...box })}`,
      { ttlMs: 60 * 60000, retries: 0, headers: { ...AGENT, 'Accept-Language': 'pt' } });
  });
  nomChain = run.catch(() => {});
  return run.then((r) => (Array.isArray(r) ? r : []));
}

const NEARBY = [
  { label: 'Farmácias', q: 'pharmacy', tag: '"amenity"="pharmacy"' }, { label: 'Hospitais', q: 'hospital', tag: '"amenity"~"hospital|clinic"' },
  { label: 'Restaurantes', q: 'restaurant', tag: '"amenity"~"restaurant|cafe|fast_food"' }, { label: 'Multicaixa', q: 'atm', tag: '"amenity"~"atm|bank"' },
  { label: 'Combustível', q: 'fuel', tag: '"amenity"="fuel"' }, { label: 'Supermercados', q: 'supermarket', tag: '"shop"~"supermarket|convenience"' },
];

/** Lugares perto, pela API Overpass (OpenStreetMap): mais fiável do que a pesquisa por texto para categorias. */
async function overpass(tag: string, near: LatLon, radius = 3000): Promise<Hit[]> {
  const query = `[out:json][timeout:20];(node[${tag}](around:${radius},${near.lat},${near.lon});way[${tag}](around:${radius},${near.lat},${near.lon}););out center 40;`;
  const r = await getJson<{ elements?: { id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] }>(
    `https://overpass-api.de/api/interpreter?${qs({ data: query })}`, { ttlMs: 30 * 60000, timeoutMs: 25000, headers: AGENT });
  return (r.elements ?? [])
    .map((e) => {
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
      if (lat === undefined || lon === undefined) return null;
      const t = e.tags ?? {};
      const addr = [t['addr:street'], t['addr:housenumber'], t['addr:city'] ?? t['addr:suburb']].filter(Boolean).join(' ');
      const name = t.name || t.brand || t.operator || 'Sem nome';
      return { place_id: e.id, lat: String(lat), lon: String(lon), type: t.amenity || t.shop || '', name, tags: t, display_name: [name, addr || 'Morada não indicada'].join(', ') } as Hit;
    })
    .filter(Boolean) as Hit[];
}

/** Rota pelo OSRM: carro no servidor de demonstração, a pé e de bicicleta nos servidores da FOSSGIS (logica.ts). */
export async function osrm(from: LatLon, to: LatLon, modo: Modo = 'carro') {
  const r = await getJson<{ routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }>(
    routeUrl(modo, from, to), { ttlMs: 10 * 60000, timeoutMs: 15000, headers: AGENT });
  const best = r.routes?.[0];
  return best ? { km: best.distance / 1000, min: best.duration / 60, line: best.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]) } : null;
}

function distanceKm(a: LatLon, lat: number, lon: number) {
  const R = 6371, dLat = ((lat - a.lat) * Math.PI) / 180, dLon = ((lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const km = (d: number) => (d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1).replace('.', ',')} km`);
const nameOf = (h: Hit) => h.name || h.display_name.split(',')[0];
const addrOf = (h: Hit) => h.display_name.split(',').slice(1, 4).join(',').trim();
const valid = (h: Hit | undefined | null): h is Hit => !!h && Number.isFinite(+h.lat) && Number.isFinite(+h.lon);

const RECENT_KEY = 'maps:recent';
const SAVED_KEY = 'maps:saved';
const MODE_KEY = 'maps:mode';

/* Lugares guardados: estado partilhado pelo ecrã e pela ficha do lugar, gravado no telefone. */
let savedState: Guardado[] = [];
let savedLoaded = false;
const savedSubs = new Set<(g: Guardado[]) => void>();
export async function getSaved(): Promise<Guardado[]> {
  if (!savedLoaded) { savedState = limparGuardados(await load<unknown>(SAVED_KEY, [])); savedLoaded = true; }
  return savedState;
}
export function setSaved(next: Guardado[]) { savedState = next; savedLoaded = true; save(SAVED_KEY, next); savedSubs.forEach((f) => f(next)); }
function useSaved(): Guardado[] {
  const [g, setG] = useState(savedState);
  useEffect(() => { savedSubs.add(setG); getSaved().then(setG).catch(() => {}); return () => { savedSubs.delete(setG); }; }, []);
  return g;
}

/** Ícone de lupa em traço fino. */
function Lupa({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 18 }}>
      <View style={{ position: 'absolute', left: 1, top: 1, width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: color }} />
      <View style={{ position: 'absolute', left: 11.5, top: 13, width: 6, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

/** Ícone de alvo para a posição actual. */
function Alvo({ color }: { color: string }) {
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: color }} />
      <View style={{ position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 0, width: 1.5, height: 3, backgroundColor: color }} />
      <View style={{ position: 'absolute', bottom: 0, width: 1.5, height: 3, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: 0, width: 3, height: 1.5, backgroundColor: color }} />
      <View style={{ position: 'absolute', right: 0, width: 3, height: 1.5, backgroundColor: color }} />
    </View>
  );
}

function Cruz({ color }: { color: string }) {
  return (
    <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 14, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', width: 14, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '-45deg' }] }} />
    </View>
  );
}

/** Pastilha de categoria sobre o mapa: vidro, ou invertida quando activa. */
function MapChip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityState={{ selected: !!active }} hitSlop={4}
      style={({ pressed }) => ({ borderRadius: 999, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {active ? (
        <View style={{ minHeight: 36, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: theme.invert, borderRadius: 999 }}>
          <T size={14} style={{ color: theme.onInvert }}>{label}</T>
        </View>
      ) : (
        <Glass style={{ minHeight: 36, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <T size={14}>{label}</T>
        </Glass>
      )}
    </Pressable>
  );
}

/**
 * Folha inferior que se arrasta sobre o mapa, com três alturas: espreitar, meio ecrã e quase inteiro.
 * Ao largar, vai para a altura mais próxima da direcção do gesto.
 */
function MapSheet({ snaps, index, onIndex, header, children, floating }: {
  snaps: number[]; index: number; onIndex: (i: number) => void; header: React.ReactNode; children: React.ReactNode; floating?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const max = snaps[snaps.length - 1];
  const yFor = useCallback((i: number) => max - snaps[Math.max(0, Math.min(i, snaps.length - 1))], [max, snaps]);
  const y = useRef(new Animated.Value(yFor(index))).current;
  const base = useRef(yFor(index));
  const live = useRef({ snaps, index, onIndex, yFor });
  live.current = { snaps, index, onIndex, yFor };

  useEffect(() => {
    const to = yFor(index);
    base.current = to;
    const a = isReduced()
      ? Animated.timing(y, { toValue: to, duration: 0, useNativeDriver: true })
      : Animated.spring(y, { toValue: to, ...SPRING.sheet, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [index, yFor, y]);

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderGrant: () => { y.stopAnimation((v) => { base.current = v; }); },
    onPanResponderMove: (_, g) => {
      const { yFor: f, snaps: s } = live.current;
      const top = f(s.length - 1), bottom = f(0);
      let v = base.current + g.dy;
      if (v < top) v = top + rubberband(v - top, 400);
      if (v > bottom) v = bottom + rubberband(v - bottom, 400);
      y.setValue(v);
    },
    onPanResponderRelease: (_, g) => {
      const { yFor: f, snaps: s, onIndex: set, index: cur } = live.current;
      const projected = base.current + g.dy + g.vy * 160;
      let best = 0;
      s.forEach((_, i) => { if (Math.abs(f(i) - projected) < Math.abs(f(best) - projected)) best = i; });
      if (best !== cur) { tap('select'); set(best); }
      else Animated.spring(y, { toValue: f(best), velocity: g.vy, ...SPRING.flick, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => { Animated.spring(y, { toValue: live.current.yFor(live.current.index), ...SPRING.ui, useNativeDriver: true }).start(); },
  }), [y]);

  return (
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: max, transform: [{ translateY: y }] }}>
      {floating}
      <View style={{ flex: 1, backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, overflow: 'hidden', width: '100%', maxWidth: 680, alignSelf: 'center' }}>
        <View {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel="Folha de resultados. Arraste para cima ou para baixo"
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => { const i = live.current.index; if (e.nativeEvent.actionName === 'increment') onIndex(Math.min(snaps.length - 1, i + 1)); else onIndex(Math.max(0, i - 1)); }}>
          <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 8 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.line }} />
          </View>
          {header}
        </View>
        {children}
      </View>
    </Animated.View>
  );
}

/** Detalhe de um lugar, dentro da folha: tempo por modo, guardar, ligar, site, horário, partilhar e abrir noutra app. */
function PlaceDetails({ hit, me, onRoute, onUseMine }: { hit: Hit; me: Place | null; onRoute: (line: [number, number][] | null) => void; onUseMine: () => void }) {
  const askApp = useAskApp();
  const openInside = useOpenInside();
  const saved = useSaved();
  const [modo, setModo] = useState<Modo>('carro');
  useEffect(() => { load<Modo>(MODE_KEY, 'carro').then((m) => { if (m === 'carro' || m === 'pe' || m === 'bicicleta') setModo(m); }).catch(() => {}); }, []);
  const precise = me && !me.approximate ? me : null;
  const route = useResource({
    load: () => osrm(precise!, { lat: +hit.lat, lon: +hit.lon }, modo),
    enabled: !!precise, deps: [precise?.lat, precise?.lon, hit.lat, hit.lon, modo],
  });
  const routeRef = useRef(onRoute);
  routeRef.current = onRoute;
  useEffect(() => { routeRef.current(route.data?.line ?? null); }, [route.data]);
  useEffect(() => () => routeRef.current(null), []);
  const name = nameOf(hit);
  const lat = +hit.lat, lon = +hit.lon;
  const osm = `https://www.openstreetmap.org/?mlat=${hit.lat}&mlon=${hit.lon}#map=17/${hit.lat}/${hit.lon}`;
  const info = detalhesDeTags(hit.tags ?? hit.extratags ?? null);
  const isSaved = estaGuardado(saved, lat, lon);
  const partilhar = () => { Share.share({ message: `${name}\n${hit.display_name}\n${osm}` }).catch(() => {}); };
  const toggleSave = () => {
    const next = alternarGuardado(saved, { name, addr: addrOf(hit), lat, lon });
    setSaved(next);
    tap(isSaved ? 'select' : 'success');
    if (isSaved) aviso('Retirado dos guardados', { label: 'Desfazer', run: () => setSaved(alternarGuardado(next, { name, addr: addrOf(hit), lat, lon })) });
  };
  const changeModo = (m: Modo) => { setModo(m); save(MODE_KEY, m); };
  return (
    <View style={{ gap: ESPACO.l }}>
      <T muted size="apoio" selectable>{hit.display_name}</T>
      <View style={{ flexDirection: 'row', gap: ESPACO.s }}>
        <Button kind={isSaved ? 'solid' : 'ghost'} size="s" label={isSaved ? 'Guardado' : 'Guardar'} onPress={toggleSave} accessibilityHint={isSaved ? 'Retira dos lugares guardados' : 'Junta aos lugares guardados'} />
        <Button kind="ghost" size="s" label="Partilhar" onPress={partilhar} />
        {Platform.OS === 'android' && <Button kind="ghost" size="s" label="Abrir noutra app" onPress={() => askApp(geoUri(lat, lon, name), { fallback: osm })} />}
      </View>
      <View style={{ gap: ESPACO.s }}>
        <Segmented label="Modo da rota" options={MODOS} value={modo} onChange={(m) => changeModo(m as Modo)} />
        {precise ? (
          route.status === 'loading' ? <T size="apoio" muted>{`A calcular a rota ${MODO_FRASE[modo]}`}</T>
            : route.data ? (
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: ESPACO.m }}>
                <Dot size={28}>{fmtMin(route.data.min)}</Dot>
                <T muted>{`${MODO_FRASE[modo]}, ${km(route.data.km)}`}</T>
              </View>
            ) : (
              <View style={{ gap: ESPACO.s }}>
                <T size="apoio">{`${km(distanceKm(precise, lat, lon))} em linha recta`}</T>
                <T size="nota" muted>{`Não consegui calcular a rota ${MODO_FRASE[modo]} agora. Verifique a ligação e tente de novo.`}</T>
                <View style={{ flexDirection: 'row' }}><Button kind="ghost" label="Tentar de novo" onPress={route.reload} /></View>
              </View>
            )
        ) : (
          <View style={{ gap: ESPACO.s }}>
            <T size="apoio" muted>Para ver a distância e o tempo de viagem, autorize a localização.</T>
            <View style={{ flexDirection: 'row' }}><Button kind="ghost" label="Usar a minha localização" onPress={onUseMine} /></View>
          </View>
        )}
      </View>
      {(info.telefone || info.site || info.horario) && (
        <Card>
          {info.horario && <Row title="Horário" subtitle={info.horario} />}
          {info.telefone && <Row title="Ligar" subtitle={info.telefone} onPress={() => askApp(`tel:${info.telefone}`)} />}
          {info.site && <Row title="Site" subtitle={info.site.replace(/^https?:\/\//, '')} onPress={() => openInside(info.site!, { title: name })} />}
        </Card>
      )}
      {!!info.horario && <T size="legenda" muted>Horário indicado no OpenStreetMap. Confirme antes de ir.</T>}
    </View>
  );
}

function MapsHome({ params }: { params?: Record<string, unknown> }) {
  const { theme } = useTheme();
  const { depth, back } = useNav();
  const soloHome = useSoloHome();
  const insets = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  const playerInset = usePlayerInset();
  const map = useRef<MapHandle>(null);
  const initialHit = valid(params?.hit as Hit | undefined) ? (params!.hit as Hit) : null;

  const [place, setPlace] = useState<Place | null>(null);
  const [query, setQuery] = useRouteState<{ q: string; bounded: boolean } | null>('query', null);
  const [q, setQ] = useState(query && !query.bounded ? query.q : '');
  const [recent, setRecent] = useState<string[]>([]);
  const [sel, setSel] = useState<number | null>(initialHit ? 0 : null);
  const [pinned, setPinned] = useState<Hit | null>(null);
  const saved = useSaved();
  const [line, setLine] = useState<[number, number][] | null>(null);
  const [snap, setSnap] = useState(initialHit ? 1 : 0);
  const center = useRef<LatLon | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  useEffect(() => {
    getPlace().then((p) => { if (!alive.current) return; setPlace(p); if (!initialHit && !p.approximate) map.current?.flyTo(p, 14); }).catch(() => { if (alive.current) setPlace(LUANDA); });
    load<string[]>(RECENT_KEY, []).then((r) => { if (alive.current) setRecent(Array.isArray(r) ? r : []); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const r = useResource({
    load: () => {
      const near = center.current ?? place ?? LUANDA;
      const cat = query?.bounded ? NEARBY.find((n) => n.q === query.q) : undefined;
      return cat ? overpass(cat.tag, near) : nominatim(query?.q ?? '', near, !!query?.bounded);
    },
    enabled: !!query && !!place, deps: [query?.q, query?.bounded, !!place],
  });
  const origin = place ?? LUANDA;
  const hits = useMemo<Hit[]>(() => {
    if (pinned && !query) return [pinned];
    if (initialHit && !query) return [initialHit];
    const list = (r.data ?? []).filter(valid);
    return [...list].sort((a, b) => distanceKm(origin, +a.lat, +a.lon) - distanceKm(origin, +b.lat, +b.lon)).slice(0, 40);
  }, [r.data, origin, initialHit, query, pinned]);
  const markers = useMemo(() => hits.map((h) => ({ lat: +h.lat, lon: +h.lon, label: nameOf(h) })), [hits]);
  const selected = sel != null && sel < hits.length ? hits[sel] : null;
  const me = useMemo(() => (place && !place.approximate ? { lat: place.lat, lon: place.lon } : null), [place]);

  // Resultados novos: enquadra no mapa. Lugar vindo da pesquisa global: voa até lá.
  useEffect(() => {
    if (initialHit && !query) { map.current?.flyTo({ lat: +initialHit.lat, lon: +initialHit.lon }, 16); return; }
    if (!hits.length) return;
    setSel(null);
    map.current?.fit(hits.slice(0, 30).map((h) => ({ lat: +h.lat, lon: +h.lon })), 15);
  }, [r.data, initialHit, query]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rota desenhada: enquadra a rota toda.
  useEffect(() => {
    if (line && line.length > 1) map.current?.fit(line.filter((_, i) => i % 4 === 0 || i === line.length - 1).map(([lat, lon]) => ({ lat, lon })), 16);
  }, [line]);

  const pick = (i: number) => {
    const h = hits[i];
    if (!h) return;
    tap('select');
    Keyboard.dismiss();
    setSel(i);
    setSnap(1);
    map.current?.flyTo({ lat: +h.lat, lon: +h.lon }, 16);
  };

  const search = (v: string) => {
    const t = v.trim();
    Keyboard.dismiss();
    setSel(null); setPinned(null);
    if (!t) { setQuery(null); return; }
    setQ(t);
    setQuery({ q: t, bounded: false });
    setSnap(1);
    const next = [t, ...recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    setRecent(next);
    save(RECENT_KEY, next);
  };
  const category = (cq: string) => {
    Keyboard.dismiss();
    setSel(null); setPinned(null);
    if (query?.q === cq && query.bounded) { setQuery(null); setSnap(0); return; }
    setQuery({ q: cq, bounded: true });
    setSnap(1);
  };
  const clearRecent = () => { setRecent([]); save(RECENT_KEY, []); };
  const openSaved = (g: Guardado) => {
    tap('select');
    Keyboard.dismiss();
    setQuery(null);
    setPinned({ place_id: -Math.round(g.at || 1), display_name: [g.name, g.addr].filter(Boolean).join(', '), lat: String(g.lat), lon: String(g.lon), type: '', name: g.name });
    setSel(0);
    setSnap(1);
    map.current?.flyTo({ lat: g.lat, lon: g.lon }, 16);
  };

  const useMine = async () => {
    resetPlace();
    const p = await getPlace().catch(() => LUANDA);
    if (!alive.current) return;
    setPlace(p);
    if (!p.approximate) { center.current = null; map.current?.flyTo(p, 15); return; }
    const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
    if (perm && perm.status !== 'granted' && perm.canAskAgain === false) {
      alerta('Localização recusada', 'Para usar a sua posição, abra as definições da app e autorize a Localização.', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Abrir definições', onPress: () => { Linking.openSettings().catch(() => {}); } },
      ]);
    } else if (perm?.status === 'granted') {
      alerta('Sem posição', 'Não consegui ler a posição do aparelho. Confirme que a localização está ligada e tente de novo.');
    }
  };

  // Voltar do Android: primeiro fecha o lugar, depois a pesquisa.
  useBackIntercept(() => {
    if (selected) { setSel(null); setPinned(null); return true; }
    if (query) { setQuery(null); setQ(''); setSnap(0); return true; }
    return false;
  });

  const weather = useResource({ load: () => getWeather(origin.lat, origin.lon), enabled: !!place, deps: [origin.lat, origin.lon] });

  const snaps = useMemo(() => [128 + insets.bottom + playerInset, Math.round(H * 0.46), Math.round(H * 0.86)], [H, insets.bottom, playerInset]);
  const topSpace = insets.top + 8 + 50 + 10 + 36 + 12;
  const padding = useMemo(() => ({ top: topSpace, bottom: Math.min(snaps[snap], snaps[1]) }), [topSpace, snaps, snap]);

  const title = selected ? nameOf(selected) : query ? (query.bounded ? NEARBY.find((n) => n.q === query.q)?.label ?? 'Resultados' : query.q) : 'Perto de si';
  const sub = selected
    ? (me ? `${km(distanceKm(me, +selected.lat, +selected.lon))} daqui` : addrOf(selected))
    : query
      ? (r.status === 'loading' ? 'A procurar' : r.status === 'error' ? 'A pesquisa falhou' : `${hits.length} ${hits.length === 1 ? 'lugar' : 'lugares'}`)
      : weather.data ? `${Math.round(weather.data.temp)}°, ${describe(weather.data.code).toLowerCase()}` : place?.approximate ? 'Posição aproximada' : 'Pesquise ou escolha uma categoria';

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Dot size={22} numberOfLines={1} accessibilityRole="header">{title}</Dot>
        <T size={13} muted numberOfLines={1}>{sub}</T>
      </View>
      {(selected || query) && (
        <IconButton label={selected ? 'Voltar aos resultados' : 'Fechar a pesquisa'} size={40}
          onPress={() => { if (selected) { setSel(null); setPinned(null); } else { setQuery(null); setQ(''); setSnap(0); } }}>
          <Cruz color={theme.ink} />
        </IconButton>
      )}
    </View>
  );

  const floating = (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: -60, height: 56, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 16, opacity: snap === 2 ? 0 : 1 }}>
      <View pointerEvents="none" style={{ borderRadius: 8, overflow: 'hidden', marginBottom: 2 }}>
        <Glass style={{ paddingHorizontal: 8, paddingVertical: 2 }}>
          <T size={10} muted>© OpenStreetMap, OpenMapTiles, OpenFreeMap</T>
        </Glass>
      </View>
      <Pressable onPress={() => { tap('select'); useMine(); }} accessibilityRole="button" accessibilityLabel="Ir para a minha localização" hitSlop={6}
        style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, overflow: 'hidden', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
        <Glass strong style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <Alvo color={me ? theme.accent : theme.ink} />
        </Glass>
      </Pressable>
    </View>
  );

  let content: React.ReactNode;
  if (selected) {
    content = <PlaceDetails key={selected.place_id} hit={selected} me={place} onRoute={setLine} onUseMine={useMine} />;
  } else if (query) {
    if (r.status === 'loading' && !initialHit) content = <Loading label="A procurar" />;
    else if (r.status === 'error') content = <ErrorState message={r.error ?? 'A pesquisa falhou. Verifique a ligação e tente de novo.'} onRetry={r.reload} />;
    else if (hits.length === 0) content = <EmptyState title="Sem resultados nesta zona" hint="Mova o mapa para outra zona, experimente outro nome ou uma morada mais completa." />;
    else content = hits.map((h, i) => (
      <Row key={`${h.place_id}-${i}`} title={nameOf(h)} subtitle={`${km(distanceKm(origin, +h.lat, +h.lon))}${addrOf(h) ? `, ${addrOf(h)}` : ''}`} onPress={() => pick(i)} />
    ));
  } else {
    content = (
      <View style={{ gap: 16 }}>
        {place?.approximate && (
          <Card>
            <T size={14} muted>{place === LUANDA ? 'Sem acesso à sua posição: o mapa e as pesquisas ficam à volta de Luanda.' : 'Posição aproximada.'}</T>
            <View style={{ flexDirection: 'row', marginTop: 12 }}><Button kind="ghost" label="Usar a minha localização" onPress={useMine} /></View>
          </Card>
        )}
        {weather.data && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 4 }}>
            <Dot size={40}>{`${Math.round(weather.data.temp)}°`}</Dot>
            <View style={{ flex: 1 }}>
              <T weight="600">{describe(weather.data.code)}</T>
              <T size={13} muted>{`Máxima ${Math.round(weather.data.max)}°, mínima ${Math.round(weather.data.min)}°, vento ${Math.round(weather.data.wind)} km/h`}</T>
            </View>
          </View>
        )}
        {saved.length > 0 && (
          <View>
            <SectionTitle>{`Guardados (${saved.length})`}</SectionTitle>
            {saved.slice(0, 12).map((g) => (
              <Row key={g.id} title={g.name} subtitle={`${km(distanceKm(origin, g.lat, g.lon))}${g.addr ? `, ${g.addr}` : ''}`} onPress={() => openSaved(g)} />
            ))}
          </View>
        )}
        {recent.length > 0 ? (
          <View>
            <SectionTitle action={<Pressable onPress={() => { tap('select'); clearRecent(); }} accessibilityRole="button" hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}><T size={13} weight="600">Limpar</T></Pressable>}>Pesquisas recentes</SectionTitle>
            {recent.map((t) => <Row key={t} title={t} onPress={() => search(t)} />)}
          </View>
        ) : (
          saved.length === 0 && <EmptyState title="Procure um lugar ou uma morada" hint="Ou toque numa categoria no topo. Os lugares que guardar ficam aqui." />
        )}
        <T size={11} muted>Mapa por OpenFreeMap com dados OpenMapTiles e © colaboradores do OpenStreetMap (ODbL). Pesquisa por Nominatim e Overpass, rotas por OSRM (carro) e FOSSGIS (a pé e de bicicleta), tempo por Open-Meteo (CC BY 4.0).</T>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <MapView ref={map} center={initialHit ? { lat: +initialHit.lat, lon: +initialHit.lon } : origin} zoom={initialHit ? 16 : 13}
        me={me} markers={markers} selected={sel} route={selected ? line : null} padding={padding}
        onSelect={(i) => pick(i)} onMove={(c) => { center.current = c; }} onTapMap={() => { Keyboard.dismiss(); if (snap > 0 && !selected) setSnap(0); }} />

      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top + 8, gap: 12 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
          <SoloSettingsButton />
          {depth > 1 && !soloHome && (
            <Pressable onPress={() => { tap('select'); if (!runBackInterceptors()) back(); }} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={6}
              style={({ pressed }) => ({ width: 50, height: 50, borderRadius: 25, overflow: 'hidden', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
              <Glass strong style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
                <BackGlyph color={theme.ink} />
              </Glass>
            </Pressable>
          )}
          <Glass strong style={{ flex: 1, height: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, gap: 12 }}>
            <Lupa color={theme.muted} />
            <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => search(q)} placeholder="Procurar lugar ou morada" placeholderTextColor={theme.muted}
              returnKeyType="search" accessibilityLabel="Procurar lugar ou morada" autoCorrect={false}
              style={{ flex: 1, fontSize: 16, color: theme.ink, paddingVertical: 0, height: 50 }} />
            {!!q && (
              <Pressable onPress={() => { tap('select'); setQ(''); if (query && !query.bounded) { setQuery(null); setSnap(0); } }} accessibilityRole="button" accessibilityLabel="Limpar pesquisa" hitSlop={8}
                style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }}>
                <Cruz color={theme.muted} />
              </Pressable>
            )}
          </Glass>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }} style={{ flexGrow: 0 }}>
          {NEARBY.map((n) => <MapChip key={n.q} label={n.label} active={query?.q === n.q && query.bounded} onPress={() => category(n.q)} />)}
        </ScrollView>
      </View>

      <MapSheet snaps={snaps} index={snap} onIndex={setSnap} header={header} floating={floating}>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: snaps[snaps.length - 1] - snaps[snap] + insets.bottom + playerInset + 24, gap: 4 }}>
          {content}
        </ScrollView>
      </MapSheet>
    </View>
  );
}

/** Lugar aberto pela pesquisa global: abre o mapa de ecrã inteiro já nesse lugar. */
function PlaceScreen({ params }: ScreenProps) {
  return <MapsHome params={params} />;
}

function WeatherCard() {
  const { go } = useNav();
  const { theme } = useTheme();
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => {
    let on = true;
    getPlace().then((p) => { if (on) setPlace(p); }).catch(() => { if (on) setPlace(LUANDA); });
    return () => { on = false; };
  }, []);
  const w = useResource({ load: () => getWeather(place!.lat, place!.lon), enabled: !!place, deps: [place?.lat, place?.lon] });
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
    return (await nominatim(q, place)).filter(valid).slice(0, 4).map((h) => ({ id: `p-${h.place_id}`, moduleId: 'maps', title: nameOf(h), subtitle: addrOf(h), screen: 'place', params: { hit: h } }));
  },
  sources: [
    { name: 'OpenFreeMap', url: 'https://openfreemap.org/', licence: 'Mosaicos vectoriais sem chave nem registo; atribuição OpenMapTiles e OpenStreetMap' },
    { name: 'OpenLayers', url: 'https://openlayers.org/', licence: 'BSD-2-Clause' },
    { name: 'ol-mapbox-style', url: 'https://github.com/openlayers/ol-mapbox-style', licence: 'BSD-2-Clause' },
    { name: 'Nominatim (OpenStreetMap)', url: 'https://nominatim.org/', licence: 'Sem chave; 1 pedido/s no servidor público; ODbL' },
    { name: 'Overpass API', url: 'https://overpass-api.de/', licence: 'Sem chave; uso moderado; ODbL' },
    { name: 'OSRM', url: 'https://project-osrm.org/', licence: 'Servidor de demonstração, uso leve; BSD-2-Clause' },
    { name: 'Open-Meteo', url: 'https://open-meteo.com/', licence: 'Sem chave; não comercial até 10 000/dia; CC BY 4.0' },
  ],
});
