// Rotinas e plano semanal do Treino.
import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Chip, Chips, Dot, EmptyState, Field, Loading, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { DIAS, Group, Labeled, Line, addDays, fmtDay, todayISO } from '@nothing/services/productivity/shared';
import { Thumb, musclesPt } from './sessao';
import {
  KIND_LABEL, displayName, plannedFor, removeRoutine, saveRoutine, setOverride, setPlanDay, startSession, useWorkout,
  type ExKind, type Progression, type Routine, type RoutineItem,
} from './store';

export const PROG_LABEL: Record<Progression, string> = { nenhuma: 'Sem progressão', linear: 'Linear', dupla: 'Dupla' };
const PROG_HINT: Record<Progression, string> = {
  nenhuma: 'Os valores ficam como no último treino.',
  linear: 'Quando fizer todas as séries com as repetições pedidas, a carga sobe no treino seguinte.',
  dupla: 'Sobe uma repetição de cada vez até mais 4; depois sobe a carga e volta ao início.',
};

export function itemSummary(it: RoutineItem) {
  if (it.ex.kind === 'tempo') return `${it.sets} x ${it.seconds} s, descanso ${it.rest} s`;
  if (it.ex.kind === 'cardio') return `${Math.round(it.seconds / 60)} min`;
  return `${it.sets} x ${it.reps}${it.kg ? `, ${String(it.kg).replace('.', ',')} kg` : ''}, descanso ${it.rest} s`;
}

function Stepper({ value, onChange, min = 0, step = 1, label, suffix = '' }: { value: number; onChange: (n: number) => void; min?: number; step?: number; label: string; suffix?: string }) {
  const { theme } = useTheme();
  const btn = (d: number, l: string) => (
    <Pressable onPress={() => { tap('select'); onChange(Math.max(min, Math.round((value + d) * 100) / 100)); }} accessibilityRole="button" accessibilityLabel={`${l} ${label.toLowerCase()}`} hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <T size={20} weight="600">{d < 0 ? '-' : '+'}</T>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52 }}>
      <T size={15}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {btn(-step, 'Diminuir')}
        <T size={17} weight="700" style={{ minWidth: 60, textAlign: 'center' }} accessibilityLiveRegion="polite">{`${String(value).replace('.', ',')}${suffix}`}</T>
        {btn(step, 'Aumentar')}
      </View>
    </View>
  );
}

/** Começa o treino de uma rotina, ou retoma o que estiver em curso. */
export function useStart() {
  const { go } = useNav();
  const w = useWorkout();
  return (r: Routine | null) => {
    if (w.active) {
      Alert.alert('Já tem um treino em curso', `${w.active.name} ainda não terminou.`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Continuar esse', onPress: () => go('workout', 'agora') },
      ]);
      return;
    }
    startSession(r);
    go('workout', 'agora');
  };
}

