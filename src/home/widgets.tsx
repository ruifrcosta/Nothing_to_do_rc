import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { useTheme, type Theme } from '../core/theme';
import { useNav } from '../core/nav';
import { usePlayer } from '../core/player';
import { load, save } from '../core/storage';
import { Ponto } from '../../modules/ponto';
import { Dot, T } from '../ui/kit';
import { motionReduced } from '../ui/motion';
import { getPlace } from '../modules/maps/location';
import { describe, getWeather, type Weather } from '../modules/maps/weather';
import { readEvents } from '../modules/calendar';
import { QUOTES, dayIndex } from '../data/offline';

/** Motor de widgets do ecrã inicial: grelha de 4 colunas, widgets com dados reais, edição directa. */

export type Size = 's' | 'm' | 'l';
export type WidgetType = 'clock' | 'digital' | 'date' | 'weather' | 'battery' | 'torch' | 'music' | 'event' | 'holiday' | 'quote' | 'fdaie' | 'search';
export type Placed = { id: string; type: WidgetType; size: Size };

type Def = { label: string; sizes: Size[]; round?: boolean };
export const WIDGETS: Record<WidgetType, Def> = {
  clock: { label: 'Relógio analógico', sizes: ['l', 's'], round: true },
  digital: { label: 'Relógio em pontos', sizes: ['m', 'l'] },
  date: { label: 'Data', sizes: ['s', 'm'] },
  weather: { label: 'Tempo', sizes: ['m', 's'] },
  battery: { label: 'Bateria', sizes: ['s'], round: true },
  torch: { label: 'Lanterna', sizes: ['s'], round: true },
  music: { label: 'Música a tocar', sizes: ['m', 'l'] },
  event: { label: 'Próximo evento', sizes: ['m', 'l'] },
  holiday: { label: 'Próximo feriado', sizes: ['s', 'm'] },
  quote: { label: 'Frase do dia', sizes: ['m', 'l'] },
  fdaie: { label: 'FDAIE', sizes: ['m', 's'] },
  search: { label: 'Pesquisa', sizes: ['m'] },
};

const DEFAULT_LAYOUT: Placed[] = [
  { id: 'w1', type: 'clock', size: 'l' },
  { id: 'w2', type: 'weather', size: 'm' },
  { id: 'w3', type: 'date', size: 's' },
  { id: 'w4', type: 'torch', size: 's' },
  { id: 'w5', type: 'music', size: 'm' },
  { id: 'w6', type: 'battery', size: 's' },
  { id: 'w7', type: 'holiday', size: 's' },
  { id: 'w8', type: 'event', size: 'm' },
  { id: 'w9', type: 'fdaie', size: 'm' },
  { id: 'w10', type: 'quote', size: 'm' },
];

const KEY = 'home:pages';
let pagesCache: Placed[][] | null = null;
const listeners = new Set<(l: Placed[][]) => void>();
async function loadPages(): Promise<Placed[][]> {
  const saved = await load<Placed[][] | null>(KEY, null);
  if (saved && saved.length) return saved;
  // Migração: a disposição de uma só página passa a ser a primeira página.
  const old = await load<Placed[] | null>('home:widgets', null);
  return [old ?? DEFAULT_LAYOUT];
}
export function usePages() {
  const [l, setL] = useState<Placed[][]>(pagesCache ?? [DEFAULT_LAYOUT]);
  useEffect(() => {
    listeners.add(setL);
    if (!pagesCache) loadPages().then((v) => { pagesCache = v; listeners.forEach((f) => f(v)); });
    return () => { listeners.delete(setL); };
  }, []);
  return l;
}
export function setPages(p: Placed[][]) {
  pagesCache = p;
  listeners.forEach((f) => f(p));
  save(KEY, p);
}
export const resetLayout = () => setPages([DEFAULT_LAYOUT]);

