import React, { memo, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { getQuoteOfDay } from '@nothing/app-motivacao/quotes';
import { readEvents } from '@nothing/app-agenda';
import { openSetup } from '@nothing/services/setup/store';
import { useNav } from '@nothing/core/nav';
import { usePlayer } from '@nothing/core/player';
import { Ponto } from '@nothing/native';
import { Dot, MEDIA, T, tap } from '@nothing/ui/componentes';
import { motionReduced } from '@nothing/ui/motion';
import { getPlace } from '@nothing/services/geo/location';
import { describe, getWeather, type Weather } from '@nothing/services/geo/weather';
import { LearnWidget } from '../../../learnUi';
import { openAgentPanel } from '../../../agentico/store';
import { registerWidget, type WProps } from '../../widgetRegistry';
import { controlPoll, mediaPoll, usePoller, usePress, useTick } from '../base';
import { baseRelevance } from '../pilha';
import { Invite } from '../primitivos';
import { capitalise } from '@nothing/services/dados/format';
import { tLauncher } from '../../../i18n';
import { formatDate, formatTime } from '@nothing/core/i18n';

/*
 * Os treze widgets de origem do NOTHING, com os mesmos tipos gravados (clock, digital, date...), os mesmos
 * limites de tamanho e o mesmo desenho. Ficam no registo como qualquer outro widget.
 */

const caps = { textTransform: 'uppercase' as const, letterSpacing: 1 };


const AnalogClock = memo(function AnalogClock({ width, height, theme, opts }: WProps) {
  const seconds = opts.seconds !== false;
  const now = useTick(seconds ? 1000 : 60000);
  const d = Math.min(width, height) - (opts.bg && opts.bg !== 'transparente' ? 16 : 0);
  // Mostrador de papel com tinta escura, em qualquer tema (como um relógio de parede).
  const face = MEDIA.papel;
  const hand = (deg: number, len: number, w: number, color: string) => (
    <View style={{ position: 'absolute', left: d / 2 - w / 2, top: d / 2 - len, width: w, height: len * 2, transform: [{ rotate: `${deg}deg` }] }}>
      <View style={{ width: w, height: len, borderRadius: w / 2, backgroundColor: color }} />
    </View>
  );
  const s = now.getSeconds(), m = now.getMinutes() + (seconds ? s / 60 : 0), h = (now.getHours() % 12) + m / 60;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View accessible accessibilityLabel={tLauncher('w_origem.sao', { now: now.getHours(), now2: now.getMinutes() })} style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: face }}>
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i * 30 * Math.PI) / 180, r = d / 2 - d * 0.08;
          const dd = i % 3 === 0 ? d * 0.035 : d * 0.02;
          return <View key={i} style={{ position: 'absolute', width: dd, height: dd, borderRadius: dd / 2, backgroundColor: MEDIA.tinta, left: d / 2 + r * Math.sin(a) - dd / 2, top: d / 2 - r * Math.cos(a) - dd / 2 }} />;
        })}
        {hand(h * 30, d * 0.24, d * 0.035, MEDIA.tinta)}
        {hand(m * 6, d * 0.36, d * 0.025, MEDIA.tinta)}
        {seconds && hand(s * 6, d * 0.4, Math.max(1.5, d * 0.008), theme.accent)}
        <View style={{ position: 'absolute', left: d / 2 - d * 0.03, top: d / 2 - d * 0.03, width: d * 0.06, height: d * 0.06, borderRadius: d * 0.03, backgroundColor: theme.accent }} />
      </View>
    </View>
  );
});

const DigitalClock = memo(function DigitalClock({ h, width, height, theme, opts }: WProps) {
  const now = useTick(60000);
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  const showDate = opts.showDate ?? h >= 2;
  const fs = Math.min(height * (showDate ? 0.5 : 0.64), width / 3.1);
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Dot size={fs} accessibilityLabel={tLauncher('w_origem.sao_2', { hh, mm })}>{hh}<Dot size={fs} color={theme.accent}>:</Dot>{mm}</Dot>
      {showDate && <T muted size={Math.min(16, height * 0.12)}>{capitalise(formatDate(now, { weekday: 'long', day: 'numeric', month: 'long' }))}</T>}
    </View>
  );
});

