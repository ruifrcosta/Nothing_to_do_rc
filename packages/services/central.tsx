import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Image, LayoutAnimation, PanResponder, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ponto, type ControlState, type MediaInfo, type NotificationHistoryItem, type SysNotification } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { useInstalledApps } from '@nothing/core/launcher';
import { useBackIntercept, useNav, type CentralTab } from '@nothing/core/nav';
import { canExpandStatusBar, expandStatusBar } from '@nothing/core/appShortcuts';
import { load, save } from '@nothing/core/storage';
import { Button, Card, Chip, Dot, DotArt, EmptyState, Field, Glass, HeroFade, IconButton, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { DUR, EASE_OUT, SPRING, isReduced, rubberband, useFadeIn, usePressScale } from '@nothing/ui/motion';
import { HAIRLINE, HairIcon, type HairDef } from '@nothing/ui/hairline';
import { openSetup } from './setup/store';
import { tServicos } from './i18n';
import { formatDate, formatTime } from '@nothing/core/i18n';

/*
 * Central do NOTHING: painel que desce do topo, com a central de controlo (mosaicos, brilho, volume,
 * música a tocar em qualquer app) e as notificações agrupadas por app, como no One UI e no Nothing OS.
 * O que o Android reserva ao sistema abre o painel ou a página das definições do próprio Android.
 */

// ---------- leitura periódica

/** Comparação profunda simples, para não redesenhar quando a leitura não mudou. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => same(x, bb[i]));
  }
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  return ka.length === kb.length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Actualiza enquanto o ecrã está visível e quando a app volta ao primeiro plano. Só redesenha quando o valor muda. */
export function usePoll<T>(read: () => T, ms = 2500): [T, () => void] {
  const [v, setV] = useState<T>(read);
  const refresh = useCallback(() => {
    const next = read();
    setV((prev) => (same(prev, next) ? prev : next));
  }, [read]);
  useEffect(() => {
    const t = setInterval(refresh, ms);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => { clearInterval(t); sub.remove(); };
  }, [refresh, ms]);
  return [v, refresh];
}

/** Relógio para textos como "há 3 min" e a hora do painel. */
function useClock(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const readNotifications = (): SysNotification[] | null => { try { return Ponto?.notifications() ?? null; } catch { return null; } };
const readControl = (): ControlState | null => { try { return Ponto?.controlState() ?? null; } catch { return null; } };
const readMedia = (): (MediaInfo & { at: number }) | null => {
  try { const m = Ponto?.media(); return m ? { ...m, at: Date.now() } : null; } catch { return null; }
};
const readVersion = (): number | null => {
  try { return typeof Ponto?.notificationsVersion === 'function' ? Ponto.notificationsVersion() : null; } catch { return null; }
};
const hasAccess = () => { try { return !!Ponto?.hasMediaAccess(); } catch { return false; } };
/** Acesso às notificações pelo assistente de configuração (mostra antes as definições restritas, se o Android as pedir). */
const setupAccess = () => { if (!openSetup('acesso_notificacoes')) safe(() => Ponto?.openMediaAccess(), false); };
const controlOn = () => { try { return typeof Ponto?.isControlEnabled === 'function' && Ponto.isControlEnabled(); } catch { return false; } };
const canGlobal = () => typeof Ponto?.globalAction === 'function';
const safe = <R,>(fn: () => R, fallback: R): R => { try { return fn(); } catch { return fallback; } };

/** Lista de notificações: relê só quando o Android avisa que mudou (versão), e de 15 em 15 s para as horas. */
function useNotifications() {
  const [items, setItems] = useState<SysNotification[] | null>(readNotifications);
  const ver = useRef<number | null>(readVersion());
  const lastFull = useRef(Date.now());
  const off = useRef(items === null);
  const refresh = useCallback(() => {
    lastFull.current = Date.now();
    ver.current = readVersion();
    const next = readNotifications();
    off.current = next === null;
    setItems((prev) => (same(prev, next) ? prev : next));
  }, []);
  useEffect(() => {
    // Sem acesso (ou com o serviço ainda a ligar), relê a cada volta: a lista aparece logo que o Android liga o NOTHING.
    const t = setInterval(() => {
      const v = readVersion();
      if (off.current || v === null || v !== ver.current || Date.now() - lastFull.current > 15000) refresh();
    }, 900);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => { clearInterval(t); sub.remove(); };
  }, [refresh]);
  return [items, refresh] as const;
}

export function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return tServicos('central.ha_min', { m });
  const h = Math.round(m / 60);
  return h < 24 ? tServicos('central.ha_h', { h }) : formatDate(new Date(t), { day: 'numeric', month: 'short' });
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};

function animateLayout() {
  if (isReduced()) return;
  try { LayoutAnimation.configureNext(LayoutAnimation.create(DUR.small, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity)); } catch {}
}

// ---------- ícones de traço fino da central (juntam-se aos do NOTHING com o prefixo cc-)

type P = HairDef['s'][number];
const l = (x1: number, y1: number, x2: number, y2: number, acc?: boolean): P => ({ t: 'l', x1, y1, x2, y2, acc });
const c = (cx: number, cy: number, r: number, acc?: boolean): P => ({ t: 'c', cx, cy, r, acc });
const rc = (x: number, y: number, w: number, h: number, rad = 2): P => ({ t: 'r', x, y, w, h, rad });
const ar = (cx: number, cy: number, r: number, start: number, quarters: 1 | 2 | 3): P => ({ t: 'a', cx, cy, r, start, quarters });
const dt = (cx: number, cy: number, r = 1.4): P => ({ t: 'd', cx, cy, r });
const poly = (...pts: number[]): P[] => {
  const out: P[] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) out.push(l(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]));
  return out;
};
const speaker = poly(4, 9.5, 8, 9.5, 12.5, 5.5, 12.5, 18.5, 8, 14.5, 4, 14.5, 4, 9.5);

