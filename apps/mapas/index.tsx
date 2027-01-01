import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Linking, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useResource } from '@nothing/core/useResource';
import { runBackInterceptors, useBackIntercept, useNav, useRouteState } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { useTheme } from '@nothing/core/theme';
import { BackGlyph, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, ESPACO, Glass, IconButton, Loading, Row, SectionTitle, Segmented, SoloSettingsButton, T, alerta, aviso, tap, usePlayerInset, useSoloHome } from '@nothing/ui/componentes';
import { SPRING, isReduced, rubberband } from '@nothing/ui/motion';
import { useAskApp, useOpenInside } from '@nothing/services/ExternalAppSheet';
import { getPlace, LUANDA, resetPlace, type Place } from '@nothing/services/geo/location';
import { describe, getWeather } from '@nothing/services/geo/weather';
import { fmtDistancia, haversineM, type Caixa } from '@nothing/services/mapas/geo';
import { detalhe, FONTES_SATELITE, SATELITE_EOX, SATELITE_GIBS, ZOOM_MAX } from '@nothing/services/mapas/fontes';
import { activo, type Relato } from '@nothing/services/mapas/multidao';
import { procurarLocal, pertoLocal, type Achado, type Indice } from '@nothing/services/mapas/pesquisaLocal';
import { cobre } from '@nothing/services/mapas/offline';
import type { Modo, Rota } from '@nothing/services/mapas/rotas';
import { Mapa } from './MapaNativo';
import type { Camadas, LatLon, MapHandle, Vista } from './MapView';
import { MODOS, MODO_FRASE, alternarGuardado, detalhesDeTags, estaGuardado, fmtMin, geoUri, type Guardado } from './logica';
import { inverso, overpass, procurar, tabela, type Hit } from './rede';
import { guardados, LISTAS, precosLocais, prefs, relatos as relatosLocais, type GuardadoComLista } from './estado';
import { lerIndice, lerMosaico, pacotes } from './offlineStore';
import { relatosDaZona } from './multidaoRede';
import { Alvo, BotaoMapa, CamadasGlyph, Cruz, Etiqueta, Lupa, MapChip } from './ecras/comum';
import { PlaneadorRotas, type PontoRota } from './ecras/Rotas';
import { Navegacao } from './ecras/Navegacao';
import { OfflineScreen } from './ecras/Offline';
import { FolhaCamadas, FolhaRelatar, FolhaRelato } from './ecras/Folhas';
import { FolhaComparar, FolhaPreco, ListaComprar, PrecosAqui, type LugarLinha } from './ecras/Comprar';
import { FolhaImoveis } from './ecras/Imoveis';
import { lugarId, lugaresParaComprar, perceber, precosDaZona, type LugarCompra } from './comprarRede';
import { CATEGORIAS, GRUPOS, categoriaDeTags, type Categoria } from '@nothing/services/mapas/produtos';
import { lerIntencao, type Intencao } from '@nothing/services/mapas/procurarCompra';
import { fmtPino, type Agregado } from '@nothing/services/mapas/precos';
import { montar } from '@nothing/services/mapas/ofertas';
import { descreverHorario, estadoAgora, fraseHorario } from '@nothing/services/mapas/horario';
import './tools';
import { tMapas } from './i18n';

/*
 * Mapas 2.0 do FDAIE (docs/MAPAS.md). Um só ecrã de mapa com a barra de pesquisa, as categorias e a folha que se
 * arrasta; a folha mostra o início (tempo, guardados, recentes), os resultados, o lugar, o planeador de rotas. A
 * navegação tapa o ecrã com as instruções. Pesquisa e rotas pela rede (rede.ts) com recurso aos pacotes sem rede.
 * Ideias de funcionalidades do Organic Maps (Apache-2.0) e dos mapas comerciais; nenhum código copiado.
 */
export type { Hit } from './rede';
export { nominatim, osrm } from './compat';

const MODE_KEY = 'maps:mode';
const RECENT_KEY = 'maps:recent';
const NEARBY = [
  { get label() { return tMapas('index.farmacias'); }, q: 'pharmacy', tag: '"amenity"="pharmacy"', cat: 'farmácia' }, { get label() { return tMapas('index.hospitais'); }, q: 'hospital', tag: '"amenity"~"hospital|clinic"', cat: 'hospital' },
  { get label() { return tMapas('index.restaurantes'); }, q: 'restaurant', tag: '"amenity"~"restaurant|cafe|fast_food"', cat: 'restaurante' }, { get label() { return tMapas('index.multicaixa'); }, q: 'atm', tag: '"amenity"~"atm|bank"', cat: 'multicaixa' },
  { get label() { return tMapas('index.combustivel'); }, q: 'fuel', tag: '"amenity"="fuel"', cat: 'combustível' }, { get label() { return tMapas('index.supermercados'); }, q: 'supermarket', tag: '"shop"~"supermarket|convenience"', cat: 'supermercado' },
  { get label() { return tMapas('index.paragens'); }, q: 'bus_stop', tag: '"highway"="bus_stop"', cat: 'paragem' },
];

/** Camadas de lugares por grupo (Lazer, Empresas, Segurança e saúde): todas as categorias do grupo no Overpass. */
const GRUPOS_CHIP = GRUPOS.filter((g) => g.id === 'lazer' || g.id === 'empresas' || g.id === 'seguranca');
function intencaoDeGrupo(id: string): Intencao {
  const base = lerIntencao('');
  return { ...base, texto: GRUPOS.find((g) => g.id === id)?.nome ?? '', tipo: 'lugar', lugar: null, categorias: CATEGORIAS.filter((c) => c.grupo === id).map((c) => c.id) };
}
const linhaDe = (h: LugarCompra): LugarLinha => ({ id: h.osm, lat: +h.lat, lon: +h.lon, tags: h.tags, name: h.name ?? 'Lugar', categoria: h.categoria, hit: h });
const paraLinha = (h: Hit): LugarLinha => {
  const osm = lugarId(h as Hit & { osm?: string });
  const categoria: Categoria | null = categoriaDeTags(h.tags ?? h.extratags ?? null);
  return linhaDe({ ...h, osm, categoria });
};