const DateW = memo(function DateW({ w, h, width, height }: WProps) {
  const now = useTick(60000);
  const wide = w >= 2;
  const big = Math.min(height * (h >= 2 ? 0.42 : 0.5), wide ? width / 2.6 : width * 0.55);
  return (
    <View style={{ flex: 1, flexDirection: wide && h < 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: wide ? 12 : 0, padding: 8 }}>
      <Dot size={big}>{now.getDate()}</Dot>
      <T size={13} muted numberOfLines={2} style={[caps, { textAlign: 'center' }]}>
        {wide ? formatDate(now, { weekday: 'long', month: 'long' }) : formatDate(now, { weekday: 'short' }).replace('.', '')}
      </T>
    </View>
  );
});

const WeatherW = memo(function WeatherW({ w, h, width, height }: WProps) {
  const [wx, setW] = useState<(Weather & { label: string }) | null>(null);
  const [err, setErr] = useState(false);
  const [n, setN] = useState(0);
  const press = usePress();
  useEffect(() => {
    let alive = true;
    setErr(false);
    getPlace().then(async (p) => { const r = await getWeather(p.lat, p.lon); if (alive) setW({ ...r, label: p.approximate ? p.label : tLauncher('w_origem.aqui') }); }).catch(() => { if (alive) setErr(true); });
    return () => { alive = false; };
  }, [n]);
  // Sem dados: o mesmo convite curto dos outros widgets (título, símbolo e acção), em vez de uma frase longa.
  if (!wx && err) return <Invite title={tLauncher('w_origem.tempo_indisponivel')} hint={tLauncher('w_origem.toque_tentar_novo')} icon="sol" compact={w < 2} onPress={() => setN((x) => x + 1)} />;
  if (!wx) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
        <T muted size={13}>{tLauncher('w_origem.ler_tempo')}</T>
      </View>
    );
  }
  const t = Math.min(height * 0.42, width * (w >= 2 ? 0.26 : 0.36));
  if (w < 2) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Dot size={t}>{Math.round(wx.temp)}°</Dot><T size={11} muted numberOfLines={1}>{describe(wx.code)}</T></View>;
  return (
    <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <T size={12} muted style={caps} numberOfLines={1}>{wx.label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Dot size={t}>{Math.round(wx.temp)}°</Dot>
        <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
          <T size={h >= 2 ? 15 : 13} numberOfLines={1}>{describe(wx.code)}</T>
          <T size={12} muted>{tLauncher('w_origem.max_min', { Math: Math.round(wx.max), Math2: Math.round(wx.min) })}</T>
        </View>
      </View>
    </View>
  );
});

const BatteryW = memo(function BatteryW({ w, width, height, theme }: WProps) {
  const s = usePoller(controlPoll);
  const pct = s?.battery ?? null;
  const d = Math.min(height, w >= 2 ? height : width);
  const n = 20, r = d / 2 - d * 0.1;
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }} accessible accessibilityLabel={pct == null ? tLauncher('w_origem.bateria') : tLauncher('w_origem.bateria_cento', { pct })}>
      <View style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}>
        {Array.from({ length: n }).map((_, i) => {
          const a = (i / n) * 2 * Math.PI, on = pct != null && i / n < pct / 100, dd = d * 0.045;
          return <View key={i} style={{ position: 'absolute', width: dd, height: dd, borderRadius: dd / 2, left: d / 2 + r * Math.sin(a) - dd / 2, top: d / 2 - r * Math.cos(a) - dd / 2, backgroundColor: on ? (pct! <= 15 ? theme.accent : theme.ink) : theme.line }} />;
        })}
        <Dot size={d * 0.24}>{pct == null ? '--' : pct}</Dot>
        {w < 2 && <T size={10} muted>{s?.charging ? tLauncher('w_origem.carregar') : '%'}</T>}
      </View>
      {w >= 2 && <View style={{ flexShrink: 1 }}><T weight="600">{tLauncher('w_origem.bateria')}</T><T size={13} muted>{pct == null ? tLauncher('w_origem.sem_leitura') : s?.charging ? tLauncher('w_origem.carregar_2', { pct }) : `${pct}%`}</T></View>}
    </View>
  );
});