const CC_ICONS: Record<string, HairDef> = {
  'cc-wifi': { s: [dt(12, 18.5, 1.5)], m: [ar(12, 19, 5, -45, 1), ar(12, 19, 9.5, -45, 1), ar(12, 19, 14, -45, 1)], anim: 'pulse', pivot: [12, 18] },
  'cc-data': { s: [...poly(5, 8, 9, 4, 13, 8), l(9, 4, 9, 19)], m: [...poly(11, 16, 15, 20, 19, 16), l(15, 5, 15, 20)], anim: 'slide', pivot: [15, 12], amt: -2 },
  'cc-bt': { s: [], m: poly(7, 7.5, 17, 16, 12, 20.5, 12, 3.5, 17, 8, 7, 16.5), anim: 'tick', pivot: [12, 12], amt: 10 },
  'cc-torch': { s: [rc(8.5, 10, 7, 11, 2), l(7, 3.5, 17, 3.5), l(7, 3.5, 8.5, 10), l(17, 3.5, 15.5, 10)], m: [dt(12, 14.5, 1.3)], anim: 'pulse', pivot: [12, 14.5] },
  'cc-dnd': { s: [c(12, 12, 8.5)], m: [l(8, 12, 16, 12)], anim: 'pulse', pivot: [12, 12] },
  'cc-sound': { s: speaker, m: [ar(12.5, 12, 4, 45, 1), ar(12.5, 12, 7.5, 45, 1)], anim: 'pulse', pivot: [12.5, 12] },
  'cc-vibrate': { s: [rc(8, 4, 8, 16, 2.5)], m: [l(4.5, 8.5, 4.5, 15.5), l(19.5, 8.5, 19.5, 15.5)], anim: 'eq', pivot: [12, 12] },
  'cc-silent': { s: speaker, m: [l(15.5, 9.5, 20.5, 14.5), l(20.5, 9.5, 15.5, 14.5)], anim: 'rotate', pivot: [18, 12], amt: 45 },
  'cc-rotate': { s: [], m: [rc(7, 3.5, 10, 17, 2.5), dt(12, 17.3, 0.9)], anim: 'rotate', pivot: [12, 12], amt: 90 },
  'cc-battery': { s: [rc(3, 7.5, 16, 9, 2.5), l(21, 10.5, 21, 13.5)], m: [l(6.5, 12, 12, 12, true)], anim: 'slide', pivot: [9, 12], amt: 2 },
  'cc-pin': { s: [l(8, 21.5, 16, 21.5)], m: [ar(12, 9.5, 6, 225, 3), l(7.76, 13.74, 12, 20), l(16.24, 13.74, 12, 20), dt(12, 9.5, 1.6)], anim: 'drop', pivot: [12, 12], amt: 3 },
  'cc-plane': { s: [], m: poly(12, 3, 13.5, 4.5, 13.5, 10, 21, 14.5, 21, 16, 13.5, 13.5, 13.5, 18, 16, 20, 16, 21, 12, 20, 8, 21, 8, 20, 10.5, 18, 10.5, 13.5, 3, 16, 3, 14.5, 10.5, 10, 10.5, 4.5, 12, 3), anim: 'slide', pivot: [12, 12], amt: -2 },
  'cc-hotspot': { s: [dt(12, 12, 1.6), l(12, 14, 12, 21)], m: [ar(12, 12, 5, -45, 1), ar(12, 12, 9, -45, 1)], anim: 'pulse', pivot: [12, 12] },
  'cc-nfc': { s: [rc(4, 4, 16, 16, 4)], m: [ar(9, 12, 3.5, 45, 1), ar(9, 12, 7, 45, 1), dt(9, 12, 1.1)], anim: 'pulse', pivot: [9, 12] },
  'cc-shot': { s: [...poly(4, 9, 4, 4, 9, 4), ...poly(15, 4, 20, 4, 20, 9), ...poly(20, 15, 20, 20, 15, 20), ...poly(9, 20, 4, 20, 4, 15)], m: [c(12, 12, 3)], anim: 'pulse', pivot: [12, 12] },
  'cc-lock': { s: [rc(5, 11, 14, 10, 2.5), ar(12, 11, 4.5, -90, 2)], m: [dt(12, 16, 1.3)], anim: 'pulse', pivot: [12, 16] },
  'cc-power': { s: [ar(12, 13, 7.5, 45, 3)], m: [l(12, 3.5, 12, 11)], anim: 'drop', pivot: [12, 8], amt: 2 },
  'cc-sun': { s: [c(12, 12, 4)], m: [l(12, 2.5, 12, 4.5), l(12, 19.5, 12, 21.5), l(2.5, 12, 4.5, 12), l(19.5, 12, 21.5, 12), l(5.3, 5.3, 6.7, 6.7), l(17.3, 17.3, 18.7, 18.7), l(5.3, 18.7, 6.7, 17.3), l(17.3, 6.7, 18.7, 5.3)], anim: 'rotate', pivot: [12, 12], amt: 45 },
  'cc-auto': { s: [c(12, 12, 8.5)], m: [l(8.5, 16, 12, 7.5), l(12, 7.5, 15.5, 16), l(9.8, 13, 14.2, 13)], anim: 'draw', pivot: [12, 12] },
  'cc-edit': { s: [], m: poly(4, 20, 5, 15.5, 15.5, 5, 19, 8.5, 8.5, 19, 4, 20), anim: 'tick', pivot: [12, 12], amt: -8 },
  'cc-gear': { s: [c(12, 12, 3)], m: [c(12, 12, 7.5), l(12, 2.5, 12, 4.5), l(12, 19.5, 12, 21.5), l(2.5, 12, 4.5, 12), l(19.5, 12, 21.5, 12)], anim: 'rotate', pivot: [12, 12], amt: 45 },
  'cc-chev': { s: [], m: poly(6, 9.5, 12, 15.5, 18, 9.5), anim: 'drop', pivot: [12, 12], amt: 2 },
  'cc-up': { s: [], m: poly(6, 14.5, 12, 8.5, 18, 14.5), anim: 'drop', pivot: [12, 12], amt: -2 },
  'cc-prev': { s: [l(6, 5, 6, 19)], m: [l(18, 5, 18, 19), l(18, 5, 9, 12), l(18, 19, 9, 12)], anim: 'slide', pivot: [12, 12], amt: -2 },
  'cc-next': { s: [l(18, 5, 18, 19)], m: [l(6, 5, 6, 19), l(6, 5, 15, 12), l(6, 19, 15, 12)], anim: 'slide', pivot: [12, 12], amt: 2 },
  'cc-send': { s: [], m: [l(4, 12, 20, 4), l(20, 4, 14, 20), l(14, 20, 11, 13), l(11, 13, 4, 12), l(11, 13, 20, 4)], anim: 'slide', pivot: [12, 12], amt: 3 },
  'cc-bell': { s: [ar(12, 11, 6, -90, 2), l(6, 11, 6, 16.5), l(18, 11, 18, 16.5), l(4, 16.5, 20, 16.5)], m: [dt(12, 20, 1.3)], anim: 'tick', pivot: [12, 4], amt: 10 },
};
Object.assign(HAIRLINE, CC_ICONS);

function Ico({ id, size = 22, color, play }: { id: string; size?: number; color?: string; play?: unknown }) {
  const { theme } = useTheme();
  return <HairIcon id={id} size={size} color={color ?? theme.ink} accent={theme.accent} play={play} autoPlay={false} />;
}

/** Ícone da app da notificação; sem ícone, um desenho em pontos com o nome. */
function AppGlyph({ uri, seed, size = 28 }: { uri?: string | null; seed: string; size?: number }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size * 0.28 }} />;
  return <DotArt seed={seed} size={size} dots={4} />;
}

/** Fio que roda 180 graus quando a secção abre. */
function Chevron({ open, size = 16 }: { open: boolean; size?: number }) {
  const { theme } = useTheme();
  return <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Ico id="cc-chev" size={size} color={theme.muted} /></View>;
}

// ---------- acesso às notificações

/** Pede o acesso às notificações, que o Android só dá nas definições. */
export function NotificationAccessCard({ why }: { why: string }) {
  return (
    <Card>
      <Dot size={20}>{tServicos('central.acesso_notificacoes')}</Dot>
      <T size={14} muted style={{ marginTop: 8 }}>{tServicos('central.android_pede_active_nothing', { why })}</T>
      <Button kind="accent" label={tServicos('central.configurar')} onPress={setupAccess} style={{ marginTop: 12 }} />
    </Card>
  );
}

/** Linha de configuração dentro do painel, quando falta o acesso ou o serviço ainda não ligou. */
function AccessRow() {
  const { theme } = useTheme();
  // Relê o acesso enquanto a linha está visível e ao voltar das definições do Android.
  const [granted] = usePoll(hasAccess, 1500);
  const openAccess = () => { tap('select'); if (granted) safe(() => Ponto?.openMediaAccess(), false); else setupAccess(); };
  return (
    <View style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, padding: 16, gap: 12 }}>
      <Pressable onPress={openAccess} accessibilityRole="button" accessibilityLabel={granted ? tServicos('central.ligar_notificacoes_abrir_definicao') : tServicos('central.dar_acesso_notificacoes')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <Ico id="cc-bell" size={24} />
        <T size={16} weight="600" style={{ flex: 1 }}>{granted ? tServicos('central.ligar_notificacoes') : tServicos('central.dar_acesso_notificacoes')}</T>
        {!granted && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />}
      </Pressable>
      <T size={14} muted>
        {granted
          ? tServicos('central.acesso_esta_dado_mas')
          : tServicos('central.acesso_esta_desligado_ver')}
      </T>
      <Button kind="accent" label={granted ? tServicos('central.abrir_definicao') : tServicos('central.dar_acesso_notificacoes')} onPress={openAccess} />
    </View>
  );
}

// ---------- uma notificação

type RowActions = {
  open: (n: SysNotification) => void;
  dismiss: (n: SysNotification) => void;
  changed: () => void;
};

const tomorrowAt8 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime() - Date.now();
};
const SNOOZE: { label: string; ms: () => number }[] = [
  { get label() { return tServicos('central.15_minutos'); }, ms: () => 15 * 60000 },
  { get label() { return tServicos('central.1_hora'); }, ms: () => 60 * 60000 },
  { get label() { return tServicos('central.ate_amanha_08_00'); }, ms: tomorrowAt8 },
];

