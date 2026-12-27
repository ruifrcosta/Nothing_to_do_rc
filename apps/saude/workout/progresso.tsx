// Progresso do Treino: histórico, recordes, peso e medidas, volume por músculo, evolução por exercício.
import React, { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { PLANS } from '@nothing/services/offline';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Screen, SectionTitle, Sheet, T } from '@nothing/ui/kit';
import { exportAndOffer, tableHtml } from '@nothing/services/pdf/native';
import { Bars, Group, HBars, Labeled, Line, LineChart, MES_CURTO, Stat, addDays, fmtDay, isoOf, monthKey, monthLabel, parseISO, todayISO } from '@nothing/services/productivity/shared';
import { useUndo } from '@nothing/services/undo';
import { MUSCULOS } from './biblioteca';
import { Thumb, describeSets, musclesPt } from './sessao';
import {
  MEASURE_LABEL, addBody, addMeasure, displayName, oneRm, recordsFor, removeBody, removeMeasure, removeSession,
  sessionMinutes, sessionSets, sessionVolume, setPrefs, trainingDays, useWorkout,
  type ExRef, type Measure, type WorkoutSession,
} from './store';

const fmt = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const num = (s: string) => { const n = parseFloat(s.replace(',', '.')); return isFinite(n) && n > 0 ? n : null; };
type Tab = 'historico' | 'recordes' | 'corpo' | 'musculos';
const TABS: [Tab, string][] = [['historico', 'Histórico'], ['recordes', 'Recordes'], ['corpo', 'Corpo'], ['musculos', 'Músculos']];

/** Calendário de actividade: últimas 18 semanas, cada ponto um dia, mais escuro com mais minutos. */
function Heatmap({ days }: { days: Map<string, number> }) {
  const { theme } = useTheme();
  const weeks = 18;
  const today = todayISO();
  const startOffset = (parseISO(today).getDay() + 6) % 7; // segunda = 0
  const start = addDays(today, -(weeks - 1) * 7 - startOffset);
  const cols = Array.from({ length: weeks }, (_, c) => Array.from({ length: 7 }, (_, r) => addDays(start, c * 7 + r)));
  const total = [...days.entries()].filter(([d]) => d >= start).length;
  return (
    <View accessibilityLabel={`${total} dias com treino nas últimas ${weeks} semanas`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {cols.map((col, c) => (
          <View key={c} style={{ gap: 4 }}>
            {col.map((d) => {
              const m = days.get(d) ?? 0;
              const future = d > today;
              return <View key={d} style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: m ? theme.ink : theme.line, opacity: future ? 0 : m ? (m < 30 ? 0.4 : m < 60 ? 0.7 : 1) : 1, borderWidth: d === today ? 1.5 : 0, borderColor: theme.accent }} />;
            })}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <T size={11} muted>{`${parseISO(start).getDate()} ${MES_CURTO[parseISO(start).getMonth()]}`}</T>
        <T size={11} muted>hoje</T>
      </View>
    </View>
  );
}

export function ProgressScreen({ params }: ScreenProps) {
  const w = useWorkout();
  const [tab, setTab] = useRouteState<Tab>('tab', (params.tab as Tab) ?? 'historico');
  if (!w.ready) return <Screen title="Progresso"><Loading /></Screen>;
  return (
    <Screen title="Progresso">
      <Chips>{TABS.map(([k, l]) => <Chip key={k} label={l} active={tab === k} onPress={() => setTab(k)} />)}</Chips>
      {tab === 'historico' && <History />}
      {tab === 'recordes' && <RecordsList />}
      {tab === 'corpo' && <Body />}
      {tab === 'musculos' && <Muscles />}
    </Screen>
  );
}

function History() {
  const { go } = useNav();
  const w = useWorkout();
  const days = useMemo(() => trainingDays(w), [w]);
  const items = useMemo(() => {
    const list: { key: string; at: number; title: string; subtitle: string; id?: string }[] = [
      ...w.sessions.map((s) => {
        const prs = s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.pr).length, 0);
        return { key: s.id, id: s.id, at: s.startedAt, title: s.name, subtitle: [fmtDay(isoOf(new Date(s.startedAt))), `${sessionMinutes(s)} min`, `${sessionSets(s)} séries`, sessionVolume(s) ? `${Math.round(sessionVolume(s))} kg` : '', prs ? `${prs} recordes` : ''].filter(Boolean).join(', ') };
      }),
      ...w.circuits.map((c, i) => ({ key: `c${i}-${c.at}`, at: new Date(c.at).getTime(), title: `Circuito: ${PLANS.find((p) => p.id === c.planId)?.name ?? 'guiado'}`, subtitle: `${fmtDay(isoOf(new Date(c.at)))}, ${c.minutes} min${c.partial ? ', incompleto' : ''}` })),
    ].sort((a, b) => b.at - a.at);
    const groups: { key: string; items: typeof list }[] = [];
    for (const it of list) { const k = monthKey(isoOf(new Date(it.at))); const g = groups[groups.length - 1]; if (g?.key === k) g.items.push(it); else groups.push({ key: k, items: [it] }); }
    return groups;
  }, [w.sessions, w.circuits]);
  return (
    <>
      <Card><Heatmap days={days} /></Card>
      {!items.length && <EmptyState title="Ainda sem treinos" hint="Os treinos terminados aparecem aqui, com duração, séries e recordes." />}
      {items.map((g) => (
        <View key={g.key} style={{ gap: 10 }}>
          <SectionTitle>{monthLabel(g.key)}</SectionTitle>
          <Group>
            {g.items.map((it, i) => <Line key={it.key} last={i === g.items.length - 1} title={it.title} subtitle={it.subtitle} onPress={it.id ? () => go('workout', 'treino', { id: it.id }) : undefined} />)}
          </Group>
        </View>
      ))}
    </>
  );
}

