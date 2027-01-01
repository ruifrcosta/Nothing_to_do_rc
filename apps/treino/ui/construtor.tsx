// Construtor de rotinas: nome, progressão, exercícios com arrastar para reordenar, superconjuntos e circuitos.
import React, { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, TextInput, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { EmptyState, Field, Screen, SectionTitle, Sheet, T, tap, useLetra, Dot, alerta, Switch } from '@nothing/ui/componentes';
import { uid } from '@nothing/services/productivity/shared';
import { displayName, removeRoutine, saveRoutine, useWorkout, type Routine, type RoutineItem } from '../store';
import { PROGRESSION_LABEL, type Progression } from '../logica/tipos';
import { chainsToGroups } from '../logica/migracao';
import { BigButton, ExImage, Label, Pill, Stepper } from './estilo';
import { useStart } from './comum';
import { estimateMin } from './hoje';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';
import { tTreino } from '../i18n';

const ROW_H = 76;

export function itemSummary(it: RoutineItem) {
  if (it.ex.kind === 'cardio') return `${Math.round(it.seconds / 60)} min`;
  if (it.ex.kind === 'tempo') return `${it.sets} x ${it.seconds} s`;
  return `${it.sets} x ${it.reps}${it.repsMax && it.repsMax > it.reps ? ` a ${it.repsMax}` : ''}${it.kg ? `, ${String(it.kg).replace('.', ',')} kg` : ''}`;
}

/** Reorganiza os grupos depois de mover itens: só ficam juntos os seguidos com o mesmo grupo. */
function normalizeGroups(items: RoutineItem[]): RoutineItem[] {
  const out = items.map((it, i) => {
    const g = it.group;
    if (!g) return it;
    const prevSame = items[i - 1]?.group === g;
    const nextSame = items[i + 1]?.group === g;
    return prevSame || nextSame ? it : { ...it, group: null };
  });
  return chainsToGroups(out.map((x) => ({ ...x, superset: false })));
}

export function RoutineScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const w = useWorkout();
  const start = useStart();
  const letra = useLetra('700');
  const r = w.routines.find((x) => x.id === params.id);
  const [edit, setEdit] = useState<RoutineItem | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dy = useRef(new Animated.Value(0)).current;
  if (!r) return <Screen title={tTreino('ui_construtor.rotina')}><EmptyState title={tTreino('ui_construtor.rotina_nao_encontrada')} hint={tTreino('ui_construtor.pode_ter_sido_apagada')} action={{ get label() { return tTreino('ui_construtor.voltar'); }, onPress: back }} /></Screen>;
  const save = (p: Partial<Routine>) => saveRoutine({ ...r, ...p });
  const setItems = (items: RoutineItem[]) => save({ items: normalizeGroups(items) });

  const move = (from: number, to: number) => {
    if (from === to) return;
    const items = [...r.items];
    const [x] = items.splice(from, 1);
    items.splice(to, 0, x);
    setItems(items);
  };
  const toggleLink = (i: number) => {
    const items = r.items.map((x) => ({ ...x }));
    const a = items[i], b = items[i + 1];
    if (!b) return;
    if (a.group && a.group === b.group) {
      // Separar: o item seguinte e os que vêm depois no mesmo grupo passam a um grupo novo.
      const g = `g-${uid()}`;
      for (let k = i + 1; k < items.length && items[k].group === a.group; k++) items[k].group = g;
    } else {
      const g = a.group ?? b.group ?? `g-${uid()}`;
      const old = b.group;
      a.group = g;
      for (let k = i + 1; k < items.length && (k === i + 1 || (old && items[k].group === old)); k++) items[k].group = g;
    }
    // Dentro de um grupo só se descansa no fim da volta.
    items.forEach((x, k) => { if (x.group && items[k + 1]?.group === x.group) x.rest = 0; else if (x.group && x.rest === 0) x.rest = 90; });
    setItems(items);
  };

  const groupLabel = (i: number) => {
    const g = r.items[i].group;
    if (!g || r.items[i - 1]?.group === g) return null;
    let n = 0;
    for (let k = i; k < r.items.length && r.items[k].group === g; k++) n++;
    return n >= 3 ? `Circuito de ${n}` : 'Superconjunto';
  };

  return (
    <Screen title={tTreino('ui_construtor.rotina')} right={<AccaoTopo icon="apagar" label={tTreino('ui_construtor.apagar_rotina')} onPress={() => alerta(tTreino('ui_construtor.apagar_rotina_2'), tTreino('ui_construtor.sai_rotinas_plano_treinos', { rName: r.name }), [{ text: tTreino('ui_construtor.cancelar'), style: 'cancel' }, { text: tTreino('ui_construtor.apagar'), style: 'destructive', onPress: () => { removeRoutine(r.id); back(); } }])} />}>
      <TextInput value={r.name} onChangeText={(t) => save({ name: t })} accessibilityLabel={tTreino('ui_construtor.nome_rotina')} placeholder={tTreino('ui_construtor.nome_rotina')} placeholderTextColor={theme.muted}
        style={[{ fontFamily: theme.dot, fontSize: 32, color: theme.ink, paddingVertical: 4 }, theme.dot ? null : letra]} />
      <T size={13} muted>{r.items.length ? tTreino('ui_construtor.exercicios_cerca_minutos', { itemsLength: r.items.length, v: estimateMin(r.items) }) : tTreino('ui_construtor.junte_exercicios_biblioteca')}</T>

      <View>
        {r.items.map((it, i) => {
          const label = groupLabel(i);
          const inGroup = !!it.group;
          const isDragged = drag?.from === i;
          let shift = 0;
          if (drag && !isDragged) {
            if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -ROW_H;
            if (drag.from > drag.to && i < drag.from && i >= drag.to) shift = ROW_H;
          }
          return (
            <View key={it.uid}>
              {label && <Label color={theme.accent} style={{ marginTop: 12, marginBottom: 2 }}>{label}</Label>}
              <DragRow index={i} count={r.items.length} dy={dy} dragged={isDragged} shift={shift}
                onStart={() => setDrag({ from: i, to: i })} onMove={(to) => setDrag((d) => (d && d.to !== to ? { ...d, to } : d))}
                onEnd={(to) => { setDrag(null); move(i, to); }}>
                <Pressable onPress={() => { tap(); setEdit(it); }} accessibilityRole="button" accessibilityLabel={tTreino('ui_construtor.editar', { v: displayName(it.ex), v2: itemSummary(it) })} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: inGroup ? theme.accent : 'transparent', marginVertical: 8 }} />
                  <ExImage images={[it.ex.image]} seed={it.ex.id} size={48} radius={12} />
                  <View style={{ flex: 1 }}>
                    <T size={15} weight="600" numberOfLines={1}>{displayName(it.ex)}</T>
                    <T size={13} muted>{`${itemSummary(it)}${it.rest ? `, descanso ${it.rest >= 60 ? `${Math.round((it.rest / 60) * 10) / 10} min`.replace('.', ',') : `${it.rest} s`}` : ''}`}</T>
                  </View>
                </Pressable>
              </DragRow>
              {i < r.items.length - 1 && (
                <Pressable onPress={() => { tap('select'); toggleLink(i); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={inGroup && r.items[i + 1].group === it.group ? tTreino('ui_construtor.separar_seguinte') : tTreino('ui_construtor.juntar_ao_seguinte_superconjunto')}
                  style={{ alignSelf: 'flex-start', marginLeft: 16, height: 22, justifyContent: 'center' }}>
                  <T size={11} style={{ color: inGroup && r.items[i + 1].group === it.group ? theme.accent : theme.muted }}>{inGroup && r.items[i + 1].group === it.group ? tTreino('ui_construtor.ligado_ao_seguinte') : tTreino('ui_construtor.ligar_ao_seguinte')}</T>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
      {r.items.length > 1 && <T size={12} muted>{tTreino('ui_construtor.mantenha_premido_simbolo_direita')}</T>}

      <BigButton kind="ghost" label={tTreino('ui_construtor.juntar_exercicio')} onPress={() => go('workout', 'biblioteca', { pick: { kind: 'routine', routineId: r.id } })} />

      <SectionTitle>{tTreino('ui_construtor.progressao')}</SectionTitle>
      <View style={{ gap: 8 }}>
        {(Object.keys(PROGRESSION_LABEL) as Progression[]).map((p) => (
          <Pressable key={p} onPress={() => { tap('select'); save({ progression: p }); }} accessibilityRole="radio" accessibilityState={{ checked: r.progression === p }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: r.progression === p ? 6 : 1.5, borderColor: r.progression === p ? theme.accent : theme.line }} />
            <T size={15} style={{ flex: 1 }}>{PROGRESSION_LABEL[p]}</T>
          </Pressable>
        ))}
        {(r.progression === 'linear' || r.progression === 'dupla') && <Stepper label={tTreino('ui_construtor.passo_carga')} value={r.step} step={0.5} unit="kg" onChange={(v) => save({ step: v })} />}
      </View>

      {r.items.length > 0 && <BigButton label={tTreino('ui_construtor.comecar_esta_rotina')} onPress={() => start(r)} />}

      <ItemSheet item={edit} onClose={() => setEdit(null)} onSave={(it) => { setItems(r.items.map((x) => (x.uid === it.uid ? it : x))); setEdit(null); }} onRemove={(u) => { setItems(r.items.filter((x) => x.uid !== u)); setEdit(null); }} />
    </Screen>
  );
}

/** Linha que se arrasta pela pega (toque longo), com as outras a abrir espaço. */
function DragRow({ index, count, dy, dragged, shift, onStart, onMove, onEnd, children }: {
  index: number; count: number; dy: Animated.Value; dragged: boolean; shift: number;
  onStart: () => void; onMove: (to: number) => void; onEnd: (to: number) => void; children: React.ReactNode;
}) {
  const { theme } = useTheme();
  const active = useRef(false);
  const target = (d: number) => Math.max(0, Math.min(count - 1, index + Math.round(d / ROW_H)));
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: () => active.current,
    onMoveShouldSetPanResponderCapture: () => active.current,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => { if (!active.current) return; dy.setValue(g.dy); onMove(target(g.dy)); },
    onPanResponderRelease: (_, g) => { if (!active.current) return; active.current = false; dy.setValue(0); onEnd(target(g.dy)); },
    onPanResponderTerminate: () => { active.current = false; dy.setValue(0); onEnd(index); },
  }), [index, count]);
  return (
    <Animated.View {...pan.panHandlers}
      style={{ height: ROW_H, flexDirection: 'row', alignItems: 'center', zIndex: dragged ? 10 : 0, backgroundColor: dragged ? theme.card : 'transparent', borderRadius: theme.r.m, transform: [{ translateY: dragged ? dy : shift }] }}>
      {children}
      <Pressable onLongPress={() => { active.current = true; tap('warn'); onStart(); }} delayLongPress={180}
        accessibilityRole="adjustable" accessibilityLabel={tTreino('ui_construtor.mudar_ordem')} accessibilityActions={[{ name: 'increment', get label() { return tTreino('ui_construtor.descer'); } }, { name: 'decrement', get label() { return tTreino('ui_construtor.subir'); } }]}
        onAccessibilityAction={(e) => { const to = e.nativeEvent.actionName === 'increment' ? Math.min(count - 1, index + 1) : Math.max(0, index - 1); onEnd(to); }}
        hitSlop={8} style={{ width: 44, height: ROW_H, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        {[0, 1, 2].map((k) => <View key={k} style={{ flexDirection: 'row', gap: 4 }}><View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.muted }} /><View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.muted }} /></View>)}
      </Pressable>
    </Animated.View>
  );
}

