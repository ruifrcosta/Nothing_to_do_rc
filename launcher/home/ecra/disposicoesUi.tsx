import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { getModule } from '@nothing/core/registry';
import { moduleKey, openInstalled, useDock, useInstalledApps, usePrefs, type HomeStyle } from '@nothing/core/launcher';
import { Dot, T, tap } from '@nothing/ui/kit';
import { Etiqueta, Numeral } from '@nothing/ui/assinatura';
import { ListaHome } from './listaUi';
import { capitalise } from '@nothing/services/dados/format';
import { useTasks } from '@nothing/app-tarefas/store';
import { todayISO } from '@nothing/services/productivity/shared';
import { useFasting } from '@nothing/app-saude/fasting/store';
import { AppIcon, AppMenu, DOCK_SPACE, useGridColumns, type MenuTarget } from '../../launcherUi';
import { AgentBlock, CommandBar } from '../barra';
import { usePages, WidgetGrid, WidgetView } from '../widgets';
import type { Placed } from '../widgetRegistry';
import { resolve } from './grelha';
import { bentoSpan, dayTimeline, positionsOf, twoColumns, type TimelineItem } from './disposicoes';
import { DEFAULT_STACK, STACK_TYPE } from './pilha';
import { sunTimes } from './astro';
import { useTick } from './base';
import { useAgenda, useAlarms, usePlace, useSignals } from './dados';
import { Icon, Label, Matrix, matrixHeight, matrixWidth, Ring } from './primitivos';
import { controlPoll, usePoller } from './base';
import { emptySignals } from '../../agentico/contexto';
import { tLauncher } from '../../i18n';
import { formatDate } from '@nothing/core/i18n';

/*
 * Disposições novas do ecrã inicial (Editorial, Colunas, Foco, Matriz, Polegar, Painéis laterais, Linha do
 * tempo e Mosaico) e as peças de posição (relógio, barra FDAIE a flutuar, barra de apps lateral ou escondida).
 * Todas usam os widgets da primeira página, por isso mudar de disposição nunca perde widgets.
 */

export type HomeItem = { key: string; label: string; glyph?: string; image?: string | null; accent?: boolean; open: () => void; menu: MenuTarget };
type LayoutProps = { items: HomeItem[]; suggested: HomeItem[]; onMenu: (m: MenuTarget) => void; onEdit: () => void; edit: boolean; openDrawer: () => void; onAddWidget: () => void };