function NotifRow({ n, icon, showApp, first, act }: { n: SysNotification; icon?: string | null; showApp: boolean; first: boolean; act: RowActions }) {
  const { theme } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(360);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'none' | 'reply' | 'snooze'>('none');
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const actions = n.actions ?? [];
  const replyAction = actions.find((a) => a.reply);
  const buttons = actions.filter((a) => !a.reply);
  const lines = n.lines ?? [];
  const expandable = actions.length > 0 || lines.length > 1 || n.text.length > 90 || n.clearable;
  const live = useRef({ n, w, act });
  live.current = { n, w, act };

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_, g) => x.setValue(live.current.n.clearable ? g.dx : rubberband(g.dx, 160)),
    onPanResponderRelease: (_, g) => {
      const { n: cur, w: width, act: a } = live.current;
      if (cur.clearable && (Math.abs(g.dx) > width * 0.35 || Math.abs(g.vx) > 0.8)) {
        tap('light');
        const dir = Math.sign(g.dx || g.vx) || 1;
        if (isReduced()) { a.dismiss(cur); return; }
        Animated.timing(x, { toValue: dir * width, duration: DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start(() => a.dismiss(cur));
      } else {
        Animated.spring(x, { toValue: 0, velocity: g.vx, ...SPRING.flick, useNativeDriver: true }).start();
      }
    },
    onPanResponderTerminate: () => { Animated.spring(x, { toValue: 0, ...SPRING.ui, useNativeDriver: true }).start(); },
  })).current;

  const say = (msg: string) => { setNote(msg); setTimeout(() => setNote(null), 3500); };
  const sendReply = () => {
    if (!replyAction || !text.trim()) return;
    const ok = safe(() => !!Ponto?.replyNotification(n.key, replyAction.index, text.trim()), false);
    if (ok) { tap('success'); setText(''); setMode('none'); say(tServicos('central.resposta_enviada')); setTimeout(act.changed, 600); }
    else say(tServicos('central.app_nao_aceitou_resposta'));
  };
  const snooze = (ms: number) => {
    const ok = safe(() => !!Ponto?.snoozeNotification(n.key, ms), false);
    if (ok) { tap('success'); animateLayout(); act.changed(); }
    else say(tServicos('central.este_android_nao_permite'));
  };
  const runAction = (index: number) => {
    const ok = safe(() => !!Ponto?.notificationAction(n.key, index), false);
    if (!ok) say(tServicos('central.accao_ja_nao_esta'));
    setTimeout(act.changed, 500);
  };
  const toggleOpen = () => { tap('select'); animateLayout(); setOpen((v) => !v); setMode('none'); };

  const label = [n.app, n.title, n.text].filter(Boolean).join('. ');
  const a11yActions = [{ name: 'activate', get label() { return tServicos('central.abrir'); } }];
  if (n.clearable) a11yActions.push({ name: 'dismiss', get label() { return tServicos('central.limpar'); } });
  if (expandable) a11yActions.push({ name: 'longpress', get label() { return tServicos('central.mostrar_accoes'); } });
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
      {n.clearable && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, backgroundColor: theme.bg }]}>
          <T size={13} muted>{tServicos('central.limpar')}</T>
          <T size={13} muted>{tServicos('central.limpar')}</T>
        </View>
      )}
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }], backgroundColor: theme.card }}>
        <Pressable
          onPress={() => act.open(n)}
          onLongPress={expandable ? toggleOpen : undefined}
          delayLongPress={320}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={tServicos('central.toque_abrir_toque_longo')}
          accessibilityActions={a11yActions}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'dismiss') act.dismiss(n);
            else if (e.nativeEvent.actionName === 'longpress') setOpen((v) => !v);
            else act.open(n);
          }}
          style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 16, gap: 12, opacity: pressed ? 0.85 : 1 })}
        >
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {showApp && <AppGlyph uri={icon} seed={n.package} size={32} />}
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {showApp ? <T size={13} muted numberOfLines={1} style={{ flex: 1 }}>{n.subText ? `${n.app}, ${n.subText}` : n.app}</T> : <View style={{ flex: 1 }} />}
                <T size={12} muted>{ago(n.time)}</T>
              </View>
              {!!n.title && <T size={15} weight="600" numberOfLines={open ? 3 : 1}>{n.title}</T>}
              {open && lines.length > 1
                ? lines.map((ln, i) => <T key={i} size={14} muted>{ln}</T>)
                : !!n.text && <T size={14} muted numberOfLines={open ? 12 : 2}>{n.text}</T>}
              {(n.progress ?? -1) >= 0 && (
                <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.line, marginTop: 8, overflow: 'hidden' }}>
                  <View style={{ height: 3, width: `${Math.round((n.progress ?? 0) * 100)}%`, backgroundColor: theme.accent }} />
                </View>
              )}
            </View>
            {expandable && (
              <Pressable onPress={toggleOpen} hitSlop={10} accessibilityRole="button" accessibilityLabel={open ? tServicos('central.esconder_accoes') : tServicos('central.mostrar_accoes')}
                style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
                <Chevron open={open} />
              </Pressable>
            )}
          </View>

          {open && (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {replyAction && <Chip label={replyAction.title || tServicos('central.responder')} active={mode === 'reply'} onPress={() => setMode(mode === 'reply' ? 'none' : 'reply')} />}
                {buttons.map((a) => <Chip key={a.index} label={a.title} onPress={() => runAction(a.index)} />)}
                <Chip label={tServicos('central.adiar')} active={mode === 'snooze'} onPress={() => setMode(mode === 'snooze' ? 'none' : 'snooze')} />
                {n.clearable && <Chip label={tServicos('central.limpar')} onPress={() => act.dismiss(n)} />}
              </View>
              {mode === 'reply' && replyAction && (
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                  <Field value={text} onChangeText={setText} placeholder={replyAction.placeholder || tServicos('central.escreva_resposta')} autoFocus multiline maxHeight={120}
                    returnKeyType="send" submitBehavior="blurAndSubmit" onSubmitEditing={sendReply} containerStyle={{ flex: 1 }} accessibilityLabel={tServicos('central.resposta', { v: n.title || n.app })} />
                  <IconButton label={tServicos('central.enviar_resposta')} onPress={sendReply} active={!!text.trim()} size={48}>
                    <Ico id="cc-send" size={20} color={text.trim() ? theme.accentInk : theme.muted} />
                  </IconButton>
                </View>
              )}
              {mode === 'snooze' && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {SNOOZE.map((s) => <Chip key={s.label} label={s.label} onPress={() => snooze(s.ms())} />)}
                </View>
              )}
            </View>
          )}
          {!!note && <T size={13} style={{ color: theme.accent }}>{note}</T>}
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** Caixa arredondada com linhas separadas por fios finos (lista, não cartões soltos). */
function Box({ children, index = 0 }: { children: React.ReactNode; index?: number }) {
  const { theme } = useTheme();
  const fade = useFadeIn(Math.min(index, 4) * 30);
  return (
    <Animated.View style={[fade, { borderRadius: 24, overflow: 'hidden', backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }]}>
      {children}
    </Animated.View>
  );
}

/** Grupo de uma app: fechado mostra a mais recente; aberto mostra todas. */
function AppGroup({ items, icon, expanded, onToggle, act, index }: { items: SysNotification[]; icon?: string | null; expanded: boolean; onToggle: () => void; act: RowActions; index: number }) {
  const { theme } = useTheme();
  const head = items[0];
  if (!head) return null;
  if (items.length === 1) return <Box index={index}><NotifRow n={head} icon={icon} showApp first act={act} /></Box>;
  const shown = expanded ? items : items.slice(0, 1);
  const more = items.length - 1;
  const toggle = () => { tap('select'); animateLayout(); onToggle(); };
  return (
    <Box index={index}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={tServicos('central.notificacoes', { app: head.app, itemsLength: items.length })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, minHeight: 44 }}>
        <AppGlyph uri={icon} seed={head.package} size={28} />
        <T size={14} weight="600" numberOfLines={1} style={{ flex: 1 }}>{head.app}</T>
        <View style={{ minWidth: 24, height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}>
          <T size={12} weight="700" style={{ color: theme.onInvert }}>{String(items.length)}</T>
        </View>
        <Chevron open={expanded} />
      </Pressable>
      {shown.map((n, i) => <NotifRow key={n.key} n={n} icon={icon} showApp={false} first={i === 0} act={act} />)}
      {!expanded && (
        <Pressable onPress={toggle} accessibilityRole="button" style={{ paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, minHeight: 44, justifyContent: 'center' }}>
          <T size={13} muted>{more === 1 ? tServicos('central.mais_1_notificacao') : tServicos('central.mais_notificacoes', { more })}</T>
        </Pressable>
      )}
    </Box>
  );
}

/** Acções partilhadas: abrir, limpar (com desaparecimento imediato) e reler. */
function useRowActions(refresh: () => void, onOpened?: () => void) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const act = useMemo<RowActions>(() => ({
    open: (n) => {
      const ok = safe(() => !!Ponto?.openNotification(n.key), false);
      if (!ok) safe(() => Ponto?.openApp(n.package), false);
      setTimeout(refresh, 400);
      onOpened?.();
    },
    dismiss: (n) => {
      animateLayout();
      setHidden((h) => new Set(h).add(n.key));
      safe(() => Ponto?.dismissNotification(n.key), false);
      setTimeout(refresh, 400);
    },
    changed: refresh,
  }), [refresh, onOpened]);
  const hideAll = useCallback((keys: string[]) => {
    animateLayout();
    setHidden((h) => { const s = new Set(h); keys.forEach((k) => s.add(k)); return s; });
  }, []);
  return { act, hidden, hideAll };
}