/** Edição de um exercício da rotina. */
function ItemSheet({ item, onClose, onSave, onRemove }: { item: RoutineItem | null; onClose: () => void; onSave: (it: RoutineItem) => void; onRemove: (uid: string) => void }) {
  const { theme } = useTheme();
  const [it, setIt] = useState<RoutineItem | null>(item);
  const [prev, setPrev] = useState<RoutineItem | null>(null);
  if (item !== prev) { setPrev(item); setIt(item); }
  if (!it) return <Sheet visible={false} onClose={onClose}><View /></Sheet>;
  const p = (x: Partial<RoutineItem>) => setIt({ ...it, ...x });
  const forca = it.ex.kind === 'forca';
  return (
    <Sheet visible={!!item} onClose={() => { onSave(it); }}>
      <Dot size={22} numberOfLines={2}>{displayName(it.ex)}</Dot>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stepper label={tTreino('ui_construtor.series')} value={it.sets} step={1} min={1} decimals={false} onChange={(v) => p({ sets: v })} />
        {forca ? <Stepper label={tTreino('ui_construtor.repeticoes')} value={it.reps} step={1} min={1} decimals={false} onChange={(v) => p({ reps: v, repsMax: it.repsMax && it.repsMax <= v ? v + 2 : it.repsMax })} />
          : <Stepper label={it.ex.kind === 'cardio' ? tTreino('ui_construtor.minutos') : tTreino('ui_construtor.segundos')} value={it.ex.kind === 'cardio' ? Math.round(it.seconds / 60) : it.seconds} step={it.ex.kind === 'cardio' ? 5 : 5} min={1} decimals={false} onChange={(v) => p({ seconds: it.ex.kind === 'cardio' ? v * 60 : v })} />}
      </View>
      {forca && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stepper label={tTreino('ui_construtor.ate_dupla')} value={it.repsMax ?? it.reps + 4} step={1} min={it.reps} decimals={false} onChange={(v) => p({ repsMax: v })} />
          <Stepper label={tTreino('ui_construtor.carga_inicial')} value={it.kg} step={2.5} unit="kg" onChange={(v) => p({ kg: v })} />
        </View>
      )}
      <Label>{tTreino('ui_construtor.descanso')}</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[0, 30, 45, 60, 90, 120, 180, 240].map((s) => <Pill key={s} label={s === 0 ? tTreino('ui_construtor.sem') : s < 60 ? `${s} s` : `${String(s / 60).replace('.', ',')} min`} tone={it.rest === s ? 'ink' : 'line'} onPress={() => p({ rest: s })} />)}
      </View>
      {forca && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
          <T size={15} style={{ flex: 1 }}>{tTreino('ui_construtor.series_aquecimento_antes')}</T>
          <Switch value={(it.warmup ?? 0) > 0} onValueChange={(v) => p({ warmup: v ? 2 : 0 })} label={tTreino('ui_construtor.series_aquecimento')} />
        </View>
      )}
      <Field value={it.note ?? ''} onChangeText={(t) => p({ note: t })} placeholder={tTreino('ui_construtor.nota_pega_banco_tecnica')} accessibilityLabel={tTreino('ui_construtor.nota')} />
      <BigButton label={tTreino('ui_construtor.guardar')} onPress={() => onSave(it)} />
      <BigButton kind="ghost" label={tTreino('ui_construtor.tirar_rotina')} onPress={() => onRemove(it.uid)} />
    </Sheet>
  );
}