/** Junta um widget à primeira página (usado pelo FDAIE). */
export async function addWidget(type: WidgetType) {
  const pages = pagesCache ?? (await loadPages());
  const size = WIDGETS[type].sizes[0];
  setPages(pages.map((p, i) => (i === 0 ? [...p, { id: `w${Date.now()}`, type, size }] : p)));
}

const span = (s: Size) => (s === 's' ? [1, 1] : s === 'm' ? [2, 1] : [2, 2]);

/** Coloca os widgets na grelha pela ordem, no primeiro espaço livre. */
function pack(items: Placed[], cols: number) {
  const grid: boolean[][] = [];
  const out: { item: Placed; x: number; y: number; w: number; h: number }[] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    if (x + w > cols) return false;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (grid[j]?.[i]) return false;
    return true;
  };
  for (const item of items) {
    const [w, h] = span(item.size);
    for (let y = 0; ; y++) {
      let placed = false;
      for (let x = 0; x < cols; x++) {
        if (free(x, y, w, h)) {
          for (let j = y; j < y + h; j++) { grid[j] = grid[j] ?? []; for (let i = x; i < x + w; i++) grid[j][i] = true; }
          out.push({ item, x, y, w, h });
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
  }
  return { out, rows: grid.length };
}

function useNow(stepMs: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), stepMs);
    return () => clearInterval(t);
  }, [stepMs]);
  return now;
}

type WProps = { size: Size; cell: number; theme: Theme };

const AnalogClock = memo(function AnalogClock({ size, cell, theme }: WProps) {
  const now = useNow(1000);
  const d = size === 'l' ? cell * 2 + 12 : cell;
  const face = theme.mode === 'dark' ? '#F2F2EF' : '#FFFFFF';
  const hand = (deg: number, len: number, w: number, color: string) => (
    <View style={{ position: 'absolute', left: d / 2 - w / 2, top: d / 2 - len, width: w, height: len * 2, transform: [{ rotate: `${deg}deg` }] }}>
      <View style={{ width: w, height: len, borderRadius: w / 2, backgroundColor: color }} />
    </View>
  );
  const s = now.getSeconds(), m = now.getMinutes() + s / 60, h = (now.getHours() % 12) + m / 60;
  return (
    <View accessible accessibilityLabel={`São ${now.getHours()} e ${now.getMinutes()}`} style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: face }}>
      {Array.from({ length: 12 }).map((_, i) => {
        const a = (i * 30 * Math.PI) / 180, r = d / 2 - d * 0.08;
        const big = i % 3 === 0;
        const dd = big ? d * 0.035 : d * 0.02;
        return <View key={i} style={{ position: 'absolute', width: dd, height: dd, borderRadius: dd / 2, backgroundColor: '#111111', left: d / 2 + r * Math.sin(a) - dd / 2, top: d / 2 - r * Math.cos(a) - dd / 2 }} />;
      })}
      {hand(h * 30, d * 0.24, d * 0.035, '#111111')}
      {hand(m * 6, d * 0.36, d * 0.025, '#111111')}
      {hand(s * 6, d * 0.4, Math.max(1.5, d * 0.008), theme.accent)}
      <View style={{ position: 'absolute', left: d / 2 - d * 0.03, top: d / 2 - d * 0.03, width: d * 0.06, height: d * 0.06, borderRadius: d * 0.03, backgroundColor: theme.accent }} />
    </View>
  );
});

function DigitalClock({ size, cell, theme }: WProps) {
  const now = useNow(10000);
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  const fs = size === 'l' ? cell * 0.95 : cell * 0.62;
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Dot size={fs} accessibilityLabel={`São ${hh} e ${mm}`}>{hh}<Dot size={fs} color={theme.accent}>:</Dot>{mm}</Dot>
      {size === 'l' && <T muted style={{ textTransform: 'capitalize' }}>{now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</T>}
    </View>
  );
}