/** Lista simples de notificações (usada também pelo Correio): linhas com deslizar para limpar, acções e resposta. */
export function NotificationList({ items, refresh, empty }: { items: SysNotification[]; refresh: () => void; empty: string }) {
  const { apps } = useInstalledApps();
  const icons = useMemo(() => new Map(apps.map((a) => [a.package, a.icon])), [apps]);
  const { act, hidden } = useRowActions(refresh);
  const list = items.filter((n) => !hidden.has(n.key));
  if (!list.length) return <T muted>{empty}</T>;
  return (
    <Box>
      {list.map((n, i) => <NotifRow key={n.key} n={n} icon={icons.get(n.package)} showApp first={i === 0} act={act} />)}
    </Box>
  );
}

// ---------- secção de notificações do painel

function NotificationsSection({ mediaActive, onOpened }: { mediaActive: boolean; onOpened: () => void }) {
  const { theme } = useTheme();
  const [items, refresh] = useNotifications();
  useClock(30000);
  const { apps } = useInstalledApps();
  const icons = useMemo(() => new Map(apps.map((a) => [a.package, a.icon])), [apps]);
  const { act, hidden, hideAll } = useRowActions(refresh, onOpened);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [silentOpen, setSilentOpen] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const [hist, setHist] = useState<NotificationHistoryItem[]>([]);
  const histAvailable = typeof Ponto?.notificationHistory === 'function';

  if (items === null) return (<><SectionTitle>{tServicos('central.notificacoes_2')}</SectionTitle><AccessRow /></>);

  const loadHist = () => setHist(safe(() => Ponto?.notificationHistory() ?? [], []));
  const visible = items.filter((n) => !hidden.has(n.key) && !(n.media && mediaActive));
  const convs = visible.filter((n) => n.conversation && !n.silent);
  const alerts = visible.filter((n) => !n.conversation && !n.silent);
  const silent = visible.filter((n) => n.silent);
  const groupBy = (list: SysNotification[]) => {
    const m = new Map<string, SysNotification[]>();
    list.forEach((n) => { const g = m.get(n.package); if (g) g.push(n); else m.set(n.package, [n]); });
    return [...m.entries()];
  };
  const alertGroups = groupBy(alerts);
  const silentGroups = groupBy(silent);
  const clearable = visible.filter((n) => n.clearable).map((n) => n.key);
  const clearAll = () => {
    tap('warn');
    hideAll(clearable);
    safe(() => Ponto?.dismissAllNotifications(), false);
    setTimeout(refresh, 500);
  };
  const toggle = (k: string) => setExpanded((e) => ({ ...e, [k]: !e[k] }));
  const sectionHead = (labelText: string, open: boolean, onPress: () => void, icon?: string) => (
    <Pressable onPress={() => { tap('select'); animateLayout(); onPress(); }} accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      {!!icon && <Ico id={icon} size={18} color={theme.muted} />}
      <T size={13} muted weight="600" style={{ flex: 1 }}>{labelText}</T>
      <Chevron open={open} />
    </Pressable>
  );
  let idx = 0;

  return (
    <>
      <SectionTitle action={clearable.length ? (
        <Pressable onPress={clearAll} hitSlop={10} accessibilityRole="button" style={{ minHeight: 32, justifyContent: 'center' }}>
          <T size={14} weight="600" style={{ color: theme.accent }}>{tServicos('central.limpar_tudo')}</T>
        </Pressable>
      ) : undefined}>{tServicos('central.notificacoes_2')}</SectionTitle>

      {!visible.length && <EmptyState title={tServicos('central.sem_notificacoes')} hint={tServicos('central.notificacoes_novas_todas_apps')} />}

      {convs.length > 0 && (
        <View style={{ gap: 8 }}>
          <T size={13} muted weight="600">{tServicos('central.conversas')}</T>
          <Box index={idx++}>
            {convs.map((n, i) => <NotifRow key={n.key} n={n} icon={icons.get(n.package)} showApp first={i === 0} act={act} />)}
          </Box>
        </View>
      )}

      {alertGroups.length > 0 && (
        <View style={{ gap: 12 }}>
          {convs.length > 0 && <T size={13} muted weight="600">{tServicos('central.alertas')}</T>}
          {alertGroups.map(([pkg, list]) => (
            <AppGroup key={pkg} items={list} icon={icons.get(pkg)} expanded={!!expanded[pkg]} onToggle={() => toggle(pkg)} act={act} index={idx++} />
          ))}
        </View>
      )}

      {silent.length > 0 && (
        <View style={{ gap: 12 }}>
          {sectionHead(tServicos('central.silenciosas', { silentLength: silent.length }), silentOpen, () => setSilentOpen((v) => !v))}
          {silentOpen && silentGroups.map(([pkg, list]) => (
            <AppGroup key={`s:${pkg}`} items={list} icon={icons.get(pkg)} expanded={!!expanded[`s:${pkg}`]} onToggle={() => toggle(`s:${pkg}`)} act={act} index={0} />
          ))}
        </View>
      )}

      {histAvailable && (
        <View style={{ gap: 12 }}>
          {sectionHead(tServicos('central.historico_ultimas_24_horas'), histOpen, () => { if (!histOpen) loadHist(); setHistOpen((v) => !v); }, 'cc-bell')}
          {histOpen && (hist.length === 0 ? (
            <EmptyState title={tServicos('central.historico_vazio')} hint={tServicos('central.notificacoes_chegarem_partir_agora')} />
          ) : (
            <>
              <Box>
                {hist.slice(0, 80).map((h, i) => (
                  <Pressable key={h.id} onPress={() => {
                    const active = items.some((n) => n.key === h.key);
                    if (active) safe(() => Ponto?.openNotification(h.key), false); else safe(() => Ponto?.openApp(h.package), false);
                    onOpened();
                  }} accessibilityRole="button" accessibilityLabel={`${h.app}. ${h.title}. ${h.text}`}
                    style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 56, borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                    <AppGlyph uri={icons.get(h.package)} seed={h.package} size={24} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <T size={13} muted numberOfLines={1} style={{ flex: 1 }}>{h.app}</T>
                        <T size={12} muted>{ago(h.time)}</T>
                      </View>
                      {!!h.title && <T size={14} weight="600" numberOfLines={1}>{h.title}</T>}
                      {!!h.text && <T size={13} muted numberOfLines={2}>{h.text}</T>}
                    </View>
                  </Pressable>
                ))}
              </Box>
              <Button kind="ghost" label={tServicos('central.apagar_historico')} onPress={() => { safe(() => Ponto?.clearNotificationHistory(), false); animateLayout(); setHist([]); }} />
            </>
          ))}
        </View>
      )}
    </>
  );
}

// ---------- mosaicos

type TileId = 'wifi' | 'internet' | 'bluetooth' | 'torch' | 'dnd' | 'ringer' | 'rotation' | 'autobright' | 'battery' | 'location' | 'airplane' | 'hotspot' | 'nfc' | 'screenshot' | 'lock' | 'power';
const ALL_TILES: TileId[] = ['wifi', 'internet', 'bluetooth', 'torch', 'dnd', 'ringer', 'rotation', 'battery', 'location', 'airplane', 'hotspot', 'nfc', 'autobright', 'screenshot', 'lock', 'power'];
const DEFAULT_TILES: TileId[] = ['wifi', 'internet', 'bluetooth', 'torch', 'dnd', 'ringer', 'rotation', 'battery', 'location', 'airplane', 'hotspot', 'nfc', 'screenshot', 'lock'];
const COMPACT = 8;
const TILE_NAMES: Record<TileId, string> = {
  wifi: 'Wi-Fi', internet: 'Dados móveis', bluetooth: 'Bluetooth', torch: 'Lanterna', dnd: 'Não incomodar', ringer: 'Som',
  rotation: 'Rotação automática', autobright: 'Brilho automático', battery: 'Poupança de bateria', location: 'Localização',
  airplane: 'Modo de avião', hotspot: 'Ponto de acesso', nfc: 'NFC', screenshot: 'Captura de ecrã', lock: 'Bloquear ecrã', power: 'Menu de energia',
};
const TILE_ICONS: Record<TileId, string> = {
  wifi: 'cc-wifi', internet: 'cc-data', bluetooth: 'cc-bt', torch: 'cc-torch', dnd: 'cc-dnd', ringer: 'cc-sound', rotation: 'cc-rotate',
  autobright: 'cc-auto', battery: 'cc-battery', location: 'cc-pin', airplane: 'cc-plane', hotspot: 'cc-hotspot', nfc: 'cc-nfc',
  screenshot: 'cc-shot', lock: 'cc-lock', power: 'cc-power',
};
/** Mosaicos que ligam ou desligam aqui mesmo; os outros abrem um painel ou uma acção do Android. */
const TOGGLES = new Set<TileId>(['torch', 'dnd', 'ringer', 'rotation', 'autobright']);