const TorchW = memo(function TorchW({ w, width, height, theme }: WProps) {
  const s = usePoller(controlPoll);
  const press = usePress();
  const on = !!s?.torch;
  const d = Math.min(height, w >= 2 ? height : width);
  return (
    <Pressable onPress={() => { if (!Ponto) return; tap('light'); try { Ponto.setTorch(!on); } catch {} controlPoll.read(); }} {...press} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={tLauncher('w_origem.lanterna')}
      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: d, backgroundColor: on ? theme.accent : 'transparent' }}>
      <View style={{ width: d * 0.3, height: d * 0.3, borderRadius: d * 0.15, borderWidth: d * 0.04, borderColor: on ? theme.accentInk : theme.accent, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: d * 0.08, height: d * 0.08, borderRadius: d * 0.04, backgroundColor: on ? theme.accentInk : theme.accent }} />
      </View>
      {w >= 2 && <T weight="600" style={{ color: on ? theme.accentInk : theme.ink }}>{on ? tLauncher('w_origem.lanterna_ligada') : tLauncher('w_origem.lanterna')}</T>}
    </Pressable>
  );
});

const MusicW = memo(function MusicW({ h, theme }: WProps) {
  const p = usePlayer();
  const { go } = useNav();
  const press = usePress();
  const ext = usePoller(mediaPoll, !p.track);
  const title = p.track?.title ?? ext?.title ?? tLauncher('w_origem.nada_tocar');
  const sub = p.track?.subtitle ?? ext?.artist ?? tLauncher('w_origem.toque_abrir_musica');
  const playing = p.track ? p.playing : !!ext?.playing;
  const tall = h >= 2;
  const ctl = !p.track && !!ext?.active;
  const media = (a: 'previous' | 'toggle' | 'next') => { try { Ponto?.mediaAction(a); } catch {} mediaPoll.read(); };
  const toggle = () => { tap('light'); if (p.track) p.toggle(); else if (ctl) media('toggle'); else go('audio'); };
  const btn = (label: string, onPress: () => void, child: React.ReactNode, solid = false) => (
    <Pressable onPress={onPress} {...press} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: solid ? theme.invert : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{child}</Pressable>
  );
  const playIcon = playing
    ? <View style={{ flexDirection: 'row', gap: 4 }}><View style={{ width: 4, height: 14, backgroundColor: theme.onInvert, borderRadius: 1 }} /><View style={{ width: 4, height: 14, backgroundColor: theme.onInvert, borderRadius: 1 }} /></View>
    : <View style={{ marginLeft: 4, width: 0, height: 0, borderTopWidth: 8, borderBottomWidth: 8, borderLeftWidth: 13, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: theme.onInvert }} />;
  const skip = (next: boolean) => (
    <View style={{ flexDirection: next ? 'row' : 'row-reverse', alignItems: 'center' }}>
      <View style={next
        ? { width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderLeftWidth: 9, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: theme.ink }
        : { width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderRightWidth: 9, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderRightColor: theme.ink }} />
      <View style={{ width: 2, height: 12, backgroundColor: theme.ink }} />
    </View>
  );
  return (
    <Pressable onPress={() => (p.track ? go('audio', 'player') : go('audio'))} {...press} style={{ flex: 1, padding: 16, flexDirection: tall ? 'column' : 'row', alignItems: tall ? 'stretch' : 'center', justifyContent: 'space-between', gap: 12 }} accessibilityRole="button" accessibilityLabel={tLauncher('w_origem.abrir_musica', { title })}>
      <View style={{ flex: tall ? 0 : 1 }}>
        <Bars playing={playing} color={theme.accent} />
        <T size={tall ? 17 : 14} weight="600" numberOfLines={tall ? 2 : 1} style={{ marginTop: 8 }}>{title}</T>
        <T size={12} muted numberOfLines={1}>{sub}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: tall ? 'flex-end' : 'center', gap: 4 }}>
        {tall && ctl && btn(tLauncher('w_origem.anterior'), () => media('previous'), skip(false))}
        {btn(playing ? tLauncher('w_origem.pausa') : tLauncher('w_origem.tocar'), toggle, playIcon, true)}
        {tall && ctl && btn(tLauncher('w_origem.seguinte'), () => media('next'), skip(true))}
      </View>
    </Pressable>
  );
});