function RecordsList() {
  const { go } = useNav();
  const w = useWorkout();
  const list = useMemo(() => {
    const m = new Map<string, { ex: ExRef; last: number; count: number }>();
    for (const s of w.sessions) for (const e of s.exercises) {
      const cur = m.get(e.ex.id);
      m.set(e.ex.id, { ex: e.ex, last: Math.max(cur?.last ?? 0, s.startedAt), count: (cur?.count ?? 0) + 1 });
    }
    return [...m.values()].sort((a, b) => b.last - a.last).map((x) => ({ ...x, r: recordsFor(x.ex.id, w.sessions) }));
  }, [w.sessions]);
  if (!list.length) return <EmptyState title="Sem recordes ainda" hint="Registe séries num treino para começar a ver os melhores valores de cada exercício." />;
  return (
    <>
      <T size={13} muted>O 1RM é uma estimativa da carga máxima para uma repetição, calculada só com séries até 12 repetições.</T>
      <Group>
        {list.map((x, i) => {
          const r = x.r;
          const sub = x.ex.kind === 'tempo' ? `Melhor tempo: ${r.seconds} s` : x.ex.kind === 'cardio' ? `Maior distância: ${fmt(r.km)} km` : r.kg ? `Melhor carga: ${fmt(r.kg)} kg${r.rm ? `, 1RM estimado ${fmt(r.rm)} kg` : ''}` : `Mais repetições: ${r.reps}`;
          return <Line key={x.ex.id} last={i === list.length - 1} title={displayName(x.ex)} subtitle={`${sub}. ${x.count} treinos.`} left={<Thumb image={x.ex.image} seed={x.ex.id} size={44} />} onPress={() => go('workout', 'evolucao', { ex: x.ex })} />;
        })}
      </Group>
    </>
  );
}