type TileView = { label: string; icon: string; on: boolean; state: string; attention?: string };

function tileView(id: TileId, s: ControlState, ctl: boolean): TileView | null {
  const onOff = (v: boolean | null | undefined, m = false) => (v == null ? tServicos('central.abrir_painel') : v ? (m ? tServicos('central.ligado') : tServicos('central.ligada')) : (m ? tServicos('central.desligado') : tServicos('central.desligada')));
  const base = { label: TILE_NAMES[id], icon: TILE_ICONS[id] };
  switch (id) {
    case 'wifi': return { ...base, on: !!s.wifi, state: s.network === 'wifi' ? tServicos('central.ligado_rede') : onOff(s.wifi, true) };
    case 'internet': return { ...base, on: s.network === 'mobile', state: s.network === 'mobile' ? tServicos('central.uso') : tServicos('central.abrir_painel') };
    case 'bluetooth': return { ...base, on: !!s.bluetooth, state: onOff(s.bluetooth, true) };
    case 'torch': return s.hasFlash === false ? null : { ...base, on: s.torch, state: onOff(s.torch) };
    case 'dnd': return { ...base, on: s.dnd, state: s.dndAccess ? onOff(s.dnd, true) : tServicos('central.precisa_acesso'), attention: s.dndAccess ? undefined : tServicos('central.dar_acesso') };
    case 'ringer': {
      const icon = s.ringer === 'vibrate' ? 'cc-vibrate' : s.ringer === 'silent' ? 'cc-silent' : 'cc-sound';
      const label = s.ringer === 'vibrate' ? tServicos('central.vibrar') : s.ringer === 'silent' ? tServicos('central.silencio') : tServicos('central.som');
      return { label, icon, on: s.ringer !== 'normal', state: tServicos('central.toque_mudar') };
    }
    case 'rotation': return { ...base, on: !!s.autoRotate, state: s.canWriteSettings ? onOff(s.autoRotate) : tServicos('central.precisa_autorizacao'), attention: s.canWriteSettings ? undefined : tServicos('central.autorizar') };
    case 'autobright': return { ...base, on: s.autoBrightness, state: s.canWriteSettings ? onOff(s.autoBrightness, true) : tServicos('central.precisa_autorizacao'), attention: s.canWriteSettings ? undefined : tServicos('central.autorizar') };
    case 'battery': return { ...base, on: !!s.powerSave, state: onOff(s.powerSave ?? null) };
    case 'location': return { ...base, on: !!s.location, state: onOff(s.location) };
    case 'airplane': return { ...base, on: !!s.airplane, state: onOff(s.airplane, true) };
    case 'hotspot': return { ...base, on: false, state: tServicos('central.abrir_definicoes') };
    case 'nfc': return s.hasNfc === false ? null : { ...base, on: !!s.nfc, state: onOff(s.nfc, true) };
    case 'screenshot': case 'lock': case 'power':
      return canGlobal() ? { ...base, on: false, state: ctl ? tServicos('central.tocar_usar') : tServicos('central.precisa_controlo_telefone'), attention: ctl ? undefined : tServicos('central.activar') } : null;
  }
  return null;
}

function pressTile(id: TileId, s: ControlState, ctl: boolean, h: { refresh: () => void; closeThen: (fn: () => void) => void }) {
  const P = Ponto;
  if (!P) return;
  const later = () => setTimeout(h.refresh, 300);
  try {
    switch (id) {
      case 'wifi': P.openPanel('wifi'); break;
      case 'internet': P.openPanel('internet'); break;
      case 'bluetooth': P.openPanel('bluetooth'); break;
      case 'battery': P.openPanel('battery'); break;
      case 'location': P.openPanel('location'); break;
      case 'airplane': P.openPanel('airplane'); break;
      case 'nfc': P.openPanel('nfc'); break;
      case 'hotspot': P.openTileSettings('hotspot'); break;
      case 'torch': P.setTorch(!s.torch); later(); break;
      case 'dnd': if (s.dndAccess) { P.setDnd(!s.dnd); later(); } else P.openDndAccess(); break;
      case 'ringer': {
        const next = s.ringer === 'normal' ? 'vibrate' : s.ringer === 'vibrate' ? 'silent' : 'normal';
        // Passar a silêncio pode exigir o acesso a Não incomodar.
        if (!P.setRinger(next)) P.openDndAccess(); else later();
        break;
      }
      case 'rotation': if (s.canWriteSettings) { P.setAutoRotate(!s.autoRotate); later(); } else P.openWriteSettings(); break;
      case 'autobright': if (s.canWriteSettings) { P.setAutoBrightness(!s.autoBrightness); later(); } else P.openWriteSettings(); break;
      case 'screenshot': case 'lock': case 'power': {
        if (!ctl) { h.closeThen(() => { if (!openSetup('acessibilidade')) P.openControlSettings(); }); break; }
        const name = id === 'screenshot' ? 'screenshot' : id === 'lock' ? 'lock_screen' : 'power_dialog';
        // O painel fecha primeiro, para a captura mostrar o ecrã por trás e não a central.
        h.closeThen(() => { setTimeout(() => { try { P.globalAction(name); } catch {} }, id === 'screenshot' ? 450 : 150); });
        break;
      }
    }
  } catch {}
}

function Tile({ v, size, index, onPress, onLongPress, toggle }: { v: TileView; size: number; index: number; onPress: () => void; onLongPress: () => void; toggle: boolean }) {
  const { theme } = useTheme();
  const fade = useFadeIn(Math.min(index, 11) * 18);
  const press = usePressScale(0.94);
  const h = Math.round(size * 0.86);
  return (
    <Animated.View style={[fade, { width: size, alignItems: 'center', gap: 8 }]}>
      <Pressable onPress={() => { tap(toggle ? 'select' : 'light'); onPress(); }} onLongPress={() => { tap('warn'); onLongPress(); }} delayLongPress={380}
        onPressIn={press.onPressIn} onPressOut={press.onPressOut}
        accessibilityRole={toggle ? 'switch' : 'button'} accessibilityState={toggle ? { checked: v.on } : undefined}
        accessibilityLabel={`${v.label}, ${v.state}`} accessibilityHint={tServicos('central.toque_longo_abre_definicoes')}>
        <Animated.View style={[press.style, {
          width: size, height: h, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
          backgroundColor: v.on ? theme.invert : theme.card, borderWidth: v.on ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line,
        }]}>
          <Ico id={v.icon} size={26} color={v.on ? theme.onInvert : theme.ink} play={v.on} />
          {(v.on || !!v.attention) && <View style={{ position: 'absolute', top: 10, right: 10, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
        </Animated.View>
      </Pressable>
      <T size={12} numberOfLines={2} style={{ textAlign: 'center', lineHeight: 15 }}>{v.label}</T>
      {!!v.attention && <T size={11} numberOfLines={1} style={{ color: theme.accent, marginTop: -4 }}>{v.attention}</T>}
    </Animated.View>
  );
}

function TileGrid({ ids, s, ctl, expanded, width, refresh, closeThen }: { ids: TileId[]; s: ControlState; ctl: boolean; expanded: boolean; width: number; refresh: () => void; closeThen: (fn: () => void) => void }) {
  const views: { id: TileId; v: TileView }[] = [];
  ids.forEach((id) => { const v = tileView(id, s, ctl); if (v) views.push({ id, v }); });
  const shown = expanded ? views : views.slice(0, COMPACT);
  const gap = 12;
  const cols = width >= 520 ? 5 : 4;
  const size = Math.max(60, Math.floor((width - gap * (cols - 1)) / cols));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: 16 }}>
      {shown.map(({ id, v }, i) => (
        <Tile key={id} v={v} size={size} index={i} toggle={TOGGLES.has(id)}
          onPress={() => pressTile(id, s, ctl, { refresh, closeThen })}
          onLongPress={() => safe(() => Ponto?.openTileSettings(id === 'ringer' ? 'sound' : id), false)} />
      ))}
    </View>
  );
}