/** Barras animadas do leitor; param quando nada toca ou quando o movimento está reduzido. */
function Bars({ playing, color }: { playing: boolean; color: string }) {
  const vals = useRef([0, 1, 2, 3].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    motionReduced().then((reduce) => {
      if (!alive || !playing || reduce) return;
      loop = Animated.loop(Animated.parallel(vals.map((v, i) => Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.3, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]))));
      loop.start();
    });
    return () => { alive = false; loop?.stop(); };
  }, [playing, vals]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 16 }}>
      {vals.map((v, i) => <Animated.View key={i} style={{ width: 4, height: 16, borderRadius: 2, backgroundColor: color, transform: [{ scaleY: v }] }} />)}
    </View>
  );
}

type Ev = { title: string; when: string };
const EventW = memo(function EventW({ h, theme }: WProps) {
  const { go } = useNav();
  const press = usePress();
  const [st, setSt] = useState<{ kind: 'loading' | 'denied' | 'none' | 'ok'; list?: Ev[]; total?: number }>({ kind: 'loading' });
  // Relê ao voltar ao NOTHING: depois de autorizar o calendário na configuração, o widget mostra logo os eventos.
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (st.kind !== 'denied') return;
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') setAgain((n) => n + 1); });
    return () => sub.remove();
  }, [st.kind]);
  useEffect(() => {
    if (Platform.OS === 'web') { setSt({ kind: 'none' }); return; }
    let alive = true;
    Calendar.getCalendarPermissionsAsync().then(async (p) => {
      if (p.status !== 'granted') { if (alive) setSt({ kind: 'denied' }); return; }
      const r = await readEvents(7);
      const next = r.events.filter((e) => e.end.getTime() > Date.now());
      if (!alive) return;
      if (!next.length) { setSt({ kind: 'none' }); return; }
      const today = new Date().toDateString();
      const list = next.slice(0, 6).map((e) => {
        const day = e.start.toDateString() === today ? tLauncher('w_origem.hoje_2') : formatDate(e.start, { weekday: 'short' }).replace('.', '');
        return { title: e.title, when: e.allDay ? day : `${day}, ${formatTime(e.start)}` };
      });
      setSt({ kind: 'ok', list, total: next.length });
    }).catch(() => { if (alive) setSt({ kind: 'none' }); });
    return () => { alive = false; };
  }, [again]);
  const show = Math.max(1, h * 2 - 1);
  const first = st.list?.[0];
  const many = st.kind === 'ok' && h >= 2;
  return (
    <Pressable onPress={() => { if (st.kind === 'denied' && openSetup('calendario')) return; go('calendar'); }} {...press} accessibilityRole="button" style={{ flex: 1, padding: 16, justifyContent: many ? 'flex-start' : 'space-between', gap: many ? 8 : 0 }}>
      <T size={12} muted style={caps}>{st.kind === 'ok' && !many ? first!.when : tLauncher('w_origem.agenda')}</T>
      {many ? (
        st.list!.slice(0, show).map((e, i, arr) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'baseline', paddingBottom: 8, borderBottomWidth: i < arr.length - 1 ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
            <T size={12} muted style={{ width: 86 }} numberOfLines={1}>{e.when}</T>
            <T size={15} weight="600" numberOfLines={1} style={{ flex: 1 }}>{e.title}</T>
          </View>
        ))
      ) : (
        <T size={15} weight="600" numberOfLines={2}>
          {st.kind === 'ok' ? first!.title : st.kind === 'denied' ? tLauncher('w_origem.configurar_calendario') : st.kind === 'loading' ? tLauncher('w_origem.ler_agenda') : tLauncher('w_origem.sem_eventos_nos_proximos')}
        </T>
      )}
      {many && st.total! > show && <T size={12} muted>{tLauncher('w_origem.mais_esta_semana', { v: st.total! - show })}</T>}
    </Pressable>
  );
});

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