const nameOf = (h: Hit) => h.name || h.display_name.split(',')[0];
const addrOf = (h: Hit) => h.display_name.split(',').slice(1, 4).join(',').trim();
const valid = (h: Hit | undefined | null): h is Hit => !!h && Number.isFinite(+h.lat) && Number.isFinite(+h.lon);
const distM = (a: LatLon, h: { lat: string | number; lon: string | number }) => haversineM(a, { lat: +h.lat, lon: +h.lon });
const deAchado = (a: Achado, i: number): Hit => ({ place_id: -(i + 1), name: a.n, lat: String(a.lat), lon: String(a.lon), type: a.c, display_name: [a.n, a.a || a.c].filter(Boolean).join(', '), tags: { ...(a.tel ? { phone: a.tel } : {}), ...(a.h ? { opening_hours: a.h } : {}), ...(a.w ? { website: a.w } : {}) } });

/** Lugares guardados: para as ferramentas do FDAIE (tools.ts). */
export const getSaved = (): Promise<Guardado[]> => guardados.ler();
export const setSaved = (g: Guardado[]) => guardados.escrever(g as GuardadoComLista[]);

/** Índices de pesquisa dos pacotes sem rede (lidos uma vez). */
const indices = new Map<string, Promise<Indice | null>>();
async function pesquisaSemRede(q: string, perto: LatLon, cat?: string): Promise<Hit[]> {
  const out: Achado[] = [];
  for (const p of pacotes.agora()) {
    if (!p.comPesquisa) continue;
    if (!indices.has(p.id)) indices.set(p.id, lerIndice(p.id));
    const ind = await indices.get(p.id)!;
    if (ind) out.push(...(cat ? pertoLocal(ind, cat, perto, 5000) : procurarLocal(ind, q, perto)));
  }
  return out.slice(0, 40).map(deAchado);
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
        <View {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={tMapas('index.folha_resultados_arraste_cima')}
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

/** Detalhe de um lugar: tempo de viagem, rotas, guardar numa lista, ligar, site, horário, partilhar, abrir noutra app. */
function PlaceDetails({ hit, me, onRotas, onUseMine, extra }: { hit: Hit; me: Place | null; onRotas: () => void; onUseMine: () => void; extra?: React.ReactNode }) {
  const askApp = useAskApp();
  const openInside = useOpenInside();
  const saved = guardados.usar();
  const name = nameOf(hit);
  const lat = +hit.lat, lon = +hit.lon;
  const osm = `https://www.openstreetmap.org/?mlat=${hit.lat}&mlon=${hit.lon}#map=17/${hit.lat}/${hit.lon}`;
  const info = detalhesDeTags(hit.tags ?? hit.extratags ?? null);
  const jaGuardado = saved.find((g) => estaGuardado([g], lat, lon));
  const precise = me && !me.approximate ? me : null;
  const partilhar = () => { Share.share({ message: `${name}\n${hit.display_name}\n${osm}` }).catch(() => {}); };
  const guardar = (lista: string) => {
    const sem = jaGuardado ? alternarGuardado(saved, { name, addr: addrOf(hit), lat, lon }) : saved;
    if (jaGuardado && jaGuardado.lista === lista) {
      setSaved(sem);
      tap('select');
      aviso(tMapas('index.retirado_guardados'), { label: tMapas('index.desfazer'), run: () => setSaved(saved) });
      return;
    }
    const novo = alternarGuardado(sem, { name, addr: addrOf(hit), lat, lon }) as GuardadoComLista[];
    novo[0] = { ...novo[0], lista };
    setSaved(novo);
    tap('success');
  };
  return (
    <View style={{ gap: ESPACO.l }}>
      <T muted size="apoio" selectable>{hit.display_name}</T>
      <View style={{ flexDirection: 'row', gap: ESPACO.s, flexWrap: 'wrap' }}>
        <Button label={tMapas('index.rotas')} onPress={onRotas} accessibilityHint={tMapas('index.calcula_rotas_ate_este')} />
        <Button kind="ghost" size="s" label={tMapas('index.partilhar')} onPress={partilhar} />
        {Platform.OS === 'android' && <Button kind="ghost" size="s" label={tMapas('index.abrir_noutra_app')} onPress={() => askApp(geoUri(lat, lon, name), { fallback: osm })} />}
      </View>
      {precise ? <T size="apoio" muted>{tMapas('index.linha_recta_daqui', { v: fmtDistancia(distM(precise, hit)) })}</T>
        : <T size="apoio" muted>{tMapas('index.sem_sua_localizacao_rotas')}</T>}
      <View style={{ gap: ESPACO.s }}>
        <T size="nota" muted>{jaGuardado ? tMapas('index.guardado', { v: jaGuardado.lista ?? tMapas('index.favoritos') }) : tMapas('index.guardar')}</T>
        <Chips>
          {LISTAS.map((l) => <Chip key={l} label={l} active={!!jaGuardado && (jaGuardado.lista ?? 'Favoritos') === l} onPress={() => guardar(l)} />)}
        </Chips>
      </View>
      {(info.telefone || info.site || info.horario) && (
        <Card>
          {info.horario && <Row title={tMapas('index.horario')} subtitle={[...new Set([estadoAgora(hit.tags?.opening_hours ?? hit.extratags?.opening_hours).estado !== 'desconhecido' ? fraseHorario(estadoAgora(hit.tags?.opening_hours ?? hit.extratags?.opening_hours)) : '', descreverHorario(info.horario)])].filter(Boolean).join('. ')} />}
          {info.telefone && <Row title={tMapas('index.ligar')} subtitle={info.telefone} onPress={() => askApp(`tel:${info.telefone}`)} />}
          {info.site && <Row title={tMapas('index.site')} subtitle={info.site.replace(/^https?:\/\//, '')} onPress={() => openInside(info.site!, { title: name })} />}
        </Card>
      )}
      {!!info.horario && <T size="legenda" muted>{tMapas('index.horario_indicado_openstreetmap_confirme')}</T>}
      {extra}
    </View>
  );
}

type Modo2 = 'inicio' | 'lugar' | 'rotas';

function MapsHome({ params }: { params?: Record<string, unknown> }) {
  const { theme } = useTheme();
  const { depth, back, go } = useNav();
  const soloHome = useSoloHome();
  const insets = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  const playerInset = usePlayerInset();
  const map = useRef<MapHandle>(null);
  const initialHit = valid(params?.hit as Hit | undefined) ? (params!.hit as Hit) : null;
  const p = prefs.usar();
  const listaPacotes = pacotes.usar();
  const locais = relatosLocais.usar();

  const [place, setPlace] = useState<Place | null>(null);
  const [query, setQuery] = useRouteState<{ q: string; bounded: boolean } | null>('query', null);
  const [q, setQ] = useState(query && !query.bounded ? query.q : '');
  const [recent, setRecent] = useState<string[]>([]);
  const [sel, setSel] = useState<number | null>(initialHit ? 0 : null);
  const [pinned, setPinned] = useState<Hit | null>(null);
  const saved = guardados.usar();
  const [vista, setVista] = useState<Vista | null>(null);
  const [rotas, setRotas] = useState<{ lista: Rota[]; sel: number }>({ lista: [], sel: 0 });
  const [paragens, setParagens] = useState<LatLon[]>([]);
  const [planear, setPlanear] = useState(false);
  /** Partida fixada ao abrir o planeador (o mapa mexe-se ao mostrar as rotas e não pode mudar a partida). */
  const [origemFixa, setOrigemFixa] = useState<PontoRota | null>(null);
  const [nav, setNav] = useState<{ rota: Rota; destino: PontoRota; modo: Modo } | null>(null);
  const [posNav, setPosNav] = useState<(LatLon & { rumo: number | null }) | null>(null);
  const [camadasAbertas, setCamadasAbertas] = useState(false);
  const [relatar, setRelatar] = useState<LatLon | null>(null);
  const [relatoAberto, setRelatoAberto] = useState<Relato | null>(null);
  const [remotos, setRemotos] = useState<Relato[]>([]);
  const [semRede, setSemRede] = useState(false);
  const [snap, setSnap] = useState(initialHit ? 1 : 0);
  // Procurar para comprar: intenção percebida, título (produto ou grupo), folhas de preço, comparação e imóveis.
  const [compra, setCompra] = useState<{ i: Intencao; titulo: string } | null>(null);
  const [aPerceber, setAPerceber] = useState(false);
  const [indicar, setIndicar] = useState<LugarLinha | null>(null);
  const [comparar, setComparar] = useState(false);
  const [imoveisAberto, setImoveisAberto] = useState(false);
  const [remotosPreco, setRemotosPreco] = useState<Map<string, Agregado>>(new Map());
  const [minutosRota, setMinutosRota] = useState<Map<string, number>>(new Map());
  const meusPrecos = precosLocais.usar();
  const center = useRef<LatLon | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  useEffect(() => {
    getPlace().then((pl) => { if (!alive.current) return; setPlace(pl); if (!initialHit && !pl.approximate) map.current?.flyTo(pl, 15); }).catch(() => { if (alive.current) setPlace(LUANDA); });
    load<string[]>(RECENT_KEY, []).then((r) => { if (alive.current) setRecent(Array.isArray(r) ? r : []); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Pedido vindo do FDAIE (mapas.produto.procurar): abre já a lista das lojas.
  const pedidoInicial = typeof params?.pesquisa === 'string' ? params.pesquisa : '';
  useEffect(() => { if (pedidoInicial && place) search(pedidoInicial); }, [pedidoInicial, !!place]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = useResource({
    load: async () => {
      const near = center.current ?? place ?? LUANDA;
      const cat = query?.bounded ? NEARBY.find((n) => n.q === query.q) : undefined;
      try {
        const res = cat ? await overpass(cat.tag, near) : await procurar(query?.q ?? '', near, !!query?.bounded);
        setSemRede(false);
        return res;
      } catch (e) {
        const local = await pesquisaSemRede(query?.q ?? '', near, cat?.cat);
        if (local.length) { setSemRede(true); return local; }
        throw e;
      }
    },
    enabled: !!query && !!place, deps: [query?.q, query?.bounded, !!place],
  });
  const origin = place ?? LUANDA;
  const rc = useResource({
    load: async () => lugaresParaComprar(compra!.i.categorias, center.current ?? place ?? LUANDA, compra!.i.restricoes.perto ? 1500 : 3000),
    enabled: !!compra && !!place, deps: [compra?.i.texto, compra?.i.categorias.join(','), !!place],
  });
  const linhasBase = useMemo(() => (rc.data ?? []).map(linhaDe), [rc.data]);
  const resCompra = useMemo(() => (compra && rc.data ? montar(linhasBase, {
    perto: origin, intencao: compra.i, relatos: meusPrecos, remotos: remotosPreco, minutos: minutosRota, agora: Date.now(), quando: new Date(), custoKm: p.custoKm, ordem: compra.i.produto ? p.ordemComprar : 'perto',
  }) : null), [compra, rc.data, linhasBase, origin, meusPrecos, remotosPreco, minutosRota, p.custoKm, p.ordemComprar]);
  // Tempo de carro pelo motor de rotas (uma só tabela do OSRM, até 24 lojas mais perto), só com a posição exacta.
  useEffect(() => {
    setMinutosRota(new Map());
    if (!compra || !linhasBase.length || !place || place.approximate) return;
    let vivo = true;
    const perto = [...linhasBase].sort((a, b) => haversineM(place, a) - haversineM(place, b)).slice(0, 24);
    tabela('carro', [place, ...perto]).then((m) => {
      if (!vivo || !m) return;
      setMinutosRota(new Map(perto.map((l, i) => [l.id, Math.round((m[0][i + 1] ?? 1e9) / 60)] as [string, number]).filter(([, v]) => v < 1e6)));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [linhasBase]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits = useMemo<Hit[]>(() => {
    if (compra && !pinned) return (resCompra?.linhas ?? []).map((l) => l.lugar.hit);
    if (pinned && !query) return [pinned];
    if (initialHit && !query) return [initialHit];
    const list = (r.data ?? []).filter(valid);
    return [...list].sort((a, b) => distM(origin, a) - distM(origin, b)).slice(0, 40);
  }, [r.data, origin, initialHit, query, pinned, compra, resCompra]);
  const markers = useMemo(() => hits.map((h, i) => {
    const l = compra && !pinned ? resCompra?.linhas[i] : undefined;
    return { lat: +h.lat, lon: +h.lon, label: nameOf(h), ...(l?.preco && !l.preco.antigo ? { preco: fmtPino(l.preco) } : {}) };
  }), [hits, compra, pinned, resCompra]);
  const selected = sel != null && sel < hits.length ? hits[sel] : null;
  const me = useMemo(() => (posNav ?? (place && !place.approximate ? { lat: place.lat, lon: place.lon } : null)), [place, posNav]);
  const modo: Modo2 = planear && selected ? 'rotas' : selected ? 'lugar' : 'inicio';

  // Relatos: os do telefone e, com servidor, os da zona visível (no máximo um pedido por minuto e zona).
  const caixaVista = useMemo<Caixa | null>(() => {
    if (!vista) return null;
    const d = Math.min(0.5, 360 / 2 ** vista.zoom * 1.5);
    return [vista.lon - d, vista.lat - d / 2, vista.lon + d, vista.lat + d / 2];
  }, [vista]);
  const chaveZona = caixaVista ? caixaVista.map((x) => x.toFixed(2)).join(',') : '';
  useEffect(() => {
    if (!caixaVista || !p.relatosNoMapa) return;
    let vivo = true;
    relatosDaZona(caixaVista).then((rs) => { if (vivo) setRemotos(rs); }).catch(() => {});
    return () => { vivo = false; };
  }, [chaveZona, p.relatosNoMapa]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const prod = compra?.i.produto?.id;
    if (!prod || !caixaVista) { setRemotosPreco(new Map()); return; }
    let vivo = true;
    precosDaZona(prod, caixaVista).then((rs) => { if (vivo) setRemotosPreco(new Map(rs.map((x) => [x.lugar, x.agregado]))); }).catch(() => {});
    return () => { vivo = false; };
  }, [compra?.i.produto?.id, chaveZona]); // eslint-disable-line react-hooks/exhaustive-deps
  const todosRelatos = useMemo(() => {
    const vistos = new Set<string>();
    return [...locais, ...remotos].filter((x) => activo(x) && !vistos.has(x.id) && (vistos.add(x.id), true));
  }, [locais, remotos]);

  useEffect(() => {
    if (initialHit && !query) { map.current?.flyTo({ lat: +initialHit.lat, lon: +initialHit.lon }, 16); return; }
    if (!hits.length) return;
    setSel(null);
    map.current?.fit(hits.slice(0, 30).map((h) => ({ lat: +h.lat, lon: +h.lon })), 15);
  }, [r.data, initialHit, query]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!compra || !rc.data?.length) return;
    setSel(null);
    map.current?.fit(rc.data.slice(0, 30).map((h) => ({ lat: +h.lat, lon: +h.lon })), 16);
  }, [rc.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const rotaSel = rotas.lista[rotas.sel];
  useEffect(() => {
    const l = rotaSel?.linha;
    if (l && l.length > 1 && !nav) map.current?.fit(l.filter((_, i) => i % 4 === 0 || i === l.length - 1).map(([lat, lon]) => ({ lat, lon })), 16);
  }, [rotaSel, nav]);
  useEffect(() => { if (posNav && nav) map.current?.seguir(posNav, posNav.rumo, 17); }, [posNav, nav]);

  const pick = (i: number) => {
    const h = hits[i];
    if (!h) return;
    tap('select');
    Keyboard.dismiss();
    setSel(i); setPlanear(false);
    setSnap(1);
    map.current?.flyTo({ lat: +h.lat, lon: +h.lon }, 16);
  };
  const search = async (v: string) => {
    const t = v.trim();
    Keyboard.dismiss();
    setSel(null); setPinned(null); setPlanear(false);
    if (!t) { setQuery(null); setCompra(null); return; }
    setQ(t);
    setSnap(1);
    const next = [t, ...recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    setRecent(next);
    save(RECENT_KEY, next);
    // "quero comprar carne", "farmácia aberta agora": lojas e preços. O resto: lugar ou morada pelo Nominatim.
    let i = lerIntencao(t);
    if (i.tipo === 'desconhecido' && i.comprar) {
      setAPerceber(true); setQuery(null); setCompra(null);
      i = await perceber(t).catch(() => i);
      if (!alive.current) return;
      setAPerceber(false);
    }
    if (i.tipo !== 'desconhecido') {
      setQuery(null);
      setCompra({ i, titulo: i.produto ? `Comprar ${i.produto.nome.toLowerCase()}` : CATEGORIAS.find((c) => c.id === i.lugar)?.plural ?? 'Lugares' });
      return;
    }
    setCompra(null);
    setQuery({ q: i.comprar && i.resto ? i.resto : t, bounded: false });
  };
  const grupo = (id: string) => {
    Keyboard.dismiss();
    setSel(null); setPinned(null); setPlanear(false); setQuery(null); setQ('');
    if (compra?.i.texto === GRUPOS.find((g) => g.id === id)?.nome) { setCompra(null); setSnap(0); return; }
    setCompra({ i: intencaoDeGrupo(id), titulo: GRUPOS.find((g) => g.id === id)?.nome ?? 'Lugares' });
    setSnap(1);
  };
  const category = (cq: string) => {
    Keyboard.dismiss();
    setSel(null); setPinned(null); setPlanear(false); setCompra(null); setQ('');
    if (query?.q === cq && query.bounded) { setQuery(null); setSnap(0); return; }
    setQuery({ q: cq, bounded: true });
    setSnap(1);
  };
  const clearRecent = () => { setRecent([]); save(RECENT_KEY, []); };
  const abrirPonto = (h: Hit, zoom = 16) => {
    tap('select');
    Keyboard.dismiss();
    setQuery(null); setPlanear(false);
    setPinned(h);
    setSel(0);
    setSnap(1);
    map.current?.flyTo({ lat: +h.lat, lon: +h.lon }, zoom);
  };
  const openSaved = (g: Guardado) => abrirPonto({ place_id: -Math.round(g.at || 1), display_name: [g.name, g.addr].filter(Boolean).join(', '), lat: String(g.lat), lon: String(g.lon), type: '', name: g.name });
  const longo = async (pt: LatLon) => {
    tap('warn');
    const base: Hit = { place_id: -Date.now(), name: 'Ponto no mapa', display_name: `Ponto no mapa, ${pt.lat.toFixed(5)}, ${pt.lon.toFixed(5)}`, lat: String(pt.lat), lon: String(pt.lon), type: '' };
    abrirPonto(base, Math.max(16, vista?.zoom ?? 16));
    const h = await inverso(pt).catch(() => null);
    if (h && alive.current) setPinned({ ...h, lat: String(pt.lat), lon: String(pt.lon), name: h.name || nameOf(h) });
  };

  const useMine = async () => {
    resetPlace();
    const pl = await getPlace().catch(() => LUANDA);
    if (!alive.current) return;
    setPlace(pl);
    if (!pl.approximate) { center.current = null; map.current?.flyTo(pl, 16); return; }
    const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
    if (perm && perm.status !== 'granted' && perm.canAskAgain === false) {
      alerta(tMapas('index.localizacao_recusada'), tMapas('index.usar_sua_posicao_abra'), [
        { text: tMapas('index.agora_nao'), style: 'cancel' },
        { text: tMapas('index.abrir_definicoes'), onPress: () => { Linking.openSettings().catch(() => {}); } },
      ]);
    } else if (perm?.status === 'granted') {
      alerta(tMapas('index.sem_posicao'), tMapas('index.nao_consegui_ler_posicao'));
    }
  };

  // Voltar do Android: primeiro a navegação, depois o planeador, o lugar e a pesquisa.
  useBackIntercept(() => {
    if (nav) { alerta(tMapas('index.terminar_navegacao'), undefined, [{ text: tMapas('index.continuar'), style: 'cancel' }, { text: tMapas('index.terminar'), style: 'destructive', onPress: () => { setNav(null); setPosNav(null); } }]); return true; }
    if (planear) { setPlanear(false); setRotas({ lista: [], sel: 0 }); return true; }
    if (selected) { setSel(null); setPinned(null); return true; }
    if (query) { setQuery(null); setQ(''); setSnap(0); return true; }
    if (compra) { setCompra(null); setQ(''); setSnap(0); return true; }
    return false;
  });

  const weather = useResource({ load: () => getWeather(origin.lat, origin.lon), enabled: !!place, deps: [origin.lat, origin.lon] });

  const snaps = useMemo(() => [128 + insets.bottom + playerInset, Math.round(H * 0.5), Math.round(H * 0.88)], [H, insets.bottom, playerInset]);
  const topSpace = insets.top + 8 + 50 + 12 + 36 + 12;
  const padding = useMemo(() => (nav ? { top: insets.top + 180, bottom: 220 } : { top: topSpace, bottom: Math.min(snaps[snap], snaps[1]) }), [topSpace, snaps, snap, nav, insets.top]);

  const sat = p.satelite === 'gibs' ? SATELITE_GIBS : p.satelite === 'eox' ? SATELITE_EOX : null;
  const camadas = useMemo<Camadas>(() => ({ satelite: sat ? { url: sat.url, nivelMax: sat.nivelMax, atribuicao: sat.atribuicao } : null, relevo: p.relevo }), [sat, p.relevo]);
  const det = vista ? detalhe(vista.zoom, vista.lat, sat ?? undefined) : null;
  const offline = listaPacotes.some((x) => x.partesFeitas > 0);
  const zonaGuardada = !!vista && listaPacotes.some((x) => cobre(x, vista, 0));

  const destino: PontoRota | null = selected ? { nome: nameOf(selected), lat: +selected.lat, lon: +selected.lon } : null;
  // Sem posição exacta, a partida é o centro do mapa (a pessoa arrasta o mapa até ao ponto de partida).
  const origemRota: PontoRota | null = place && !place.approximate ? { nome: 'A sua localização', lat: place.lat, lon: place.lon }
    : vista ? { nome: 'Centro do mapa (sem a sua localização)', lat: vista.lat, lon: vista.lon } : null;
  const rotasDesenho = useMemo(() => {
    if (nav) return [{ linha: nav.rota.linha, principal: true, id: 0 }];
    if (!planear) return [];
    return rotas.lista.map((x, i) => ({ linha: x.linha, principal: i === rotas.sel, id: i })).sort((a, b) => Number(a.principal) - Number(b.principal));
  }, [rotas, planear, nav]);

  const title = modo === 'rotas' && destino ? `Até ${destino.nome}` : selected ? nameOf(selected) : compra ? compra.titulo : aPerceber ? 'A perceber o pedido' : query ? (query.bounded ? NEARBY.find((n) => n.q === query.q)?.label ?? 'Resultados' : query.q) : 'Perto de si';
  const sub = modo === 'rotas' ? (rotaSel ? `${rotas.lista.length} ${rotas.lista.length === 1 ? 'rota' : 'rotas'}, a escolhida com ${fmtDistancia(rotaSel.metros)}` : 'A preparar as rotas')
    : selected ? (me ? `${fmtDistancia(distM(me, selected))} daqui` : addrOf(selected))
      : compra
        ? (rc.status === 'loading' ? 'A procurar lojas perto' : rc.status === 'error' ? 'O mapa das lojas não respondeu' : `${resCompra?.linhas.length ?? 0} ${(resCompra?.linhas.length ?? 0) === 1 ? 'lugar' : 'lugares'}${compra.i.produto ? `, ${resCompra?.linhas.filter((l) => l.preco).length ?? 0} com preço` : ''}`)
      : query
        ? (r.status === 'loading' ? 'A procurar' : r.status === 'error' ? 'A pesquisa falhou' : `${hits.length} ${hits.length === 1 ? 'lugar' : 'lugares'}${semRede ? ', sem rede' : ''}`)
        : weather.data ? `${Math.round(weather.data.temp)}°, ${describe(weather.data.code).toLowerCase()}` : place?.approximate ? 'Posição aproximada' : 'Pesquise ou escolha uma categoria';

  const fecharTopo = () => {
    if (planear) { setPlanear(false); setRotas({ lista: [], sel: 0 }); return; }
    if (selected) { setSel(null); setPinned(null); return; }
    setQuery(null); setCompra(null); setQ(''); setSnap(0);
  };
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: ESPACO.m, paddingHorizontal: 20, paddingBottom: ESPACO.m }}>
      <View style={{ flex: 1, gap: ESPACO.xxs }}>
        <Dot size={22} numberOfLines={1} accessibilityRole="header">{title}</Dot>
        <T size="nota" muted numberOfLines={1}>{sub}</T>
      </View>
      {(selected || query || compra) && (
        <IconButton label={planear ? tMapas('index.fechar_rotas') : selected ? tMapas('index.voltar_aos_resultados') : tMapas('index.fechar_pesquisa')} size={40} onPress={fecharTopo}>
          <Cruz color={theme.ink} />
        </IconButton>
      )}
    </View>
  );

  const floating = (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: -112, height: 108, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: ESPACO.l, opacity: snap === 2 ? 0 : 1 }}>
      <View pointerEvents="none" style={{ flex: 1, marginEnd: ESPACO.m, marginBottom: ESPACO.xxs }}>
        <Etiqueta texto={`© OpenStreetMap, OpenMapTiles, OpenFreeMap${sat ? `, ${sat.id === 'gibs' ? 'NASA GIBS' : 'EOX'}` : ''}`} />
      </View>
      <View style={{ gap: ESPACO.s }}>
        <BotaoMapa label={tMapas('index.relatar_problema_estrada')} onPress={() => setRelatar(me ?? vista ?? origin)}><T weight="800">!</T></BotaoMapa>
        <BotaoMapa label={tMapas('index.ir_minha_localizacao')} onPress={useMine} active={!!me}><Alvo color={me ? theme.accent : theme.ink} /></BotaoMapa>
      </View>
    </View>
  );

  let content: React.ReactNode;
  if (modo === 'rotas' && destino) {
    content = (
      <PlaneadorRotas origem={origemFixa ?? origemRota} destino={destino} onRotas={(lista, s) => setRotas({ lista, sel: s })} onParagens={setParagens}
        onIniciar={(rota, d, _p, m) => { setNav({ rota, destino: d, modo: m }); setSnap(0); Keyboard.dismiss(); }} />
    );
  } else if (selected) {
    const loja = compra?.i.produto || categoriaDeTags(selected.tags ?? selected.extratags ?? null)?.grupo === 'comprar';
    const linha = paraLinha(selected);
    content = <PlaceDetails key={selected.place_id} hit={selected} me={place} onUseMine={useMine} onRotas={() => { setOrigemFixa(origemRota); setPlanear(true); setSnap(1); }}
      extra={loja ? <PrecosAqui lugarId={linha.id} onIndicar={() => setIndicar(linha)} /> : undefined} />;
  } else if (aPerceber) {
    content = <Loading label={tMapas('index.perceber_pedido')} />;
  } else if (compra) {
    content = <ListaComprar intencao={compra.i} res={resCompra} status={rc.status === 'loading' ? 'loading' : rc.status === 'error' ? 'error' : 'ready'} erro={rc.error} onRetry={rc.reload}
      onPick={pick} onIndicar={(l) => setIndicar(l)} onComparar={() => setComparar(true)} />;
  } else if (query) {
    if (r.status === 'loading' && !initialHit) content = <Loading label={tMapas('index.procurar')} />;
    else if (r.status === 'error') content = <ErrorState message={r.error ?? tMapas('index.pesquisa_falhou_verifique_ligacao')} onRetry={r.reload} />;
    else if (hits.length === 0) content = <EmptyState title={tMapas('index.sem_resultados_nesta_zona')} hint={tMapas('index.mova_mapa_outra_zona')} />;
    else content = (
      <>
        {semRede && <T size="nota" muted>{tMapas('index.sem_rede_resultados_mapa')}</T>}
        {hits.map((h, i) => (
          <Row key={`${h.place_id}-${i}`} title={nameOf(h)} subtitle={`${fmtDistancia(distM(origin, h))}${addrOf(h) ? `, ${addrOf(h)}` : ''}`} onPress={() => pick(i)} />
        ))}
      </>
    );
  } else {
    const porLista = LISTAS.map((l) => ({ l, itens: saved.filter((g) => ((g as GuardadoComLista).lista ?? 'Favoritos') === l) })).filter((x) => x.itens.length);
    content = (
      <View style={{ gap: ESPACO.l }}>
        {place?.approximate && (
          <Card>
            <T size="apoio" muted>{place === LUANDA ? tMapas('index.sem_acesso_sua_posicao') : tMapas('index.posicao_aproximada')}</T>
            <View style={{ flexDirection: 'row', marginTop: ESPACO.m }}><Button kind="ghost" label={tMapas('index.usar_minha_localizacao')} onPress={useMine} /></View>
          </Card>
        )}
        {weather.data && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: ESPACO.l, paddingVertical: ESPACO.xs }}>
            <Dot size={40}>{`${Math.round(weather.data.temp)}°`}</Dot>
            <View style={{ flex: 1 }}>
              <T weight="600">{describe(weather.data.code)}</T>
              <T size="nota" muted>{tMapas('index.maxima_minima_vento_km', { Math: Math.round(weather.data.max), Math2: Math.round(weather.data.min), Math3: Math.round(weather.data.wind) })}</T>
            </View>
          </View>
        )}
        {porLista.map(({ l, itens }) => (
          <View key={l}>
            <SectionTitle>{`${l} (${itens.length})`}</SectionTitle>
            {itens.slice(0, 12).map((g) => (
              <Row key={g.id} title={g.name} subtitle={`${fmtDistancia(distM(origin, g))}${g.addr ? `, ${g.addr}` : ''}`} onPress={() => openSaved(g)} />
            ))}
          </View>
        ))}
        {recent.length > 0 ? (
          <View>
            <SectionTitle action={<Pressable onPress={() => { tap('select'); clearRecent(); }} accessibilityRole="button" hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}><T size="nota" weight="600">{tMapas('index.limpar')}</T></Pressable>}>{tMapas('index.pesquisas_recentes')}</SectionTitle>
            {recent.map((t) => <Row key={t} title={t} onPress={() => search(t)} />)}
          </View>
        ) : (
          saved.length === 0 && <EmptyState title={tMapas('index.procure_lugar_ou_morada')} hint={tMapas('index.ou_toque_numa_categoria')} />
        )}
        <Card>
          <Row title={tMapas('index.mapas_sem_rede')} subtitle={listaPacotes.length ? `${listaPacotes.length} ${listaPacotes.length === 1 ? 'zona guardada' : 'zonas guardadas'}${zonaGuardada ? ', esta zona incluída' : ''}` : tMapas('index.descarregue_luanda_ou_zona')} onPress={() => go('maps', 'offline', caixaVista ? { caixa: caixaVista } : undefined)} />
          <Row title={tMapas('index.camadas')} subtitle={sat ? sat.nome : p.relevo ? tMapas('index.mapa_relevo') : tMapas('index.mapa')} onPress={() => setCamadasAbertas(true)} />
        </Card>
        <T size="legenda" muted>{tMapas('index.mapa_openfreemap_dados_openmaptiles')}</T>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Mapa ref={map} center={initialHit ? { lat: +initialHit.lat, lon: +initialHit.lon } : origin} zoom={initialHit ? 16 : 13}
        me={posNav ?? me} markers={nav ? [] : markers} selected={sel} rotas={rotasDesenho} paragens={planear ? paragens : []}
        relatos={p.relatosNoMapa ? todosRelatos : []} camadas={camadas} offline={offline} lerMosaico={lerMosaico} padding={padding}
        onSelect={(i) => pick(i)} onSelectRota={(id) => setRotas((x) => ({ ...x, sel: id }))} onSelectRelato={(id) => setRelatoAberto(todosRelatos.find((x) => x.id === id) ?? null)}
        onVista={setVista} onMove={(c) => { center.current = c; }} onLongPress={nav ? undefined : longo}
        onTapMap={() => { Keyboard.dismiss(); if (snap > 0 && !selected) setSnap(0); }} />

      {nav ? (
        <Navegacao rotaInicial={nav.rota} destino={nav.destino} modo={nav.modo} relatos={todosRelatos}
          onPosicao={setPosNav} onRota={(rt) => setNav((x) => (x ? { ...x, rota: rt } : x))} onFim={() => { setNav(null); setPosNav(null); map.current?.norte(); }} onRelatar={(pt) => setRelatar(pt)} />
      ) : (
        <>
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top + 8, gap: ESPACO.m }}>
            <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: ESPACO.s, paddingHorizontal: ESPACO.m, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
              <SoloSettingsButton />
              {depth > 1 && !soloHome && (
                <BotaoMapa label={tMapas('index.voltar')} onPress={() => { if (!runBackInterceptors()) back(); }}><BackGlyph color={theme.ink} /></BotaoMapa>
              )}
              <Glass strong style={{ flex: 1, height: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, flexDirection: 'row', alignItems: 'center', paddingLeft: ESPACO.l, paddingRight: ESPACO.s, gap: ESPACO.m }}>
                <Lupa color={theme.muted} />
                {/* Numa View: na web o véu do vidro (posicionado) ficava por cima de um input sem posição e o texto parecia apagado. */}
                <View style={{ flex: 1 }}>
                  <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => search(q)} placeholder={tMapas('index.lugar_morada_ou_produto')} placeholderTextColor={theme.muted}
                    returnKeyType="search" accessibilityLabel={tMapas('index.procurar_lugar_morada_ou')} autoCorrect={false}
                    style={{ flex: 1, fontSize: 16, color: theme.ink, paddingVertical: 0, height: 50 }} />
                </View>
                {!!q && (
                  <Pressable onPress={() => { tap('select'); setQ(''); if (query && !query.bounded) { setQuery(null); setSnap(0); } if (compra) { setCompra(null); setSnap(0); } }} accessibilityRole="button" accessibilityLabel={tMapas('index.limpar_pesquisa')} hitSlop={8}
                    style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
                    <Cruz color={theme.muted} />
                  </Pressable>
                )}
              </Glass>
              <BotaoMapa label={tMapas('index.camadas_mapa')} onPress={() => setCamadasAbertas(true)} active={!!sat || p.relevo}><CamadasGlyph color={theme.ink} /></BotaoMapa>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: ESPACO.s, paddingHorizontal: ESPACO.m }} style={{ flexGrow: 0 }}>
              {NEARBY.map((n) => <MapChip key={n.q} label={n.label} active={query?.q === n.q && query.bounded} onPress={() => category(n.q)} />)}
              {GRUPOS_CHIP.map((g) => <MapChip key={g.id} label={g.id === 'seguranca' ? tMapas('index.seguranca') : g.nome} active={compra?.titulo === g.nome} onPress={() => grupo(g.id)} />)}
              <MapChip label={tMapas('index.imoveis')} onPress={() => setImoveisAberto(true)} />
            </ScrollView>
            {det && vista!.zoom >= 17 && (
              <View pointerEvents="none" style={{ paddingHorizontal: ESPACO.m }} accessibilityLiveRegion="polite">
                <Etiqueta forte={det.ampliado} texto={`Nível ${Math.round(vista!.zoom)} de ${ZOOM_MAX}, ${det.texto}`} />
              </View>
            )}
          </View>

          <MapSheet snaps={snaps} index={snap} onIndex={setSnap} header={header} floating={floating}>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: snaps[snaps.length - 1] - snaps[snap] + insets.bottom + playerInset + 24, gap: ESPACO.xs }}>
              {content}
            </ScrollView>
          </MapSheet>
        </>
      )}

      <FolhaCamadas visible={camadasAbertas} onClose={() => setCamadasAbertas(false)} onOffline={() => go('maps', 'offline', caixaVista ? { caixa: caixaVista } : undefined)} />
      <FolhaRelatar ponto={relatar} onClose={() => setRelatar(null)} />
      <FolhaRelato relato={relatoAberto} onClose={() => setRelatoAberto(null)} />
      <FolhaPreco lugar={indicar} produtoInicial={compra?.i.produto ?? null} onClose={() => setIndicar(null)} />
      {compra && <FolhaComparar visible={comparar} onClose={() => setComparar(false)} intencao={compra.i} res={resCompra} />}
      <FolhaImoveis visible={imoveisAberto} onClose={() => setImoveisAberto(false)} centro={vista ?? origin} />
    </View>
  );
}