const hh = (d: Date) => String(d.getHours()).padStart(2, '0');
const mm = (d: Date) => String(d.getMinutes()).padStart(2, '0');
// Data por extenso com maiúscula só no início ("Terça-feira, 29 de dezembro"); capitalize poria maiúscula em todas as palavras.
const longDate = (d: Date) => capitalise(formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' }));

/** Relógio do início na posição escolhida: em cima, ao centro, em baixo, de lado ou escondido. */
export function ClockBlock({ pos, big, onLongPress }: { pos: 'topo' | 'centro' | 'fundo' | 'lado' | 'escondido'; big?: boolean; onLongPress?: () => void }) {
  const { theme } = useTheme();
  const now = useTick(60000);
  if (pos === 'escondido') return null;
  const size = big || pos === 'centro' ? 96 : 64;
  if (pos === 'lado') {
    return (
      <Pressable onLongPress={onLongPress} delayLongPress={400} accessibilityRole="button" accessibilityLabel={tLauncher('ecra_disposicoes.sao_toque_sem_largar', { now: now.getHours(), now2: now.getMinutes() })} style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View><Dot size={size * 0.8} style={{ lineHeight: size * 0.8 }}>{hh(now)}</Dot><Dot size={size * 0.8} color={theme.accent} style={{ lineHeight: size * 0.8 }}>{mm(now)}</Dot></View>
        <View style={{ width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: theme.line }} />
        <Etiqueta size={12} upper={false} style={{ flexShrink: 1 }}>{longDate(now)}</Etiqueta>
      </Pressable>
    );
  }
  return (
    <Pressable onLongPress={onLongPress} delayLongPress={400} accessibilityRole="button" accessibilityLabel={tLauncher('ecra_disposicoes.sao_toque_sem_largar', { now: now.getHours(), now2: now.getMinutes() })} style={{ alignItems: pos === 'centro' ? 'center' : 'flex-start' }}>
      <Numeral hh={hh(now)} mm={mm(now)} size={size} />
      <Etiqueta size={12} upper={false} style={{ marginTop: 4 }}>{longDate(now)}</Etiqueta>
    </Pressable>
  );
}

/** Barra de apps numa coluna à direita, ao alcance do polegar. */
export function DockRail({ onOpenDrawer }: { onOpenDrawer: () => void }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const insets = useSafeAreaInsets();
  const dock = useDock();
  const { apps } = useInstalledApps();
  const prefs = usePrefs();
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const items = dock.map((d) => {
    if (d.kind === 'module') { const m = getModule(d.id); return m && !prefs.hidden.includes(moduleKey(m.id)) ? { key: `m:${m.id}`, label: m.title, glyph: m.glyph, image: null as string | null, open: () => go(m.id), menu: { kind: 'module', m } as MenuTarget, moduleId: m.id } : null; }
    const a = apps.find((x) => x.package === d.package) ?? null;
    return a && !prefs.hidden.includes(a.package) ? { key: `a:${a.package}`, label: a.label, glyph: undefined, image: a.icon, open: () => openInstalled(a), menu: { kind: 'app', app: a } as MenuTarget, moduleId: undefined } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x).slice(0, Math.max(1, prefs.dockCount ?? 5));
  return (
    <View style={{ position: 'absolute', right: 8, top: insets.top + 80, bottom: insets.bottom + 24, justifyContent: 'center' }} pointerEvents="box-none">
      <View style={{ paddingVertical: 8, paddingHorizontal: 4, borderRadius: 32, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, gap: 4, alignItems: 'center' }}>
        {items.map((it) => <AppIcon key={it.key} label={it.label} glyph={it.glyph} moduleId={it.moduleId} image={it.image} size={44} width={52} showLabel={false} onPress={it.open} onLongPress={() => setMenu(it.menu)} />)}
        <Pressable onPress={() => { tap('light'); onOpenDrawer(); }} accessibilityRole="button" accessibilityLabel={tLauncher('ecra_disposicoes.todas_apps')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center', marginVertical: 6 }}>
          <View style={{ width: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>{Array.from({ length: 9 }).map((_, i) => <View key={i} style={{ width: 3.4, height: 3.4, borderRadius: 1.7, backgroundColor: i === 4 ? theme.accent : theme.onInvert }} />)}</View>
        </Pressable>
      </View>
      <AppMenu target={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

/** Barra de apps escondida: só uma pega em baixo; tocar ou deslizar para cima abre a gaveta. */
export function HiddenDock({ onOpenDrawer }: { onOpenDrawer: () => void }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 6, alignItems: 'center' }} pointerEvents="box-none">
      <Pressable onPress={() => { tap('light'); onOpenDrawer(); }} accessibilityRole="button" accessibilityLabel={tLauncher('ecra_disposicoes.abrir_gaveta_apps')} accessibilityHint={tLauncher('ecra_disposicoes.tambem_pode_deslizar_cima')} hitSlop={{ top: 20, bottom: 10, left: 60, right: 60 }} style={{ paddingVertical: 10 }}>
        <View style={{ width: 48, height: 5, borderRadius: 3, backgroundColor: theme.line }} />
      </Pressable>
    </View>
  );
}

/** Barra FDAIE a flutuar sobre o conteúdo, por cima da barra de apps. */
export function FloatingBar({ dock }: { dock: 'fundo' | 'lado' | 'escondida' }) {
  const insets = useSafeAreaInsets();
  const sig = useSignals() ?? emptySignals(Date.now());
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: dock === 'lado' ? 76 : 20, bottom: insets.bottom + (dock === 'fundo' ? DOCK_SPACE - 4 : 28), alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: 560, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6, borderRadius: 26 }}>
        <CommandBar signals={sig} />
      </View>
    </View>
  );
}

function IconRow({ items, onMenu, max, big }: { items: HomeItem[]; onMenu: (m: MenuTarget) => void; max: number; big?: boolean }) {
  const { cell, icon, labels } = useGridColumns();
  const sz = big ? Math.min(72, icon * 1.2) : icon;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 }}>
      {items.slice(0, max).map((it) => <AppIcon key={it.key} label={it.label} glyph={it.glyph} moduleId={it.key.startsWith('m:') ? it.key.slice(2) : undefined} image={it.image} accent={it.accent} size={sz} width={big ? cell * 1.0 : cell} showLabel={labels} onPress={it.open} onLongPress={() => onMenu(it.menu)} />)}
    </View>
  );
}