/** Edição dos mosaicos: lista com subir, descer e retirar; abaixo, os disponíveis para juntar. */
function TileEditor({ ids, onChange, onDone }: { ids: TileId[]; onChange: (ids: TileId[]) => void; onDone: () => void }) {
  const { theme } = useTheme();
  const rest = ALL_TILES.filter((t) => !ids.includes(t));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    const next = ids.slice();
    const tmp = next[i];
    next[i] = next[j];
    next[j] = tmp;
    animateLayout();
    onChange(next);
  };
  const rowStyle = (i: number) => ({ flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingHorizontal: 16, paddingVertical: 8, minHeight: 60, borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line });
  return (
    <View style={{ gap: 12 }}>
      <T size={14} muted>{tServicos('central.primeiros_aparecem_painel_recolhido', { COMPACT })}</T>
      {ids.length === 0 ? <EmptyState title={tServicos('central.sem_mosaicos')} hint={tServicos('central.junte_mosaicos_partir_lista')} /> : (
        <Box>
          {ids.map((id, i) => (
            <View key={id} style={rowStyle(i)}>
              <Ico id={TILE_ICONS[id]} size={22} />
              <View style={{ flex: 1 }}>
                <T size={15} weight="600" numberOfLines={1}>{TILE_NAMES[id]}</T>
                {i === COMPACT && <T size={12} muted>{tServicos('central.partir_daqui_so_painel')}</T>}
              </View>
              <IconButton label={tServicos('central.subir', { v: TILE_NAMES[id] })} onPress={() => move(i, -1)} size={40}><Ico id="cc-up" size={18} /></IconButton>
              <IconButton label={tServicos('central.descer', { v: TILE_NAMES[id] })} onPress={() => move(i, 1)} size={40}><Ico id="cc-chev" size={18} /></IconButton>
              <IconButton label={tServicos('central.retirar', { v: TILE_NAMES[id] })} onPress={() => { animateLayout(); onChange(ids.filter((t) => t !== id)); }} size={40}><Ico id="close" size={16} /></IconButton>
            </View>
          ))}
        </Box>
      )}
      {rest.length > 0 && (
        <>
          <SectionTitle>{tServicos('central.disponiveis')}</SectionTitle>
          <Box>
            {rest.map((id, i) => (
              <View key={id} style={rowStyle(i)}>
                <Ico id={TILE_ICONS[id]} size={22} color={theme.muted} />
                <T size={15} numberOfLines={1} style={{ flex: 1 }}>{TILE_NAMES[id]}</T>
                <IconButton label={tServicos('central.juntar', { v: TILE_NAMES[id] })} onPress={() => { animateLayout(); onChange([...ids, id]); }} size={40}><Ico id="add" size={18} /></IconButton>
              </View>
            ))}
          </Box>
        </>
      )}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button kind="ghost" label={tServicos('central.repor')} onPress={() => { animateLayout(); onChange(DEFAULT_TILES); }} style={{ flex: 1 }} />
        <Button kind="accent" label={tServicos('central.concluido')} onPress={onDone} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

// ---------- barras de brilho e volume

function BigSlider({ label, icon, value, max, onChange, disabled, onDisabledPress }: { label: string; icon: string; value: number; max: number; onChange: (v: number, final: boolean) => void; disabled?: boolean; onDisabledPress?: () => void }) {
  const { theme } = useTheme();
  const H = 56;
  const [w, setW] = useState(0);
  const frac = Math.max(0, Math.min(1, value / Math.max(max, 1)));
  const [shown, setShown] = useState(frac);
  const anim = useRef(new Animated.Value(frac)).current;
  const dragging = useRef(false);
  const live = useRef({ w, max, onChange, disabled, onDisabledPress });
  live.current = { w, max, onChange, disabled, onDisabledPress };
  const grantX = useRef(0);
  const lastSent = useRef(0);
  const lastEdge = useRef<number | null>(null);

  useEffect(() => { if (!dragging.current) { anim.setValue(frac); setShown(frac); } }, [frac, anim]);

  const setFrac = useRef((f: number, final: boolean) => {
    const v = Math.max(0, Math.min(1, f));
    anim.setValue(v);
    setShown(v);
    const edge = v <= 0 ? 0 : v >= 1 ? 1 : null;
    if (edge !== null && lastEdge.current !== edge) tap('select');
    lastEdge.current = edge;
    const now = Date.now();
    if (final || now - lastSent.current > 60) { lastSent.current = now; live.current.onChange(Math.round(v * live.current.max), final); }
  }).current;

  // O toque escolhe o valor; arrastar na horizontal ajusta. Um gesto vertical fica para o scroll do painel.
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => !dragging.current,
    onPanResponderGrant: (e) => { grantX.current = e.nativeEvent.locationX; dragging.current = false; },
    onPanResponderMove: (_, g) => {
      if (live.current.disabled) return;
      if (!dragging.current && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy)) dragging.current = true;
      if (dragging.current) setFrac((grantX.current + g.dx) / Math.max(live.current.w, 1), false);
    },
    onPanResponderRelease: (_, g) => {
      const tapped = Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8;
      if (live.current.disabled) { if (tapped) live.current.onDisabledPress?.(); return; }
      if (dragging.current) setFrac((grantX.current + g.dx) / Math.max(live.current.w, 1), true);
      else if (tapped) setFrac(grantX.current / Math.max(live.current.w, 1), true);
      dragging.current = false;
    },
    onPanResponderTerminate: () => { dragging.current = false; },
  })).current;

  const full = Math.max(w, H);
  const tx = anim.interpolate({ inputRange: [0, 1], outputRange: [H - full, 0] });
  const pct = Math.round(shown * 100);
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityValue={{ min: 0, max: 100, now: pct, text: `${pct}%` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
      onAccessibilityAction={(e) => {
        if (disabled) { onDisabledPress?.(); return; }
        if (e.nativeEvent.actionName === 'activate') return;
        setFrac(shown + (e.nativeEvent.actionName === 'increment' ? 1 / 16 : -1 / 16), true);
      }}
      style={{ height: H, borderRadius: H / 2, overflow: 'hidden', backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: disabled ? 0.55 : 1 }}
    >
      <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: full, borderRadius: H / 2, backgroundColor: theme.invert, transform: [{ translateX: tx }] }} />
      <View pointerEvents="none" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingRight: 20 }}>
        <View style={{ width: H, height: H, alignItems: 'center', justifyContent: 'center' }}>
          <Ico id={icon} size={24} color={theme.onInvert} />
        </View>
        <T size={15} weight="600" style={{ flex: 1, marginLeft: 4, color: shown > 0.35 ? theme.onInvert : theme.ink }} numberOfLines={1}>{label}</T>
        <T size={14} style={{ color: shown > 0.92 ? theme.onInvert : theme.muted }}>{`${pct}%`}</T>
      </View>
    </View>
  );
}

// ---------- cartão do que está a tocar