function Body() {
  const w = useWorkout();
  const undo = useUndo();
  const [kg, setKg] = useState('');
  const [goalOpen, setGoalOpen] = useState(false);
  const [goal, setGoal] = useState(w.prefs.goalWeight ? fmt(w.prefs.goalWeight) : '');
  const [mOpen, setMOpen] = useState(false);
  const [mVals, setMVals] = useState<Record<string, string>>({});
  const [mKey, setMKey] = useRouteState<keyof typeof MEASURE_LABEL>('measure', 'waist');
  const body = w.body.slice(-30);
  const last = w.body[w.body.length - 1];
  const monthAgo = w.body.find((b) => b.date >= addDays(todayISO(), -30));
  const diff = last && monthAgo ? last.kg - monthAgo.kg : 0;
  const mSeries = w.measures.filter((m) => m[mKey] != null).slice(-20);
  const saveMeasure = () => {
    const m: Measure = { date: todayISO() };
    let any = false;
    (Object.keys(MEASURE_LABEL) as (keyof typeof MEASURE_LABEL)[]).forEach((k) => { const v = num(mVals[k] ?? ''); if (v) { m[k] = v; any = true; } });
    if (!any) { Alert.alert('Sem valores', 'Escreva pelo menos uma medida.'); return; }
    addMeasure(m); setMOpen(false); setMVals({});
  };
  return (
    <>
      <Card>
        <T size={13} muted>Peso corporal</T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 4 }}>
          <Stat value={last ? `${fmt(last.kg)} kg` : 'Sem registo'} label={last ? `${fmtDay(last.date)}${diff ? `, ${diff > 0 ? '+' : ''}${fmt(diff)} kg em 30 dias` : ''}` : 'Registe o primeiro peso abaixo'} />
          {w.prefs.goalWeight ? <Stat accent value={`${fmt(w.prefs.goalWeight)} kg`} label="meta" /> : null}
        </View>
        {body.length > 1 && <View style={{ marginTop: 14 }}><LineChart values={body.map((b) => b.kg)} labels={body.map((b) => fmtDay(b.date))} goal={w.prefs.goalWeight} format={fmt} /></View>}
      </Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field value={kg} onChangeText={setKg} placeholder="Peso de hoje (kg)" keyboardType="decimal-pad" style={{ flex: 1 }} accessibilityLabel="Peso de hoje em quilos" />
        <Button label="Guardar" disabled={!num(kg)} onPress={() => { const v = num(kg); if (v) { addBody(v); setKg(''); } }} />
      </View>
      <Button kind="ghost" label={w.prefs.goalWeight ? 'Mudar a meta de peso' : 'Definir meta de peso'} onPress={() => setGoalOpen(true)} />
      {undo.bar}
      {w.body.length > 0 && (
        <Group>
          {[...w.body].reverse().slice(0, 8).map((b, i, arr) => (
            <Line key={b.date} last={i === arr.length - 1} title={`${fmt(b.kg)} kg`} subtitle={fmtDay(b.date)} onLongPress={() => { removeBody(b.date); undo.show('Registo de peso apagado.', () => addBody(b.kg, b.date)); }} />
          ))}
        </Group>
      )}
      <SectionTitle action={<Button kind="ghost" label="Registar" onPress={() => setMOpen(true)} />}>Medidas</SectionTitle>
      <Chips>{(Object.keys(MEASURE_LABEL) as (keyof typeof MEASURE_LABEL)[]).map((k) => <Chip key={k} label={MEASURE_LABEL[k].split(' (')[0]} active={mKey === k} onPress={() => setMKey(k)} />)}</Chips>
      {mSeries.length > 1 ? (
        <Card><LineChart values={mSeries.map((m) => m[mKey] as number)} labels={mSeries.map((m) => fmtDay(m.date))} format={fmt} /></Card>
      ) : <EmptyState title={mSeries.length ? 'Precisa de dois registos para ver a evolução' : 'Sem medidas registadas'} hint="Meça sempre à mesma hora e no mesmo sítio do corpo." />}
      {w.measures.length > 0 && (
        <Group>
          {[...w.measures].reverse().slice(0, 8).map((m, i, arr) => (
            <Line key={m.date} last={i === arr.length - 1} title={fmtDay(m.date)}
              subtitle={(Object.keys(MEASURE_LABEL) as (keyof typeof MEASURE_LABEL)[]).filter((k) => m[k] != null).map((k) => `${MEASURE_LABEL[k].split(' (')[0]} ${fmt(m[k] as number)}`).join(', ')}
              onLongPress={() => { removeMeasure(m.date); undo.show('Medidas apagadas.', () => addMeasure(m)); }} />
          ))}
        </Group>
      )}
      <T size={12} muted>Mantenha um registo premido para o apagar.</T>
      <Sheet visible={goalOpen} onClose={() => setGoalOpen(false)}>
        <Dot size={22}>Meta de peso</Dot>
        <Field value={goal} onChangeText={setGoal} placeholder="kg" keyboardType="decimal-pad" autoFocus accessibilityLabel="Meta de peso em quilos" />
        <Button kind="accent" label="Guardar" onPress={() => { setPrefs({ goalWeight: num(goal) }); setGoalOpen(false); }} />
        {!!w.prefs.goalWeight && <Button kind="ghost" label="Retirar meta" onPress={() => { setPrefs({ goalWeight: null }); setGoal(''); setGoalOpen(false); }} />}
      </Sheet>
      <Sheet visible={mOpen} onClose={() => setMOpen(false)}>
        <Dot size={22}>Medidas de hoje</Dot>
        {(Object.keys(MEASURE_LABEL) as (keyof typeof MEASURE_LABEL)[]).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T size={15} style={{ flex: 1 }}>{MEASURE_LABEL[k]}</T>
            <Field value={mVals[k] ?? ''} onChangeText={(v) => setMVals({ ...mVals, [k]: v })} keyboardType="decimal-pad" placeholder="0" style={{ width: 110, minHeight: 44, textAlign: 'center' }} accessibilityLabel={MEASURE_LABEL[k]} />
          </View>
        ))}
        <Button kind="accent" label="Guardar" onPress={saveMeasure} />
      </Sheet>
    </>
  );
}