function usePage0() { const pages = usePages(); return pages[0] ?? []; }

// ---- Editorial

function Editorial({ items, onEdit }: LayoutProps) {
  const { theme } = useTheme();
  const now = useTick(60000);
  const { width } = useWindowDimensions();
  const page = usePage0();
  const usable = Math.min(width, 720) - 40;
  const pos = positionsOf(usePrefs());
  const weekday = formatDate(now, { weekday: 'long' });
  const rest = formatDate(now, { day: 'numeric', month: 'long', year: 'numeric' });
  const lead = page.find((p) => p.type === 'manchete') ?? { id: 'ed-m', type: 'manchete', size: 'l' } as Placed;
  const others = page.filter((p) => p !== lead).slice(0, 4);
  return (
    <View style={{ gap: 18 }}>
      <Pressable onLongPress={onEdit} delayLongPress={450} accessible={false} style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <T size={12} muted style={{ letterSpacing: 2, textTransform: 'uppercase' }}>{tLauncher('ecra_disposicoes.edicao', { v: hh(now), v2: mm(now) })}</T>
          <T size={12} muted style={{ letterSpacing: 2 }}>NOTHING</T>
        </View>
        <View style={{ height: 2, backgroundColor: theme.ink }} />
        <T size={Math.min(54, usable / 6)} weight="700" style={{ letterSpacing: -1, lineHeight: Math.min(58, usable / 5.6) }}>{capitalise(weekday)}</T>
        <T size={17} muted>{rest}</T>
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.line, marginTop: 6 }} />
      </Pressable>
      {pos.bar === 'topo' && <AgentBlock compact />}
      <WidgetView type={lead.type} w={4} h={2} width={usable} height={usable * 0.56} opts={{ ...lead.opts, bg: lead.opts?.bg ?? 'invertido' }} />
      {others.map((p) => <WidgetView key={p.id} type={p.type} w={4} h={p.h && p.h >= 2 ? 2 : 1} width={usable} height={p.h && p.h >= 2 ? usable * 0.48 : usable * 0.24} opts={{ ...p.opts, bg: p.opts?.bg ?? 'transparente' }} />)}
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ height: 2, width: 18, backgroundColor: theme.accent }} /><T size={12} muted style={{ letterSpacing: 2, textTransform: 'uppercase' }}>{tLauncher('ecra_disposicoes.indice')}</T></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {items.slice(0, 18).map((it, i) => (
            <Pressable key={it.key} onPress={it.open} accessibilityRole="button" accessibilityLabel={it.label} style={({ pressed }) => ({ width: '50%', flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingVertical: 9, minHeight: 44, opacity: pressed ? 0.5 : 1, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line })}>
              <T size={11} muted style={{ width: 20 }}>{String(i + 1).padStart(2, '0')}</T>
              <T size={19} weight="600" numberOfLines={1} style={{ flex: 1 }}>{it.label}</T>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

// ---- Colunas

function Colunas({ onEdit, onAddWidget }: LayoutProps) {
  const { width } = useWindowDimensions();
  const page = usePage0();
  const usable = Math.min(width, 720) - 40;
  const gap = 12;
  const colW = (usable - gap) / 2;
  const unit = (colW - gap) / 2;
  const [a, b] = useMemo(() => twoColumns(page, (p) => Math.min(4, p.h ?? (p.size === 'l' ? 2 : 1))), [page]);
  if (!page.length) return <Pressable onPress={onAddWidget} accessibilityRole="button" style={{ padding: 24 }}><T muted>{tLauncher('ecra_disposicoes.toque_juntar_widgets_colunas')}</T></Pressable>;
  const col = (list: Placed[]) => (
    <View style={{ width: colW, gap }}>
      {list.map((p) => { const h = Math.min(4, p.h ?? (p.size === 'l' ? 2 : 1)); return <WidgetView key={p.id} type={p.type} w={2} h={h} width={colW} height={h * unit + (h - 1) * gap} opts={p.opts} onLongPress={onEdit} />; })}
    </View>
  );
  return <View style={{ flexDirection: 'row', gap }}>{col(a)}{col(b)}</View>;
}

// ---- Foco

function Foco({ suggested, items, onMenu }: LayoutProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const page = usePage0();
  const usable = Math.min(width, 560) - 40;
  const stackItem = page.find((p) => p.type === STACK_TYPE);
  const stack = stackItem?.opts?.stack?.length ? stackItem.opts.stack : [...new Set([...page.map((p) => p.type).filter((t) => t !== STACK_TYPE), ...DEFAULT_STACK])].slice(0, 8);
  const side = Math.min(usable, height - insets.top - insets.bottom - 360);
  return (
    <View style={{ gap: 20, alignItems: 'center' }}>
      <WidgetView type={STACK_TYPE} w={4} h={4} width={usable} height={Math.max(260, side)} opts={{ stack, pin: stackItem?.opts?.pin ?? null }} radius={36} />
      <View style={{ width: usable }}><IconRow items={suggested.length ? suggested : items} onMenu={onMenu} max={4} big /></View>
    </View>
  );
}

// ---- Matriz

function Matriz({ items, onMenu, onEdit }: LayoutProps) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const now = useTick(60000);
  const usable = Math.min(width, 560) - 40;
  const s = usePoller(controlPoll);
  const fast = useFasting();
  const nowMs = now.getTime();
  const text = `${hh(now)}:${mm(now)}`;
  const dot = Math.max(3, Math.min(usable / matrixWidth(text, 1), 160 / matrixHeight(1)));
  const fastFrac = fast.active ? Math.min(1, (nowMs - fast.active.start) / (fast.active.targetH * 3600000)) : null;
  const ring = usable / 3 - 12;
  return (
    <View style={{ gap: 26, alignItems: 'center' }}>
      <Pressable onLongPress={onEdit} delayLongPress={450} accessibilityRole="button" accessibilityLabel={tLauncher('ecra_disposicoes.sao', { now: now.getHours(), now2: now.getMinutes() })} style={{ alignItems: 'center', gap: 12 }}>
        <Matrix text={text} dot={dot} accentColon dim />
        <Dot size={16} style={{ letterSpacing: 3, textTransform: 'uppercase' }}>{formatDate(now, { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')}</Dot>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 18, justifyContent: 'center' }}>
        <Ring size={ring} progress={typeof s?.battery === 'number' ? s.battery / 100 : null} dots={30} live={!!s?.charging} label={tLauncher('ecra_disposicoes.bateria', { v: s?.battery ?? tLauncher('ecra_disposicoes.sem_leitura') })}><Dot size={ring * 0.22}>{typeof s?.battery === 'number' ? String(s.battery) : '--'}</Dot><T size={9} muted>bateria</T></Ring>
        <Ring size={ring} progress={fastFrac} dots={30} color={theme.accent} live={!!fast.active} label={fast.active ? tLauncher('ecra_disposicoes.jejum_decorrer') : tLauncher('ecra_disposicoes.sem_jejum')}><Dot size={ring * 0.22}>{fast.active ? `${Math.floor((nowMs - fast.active.start) / 3600000)}h` : '--'}</Dot><T size={9} muted>jejum</T></Ring>
        <Ring size={ring} progress={now.getHours() / 24 + now.getMinutes() / 1440} dots={24} label={tLauncher('ecra_disposicoes.dia_passado')}><Dot size={ring * 0.22}>{`${Math.round((now.getHours() / 24 + now.getMinutes() / 1440) * 100)}`}</Dot><T size={9} muted>{tLauncher('ecra_disposicoes.dia')}</T></Ring>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, width: usable }}>
        {items.slice(0, 12).map((it) => (
          <Pressable key={it.key} onPress={it.open} onLongPress={() => onMenu(it.menu)} accessibilityRole="button" accessibilityLabel={it.label} style={({ pressed }) => ({ width: (usable - 14 * 3) / 4, alignItems: 'center', gap: 6, opacity: pressed ? 0.5 : 1 })}>
            <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: it.accent ? theme.accent : theme.ink, borderStyle: 'dotted', alignItems: 'center', justifyContent: 'center' }}>
              <Dot size={22}>{(it.glyph ?? it.label[0] ?? '?').slice(0, 1).toUpperCase()}</Dot>
            </View>
            <T size={10} numberOfLines={1} muted>{it.label}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// ---- Polegar (periférico)

function Periferico({ items, suggested, onMenu, onEdit }: LayoutProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const page = usePage0();
  const pos = positionsOf(usePrefs());
  const usable = Math.min(width, 560) - 40;
  const half = (usable - 12) / 2;
  const top = page.slice(0, 2);
  return (
    <View style={{ minHeight: height - insets.top - insets.bottom - (pos.dock === 'fundo' ? DOCK_SPACE : 40), justifyContent: 'flex-end', gap: 14 }}>
      <Pressable onLongPress={onEdit} delayLongPress={450} accessible={false} style={{ flex: 1, justifyContent: 'center' }}>
        <ClockBlock pos={pos.clock === 'escondido' ? 'escondido' : pos.clock === 'lado' ? 'lado' : 'centro'} onLongPress={onEdit} />
      </Pressable>
      {top.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {top.map((p) => <WidgetView key={p.id} type={p.type} w={2} h={2} width={top.length === 1 ? usable : half} height={half} opts={p.opts} onLongPress={onEdit} />)}
        </View>
      )}
      <IconRow items={suggested.length >= 4 ? suggested : items} onMenu={onMenu} max={8} big />
      {pos.bar !== 'flutuante' && <AgentBlock compact />}
    </View>
  );
}

// ---- Painéis laterais

function Laterais({ items, onMenu, onEdit, onAddWidget, edit }: LayoutProps) {
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pw = Math.min(width, 1100);
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [pane, setPane] = useState(1);
  const pos = positionsOf(usePrefs());
  useEffect(() => { const t = setTimeout(() => ref.current?.scrollTo({ x: pw, animated: false }), 0); return () => clearTimeout(t); }, [pw]);
  const sorted = useMemo(() => [...items].sort((a, b) => a.label.localeCompare(b.label, 'pt')), [items]);
  return (
    <View style={{ height: height - insets.top - insets.bottom - 20 }}>
      <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPane(Math.round(e.nativeEvent.contentOffset.x / pw))} contentOffset={{ x: pw, y: 0 }}>
        <ScrollView style={{ width: pw }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: DOCK_SPACE + 40, gap: 12 }} showsVerticalScrollIndicator={false}>
          <Label accent>{tLauncher('ecra_disposicoes.widgets')}</Label>
          <WidgetGrid page={0} editing={edit} onAddWidget={onAddWidget} />
        </ScrollView>
        <Pressable onLongPress={onEdit} delayLongPress={450} accessible={false} style={{ width: pw, paddingHorizontal: 20, justifyContent: 'center', gap: 28 }}>
          <ClockBlock pos={pos.clock === 'escondido' ? 'escondido' : pos.clock === 'lado' ? 'lado' : 'centro'} big onLongPress={onEdit} />
          {pos.bar !== 'flutuante' && <AgentBlock compact />}
          {/* Atalhos para os painéis: antes eram só duas palavras cinzentas, sem dizer que se podia tocar. */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {([[tLauncher('ecra_disposicoes.widgets'), 0], [tLauncher('ecra_disposicoes.apps'), 2]] as const).map(([label, to]) => (
              <Pressable key={label} onPress={() => { tap('select'); ref.current?.scrollTo({ x: pw * to, animated: true }); setPane(to); }}
                accessibilityRole="button" accessibilityLabel={tLauncher('ecra_disposicoes.ver_painel', { label })} hitSlop={8}
                style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                <T size={13} weight="600">{label}</T>
              </Pressable>
            ))}
          </View>
        </Pressable>
        <ScrollView style={{ width: pw }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: DOCK_SPACE + 40 }} showsVerticalScrollIndicator={false}>
          <Label accent>{tLauncher('ecra_disposicoes.apps_z')}</Label>
          <View style={{ height: 12 }} />
          <IconRow items={sorted} onMenu={onMenu} max={200} />
        </ScrollView>
      </ScrollView>
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 8, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={[tLauncher('ecra_disposicoes.widgets'), tLauncher('ecra_disposicoes.inicio'), tLauncher('ecra_disposicoes.apps')][pane]}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: i === pane ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === pane ? theme.accent : theme.line }} />)}
      </View>
    </View>
  );
}