function MediaCard({ onActive }: { onActive: (active: boolean) => void }) {
  const { theme } = useTheme();
  const [m, refresh] = usePoll(readMedia, 1000);
  const active = !!m?.active && !!(m.title || m.artist);
  const now = useClock(active && m?.playing ? 1000 : 30000);
  useEffect(() => { onActive(active); }, [active, onActive]);
  const [barW, setBarW] = useState(0);
  const live = useRef({ m, barW });
  live.current = { m, barW };
  const seekPan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !!live.current.m?.canSeek,
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (e) => {
      const cur = live.current.m;
      if (!cur?.canSeek || !cur.duration || !live.current.barW) return;
      const f = Math.max(0, Math.min(1, e.nativeEvent.locationX / live.current.barW));
      tap('select');
      safe(() => Ponto?.mediaSeek(Math.round(f * (cur.duration ?? 0))), false);
      setTimeout(refresh, 300);
    },
  })).current;
  if (!m || !active) return null;
  const dur = m.duration ?? 0;
  const raw = (m.position ?? 0) + (m.playing ? Math.max(0, now - m.at) : 0);
  const pos = dur > 0 ? Math.min(dur, raw) : raw;
  const f = dur > 0 ? Math.max(0, Math.min(1, pos / dur)) : 0;
  const run = (a: 'previous' | 'toggle' | 'next') => { safe(() => Ponto?.mediaAction(a), false); setTimeout(refresh, 300); };
  return (
    <HeroFade id={m.title}>
      <View style={{ borderRadius: 28, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, padding: 16, gap: 16 }}>
        <Pressable onPress={() => { if (m.package) safe(() => Ponto?.openApp(m.package), false); }} accessibilityRole="button"
          accessibilityLabel={tServicos('central.tocar_abrir_app', { mTitle: m.title, v: m.artist ? `, ${m.artist}` : '' })} style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          {m.art ? <Image source={{ uri: m.art }} style={{ width: 72, height: 72, borderRadius: 16 }} /> : <DotArt seed={m.title || 'musica'} size={72} />}
          <View style={{ flex: 1, gap: 2 }}>
            <T size={13} muted numberOfLines={1}>{m.app ? tServicos('central.tocar', { app: m.app }) : tServicos('central.tocar_2')}</T>
            <T size={17} weight="600" numberOfLines={1}>{m.title || tServicos('central.sem_titulo')}</T>
            {!!m.artist && <T size={14} muted numberOfLines={1}>{m.artist}</T>}
          </View>
        </Pressable>
        {dur > 0 && (
          <View style={{ gap: 8 }}>
            <View onLayout={(e) => setBarW(e.nativeEvent.layout.width)} {...seekPan.panHandlers} style={{ height: 24, justifyContent: 'center' }}
              accessibilityLabel={tServicos('central.posicao')} accessibilityValue={{ text: `${clock(pos)} de ${clock(dur)}` }}>
              <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden' }}>
                <View style={{ height: 3, width: `${f * 100}%`, backgroundColor: theme.accent }} />
              </View>
              {!!m.canSeek && <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, f * barW - 5), width: 10, height: 10, borderRadius: 5, backgroundColor: theme.ink }} />}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={12} muted>{clock(pos)}</T>
              <T size={12} muted>{clock(dur)}</T>
            </View>
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
          <IconButton label={tServicos('central.anterior')} onPress={() => run('previous')} size={48}><Ico id="cc-prev" size={20} /></IconButton>
          <Pressable onPress={() => { tap('light'); run('toggle'); }} accessibilityRole="button" accessibilityLabel={m.playing ? tServicos('central.pausa') : tServicos('central.tocar_3')}
            style={({ pressed }) => ({ width: 64, height: 64, borderRadius: 32, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
            <Ico id={m.playing ? 'pause' : 'play'} size={24} color={theme.onInvert} play={m.playing} />
          </Pressable>
          <IconButton label={tServicos('central.seguinte')} onPress={() => run('next')} size={48}><Ico id="cc-next" size={20} /></IconButton>
        </View>
      </View>
    </HeroFade>
  );
}

// ---------- abrir a puxar: o painel segue o dedo

/** Arrasto que começou fora do painel (ecrã inicial, faixa do topo): o painel montado lê-o aqui. */
type DragListener = { move: (dy: number) => void; end: (dy: number, vy: number) => void };
let dragListener: DragListener | null = null;
let pendingDrag: { dy: number; end?: { dy: number; vy: number } } | null = null;
export const centralDrag = {
  move(dy: number) { if (dragListener) dragListener.move(dy); else pendingDrag = { ...(pendingDrag ?? {}), dy }; },
  end(dy: number, vy: number) { if (dragListener) dragListener.end(dy, vy); else pendingDrag = { dy, end: { dy, vy } }; },
};

export type CentralPrefs = {
  /** O que abre ao puxar para baixo no ecrã inicial: a Central do NOTHING ou o painel do Android. */
  pull: 'nothing' | 'sistema';
  /** Puxar a partir do topo dentro das apps do NOTHING também abre a Central. */
  edge: boolean;
};
const DEFAULT_CENTRAL: CentralPrefs = { pull: 'nothing', edge: true };
let centralPrefs: CentralPrefs = DEFAULT_CENTRAL;
const prefSubs = new Set<() => void>();
load<CentralPrefs>('central:prefs', DEFAULT_CENTRAL).then((v) => {
  if (v && typeof v === 'object') { centralPrefs = { ...DEFAULT_CENTRAL, ...v }; prefSubs.forEach((f) => f()); }
}).catch(() => {});
export const centralPrefsNow = () => centralPrefs;
export function setCentralPrefs(patch: Partial<CentralPrefs>) {
  centralPrefs = { ...centralPrefs, ...patch };
  save('central:prefs', centralPrefs);
  prefSubs.forEach((f) => f());
}
export function useCentralPrefs(): CentralPrefs {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); prefSubs.add(f); return () => { prefSubs.delete(f); }; }, []);
  return centralPrefs;
}

/** Há forma de abrir o painel do Android: a acção de acessibilidade do NOTHING ou o StatusBarManager. */
export const systemShadeAvailable = () => canGlobal() || canExpandStatusBar();
/** Abre o painel de notificações do Android. Devolve false se o sistema não deixou. */
export function openSystemShade(): boolean {
  if (canGlobal() && controlOn() && safe(() => Ponto?.globalAction('notifications'), 'off') === 'ok') return true;
  return expandStatusBar();
}

/**
 * Começa um puxar para baixo: com a opção do painel do Android ligada e disponível, abre-o; senão monta a
 * Central do NOTHING a seguir o dedo (depois chame centralDrag.move e centralDrag.end). Devolve 'sistema' ou 'painel'.
 */
export function beginCentralPull(openCentral: (tab?: CentralTab, via?: 'toque' | 'arrasto') => void, tab: CentralTab): 'sistema' | 'painel' {
  if (centralPrefs.pull === 'sistema' && openSystemShade()) return 'sistema';
  pendingDrag = { dy: 0 };
  openCentral(tab, 'arrasto');
  return 'painel';
}

// ---------- painel

const NET_LABEL: Record<string, string> = { wifi: 'Wi-Fi', mobile: 'Dados móveis', ethernet: 'Cabo de rede', other: 'Ligado à rede', none: 'Sem rede', unknown: '' };