function DateW({ size, cell }: WProps) {
  const now = useNow(60000);
  const wd = now.toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '');
  return (
    <View style={{ flex: 1, flexDirection: size === 'm' ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: size === 'm' ? 14 : 0 }}>
      <Dot size={cell * 0.5}>{now.getDate()}</Dot>
      <T size={13} muted style={{ textTransform: 'uppercase', letterSpacing: 1 }}>{size === 'm' ? now.toLocaleDateString('pt-PT', { weekday: 'long', month: 'long' }) : wd}</T>
    </View>
  );
}

function WeatherW({ size, cell }: WProps) {
  const [w, setW] = useState<(Weather & { label: string }) | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    getPlace().then(async (p) => { const r = await getWeather(p.lat, p.lon); if (alive) setW({ ...r, label: p.approximate ? p.label : 'Aqui' }); }).catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, []);
  if (!w) return <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}><T muted size={13}>{err ? 'Tempo indisponível' : 'A ler o tempo'}</T></View>;
  if (size === 's') return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Dot size={cell * 0.34}>{Math.round(w.temp)}°</Dot><T size={11} muted numberOfLines={1}>{describe(w.code)}</T></View>;
  return (
    <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <T size={12} muted style={{ textTransform: 'uppercase', letterSpacing: 1 }}>{w.label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Dot size={cell * 0.42}>{Math.round(w.temp)}°</Dot>
        <View style={{ alignItems: 'flex-end' }}><T size={13} numberOfLines={1}>{describe(w.code)}</T><T size={12} muted>{Math.round(w.max)}° {Math.round(w.min)}°</T></View>
      </View>
    </View>
  );
}

function useControl() {
  const [s, setS] = useState(() => { try { return Ponto?.controlState() ?? null; } catch { return null; } });
  useEffect(() => {
    if (!Ponto) return;
    const t = setInterval(() => { try { setS(Ponto!.controlState()); } catch {} }, 15000);
    return () => clearInterval(t);
  }, []);
  return [s, setS] as const;
}

function BatteryW({ cell, theme }: WProps) {
  const [s] = useControl();
  const pct = s?.battery ?? null;
  const n = 20, r = cell / 2 - cell * 0.1;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={pct == null ? 'Bateria' : `Bateria a ${pct} por cento`}>
      {Array.from({ length: n }).map((_, i) => {
        const a = (i / n) * 2 * Math.PI, on = pct != null && i / n < pct / 100, dd = cell * 0.045;
        return <View key={i} style={{ position: 'absolute', width: dd, height: dd, borderRadius: dd / 2, left: cell / 2 + r * Math.sin(a) - dd / 2, top: cell / 2 - r * Math.cos(a) - dd / 2, backgroundColor: on ? (pct! <= 15 ? theme.accent : theme.ink) : theme.line }} />;
      })}
      <Dot size={cell * 0.24}>{pct == null ? '--' : pct}</Dot>
      <T size={10} muted>{s?.charging ? 'a carregar' : '%'}</T>
    </View>
  );
}

function TorchW({ cell, theme }: WProps) {
  const [s, setS] = useControl();
  const on = !!s?.torch;
  return (
    <Pressable onPress={() => { if (!Ponto) return; Ponto.setTorch(!on); try { setS(Ponto.controlState()); } catch {} }} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel="Lanterna"
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: cell, backgroundColor: on ? theme.accent : 'transparent' }}>
      <View style={{ width: cell * 0.3, height: cell * 0.3, borderRadius: cell * 0.15, borderWidth: cell * 0.04, borderColor: on ? '#FFFFFF' : theme.accent, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: cell * 0.08, height: cell * 0.08, borderRadius: cell * 0.04, backgroundColor: on ? '#FFFFFF' : theme.accent }} />
      </View>
    </Pressable>
  );
}