function Muscles() {
  const w = useWorkout();
  const [period, setPeriod] = useRouteState<'7' | '30' | 'todo'>('period', '7');
  const data = useMemo(() => {
    const since = period === 'todo' ? 0 : Date.now() - parseInt(period, 10) * 86400000;
    const m: Record<string, number> = {};
    for (const s of w.sessions) {
      if (s.startedAt < since) continue;
      for (const e of s.exercises) { const n = e.sets.filter((x) => x.done).length; e.ex.muscles.forEach((mu) => { m[mu] = (m[mu] ?? 0) + n; }); }
    }
    return m;
  }, [w.sessions, period]);
  const trained = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const untrained = Object.keys(MUSCULOS).filter((k) => !data[k]);
  return (
    <>
      <Chips>
        <Chip label="7 dias" active={period === '7'} onPress={() => setPeriod('7')} />
        <Chip label="30 dias" active={period === '30'} onPress={() => setPeriod('30')} />
        <Chip label="Sempre" active={period === 'todo'} onPress={() => setPeriod('todo')} />
      </Chips>
      <T size={13} muted>Séries feitas por grupo muscular principal.</T>
      {trained.length ? <Card><HBars data={trained.map(([k, v], i) => ({ label: MUSCULOS[k] ?? k, value: v, mark: i === 0 }))} format={(v) => `${v} séries`} /></Card> : <EmptyState title="Sem séries neste período" />}
      {untrained.length > 0 && (
        <>
          <SectionTitle>Sem treino neste período</SectionTitle>
          <T size={15}>{untrained.map((k) => MUSCULOS[k]).join(', ')}</T>
        </>
      )}
    </>
  );
}