const HolidayW = memo(function HolidayW({ w, width, height, theme }: WProps) {
  const hd = nextHoliday(useTick(3600000));
  const big = Math.min(height * 0.4, width * (w >= 2 ? 0.22 : 0.4));
  return (
    <View style={{ flex: 1, padding: 12, flexDirection: w >= 2 ? 'row' : 'column', gap: w >= 2 ? 12 : 0, justifyContent: 'center', alignItems: 'center' }} accessible accessibilityLabel={hd.days === 0 ? tLauncher('w_origem.hoje', { hdName: hd.name }) : hd.days === 1 ? tLauncher('w_origem.amanha', { hdName: hd.name }) : tLauncher('w_origem.daqui_dias', { hdName: hd.name, days: hd.days })}>
      {/* "Hoje" tem quatro letras e saía do widget com o tamanho pensado para um ou dois algarismos. */}
      <Dot size={hd.days === 0 ? Math.round(big * 0.6 * Math.min(1, 4 / tLauncher('w_origem.hoje_2').length)) : big} numberOfLines={1} adjustsFontSizeToFit>{hd.days === 0 ? tLauncher('w_origem.hoje_2') : hd.days}<Dot size={big * 0.48} color={theme.accent}>{hd.days ? 'd' : ''}</Dot></Dot>
      <T size={w >= 2 ? 14 : 11} muted numberOfLines={2} style={{ textAlign: w >= 2 ? 'left' : 'center', flexShrink: 1 }}>{hd.name}</T>
    </View>
  );
});

const QuoteW = memo(function QuoteW({ w, h }: WProps) {
  const q = getQuoteOfDay() as any;
  const { go } = useNav();
  const press = usePress();
  const big = h >= 2;
  return (
    <Pressable onPress={() => go('motivation')} {...press} accessibilityRole="button" style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <T size={big ? (w >= 4 ? 20 : 17) : 14} numberOfLines={big ? h * 3 : 3}>{q.q ?? q.text}</T>
      <T size={12} muted numberOfLines={1}>{q.a ?? q.author}</T>
    </Pressable>
  );
});

const LearnW = memo(function LearnW({ height }: WProps) { return <LearnWidget height={height} />; });

const FdaieW = memo(function FdaieW({ w, theme }: WProps) {
  const press = usePress();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    motionReduced().then((r) => {
      if (r || !alive) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]));
      loop.start();
    });
    return () => { alive = false; loop?.stop(); };
  }, [pulse]);
  return (
    <Pressable onPress={() => openAgentPanel({ kind: 'escrever' })} onLongPress={() => openAgentPanel({ kind: 'escrever', voice: true })} {...press} accessibilityRole="button" accessibilityLabel={tLauncher('w_origem.abrir_barra_fdaie')} accessibilityHint={tLauncher('w_origem.toque_sem_largar_falar')} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: w < 2 ? 'center' : 'flex-start', paddingHorizontal: 16, gap: 12 }}>
      <Animated.View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: theme.accent, transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.25] }) }] }} />
      {w >= 2 && <View style={{ flex: 1 }}><Dot size={20}>FDAIE</Dot><T size={12} muted numberOfLines={1}>{tLauncher('w_origem.peca_ou_descreva_objectivo')}</T></View>}
    </Pressable>
  );
});

const SearchW = memo(function SearchW({ theme }: WProps) {
  const { go } = useNav();
  const press = usePress();
  return (
    <Pressable onPress={() => go(null, 'search')} {...press} accessibilityRole="search" accessibilityLabel={tLauncher('w_origem.pesquisar')} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 }}>
      <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: theme.ink }} />
      <T muted>{tLauncher('w_origem.pesquisar')}</T>
    </Pressable>
  );
});