export function RoutineScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const w = useWorkout();
  const start = useStart();
  const [edit, setEdit] = useState<string | null>(null);
  const r = w.routines.find((x) => x.id === params.id);
  if (!w.ready) return <Screen title="Rotina"><Loading /></Screen>;
  if (!r) return <Screen title="Rotina"><EmptyState title="Rotina não encontrada" hint="Pode ter sido apagada." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const save = (p: Partial<Routine>) => saveRoutine({ ...r, ...p });
  const item = r.items.find((x) => x.uid === edit);
  const patchItem = (p: Partial<RoutineItem>) => item && save({ items: r.items.map((x) => (x.uid === item.uid ? { ...x, ...p } : x)) });
  const moveItem = (d: number) => {
    if (!item) return;
    const i = r.items.indexOf(item);
    const j = i + d;
    if (j < 0 || j >= r.items.length) return;
    const items = [...r.items];
    [items[i], items[j]] = [items[j], items[i]];
    save({ items });
  };
  const days = Object.entries(w.plan.days).filter(([, v]) => v === r.id).map(([k]) => DIAS[parseInt(k, 10)]);
  const del = () => Alert.alert(`Apagar ${r.name}?`, 'Os treinos já feitos com esta rotina ficam no histórico.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { removeRoutine(r.id); back(); } },
  ]);
  return (
    <Screen title="Rotina">
      <Field defaultValue={r.name} onEndEditing={(e) => { const v = e.nativeEvent.text.trim(); if (v && v !== r.name) save({ name: v }); }} placeholder="Nome da rotina" style={{ fontSize: 20, minHeight: 56, fontWeight: '600' }} accessibilityLabel="Nome da rotina" />
      <T size={13} muted>{days.length ? `No plano: ${days.join(', ')}` : 'Fora do plano semanal'}</T>
      <Button kind="accent" label="Começar treino" disabled={!r.items.length} onPress={() => start(r)} />
      <SectionTitle>{`Exercícios (${r.items.length})`}</SectionTitle>
      {!r.items.length && <EmptyState title="Rotina vazia" hint="Adicione exercícios da biblioteca." />}
      {r.items.length > 0 && (
        <Group>
          {r.items.map((it, i) => (
            <Line key={it.uid} last={i === r.items.length - 1} title={displayName(it.ex)} subtitle={`${itemSummary(it)}${it.superset ? ', superconjunto com o seguinte' : ''}`}
              left={<Thumb image={it.ex.image} seed={it.ex.id} size={44} />} onPress={() => setEdit(it.uid)} />
          ))}
        </Group>
      )}
      <Button kind="ghost" label="Adicionar exercício" onPress={() => go('workout', 'biblioteca', { pick: { kind: 'routine', routineId: r.id } })} />
      <SectionTitle>Progressão</SectionTitle>
      <Chips>{(Object.keys(PROG_LABEL) as Progression[]).map((p) => <Chip key={p} label={PROG_LABEL[p]} active={r.progression === p} onPress={() => save({ progression: p })} />)}</Chips>
      <T size={13} muted>{PROG_HINT[r.progression]}</T>
      {r.progression !== 'nenhuma' && <Stepper label="Aumento de carga" value={r.step} step={0.5} suffix=" kg" onChange={(n) => save({ step: n })} />}
      <Button kind="ghost" label="Apagar rotina" onPress={del} />
      <Sheet visible={!!item} onClose={() => setEdit(null)}>
        {item && (
          <>
            <Dot size={20} numberOfLines={2}>{displayName(item.ex)}</Dot>
            <T size={13} muted>{musclesPt(item.ex.muscles)}</T>
            <Chips>{(Object.keys(KIND_LABEL) as ExKind[]).map((k) => <Chip key={k} label={KIND_LABEL[k]} active={item.ex.kind === k} onPress={() => patchItem({ ex: { ...item.ex, kind: k } })} />)}</Chips>
            {item.ex.kind !== 'cardio' && <Stepper label="Séries" value={item.sets} min={1} onChange={(n) => patchItem({ sets: n })} />}
            {item.ex.kind === 'forca' && <Stepper label="Repetições" value={item.reps} min={1} onChange={(n) => patchItem({ reps: n })} />}
            {item.ex.kind === 'forca' && <Stepper label="Carga inicial" value={item.kg} step={2.5} suffix=" kg" onChange={(n) => patchItem({ kg: n })} />}
            {item.ex.kind === 'tempo' && <Stepper label="Segundos" value={item.seconds} min={5} step={5} onChange={(n) => patchItem({ seconds: n })} />}
            {item.ex.kind === 'cardio' && <Stepper label="Minutos" value={Math.round(item.seconds / 60)} min={1} onChange={(n) => patchItem({ seconds: n * 60 })} />}
            <Labeled label="Descanso">
              <Chips>{[30, 60, 90, 120, 180, 240].map((s) => <Chip key={s} label={s < 60 ? `${s} s` : `${s / 60} min`.replace('.5', ',5')} active={item.rest === s} onPress={() => patchItem({ rest: s })} />)}</Chips>
            </Labeled>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="ghost" label="Subir" onPress={() => moveItem(-1)} style={{ flex: 1 }} />
              <Button kind="ghost" label="Descer" onPress={() => moveItem(1)} style={{ flex: 1 }} />
            </View>
            {r.items.indexOf(item) < r.items.length - 1 && <Button kind="ghost" label={item.superset ? 'Desligar do seguinte' : 'Superconjunto com o seguinte'} onPress={() => patchItem({ superset: !item.superset })} />}
            <Button kind="ghost" label="Retirar da rotina" onPress={() => { save({ items: r.items.filter((x) => x.uid !== item.uid) }); setEdit(null); }} />
            <T size={12} muted style={{ color: theme.muted }}>No superconjunto, os dois exercícios fazem-se seguidos e o descanso vem depois do par.</T>
          </>
        )}
      </Sheet>
    </Screen>
  );
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function PlanScreen() {
  const w = useWorkout();
  const { go } = useNav();
  const [day, setDay] = useState<number | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const today = todayISO();
  const next7 = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const nameOf = (id: string | null | undefined) => (id ? w.routines.find((r) => r.id === id)?.name ?? 'Descanso' : 'Descanso');
  if (!w.ready) return <Screen title="Plano semanal"><Loading /></Screen>;
  return (
    <Screen title="Plano semanal">
      {!w.routines.length && <EmptyState title="Ainda sem rotinas" hint="Crie uma rotina para a pôr no plano." action={{ label: 'Voltar ao Treino', onPress: () => go('workout') }} />}
      <T size={13} muted>Uma rotina por dia da semana. O Treino mostra a de hoje na página principal.</T>
      <Group>
        {WEEK.map((d, i) => (
          <Line key={d} last={i === WEEK.length - 1} title={DIAS[d][0].toUpperCase() + DIAS[d].slice(1)} subtitle={nameOf(w.plan.days[String(d)])} onPress={() => setDay(d)} />
        ))}
      </Group>
      <SectionTitle>Próximos 7 dias</SectionTitle>
      <T size={13} muted>Troque um dia só desta vez, sem mudar o plano.</T>
      <Group>
        {next7.map((d, i) => {
          const r = plannedFor(d, w);
          const changed = d in w.plan.overrides;
          return <Line key={d} last={i === next7.length - 1} title={fmtDay(d)} subtitle={`${r?.name ?? 'Descanso'}${changed ? ', trocado' : ''}`} onPress={() => setDate(d)} />;
        })}
      </Group>
      <Sheet visible={day != null} onClose={() => setDay(null)}>
        {day != null && (
          <>
            <Dot size={22}>{DIAS[day][0].toUpperCase() + DIAS[day].slice(1)}</Dot>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Descanso" active={!w.plan.days[String(day)]} onPress={() => { setPlanDay(day, null); setDay(null); }} />
              {w.routines.map((r) => <Chip key={r.id} label={r.name} active={w.plan.days[String(day)] === r.id} onPress={() => { setPlanDay(day, r.id); setDay(null); }} />)}
            </View>
          </>
        )}
      </Sheet>
      <Sheet visible={!!date} onClose={() => setDate(null)}>
        {date && (
          <>
            <Dot size={22}>{fmtDay(date)}</Dot>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Descanso" active={plannedFor(date, w) == null} onPress={() => { setOverride(date, null); setDate(null); }} />
              {w.routines.map((r) => <Chip key={r.id} label={r.name} active={plannedFor(date, w)?.id === r.id} onPress={() => { setOverride(date, r.id); setDate(null); }} />)}
            </View>
            {date in w.plan.overrides && <Button kind="ghost" label="Repor o plano neste dia" onPress={() => { setOverride(date, undefined); setDate(null); }} />}
          </>
        )}
      </Sheet>
    </Screen>
  );
}