export function SessionDetail({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, go } = useNav();
  const w = useWorkout();
  const s = w.sessions.find((x) => x.id === params.id);
  if (!w.ready) return <Screen title="Treino"><Loading /></Screen>;
  if (!s) return <Screen title="Treino"><EmptyState title="Treino não encontrado" hint="Pode ter sido apagado." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const del = () => Alert.alert('Apagar este treino?', 'Sai do histórico e dos recordes.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { removeSession(s.id); back(); } },
  ]);
  const pdf = (x: WorkoutSession) => {
    const rows = x.exercises.flatMap((e) => e.sets.map((st, i) => [displayName(e.ex), String(i + 1), e.ex.kind === 'forca' ? `${st.reps} x ${fmt(st.kg)} kg` : e.ex.kind === 'tempo' ? `${st.seconds} s` : `${Math.round(st.seconds / 60)} min, ${fmt(st.km)} km`, st.pr ? 'recorde' : '']));
    exportAndOffer(`${x.name}, ${fmtDay(isoOf(new Date(x.startedAt)))}`, tableHtml(x.name, `${fmtDay(isoOf(new Date(x.startedAt)))}, ${sessionMinutes(x)} min, ${sessionSets(x)} séries, ${Math.round(sessionVolume(x))} kg no total.`, ['Exercício', 'Série', 'Registo', ''], rows), 'treino');
  };
  return (
    <Screen title={s.name}>
      <Card>
        <T size={13} muted>{fmtDay(isoOf(new Date(s.startedAt)))}</T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          <Stat value={`${sessionMinutes(s)} min`} label="duração" />
          <Stat value={String(sessionSets(s))} label="séries" />
          <Stat value={String(Math.round(sessionVolume(s)))} label="kg no total" />
        </View>
        {!!s.bodyWeight && <T size={13} muted style={{ marginTop: 8 }}>{`Peso corporal: ${fmt(s.bodyWeight)} kg`}</T>}
      </Card>
      {s.exercises.map((e) => (
        <View key={e.uid} style={{ gap: 8 }}>
          <SectionTitle>{displayName(e.ex)}</SectionTitle>
          <Group>
            {e.sets.map((st, i) => (
              <Line key={i} last={i === e.sets.length - 1} title={`Série ${i + 1}: ${describeSets([st], e.ex.kind)}`} subtitle={st.rir != null && st.rir > 0 ? `${st.rir} repetições em reserva` : undefined}
                right={st.pr ? <T size={12} weight="700" style={{ color: theme.accent }}>recorde</T> : undefined} />
            ))}
          </Group>
          <Button kind="ghost" label="Ver evolução" onPress={() => go('workout', 'evolucao', { ex: e.ex })} />
        </View>
      ))}
      <Button kind="ghost" label="Exportar PDF" onPress={() => pdf(s)} />
      <Button kind="ghost" label="Apagar treino" onPress={del} />
    </Screen>
  );
}