export function registerOrigem() {
  const base = { legacyPresets: true } as const;
  registerWidget({ ...base, type: 'clock', get label() { return tLauncher('w_origem.relogio_analogico'); }, family: 'relogio', sizes: ['1x1', '2x2', '4x4'], defaultSize: '2x2', min: [1, 1], max: [4, 4], round: true, bg: 'transparente', options: ['seconds'], render: AnalogClock, get description() { return tLauncher('w_origem.mostrador_classico_ponteiro_segundos'); }, apps: ['assistant'] });
  registerWidget({ ...base, type: 'digital', get label() { return tLauncher('w_origem.relogio_pontos'); }, family: 'relogio', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '2x1', min: [2, 1], max: [4, 2], options: ['date'], render: DigitalClock, get description() { return tLauncher('w_origem.horas_letra_pontos_data'); }, apps: ['assistant'] });
  registerWidget({ ...base, type: 'date', get label() { return tLauncher('w_origem.data'); }, family: 'agenda', sizes: ['1x1', '2x1', '2x2'], defaultSize: '1x1', min: [1, 1], max: [4, 2], render: DateW, get description() { return tLauncher('w_origem.dia_mes_grande'); }, apps: ['calendar'] });
  registerWidget({ ...base, type: 'weather', get label() { return tLauncher('w_origem.tempo'); }, family: 'tempo', sizes: ['1x1', '2x1', '4x1', '2x2'], defaultSize: '2x1', min: [1, 1], max: [4, 2], heavy: true, render: WeatherW, get description() { return tLauncher('w_origem.temperatura_ceu_agora'); }, apps: ['assistant'], relevance: (c) => baseRelevance('weather', c) });
  registerWidget({ ...base, type: 'battery', get label() { return tLauncher('w_origem.bateria'); }, family: 'sistema', sizes: ['1x1', '2x1', '2x2'], defaultSize: '1x1', min: [1, 1], max: [2, 2], round: true, render: BatteryW, get description() { return tLauncher('w_origem.carga_pontos'); }, apps: ['assistant'], relevance: (c) => baseRelevance('battery', c) });
  registerWidget({ ...base, type: 'torch', get label() { return tLauncher('w_origem.lanterna'); }, family: 'sistema', sizes: ['1x1', '2x1'], defaultSize: '1x1', min: [1, 1], max: [2, 1], round: true, render: TorchW, get description() { return tLauncher('w_origem.liga_desliga_lanterna'); }, apps: ['assistant'] });
  registerWidget({ ...base, type: 'music', get label() { return tLauncher('w_origem.musica_tocar'); }, family: 'media', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '2x1', min: [2, 1], max: [4, 2], heavy: true, render: MusicW, get description() { return tLauncher('w_origem.toca_pausa_faixa_seguinte'); }, apps: ['audio', 'music'], relevance: (c) => baseRelevance('music', c) });
  registerWidget({ ...base, type: 'event', get label() { return tLauncher('w_origem.agenda'); }, family: 'agenda', sizes: ['2x1', '4x1', '2x2', '4x2', '4x3'], defaultSize: '2x1', min: [2, 1], max: [4, 3], heavy: true, render: EventW, get description() { return tLauncher('w_origem.eventos_proximos_dias'); }, apps: ['calendar', 'assistant'], relevance: (c) => baseRelevance('event', c) });
  registerWidget({ ...base, type: 'holiday', get label() { return tLauncher('w_origem.proximo_feriado'); }, family: 'agenda', sizes: ['1x1', '2x1', '4x1'], defaultSize: '1x1', min: [1, 1], max: [4, 1], render: HolidayW, get description() { return tLauncher('w_origem.dias_ate_ao_proximo'); }, apps: ['calendar'] });
  registerWidget({ ...base, type: 'quote', get label() { return tLauncher('w_origem.frase_dia'); }, family: 'leitura', sizes: ['2x1', '4x1', '2x2', '4x2', '4x3'], defaultSize: '2x1', min: [2, 1], max: [4, 3], render: QuoteW, get description() { return tLauncher('w_origem.frase_dia_motivacao'); }, apps: ['motivation'] });
  registerWidget({ ...base, type: 'fdaie', label: 'FDAIE', family: 'fdaie', sizes: ['1x1', '2x1', '4x1'], defaultSize: '2x1', min: [1, 1], max: [4, 1], render: FdaieW, get description() { return tLauncher('w_origem.abre_barra_fdaie_toque'); }, apps: ['assistant'] });
  registerWidget({ ...base, type: 'aprende', get label() { return tLauncher('w_origem.proximas_apps'); }, family: 'fdaie', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '2x1', min: [2, 1], max: [4, 2], render: LearnW, get description() { return tLauncher('w_origem.apps_deve_abrir_seguir'); }, apps: ['study'] });
  registerWidget({ ...base, type: 'search', get label() { return tLauncher('w_origem.pesquisa'); }, family: 'ferramentas', sizes: ['2x1', '4x1'], defaultSize: '2x1', min: [2, 1], max: [4, 1], render: SearchW, get description() { return tLauncher('w_origem.pesquisa_tudo'); }, apps: ['assistant'] });
}