function MusicW({ size, theme }: WProps) {
  const p = usePlayer();
  const { go } = useNav();
  const ext = useExternalMedia(!p.track);
  const title = p.track?.title ?? ext?.title ?? 'Nada a tocar';
  const sub = p.track?.subtitle ?? ext?.artist ?? 'Toque para abrir a Música';
  const playing = p.track ? p.playing : !!ext?.playing;
  const toggle = () => (p.track ? p.toggle() : ext?.active ? Ponto?.mediaAction('toggle') : go('audio'));
  return (
    <Pressable onPress={() => (p.track ? go('audio', 'player') : go('audio'))} style={{ flex: 1, padding: 14, flexDirection: size === 'l' ? 'column' : 'row', alignItems: size === 'l' ? 'flex-start' : 'center', justifyContent: 'space-between', gap: 10 }} accessibilityRole="button" accessibilityLabel={`${title}. Abrir a Música`}>
      <View style={{ flex: size === 'l' ? 0 : 1 }}>
        <Bars playing={playing} color={theme.accent} />
        <T size={14} weight="600" numberOfLines={1} style={{ marginTop: 6 }}>{title}</T>
        <T size={12} muted numberOfLines={1}>{sub}</T>
      </View>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={playing ? 'Pausa' : 'Tocar'} hitSlop={8}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center', alignSelf: size === 'l' ? 'flex-end' : 'center' }}>
        {playing
          ? <View style={{ flexDirection: 'row', gap: 4 }}><View style={{ width: 4, height: 14, backgroundColor: theme.onInvert, borderRadius: 1 }} /><View style={{ width: 4, height: 14, backgroundColor: theme.onInvert, borderRadius: 1 }} /></View>
          : <View style={{ marginLeft: 3, width: 0, height: 0, borderTopWidth: 8, borderBottomWidth: 8, borderLeftWidth: 13, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: theme.onInvert }} />}
      </Pressable>
    </Pressable>
  );
}

function useExternalMedia(enabled: boolean) {
  const [m, setM] = useState<ReturnType<NonNullable<typeof Ponto>['media']> | null>(null);
  useEffect(() => {
    if (!enabled || !Ponto) return;
    const read = () => { try { const v = Ponto!.media(); setM(v.title ? v : null); } catch {} };
    read();
    const t = setInterval(read, 5000);
    return () => clearInterval(t);
  }, [enabled]);
  return m;
}

/** Barras animadas do leitor; param quando nada toca ou quando o movimento está reduzido. */
function Bars({ playing, color }: { playing: boolean; color: string }) {
  const vals = useRef([0, 1, 2, 3].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    motionReduced().then((reduce) => {
      if (!playing || reduce) return;
      loop = Animated.loop(Animated.parallel(vals.map((v, i) => Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.3, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]))));
      loop.start();
    });
    return () => { loop?.stop(); };
  }, [playing, vals]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 16 }}>
      {vals.map((v, i) => <Animated.View key={i} style={{ width: 4, height: 16, borderRadius: 2, backgroundColor: color, transform: [{ scaleY: v }] }} />)}
    </View>
  );
}