export function ExerciseProgress({ params }: ScreenProps) {
  const { back } = useNav();
  const w = useWorkout();
  const ex: ExRef | undefined = params.ex;
  const [calcKg, setCalcKg] = useState('');
  const [calcReps, setCalcReps] = useState('5');
  if (!ex) return <Screen title="Evolução"><EmptyState title="Exercício não encontrado" action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const hist = w.sessions.filter((s) => s.exercises.some((e) => e.ex.id === ex.id)).map((s) => ({ s, sets: s.exercises.filter((e) => e.ex.id === ex.id).flatMap((e) => e.sets.filter((x) => x.done)) })).filter((x) => x.sets.length);
  const r = recordsFor(ex.id, w.sessions);
  const metric = (sets: typeof hist[number]['sets']) => {
    if (ex.kind === 'tempo') return Math.max(...sets.map((x) => x.seconds));
    if (ex.kind === 'cardio') return Math.max(...sets.map((x) => x.km || x.seconds / 60));
    const rm = Math.max(...sets.map((x) => oneRm(x.kg, x.reps)));
    return rm || Math.max(...sets.map((x) => x.reps));
  };
  const metricLabel = ex.kind === 'tempo' ? 'Melhor tempo por treino (s)' : ex.kind === 'cardio' ? 'Distância por treino (km)' : r.rm ? '1RM estimado por treino (kg)' : 'Mais repetições por treino';
  const recent = hist.slice(-20);
  const ck = num(calcKg);
  const cr = parseInt(calcReps, 10) || 0;
  const est = ck ? oneRm(ck, cr) : 0;
  return (
    <Screen title="Evolução">
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Thumb image={ex.image} seed={ex.id} size={72} />
        <View style={{ flex: 1 }}>
          <Dot size={24} numberOfLines={2}>{displayName(ex)}</Dot>
          <T size={13} muted>{musclesPt(ex.muscles)}</T>
        </View>
      </View>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          {ex.kind === 'forca' && <Stat value={r.kg ? `${fmt(r.kg)} kg` : String(r.reps)} label={r.kg ? 'melhor carga' : 'mais repetições'} />}
          {ex.kind === 'forca' && !!r.rm && <Stat accent value={`${fmt(r.rm)} kg`} label="1RM estimado" />}
          {ex.kind === 'forca' && !!r.volume && <Stat value={`${Math.round(r.volume)}`} label="maior volume (kg)" />}
          {ex.kind === 'tempo' && <Stat value={`${r.seconds} s`} label="melhor tempo" />}
          {ex.kind === 'cardio' && <Stat value={`${fmt(r.km)} km`} label="maior distância" />}
          <Stat value={String(hist.length)} label="treinos" />
        </View>
      </Card>
      {recent.length > 1 ? (
        <>
          <SectionTitle>{metricLabel}</SectionTitle>
          <Card><LineChart values={recent.map((h) => metric(h.sets))} labels={recent.map((h) => fmtDay(isoOf(new Date(h.s.startedAt))))} format={fmt} /></Card>
          {ex.kind === 'forca' && r.kg > 0 && (
            <>
              <SectionTitle>Volume por treino (kg)</SectionTitle>
              <Card><Bars data={recent.slice(-10).map((h, i, arr) => ({ label: `${new Date(h.s.startedAt).getDate()}/${new Date(h.s.startedAt).getMonth() + 1}`, value: h.sets.reduce((a, x) => a + x.kg * x.reps, 0), mark: i === arr.length - 1 }))} /></Card>
            </>
          )}
        </>
      ) : <EmptyState title={hist.length ? 'Precisa de dois treinos para ver a evolução' : 'Ainda sem registos deste exercício'} hint="Cada treino com este exercício acrescenta um ponto ao gráfico." />}
      {hist.length > 0 && (
        <>
          <SectionTitle>Registos</SectionTitle>
          <Group>
            {[...hist].reverse().slice(0, 15).map((h, i, arr) => <Line key={h.s.id} last={i === arr.length - 1} title={describeSets(h.sets, ex.kind)} subtitle={`${fmtDay(isoOf(new Date(h.s.startedAt)))}, ${h.s.name}`} />)}
          </Group>
        </>
      )}
      {ex.kind === 'forca' && (
        <>
          <SectionTitle>Calculadora de 1RM</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Labeled label="Carga (kg)"><Field value={calcKg} onChangeText={setCalcKg} keyboardType="decimal-pad" placeholder={r.kg ? fmt(r.kg) : '0'} accessibilityLabel="Carga em quilos" /></Labeled></View>
            <View style={{ flex: 1 }}><Labeled label="Repetições"><Field value={calcReps} onChangeText={setCalcReps} keyboardType="number-pad" accessibilityLabel="Repetições" /></Labeled></View>
          </View>
          {cr > 12 && <T size={13} muted>Acima de 12 repetições a estimativa não é fiável.</T>}
          {est > 0 && (
            <Card>
              <Stat accent value={`${fmt(est)} kg`} label="1RM estimado" />
              <View style={{ marginTop: 12 }}>
                {[[95, 2], [90, 4], [85, 6], [80, 8], [75, 10], [70, 12]].map(([p, reps]) => (
                  <View key={p} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
                    <T size={14} muted>{`${p}%, cerca de ${reps} repetições`}</T>
                    <T size={14} weight="600">{`${fmt((est * p) / 100)} kg`}</T>
                  </View>
                ))}
              </View>
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