function StatusPill({ text, accent }: { text: string; accent?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      {accent && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
      <T size={13}>{text}</T>
    </View>
  );
}

/**
 * Painel da central. Desce do topo com uma mola, o fundo escurece, e fecha a arrastar a pega para cima
 * (segue o dedo; para baixo resiste) ou com o botão de voltar. Serve como ecrã e pode ser montado por cima do início.
 */
export function CentralPanel({ initialTab = 'notificacoes', onClose, dragged = false }: { initialTab?: 'notificacoes' | 'controlo'; onClose: () => void; dragged?: boolean }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const travel = Math.min(height, 1000);
  const follow = dragged && !isReduced();
  const y = useRef(new Animated.Value(isReduced() ? 0 : -travel)).current;
  const dim = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;
  const closing = useRef(false);
  const [s, refresh] = usePoll(readControl, 1500);
  const ctl = useMemo(() => controlOn(), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const [expanded, setExpanded] = useState(initialTab === 'controlo');
  const [editing, setEditing] = useState(false);
  const [tiles, setTiles] = useState<TileId[]>(DEFAULT_TILES);
  const [mediaActive, setMediaActive] = useState(false);
  const now = useClock(10000);

  useEffect(() => {
    load<string[]>('central:tiles', DEFAULT_TILES).then((v) => {
      if (!Array.isArray(v)) return;
      const ok = v.filter((t): t is TileId => (ALL_TILES as string[]).includes(t));
      setTiles(ok);
    }).catch(() => {});
  }, []);
  const changeTiles = (next: TileId[]) => { setTiles(next); save('central:tiles', next); };

  useEffect(() => {
    if (isReduced() || follow) return;
    Animated.parallel([
      Animated.spring(y, { toValue: 0, ...SPRING.sheet, useNativeDriver: true }),
      Animated.timing(dim, { toValue: 1, duration: DUR.enter, easing: EASE_OUT, useNativeDriver: true }),
    ]).start();
  }, [y, dim, follow]);

  const live = useRef({ onClose });
  live.current = { onClose };
  const close = useCallback((after?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    const done = () => { live.current.onClose(); if (after) setTimeout(after, 60); };
    if (isReduced()) { done(); return; }
    Animated.parallel([
      Animated.timing(y, { toValue: -travel, duration: DUR.sheet, easing: EASE_OUT, useNativeDriver: true }),
      Animated.timing(dim, { toValue: 0, duration: DUR.exit, easing: EASE_OUT, useNativeDriver: true }),
    ]).start(done);
  }, [y, dim, travel]);

  useBackIntercept(() => {
    if (editing) { setEditing(false); return true; }
    close();
    return true;
  });

  // Aberto a puxar: a borda de baixo do painel fica debaixo do dedo. Largar a meio abre; um puxar longo
  // (como o segundo deslizar do One UI) abre também os mosaicos todos; pouco ou para cima fecha.
  useLayoutEffect(() => {
    if (!dragged) return;
    const move = (dy: number) => {
      if (!follow || closing.current) return;
      y.setValue(dy <= travel ? Math.min(0, dy - travel) : rubberband(dy - travel, 320));
      dim.setValue(Math.max(0, Math.min(1, dy / (travel * 0.5))));
    };
    const end = (dy: number, vy: number) => {
      if (closing.current) return;
      if (dy > travel * 0.18 || vy > 0.5) {
        if (dy > travel * 0.7) { animateLayout(); setExpanded(true); }
        if (!follow) return;
        Animated.parallel([
          Animated.spring(y, { toValue: 0, velocity: vy, ...SPRING.flick, useNativeDriver: true }),
          Animated.timing(dim, { toValue: 1, duration: DUR.small, easing: EASE_OUT, useNativeDriver: true }),
        ]).start();
      } else close();
    };
    dragListener = { move, end };
    const p = pendingDrag;
    pendingDrag = null;
    if (p) { move(p.dy); if (p.end) end(p.end.dy, p.end.vy); }
    return () => { if (dragListener?.move === move) dragListener = null; };
  }, [dragged, follow, travel, y, dim, close]);

  // Segundo deslizar para baixo com a lista no topo: mostra os mosaicos todos.
  const scrollY = useRef(0);
  const more = useRef({ can: false });
  more.current.can = !expanded && !editing && tiles.length > COMPACT;
  const secondPull = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => more.current.can && scrollY.current <= 2 && g.dy > 14 && g.dy > Math.abs(g.dx) * 1.6,
    onPanResponderRelease: (_, g) => { if (g.dy > 40 && more.current.can) { tap('select'); animateLayout(); setExpanded(true); } },
  })).current;

  const pull = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
    onPanResponderMove: (_, g) => y.setValue(g.dy <= 0 ? g.dy : rubberband(g.dy, 320)),
    onPanResponderRelease: (_, g) => {
      if (g.dy < -80 || g.vy < -0.5 || (Math.abs(g.dy) < 6 && Math.abs(g.dx) < 6)) { tap('select'); close(); }
      else Animated.spring(y, { toValue: 0, velocity: g.vy, ...SPRING.flick, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => { Animated.spring(y, { toValue: 0, ...SPRING.ui, useNativeDriver: true }).start(); },
  })).current;

  const contentW = Math.min(width, 640) - 40;
  const d = new Date(now);
  const time = formatTime(d);
  const date = formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
  const onMediaActive = useCallback((v: boolean) => setMediaActive(v), []);
  const closeAfterOpen = useCallback(() => close(), [close]);
  const net = NET_LABEL[s?.network ?? 'unknown'] ?? '';
  const handleH = 40 + insets.bottom;

  return (
    <View style={{ flex: 1 }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)', opacity: dim }]} />
      <Animated.View style={{ flex: 1, transform: [{ translateY: y }] }}>
        <View style={{ flex: 1, backgroundColor: theme.bg, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' }}>
          <View style={{ flex: 1 }} {...secondPull.panHandlers}>
          <ScrollView onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={64}
            keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: handleH + 16, paddingHorizontal: 20, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Dot size={40} accessibilityRole="header">{time}</Dot>
                <T size={14} muted>{date}</T>
              </View>
              {s && (
                <IconButton label={editing ? tServicos('central.terminar_edicao_mosaicos') : tServicos('central.editar_mosaicos')} onPress={() => { animateLayout(); setEditing((v) => !v); }} active={editing}>
                  <Ico id="cc-edit" size={20} color={editing ? theme.accentInk : theme.ink} />
                </IconButton>
              )}
              <IconButton label={tServicos('central.definicoes_android')} onPress={() => safe(() => Ponto?.openTileSettings('settings'), false)}><Ico id="cc-gear" size={20} /></IconButton>
            </View>

            {s && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <StatusPill text={`Bateria ${s.battery}%${s.charging ? tServicos('central.carregar') : ''}`} accent={s.charging} />
                {!!net && <StatusPill text={net} />}
                {s.dnd && <StatusPill text="Não incomodar" accent />}
                {s.ringer !== 'normal' && <StatusPill text={s.ringer === 'vibrate' ? tServicos('central.vibrar') : tServicos('central.silencio')} />}
              </View>
            )}

            {!s && <EmptyState title={tServicos('central.central_controlo')} hint={tServicos('central.mosaicos_brilho_volume_funcionam')} />}

            {s && (editing ? (
              <TileEditor ids={tiles} onChange={changeTiles} onDone={() => { animateLayout(); setEditing(false); }} />
            ) : (
              <>
                <TileGrid ids={tiles} s={s} ctl={ctl} expanded={expanded} width={contentW} refresh={refresh} closeThen={(fn) => close(fn)} />
                {tiles.length > COMPACT && (
                  <Pressable onPress={() => { tap('select'); animateLayout(); setExpanded((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded }}
                    style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16 }}>
                    <T size={13} muted>{expanded ? tServicos('central.mostrar_menos') : tServicos('central.mostrar_todos')}</T>
                    <Chevron open={expanded} size={14} />
                  </Pressable>
                )}

                <View style={{ gap: 12 }}>
                  <BigSlider label={tServicos('central.brilho')} icon="cc-sun" value={Math.max(s.brightness, 0)} max={255} disabled={!s.canWriteSettings}
                    onDisabledPress={() => safe(() => Ponto?.openWriteSettings(), false)}
                    onChange={(v, final) => { safe(() => Ponto?.setBrightness(Math.max(1, v)), false); if (final) setTimeout(refresh, 200); }} />
                  {!s.canWriteSettings ? (
                    <T size={13} muted>{tServicos('central.mudar_brilho_rotacao_aqui')}</T>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Chip label={tServicos('central.brilho_automatico')} active={s.autoBrightness} onPress={() => { safe(() => Ponto?.setAutoBrightness(!s.autoBrightness), false); setTimeout(refresh, 200); }} />
                    </View>
                  )}
                  <BigSlider label={tServicos('central.volume')} icon="cc-sound" value={s.volume} max={s.volumeMax}
                    onChange={(v, final) => { safe(() => Ponto?.setVolume(v), false); if (final) setTimeout(refresh, 200); }} />
                </View>
              </>
            ))}

            <MediaCard onActive={onMediaActive} />

            {!editing && <NotificationsSection mediaActive={mediaActive} onOpened={closeAfterOpen} />}

            {s && !editing && (
              <T size={13} muted>{tServicos('central.wi_fi_dados_bluetooth')}</T>
            )}
          </ScrollView>
          </View>

          {/* Barra de estado e pega em vidro: o conteúdo que passa por baixo fica desfocado. */}
          <Glass strong style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top }} />
          <View {...pull.panHandlers} accessible accessibilityRole="button" accessibilityLabel={tServicos('central.fechar_central')} accessibilityHint={tServicos('central.arraste_cima_ou_toque')}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: handleH }}>
            <Glass strong style={{ flex: 1, alignItems: 'center', paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: theme.muted, opacity: 0.6 }} />
            </Glass>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/** Central montada por cima de tudo (App.tsx), quando a navegação a abre. */
export function CentralHost() {
  const { central, closeCentral } = useNav();
  if (!central) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <CentralPanel key={central.seq} initialTab={central.tab} dragged={central.via === 'arrasto'} onClose={closeCentral} />
    </View>
  );
}

/**
 * Faixa fina logo abaixo da barra de estado, nas apps do NOTHING: puxar para baixo a partir dela abre a Central
 * a seguir o dedo. A própria barra de estado é do Android (abre o painel do sistema).
 */
export function CentralEdge() {
  const insets = useSafeAreaInsets();
  const { openCentral, central } = useNav();
  const prefs = useCentralPrefs();
  const live = useRef({ openCentral, mode: 'painel' as 'sistema' | 'painel' });
  live.current.openCentral = openCentral;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && g.dy > Math.abs(g.dx),
    onPanResponderGrant: (_, g) => { live.current.mode = beginCentralPull(live.current.openCentral, 'notificacoes'); },
    onPanResponderMove: (_, g) => { if (live.current.mode === 'painel') centralDrag.move(g.dy + insets.top); },
    onPanResponderRelease: (_, g) => { if (live.current.mode === 'painel') centralDrag.end(g.dy + insets.top, g.vy); },
    onPanResponderTerminate: (_, g) => { if (live.current.mode === 'painel') centralDrag.end(g.dy + insets.top, g.vy); },
  })).current;
  if (!prefs.edge || central) return null;
  return <View {...pan.panHandlers} accessible={false} style={{ position: 'absolute', top: insets.top, left: 48, right: 48, height: 8 }} />;
}

export function CentralScreen({ params }: { params: Record<string, any> }) {
  const { back } = useNav();
  return <CentralPanel initialTab={params?.tab === 'controlo' ? 'controlo' : 'notificacoes'} onClose={back} />;
}