function EventW({ size }: WProps) {
  const { go } = useNav();
  const [st, setSt] = useState<{ kind: 'loading' | 'denied' | 'none' | 'ok'; title?: string; when?: string; more?: number }>({ kind: 'loading' });
  useEffect(() => {
    if (Platform.OS === 'web') return setSt({ kind: 'none' });
    let alive = true;
    Calendar.getCalendarPermissionsAsync().then(async (p) => {
      if (p.status !== 'granted') return alive && setSt({ kind: 'denied' });
      const r = await readEvents(7);
      const next = r.events.filter((e) => e.end.getTime() > Date.now());
      if (!alive) return;
      if (!next.length) return setSt({ kind: 'none' });
      const e = next[0];
      const today = e.start.toDateString() === new Date().toDateString();
      const when = e.allDay ? (today ? 'Hoje' : e.start.toLocaleDateString('pt-PT', { weekday: 'long' })) : `${today ? 'Hoje' : e.start.toLocaleDateString('pt-PT', { weekday: 'short' })}, ${e.start.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;
      setSt({ kind: 'ok', title: e.title, when, more: next.length - 1 });
    }).catch(() => alive && setSt({ kind: 'none' }));
    return () => { alive = false; };
  }, []);
  return (
    <Pressable onPress={() => go('calendar')} accessibilityRole="button" style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <T size={12} muted style={{ textTransform: 'uppercase', letterSpacing: 1 }}>{st.kind === 'ok' ? st.when : 'Agenda'}</T>
      <T size={size === 'l' ? 20 : 15} weight="600" numberOfLines={size === 'l' ? 3 : 2}>
        {st.kind === 'ok' ? st.title : st.kind === 'denied' ? 'Toque para ligar o calendário' : st.kind === 'loading' ? 'A ler a agenda' : 'Sem eventos nos próximos dias'}
      </T>
      {st.kind === 'ok' && !!st.more && size === 'l' && <T size={12} muted>Mais {st.more} esta semana</T>}
    </Pressable>
  );
}

const FERIADOS_AO: [number, number, string][] = [
  [1, 1, 'Ano Novo'], [2, 4, 'Início da Luta Armada'], [3, 8, 'Dia da Mulher'], [3, 23, 'Libertação da África Austral'], [4, 4, 'Dia da Paz'],
  [5, 1, 'Dia do Trabalhador'], [9, 17, 'Dia do Fundador da Nação'], [11, 2, 'Dia dos Finados'], [11, 11, 'Dia da Independência'], [12, 25, 'Natal'],
];
function nextHoliday(from = new Date()) {
  const t0 = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const all = [0, 1].flatMap((k) => FERIADOS_AO.map(([m, d, n]) => ({ n, t: new Date(from.getFullYear() + k, m - 1, d).getTime() })));
  const nx = all.filter((x) => x.t >= t0).sort((a, b) => a.t - b.t)[0];
  return { name: nx.n, days: Math.round((nx.t - t0) / 86400000) };
}

function HolidayW({ size, cell, theme }: WProps) {
  const h = nextHoliday(useNow(3600000));
  return (
    <View style={{ flex: 1, padding: 12, justifyContent: 'center', alignItems: size === 's' ? 'center' : 'flex-start' }} accessible accessibilityLabel={`${h.name} daqui a ${h.days} dias`}>
      <Dot size={cell * 0.38}>{h.days === 0 ? 'Hoje' : h.days}<Dot size={cell * 0.18} color={theme.accent}>{h.days ? 'd' : ''}</Dot></Dot>
      <T size={11} muted numberOfLines={2} style={{ textAlign: size === 's' ? 'center' : 'left' }}>{h.name}</T>
    </View>
  );
}

function QuoteW({ size }: WProps) {
  const q = QUOTES[dayIndex(QUOTES.length)] as any;
  const { go } = useNav();
  return (
    <Pressable onPress={() => go('motivation')} accessibilityRole="button" style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <T size={size === 'l' ? 18 : 14} numberOfLines={size === 'l' ? 6 : 3}>{q.q ?? q.text}</T>
      <T size={12} muted numberOfLines={1}>{q.a ?? q.author}</T>
    </Pressable>
  );
}

function FdaieW({ size, theme }: WProps) {
  const { go } = useNav();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    motionReduced().then((r) => {
      if (r) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]));
      loop.start();
    });
    return () => { loop?.stop(); };
  }, [pulse]);
  return (
    <Pressable onPress={() => go('assistant')} accessibilityRole="button" accessibilityLabel="Falar com o FDAIE" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: size === 's' ? 'center' : 'flex-start', paddingHorizontal: 16, gap: 12 }}>
      <Animated.View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: theme.accent, transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.25] }) }] }} />
      {size !== 's' && <View style={{ flex: 1 }}><Dot size={20}>FDAIE</Dot><T size={12} muted numberOfLines={1}>Peça uma app, música ou tarefa</T></View>}
    </Pressable>
  );
}

function SearchW({ theme }: WProps) {
  const { go } = useNav();
  return (
    <Pressable onPress={() => go(null, 'search')} accessibilityRole="search" accessibilityLabel="Pesquisar" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 10 }}>
      <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: theme.ink }} />
      <T muted>Pesquisar</T>
    </Pressable>
  );
}

const RENDER: Record<WidgetType, React.ComponentType<WProps>> = {
  clock: AnalogClock, digital: DigitalClock, date: DateW, weather: WeatherW, battery: BatteryW, torch: TorchW,
  music: MusicW, event: EventW, holiday: HolidayW, quote: QuoteW, fdaie: FdaieW, search: SearchW,
};

/** Abanar suave em modo de edição, como sinal de que os widgets se podem mexer. */
function Wiggle({ on, children, seed }: { on: boolean; children: React.ReactNode; seed: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) { v.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 140 + (seed % 3) * 20, useNativeDriver: true }),
      Animated.timing(v, { toValue: -1, duration: 280 + (seed % 3) * 20, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 140, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on, v, seed]);
  return <Animated.View style={{ flex: 1, transform: [{ rotate: v.interpolate({ inputRange: [-1, 1], outputRange: ['-1deg', '1deg'] }) }] }}>{children}</Animated.View>;
}

function MiniButton({ label, onPress, theme, danger }: { label: string; onPress: () => void; theme: Theme; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={{ minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? theme.accent : theme.invert }}>
      <T size={12} weight="700" style={{ color: danger ? '#FFFFFF' : theme.onInvert }}>{label === 'Remover' ? '×' : label === 'Antes' ? '‹' : label === 'Depois' ? '›' : '⤢'}</T>
    </Pressable>
  );
}

export function WidgetGrid({ page = 0, onOpenMenu, onEditChange }: { page?: number; onOpenMenu?: () => void; onEditChange?: (on: boolean) => void }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const { go } = useNav();
  const pages = usePages();
  const layout = pages[page] ?? [];
  const setLayout = (l: Placed[]) => setPages(pages.map((p, i) => (i === page ? l : p)));
  const [edit, setEditState] = useState(false);
  const setEdit = (v: boolean) => { setEditState(v); onEditChange?.(v); };
  const [picker, setPicker] = useState(false);
  const gap = 12;
  const usable = Math.min(width, 720) - 40;
  const cols = width >= 600 ? 6 : 4;
  const cell = (usable - gap * (cols - 1)) / cols;
  const { out, rows } = useMemo(() => pack(layout, cols), [layout, cols]);

  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= layout.length) return;
    const l = [...layout];
    [l[i], l[j]] = [l[j], l[i]];
    setLayout(l);
  };
  const resize = (i: number) => {
    const it = layout[i], sizes = WIDGETS[it.type].sizes;
    const next = sizes[(sizes.indexOf(it.size) + 1) % sizes.length];
    setLayout(layout.map((x, k) => (k === i ? { ...x, size: next } : x)));
  };

  if (!layout.length && !edit) {
    return (
      <Pressable onPress={() => setEdit(true)} accessibilityRole="button" style={{ padding: 28, borderRadius: 28, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.line, alignItems: 'center', gap: 6 }}>
        <Dot size={22}>Página vazia</Dot>
        <T muted size={13}>Toque para adicionar widgets</T>
      </Pressable>
    );
  }
  return (
    <View>
      <View style={{ height: rows * cell + Math.max(0, rows - 1) * gap, width: usable, alignSelf: 'center' }}>
        {out.map(({ item, x, y, w, h }, idx) => {
          const def = WIDGETS[item.type];
          const W = RENDER[item.type];
          const wPx = w * cell + (w - 1) * gap, hPx = h * cell + (h - 1) * gap;
          const round = def.round && item.size === 's';
          const bare = item.type === 'clock';
          const i = layout.findIndex((l) => l.id === item.id);
          return (
            <View key={item.id} style={{ position: 'absolute', left: x * (cell + gap), top: y * (cell + gap), width: wPx, height: hPx }}>
              <Wiggle on={edit} seed={idx}>
                <Pressable onLongPress={() => setEdit(true)} delayLongPress={350} disabled={edit} accessible={false}
                  style={{ flex: 1, borderRadius: round || bare ? wPx / 2 : Math.min(cell * 0.42, 34), backgroundColor: bare ? 'transparent' : theme.card, overflow: 'hidden', alignItems: bare ? 'center' : undefined, justifyContent: bare ? 'center' : undefined }}>
                  <W size={item.size} cell={cell} theme={theme} />
                </Pressable>
              </Wiggle>
              {edit && (
                <View style={{ position: 'absolute', top: -8, right: -6, flexDirection: 'row', gap: 4 }}>
                  <MiniButton label="Antes" onPress={() => move(i, -1)} theme={theme} />
                  <MiniButton label="Depois" onPress={() => move(i, 1)} theme={theme} />
                  {def.sizes.length > 1 && <MiniButton label="Tamanho" onPress={() => resize(i)} theme={theme} />}
                  <MiniButton label="Remover" danger onPress={() => setLayout(layout.filter((l) => l.id !== item.id))} theme={theme} />
                </View>
              )}
            </View>
          );
        })}
      </View>
      {edit && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18, justifyContent: 'center' }}>
          <Pill label="Adicionar widget" onPress={() => setPicker(true)} theme={theme} />
          <Pill label="Nova página" onPress={() => setPages([...pages, []])} theme={theme} />
          {pages.length > 1 && <Pill label="Apagar esta página" onPress={() => { setPages(pages.filter((_, i) => i !== page)); setEdit(false); }} theme={theme} />}
          <Pill label="Fundo" onPress={() => { setEdit(false); go(null, 'settings', { section: 'fundo' }); }} theme={theme} />
          {onOpenMenu && <Pill label="Estilo do ecrã" onPress={onOpenMenu} theme={theme} />}
          <Pill label="Concluído" accent onPress={() => setEdit(false)} theme={theme} />
        </View>
      )}
      <Picker open={picker} onClose={() => setPicker(false)} layout={layout} setLayout={setLayout} />
    </View>
  );
}

function Pill({ label, onPress, theme, accent }: { label: string; onPress: () => void; theme: Theme; accent?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: 16, height: 40, borderRadius: 20, justifyContent: 'center', backgroundColor: accent ? theme.accent : theme.card, borderWidth: accent ? 0 : 1, borderColor: theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <T size={13} weight="600" style={{ color: accent ? '#FFFFFF' : theme.ink }}>{label}</T>
    </Pressable>
  );
}

function Picker({ open, onClose, layout, setLayout }: { open: boolean; onClose: () => void; layout: Placed[]; setLayout: (l: Placed[]) => void }) {
  const { theme } = useTheme();
  if (!open) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} accessibilityLabel="Fechar" />
      <View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '75%', backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, maxWidth: 620, alignSelf: 'center', width: '100%' }}>
        <Dot size={22}>Widgets</Dot>
        <ScrollView contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
          {(Object.keys(WIDGETS) as WidgetType[]).map((t) => (
            <Pressable key={t} onPress={() => { setLayout([...layout, { id: `w${Date.now()}`, type: t, size: WIDGETS[t].sizes[0] }]); onClose(); }} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderRadius: 18, backgroundColor: theme.card, opacity: pressed ? 0.7 : 1 })}>
              <T>{WIDGETS[t].label}</T>
              <T size={12} muted>{WIDGETS[t].sizes.map((s) => (s === 's' ? '1x1' : s === 'm' ? '2x1' : '2x2')).join(', ')}</T>
            </Pressable>
          ))}
          <Pressable onPress={() => { resetLayout(); onClose(); }} accessibilityRole="button" style={{ padding: 14 }}><T muted>Repor a disposição original</T></Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}