// ---- Linha do tempo

const KIND_ICON: Record<TimelineItem['kind'], React.ComponentProps<typeof Icon>['name']> = { evento: 'alarme', tarefa: 'check', jejum: 'ampulheta', alarme: 'alarme', sol: 'sol', agora: 'estrela' };

function Linha({ onEdit }: LayoutProps) {
  const { theme } = useTheme();
  const { go } = useNav();
  const now = useTick(60000).getTime();
  const ag = useAgenda();
  const ts = useTasks();
  const fast = useFasting();
  const al = useAlarms();
  const pl = usePlace();
  const pos = positionsOf(usePrefs());
  const sun = useMemo(() => (pl.value ? sunTimes(now, pl.value.lat, pl.value.lon) : null), [pl.value, Math.floor(now / 3600000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayISO();
  const items = useMemo(() => dayTimeline({
    now,
    events: (ag.value?.events ?? []).map((e) => ({ ...e })),
    tasks: (ts.tasks ?? []).filter((t) => t.due === today).map((t) => {
      const m = t.time ? /^(\d{1,2}):(\d{2})/.exec(t.time) : null;
      const d = new Date(now);
      return { id: t.id, title: t.title, done: t.done, dueAt: m ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(m[1]), Number(m[2])).getTime() : null };
    }),
    fastEnd: fast.active ? fast.active.start + fast.active.targetH * 3600000 : null,
    alarms: al.value?.next ? [{ id: 'proximo', at: al.value.next.at, label: al.value.next.label }] : [],
    sunrise: sun?.sunrise ?? null,
    sunset: sun?.sunset ?? null,
  }), [now, ag.value, ts.tasks, fast.active, al.value, sun, today]);
  return (
    <View style={{ gap: 16 }}>
      <Pressable onLongPress={onEdit} delayLongPress={450} accessible={false}><ClockBlock pos={pos.clock === 'escondido' ? 'escondido' : 'topo'} onLongPress={onEdit} /></Pressable>
      {pos.bar === 'topo' && <AgentBlock compact />}
      <View style={{ paddingLeft: 4 }}>
        {items.map((it, i) => {
          const isNow = it.kind === 'agora';
          const t = new Date(it.at);
          return (
            <Pressable key={it.id} disabled={!it.open} onPress={() => it.open && go(it.open.module, it.open.screen ?? 'index')} accessibilityRole={it.open ? 'button' : 'text'}
              accessibilityLabel={isNow ? tLauncher('ecra_disposicoes.agora', { v: hh(t), v2: mm(t) }) : `${hh(t)}:${mm(t)}, ${it.title}${it.detail ? `, ${it.detail}` : ''}`}
              style={{ flexDirection: 'row', gap: 14, minHeight: isNow ? 40 : 52 }}>
              <T size={13} weight={isNow ? '700' : undefined} muted={!isNow && it.past} style={{ width: 46, paddingTop: 2, color: isNow ? theme.accent : undefined }}>{`${hh(t)}:${mm(t)}`}</T>
              <View style={{ alignItems: 'center', width: 18 }}>
                <View style={{ width: isNow ? 14 : 10, height: isNow ? 14 : 10, borderRadius: 7, marginTop: 4, backgroundColor: isNow ? theme.accent : it.past ? theme.line : theme.ink }} />
                {i < items.length - 1 && <View style={{ flex: 1, width: StyleSheet.hairlineWidth * 2, backgroundColor: theme.line, marginTop: 2 }} />}
              </View>
              {isNow
                ? <View style={{ flex: 1, height: 1, backgroundColor: theme.accent, marginTop: 10, opacity: 0.6 }} />
                : (
                  <View style={{ flex: 1, paddingBottom: 14, opacity: it.past ? 0.5 : 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name={KIND_ICON[it.kind]} size={13} color={theme.muted} /><T size={15} weight="600" numberOfLines={2} style={{ flex: 1 }}>{it.title}</T></View>
                    {it.detail ? <T size={12} muted numberOfLines={1}>{it.detail}</T> : null}
                  </View>
                )}
            </Pressable>
          );
        })}
        {items.length === 1 && <T muted size={13}>{tLauncher('ecra_disposicoes.dia_esta_livre_eventos')}</T>}
      </View>
    </View>
  );
}

// ---- Mosaico

function Mosaico({ onEdit, onAddWidget }: LayoutProps) {
  const { width } = useWindowDimensions();
  const page = usePage0();
  const usable = Math.min(width, 720) - 40;
  const gap = 10;
  const cell = (usable - gap * 3) / 4;
  const boxes = useMemo(() => resolve(page.map((p, i) => { const [w, h] = bentoSpan(i); return { ...p, x: undefined, y: undefined, w, h }; }), 4), [page]);
  const rows = boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0);
  if (!page.length) return <Pressable onPress={onAddWidget} accessibilityRole="button" style={{ padding: 24 }}><T muted>{tLauncher('ecra_disposicoes.toque_juntar_widgets_ao')}</T></Pressable>;
  return (
    <View style={{ height: rows * cell + (rows - 1) * gap }}>
      {boxes.map((b) => (
        <View key={b.item.id} style={{ position: 'absolute', left: b.x * (cell + gap), top: b.y * (cell + gap) }}>
          <WidgetView type={b.item.type} w={b.w} h={b.h} width={b.w * cell + (b.w - 1) * gap} height={b.h * cell + (b.h - 1) * gap} opts={b.item.opts} radius={b.w === 4 ? 30 : 24} onLongPress={onEdit} />
        </View>
      ))}
    </View>
  );
}

/** Lista: favoritas em letra grande e índice alfabético (listaUi.tsx). */
function Lista(p: LayoutProps) {
  return <ListaHome items={p.items} suggested={p.suggested} onMenu={p.onMenu} onEdit={p.onEdit} openDrawer={p.openDrawer} />;
}

const LAYOUT_VIEWS: Partial<Record<HomeStyle, (p: LayoutProps) => React.ReactElement>> = {
  editorial: Editorial, colunas: Colunas, foco: Foco, matriz: Matriz, periferico: Periferico, laterais: Laterais, linha: Linha, mosaico: Mosaico, lista: Lista,
};

/**
 * Ecrã de uma disposição nova: cabeçalho e barra FDAIE nas posições escolhidas, a disposição e espaço para a
 * barra de apps. Toque sem largar em qualquer ponto vazio entra na edição.
 */
export function NewLayoutHome(props: LayoutProps & { style: HomeStyle; header: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const pos = positionsOf(prefs);
  const View_ = LAYOUT_VIEWS[props.style];
  if (!View_) return null;
  const ownChrome = props.style === 'laterais' || props.style === 'periferico' || props.style === 'linha' || props.style === 'matriz' || props.style === 'editorial';
  const fills = props.style === 'laterais';
  // Na edição, as disposições que usam widgets mostram a primeira página para arrumar, redimensionar e juntar.
  const usesWidgets = props.style !== 'laterais' && props.style !== 'linha' && props.style !== 'matriz';
  if (props.edit && usesWidgets) {
    return (
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 40, paddingHorizontal: 20, paddingBottom: DOCK_SPACE + insets.bottom + 140, gap: 12 }} showsVerticalScrollIndicator={false}>
        <T size={13} muted style={{ maxWidth: 720, alignSelf: 'center', width: '100%' }}>{tLauncher('ecra_disposicoes.widgets_desta_disposicao_vem')}</T>
        <WidgetGrid page={0} editing onAddWidget={props.onAddWidget} />
      </ScrollView>
    );
  }
  const content = <View_ {...props} />;
  // A Lista trata das margens, do relógio e do índice: ocupa o ecrã inteiro.
  if (props.style === 'lista') return content;
  if (fills) return <View style={{ flex: 1, paddingTop: insets.top + 8 }}>{content}</View>;
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: (pos.dock === 'fundo' ? DOCK_SPACE : 40) + insets.bottom + (pos.bar === 'flutuante' ? 70 : 24) + (props.edit ? 120 : 0), paddingRight: pos.dock === 'lado' ? 76 : 20 }} showsVerticalScrollIndicator={false}>
      <Pressable onLongPress={props.onEdit} delayLongPress={450} accessible={false} style={{ flexGrow: 1, gap: 16, maxWidth: 720, width: '100%', alignSelf: 'center', justifyContent: pos.bar === 'fundo' && !ownChrome ? 'space-between' : 'flex-start' }}>
        {!ownChrome && props.header}
        {!ownChrome && pos.bar === 'topo' && <AgentBlock compact />}
        {content}
        {props.style !== 'periferico' && pos.bar === 'fundo' && <AgentBlock compact />}
      </Pressable>
    </ScrollView>
  );
}