/** Lugar aberto pela pesquisa global: abre o mapa de ecrã inteiro já nesse lugar. */
function PlaceScreen({ params }: ScreenProps) {
  return <MapsHome params={params} />;
}

function OfflinePage({ params }: ScreenProps) {
  return <OfflineScreen params={params} />;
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
    <Card onPress={() => go('maps')} accessibilityLabel={tMapas('index.abrir_mapas_tempo')}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T size={12} muted weight="600">{place?.label ?? tMapas('index.localizacao')}</T>
          <T size={15} style={{ marginTop: 4 }}>{w.data ? tMapas('index.graus', { v: describe(w.data.code), Math: Math.round(w.data.min), Math2: Math.round(w.data.max) }) : w.status === 'error' ? tMapas('index.tempo_indisponivel_agora') : tMapas('index.ver_tempo')}</T>
        </View>
        <Dot size={44} color={w.data ? theme.ink : theme.muted}>{w.data ? `${Math.round(w.data.temp)}°` : '--'}</Dot>
      </View>
    </Card>
  );
}

registerModule({
  id: 'maps',
  en: { title: "Maps", tagline: "Places, shops with prices, smart routes and offline maps" },
  title: 'Mapas',
  glyph: 'P',
  tagline: 'Lugares, lojas com preços, rotas inteligentes e mapas sem rede',
  order: 6,
  screens: { index: MapsHome, place: PlaceScreen, offline: OfflinePage },
  HomeCard: WeatherCard,
  search: async (q) => {
    const place = await getPlace();
    return (await procurar(q, place)).filter(valid).slice(0, 4).map((h) => ({ id: `p-${h.place_id}`, moduleId: 'maps', title: nameOf(h), subtitle: addrOf(h), screen: 'place', params: { hit: h } }));
  },
  sources: [
    { name: 'OpenFreeMap', url: 'https://openfreemap.org/', licence: 'Mosaicos vectoriais sem chave; descargas sem rede até 3000 mosaicos e 50 MB por parte; atribuição OpenMapTiles e OpenStreetMap' },
    { name: 'OpenLayers', url: 'https://openlayers.org/', licence: 'BSD-2-Clause' },
    { name: 'ol-mapbox-style', url: 'https://github.com/openlayers/ol-mapbox-style', licence: 'BSD-2-Clause' },
    { name: 'Nominatim (OpenStreetMap)', url: 'https://nominatim.org/', licence: 'Sem chave; 1 pedido/s no servidor público; ODbL' },
    { name: 'Photon (Komoot)', url: 'https://photon.komoot.io/', licence: 'Recurso ocasional quando o Nominatim falha; ODbL' },
    { name: 'Overpass API', url: 'https://overpass-api.de/', licence: 'Sem chave; uso moderado; ODbL' },
    { name: 'OSRM da FOSSGIS', url: 'https://routing.openstreetmap.de/', licence: 'Um pedido por segundo, sem uso intensivo; BSD-2-Clause no motor, ODbL nos dados' },
    { name: 'NASA GIBS (Blue Marble)', url: 'https://www.earthdata.nasa.gov/gibs', licence: 'Dados abertos da NASA, com menção' },
    { name: 'EOX Sentinel-2 cloudless', url: 'https://cloudless.eox.at/', licence: 'CC BY-NC-SA 4.0, só uso não comercial' },
    { name: 'Mapzen Terrain Tiles (AWS)', url: 'https://registry.opendata.aws/terrain-tiles/', licence: 'Dados abertos com atribuição das fontes' },
    { name: 'Open-Meteo', url: 'https://open-meteo.com/', licence: 'Sem chave; não comercial até 10 000/dia; CC BY 4.0' },
    { name: 'Open Prices (Open Food Facts)', url: 'https://prices.openfoodfacts.org/', licence: 'ODbL; 2 pedidos por segundo por IP; só produtos com código de barras, a pedido da pessoa' },
    { name: 'Preços da comunidade (função precos da Neon)', url: 'https://neon.com/', licence: 'Dados próprios sem identidade; por publicar' },
  ],
});
