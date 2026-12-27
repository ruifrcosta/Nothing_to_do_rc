// Treino em curso: séries, repetições e carga, descanso cronometrado e recordes.
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Vibration, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, DotArt, EmptyState, Field, Loading, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { Check, Stat } from '@nothing/services/productivity/shared';
import { MUSCULOS } from './biblioteca';
import {
  KIND_LABEL, discardActive, displayName, finishActive, isPr, lastSetsFor, recordsFor, sessionMinutes, sessionSets, sessionVolume, startSession, updateActive, useWorkout,
  type ExKind, type SessionEx, type SetLog, type WorkoutSession,
} from './store';

const DB_IMG = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
export const imgOf = (path?: string | null) => (path ? DB_IMG + path : null);
export const musclesPt = (m: string[]) => m.map((x) => MUSCULOS[x] ?? x).join(', ');
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.floor(sec % 60))).padStart(2, '0')}`;
const num = (s: string) => { const n = parseFloat(s.replace(',', '.')); return isFinite(n) && n >= 0 ? n : 0; };
const fmtKg = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

export function Thumb({ image, seed, size = 52 }: { image?: string | null; seed: string; size?: number }) {
  const { theme } = useTheme();
  const uri = imgOf(image);
  return uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 14, backgroundColor: theme.card }} /> : <DotArt seed={seed} size={size} />;
}

export function describeSets(sets: SetLog[], kind: ExKind) {
  if (!sets.length) return '';
  if (kind === 'tempo') return sets.map((s) => `${s.seconds} s`).join(', ');
  if (kind === 'cardio') return sets.map((s) => `${Math.round(s.seconds / 60)} min${s.km ? `, ${fmtKg(s.km)} km` : ''}`).join('; ');
  const same = sets.every((s) => s.reps === sets[0].reps && s.kg === sets[0].kg);
  if (same) return `${sets.length} x ${sets[0].reps}${sets[0].kg ? ` com ${fmtKg(sets[0].kg)} kg` : ''}`;
  return sets.map((s) => `${s.reps}${s.kg ? ` x ${fmtKg(s.kg)} kg` : ''}`).join(', ');
}

// Descanso: guardado fora do ecrã para continuar a contar se sair e voltar.
let rest: { endAt: number; total: number; next: string } | null = null;

export function LiveSession(_: ScreenProps) {
  const { theme } = useTheme();
  const { go, back, replace } = useNav();
  const w = useWorkout();
  const a = w.active;
  const [, setTick] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [work, setWork] = useState<{ key: string; start: number } | null>(null);
  const [weight, setWeight] = useState('');
  const vibrated = useRef(false);

  useEffect(() => {
    const t = setInterval(() => {
      setTick((x) => x + 1);
      if (rest && Date.now() >= rest.endAt) {
        rest = null;
        if (!vibrated.current) { vibrated.current = true; Vibration.vibrate([0, 400, 200, 400]); tap('success'); }
      }
    }, 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (!banner) return; const t = setTimeout(() => setBanner(null), 4000); return () => clearTimeout(t); }, [banner]);

  if (!w.ready) return <Screen title="Treino"><Loading /></Screen>;
  if (!a) {
    return (
      <Screen title="Treino">
        <EmptyState title="Sem treino em curso" hint="Comece um treino livre ou escolha uma rotina na página do Treino." action={{ label: 'Começar treino livre', onPress: () => startSession(null) }} />
        <Button kind="ghost" label="Voltar" onPress={back} />
      </Screen>
    );
  }

  const set = (s: WorkoutSession) => updateActive(s);
  const patchSet = (ei: number, si: number, p: Partial<SetLog>) =>
    set({ ...a, exercises: a.exercises.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((st, j) => (j === si ? { ...st, ...p } : st)) })) });

  const startRest = (sec: number, next: string) => {
    if (sec <= 0) return;
    rest = { endAt: Date.now() + sec * 1000, total: sec, next };
    vibrated.current = false;
    setTick((x) => x + 1);
  };

  const complete = (ei: number, si: number, extra: Partial<SetLog> = {}) => {
    const e = a.exercises[ei];
    const st = { ...e.sets[si], ...extra };
    const done = !st.done || Object.keys(extra).length > 0;
    const others: WorkoutSession = { ...a, exercises: a.exercises.map((x, i) => (i === ei ? { ...x, sets: x.sets.filter((_, j) => j !== si) } : x)) };
    const prev = recordsFor(e.ex.id, [...w.sessions, others]);
    const next: SetLog = { ...st, done, pr: false };
    next.pr = done && isPr(next, e.ex.kind, prev) && (prev.kg > 0 || prev.reps > 0 || prev.seconds > 0 || prev.km > 0);
    patchSet(ei, si, next);
    if (!done) return;
    if (next.pr) { tap('success'); setBanner(`Novo recorde em ${displayName(e.ex)}.`); }
    const pairNext = e.superset ? a.exercises[ei + 1] : undefined;
    if (pairNext) { setBanner(`Superconjunto: passe já a ${displayName(pairNext.ex)}.`); return; }
    const restSec = ei > 0 && a.exercises[ei - 1].superset ? a.exercises[ei - 1].rest : e.rest;
    const remaining = e.sets.findIndex((x, j) => j !== si && !x.done);
    const nextName = remaining >= 0 ? `${displayName(e.ex)}, série ${remaining + 1}` : a.exercises[ei + 1] ? displayName(a.exercises[ei + 1].ex) : 'Terminar o treino';
    startRest(restSec, nextName);
  };

  const addSet = (ei: number) => {
    const e = a.exercises[ei];
    const last = e.sets[e.sets.length - 1] ?? { reps: 10, kg: 0, seconds: 0, km: 0, done: false };
    set({ ...a, exercises: a.exercises.map((x, i) => (i === ei ? { ...x, sets: [...x.sets, { ...last, done: false, pr: false }] } : x)) });
  };
  const removeSet = (ei: number) => set({ ...a, exercises: a.exercises.map((x, i) => (i === ei && x.sets.length > 1 ? { ...x, sets: x.sets.slice(0, -1) } : x)) });
  const move = (ei: number, d: number) => {
    const j = ei + d;
    if (j < 0 || j >= a.exercises.length) return;
    const ex = [...a.exercises];
    [ex[ei], ex[j]] = [ex[j], ex[ei]];
    set({ ...a, exercises: ex });
  };

  const finish = () => {
    const pending = a.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
    const end = () => { const s = finishActive(); rest = null; if (s && s.exercises.length) replace('workout', 'resumo', { id: s.id }); else back(); };
    if (!sessionSets(a)) {
      Alert.alert('Nenhuma série feita', 'Marque as séries feitas com o círculo antes de terminar, ou descarte o treino.', [
        { text: 'Continuar', style: 'cancel' },
        { text: 'Descartar treino', style: 'destructive', onPress: () => { discardActive(); rest = null; back(); } },
      ]);
      return;
    }
    if (pending) Alert.alert('Terminar o treino?', `Faltam ${pending} séries. Só as séries feitas ficam guardadas.`, [{ text: 'Continuar', style: 'cancel' }, { text: 'Terminar', onPress: end }]);
    else end();
  };
  const discard = () => Alert.alert('Descartar o treino?', 'Nada deste treino fica guardado.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Descartar', style: 'destructive', onPress: () => { discardActive(); rest = null; back(); } },
  ]);

  const elapsed = Math.floor((Date.now() - a.startedAt) / 1000);
  const restLeft = rest ? Math.max(0, Math.ceil((rest.endAt - Date.now()) / 1000)) : 0;
  const lastBody = w.body[w.body.length - 1];
  const askWeight = w.prefs.askWeight && a.bodyWeight === undefined && !sessionSets(a);
  const menuEx = menu != null ? a.exercises[menu] : undefined;

  return (
    <Screen title={a.name}>
      <Card tone="invert">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Stat invert value={mmss(elapsed)} label="tempo" />
          <Stat invert value={String(sessionSets(a))} label="séries feitas" />
          <Stat invert value={`${Math.round(sessionVolume(a))}`} label="kg levantados" />
        </View>
        {rest && (
          <View style={{ marginTop: 16, gap: 8 }} accessibilityLiveRegion="polite">
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <View>
                <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>Descanso</T>
                <Dot size={40} color={theme.accent}>{mmss(restLeft)}</Dot>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <RestBtn label="-15" onPress={() => { if (rest) rest.endAt -= 15000; setTick((x) => x + 1); }} />
                <RestBtn label="+15" onPress={() => { if (rest) { rest.endAt += 15000; rest.total += 15; } setTick((x) => x + 1); }} />
                <RestBtn label="Saltar" onPress={() => { rest = null; setTick((x) => x + 1); }} />
              </View>
            </View>
            <View style={{ height: 4, borderRadius: 2, overflow: 'hidden' }}>
              <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.onInvert, opacity: 0.25 }]} />
              <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.accent, width: `${Math.max(0, Math.min(1, restLeft / rest.total)) * 100}%` }} />
            </View>
            <T size={13} style={{ color: theme.onInvert, opacity: 0.8 }}>{`A seguir: ${rest.next}`}</T>
          </View>
        )}
      </Card>
      {banner && (
        <View style={{ borderRadius: 20, padding: 14, backgroundColor: theme.accent }} accessibilityLiveRegion="polite">
          <T weight="700" style={{ color: '#FFFFFF' }}>{banner}</T>
        </View>
      )}
      {askWeight && (
        <Card>
          <Dot size={18}>Peso de hoje</Dot>
          <T size={13} muted style={{ marginTop: 4 }}>Opcional. Fica no gráfico de peso corporal.</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Field value={weight} onChangeText={setWeight} placeholder={lastBody ? `${fmtKg(lastBody.kg)} kg` : 'kg'} keyboardType="decimal-pad" style={{ flex: 1 }} accessibilityLabel="Peso corporal em quilos" />
            <Button label="Guardar" onPress={() => set({ ...a, bodyWeight: num(weight) || lastBody?.kg || null })} />
            <Button kind="ghost" label="Saltar" onPress={() => set({ ...a, bodyWeight: null })} />
          </View>
        </Card>
      )}
      {!a.exercises.length && <EmptyState title="Treino vazio" hint="Adicione exercícios da biblioteca para registar séries." />}
      {a.exercises.map((e, ei) => (
        <ExerciseBlock key={e.uid} e={e} ei={ei} sessions={w.sessions} effort={w.prefs.effort} pairedWithPrev={ei > 0 && !!a.exercises[ei - 1].superset}
          work={work} setWork={setWork} onPatch={patchSet} onComplete={complete} onAdd={() => addSet(ei)} onRemove={() => removeSet(ei)} onMenu={() => setMenu(ei)} />
      ))}
      <Button kind="ghost" label="Adicionar exercício" onPress={() => go('workout', 'biblioteca', { pick: { kind: 'session' } })} />
      <Button kind="accent" label="Terminar treino" onPress={finish} />
      <Button kind="ghost" label="Descartar treino" onPress={discard} />
      <T size={12} muted>O treino fica guardado enquanto não o terminar. Pode sair e voltar mais tarde.</T>
      <Sheet visible={!!menuEx} onClose={() => setMenu(null)}>
        {menuEx && menu != null && (
          <>
            <Dot size={20} numberOfLines={2}>{displayName(menuEx.ex)}</Dot>
            <Button kind="ghost" label="Ver evolução" onPress={() => { setMenu(null); go('workout', 'evolucao', { ex: menuEx.ex }); }} />
            {menu > 0 && <Button kind="ghost" label="Mover para cima" onPress={() => { move(menu, -1); setMenu(null); }} />}
            {menu < a.exercises.length - 1 && <Button kind="ghost" label="Mover para baixo" onPress={() => { move(menu, 1); setMenu(null); }} />}
            {menu < a.exercises.length - 1 && (
              <Button kind="ghost" label={menuEx.superset ? 'Desligar do seguinte' : 'Superconjunto com o seguinte'} onPress={() => { set({ ...a, exercises: a.exercises.map((x, i) => (i === menu ? { ...x, superset: !x.superset } : x)) }); setMenu(null); }} />
            )}
            <Button kind="ghost" label="Retirar do treino" onPress={() => { set({ ...a, exercises: a.exercises.filter((_, i) => i !== menu) }); setMenu(null); }} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}

function RestBtn({ label, onPress }: { label: string; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={label === 'Saltar' ? 'Saltar descanso' : `${label} segundos`} hitSlop={6}
      style={({ pressed }) => ({ minHeight: 40, minWidth: 48, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: theme.onInvert, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <T size={13} weight="600" style={{ color: theme.onInvert }}>{label}</T>
    </Pressable>
  );
}

function SmallField({ value, onChange, label, decimal }: { value: number; onChange: (n: number) => void; label: string; decimal?: boolean }) {
  return (
    <Field defaultValue={value ? fmtKg(value) : ''} placeholder="0" onChangeText={(s) => onChange(num(s))} keyboardType={decimal ? 'decimal-pad' : 'number-pad'} selectTextOnFocus
      style={{ minHeight: 44, flex: 1, textAlign: 'center', paddingHorizontal: 6 }} accessibilityLabel={label} />
  );
}

function ExerciseBlock({ e, ei, sessions, effort, pairedWithPrev, work, setWork, onPatch, onComplete, onAdd, onRemove, onMenu }: {
  e: SessionEx; ei: number; sessions: WorkoutSession[]; effort: boolean; pairedWithPrev: boolean;
  work: { key: string; start: number } | null; setWork: (w: { key: string; start: number } | null) => void;
  onPatch: (ei: number, si: number, p: Partial<SetLog>) => void; onComplete: (ei: number, si: number, extra?: Partial<SetLog>) => void;
  onAdd: () => void; onRemove: () => void; onMenu: () => void;
}) {
  const { theme } = useTheme();
  const { go } = useNav();
  const last = lastSetsFor(e.ex.id, sessions);
  const kind = e.ex.kind;
  const head = kind === 'forca' ? ['Repetições', 'Carga (kg)'] : kind === 'tempo' ? ['Segundos', ''] : ['Minutos', 'Km'];
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle action={(
        <Pressable onPress={onMenu} accessibilityRole="button" accessibilityLabel={`Opções de ${displayName(e.ex)}`} hitSlop={10} style={{ minWidth: 44, minHeight: 36, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
          {[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.muted }} />)}
        </Pressable>
      )}>{`${ei + 1}. ${KIND_LABEL[kind]}${e.superset ? ', superconjunto' : pairedWithPrev ? ', par do anterior' : ''}`}</SectionTitle>
      <View style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, padding: 16, gap: 10 }}>
        <Pressable onPress={() => go('workout', 'evolucao', { ex: e.ex })} accessibilityRole="button" style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Thumb image={e.ex.image} seed={e.ex.id} />
          <View style={{ flex: 1 }}>
            <T size={17} weight="700" numberOfLines={2}>{displayName(e.ex)}</T>
            <T size={13} muted numberOfLines={1}>{musclesPt(e.ex.muscles)}</T>
            {last && <T size={12} muted numberOfLines={1}>{`Última vez: ${describeSets(last, kind)}`}</T>}
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={11} muted style={{ width: 28 }}>Série</T>
          <T size={11} muted style={{ flex: 1, textAlign: 'center' }}>{head[0]}</T>
          {!!head[1] && <T size={11} muted style={{ flex: 1, textAlign: 'center' }}>{head[1]}</T>}
          {kind === 'forca' && effort && <T size={11} muted style={{ width: 52, textAlign: 'center' }}>Reserva</T>}
          <View style={{ width: 44 }} />
        </View>
        {e.sets.map((st, si) => {
          const key = `${e.uid}:${si}`;
          const running = work?.key === key;
          return (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: st.done ? 0.75 : 1 }}>
              <View style={{ width: 28 }}>
                <T size={15} weight="700" style={{ color: st.pr ? theme.accent : theme.ink }}>{String(si + 1)}</T>
                {st.pr && <T size={10} weight="700" style={{ color: theme.accent }}>recorde</T>}
              </View>
              {kind === 'forca' && (
                <>
                  <SmallField value={st.reps} label={`Repetições da série ${si + 1}`} onChange={(n) => onPatch(ei, si, { reps: Math.round(n) })} />
                  <SmallField value={st.kg} decimal label={`Carga da série ${si + 1}`} onChange={(n) => onPatch(ei, si, { kg: n })} />
                  {effort && <View style={{ width: 52 }}><SmallField value={st.rir ?? 0} label={`Repetições em reserva na série ${si + 1}`} onChange={(n) => onPatch(ei, si, { rir: Math.round(n) })} /></View>}
                </>
              )}
              {kind === 'tempo' && (
                running ? (
                  <Pressable onPress={() => { const sec = Math.round((Date.now() - work!.start) / 1000); setWork(null); onComplete(ei, si, { seconds: sec, done: true }); }} accessibilityRole="button" accessibilityLabel="Parar o cronómetro"
                    style={{ flex: 1, minHeight: 44, borderRadius: 16, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}>
                    <T weight="700" style={{ color: '#FFFFFF' }}>{`Parar, ${Math.round((Date.now() - work!.start) / 1000)} s`}</T>
                  </Pressable>
                ) : (
                  <>
                    <SmallField value={st.seconds} label={`Segundos da série ${si + 1}`} onChange={(n) => onPatch(ei, si, { seconds: Math.round(n) })} />
                    {!st.done && <Button kind="ghost" label="Iniciar" onPress={() => setWork({ key, start: Date.now() })} style={{ flex: 1, minHeight: 44 }} />}
                  </>
                )
              )}
              {kind === 'cardio' && (
                <>
                  <SmallField value={Math.round(st.seconds / 60)} label="Minutos" onChange={(n) => onPatch(ei, si, { seconds: Math.round(n * 60) })} />
                  <SmallField value={st.km} decimal label="Quilómetros" onChange={(n) => onPatch(ei, si, { km: n })} />
                </>
              )}
              <View style={{ width: 44, alignItems: 'center' }}>
                <Check on={st.done} onPress={() => onComplete(ei, si)} label={st.done ? `Desmarcar a série ${si + 1}` : `Marcar a série ${si + 1} como feita`} />
              </View>
            </View>
          );
        })}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label="Mais uma série" onPress={onAdd} style={{ flex: 1, minHeight: 40 }} />
          {e.sets.length > 1 && <Button kind="ghost" label="Tirar uma" onPress={onRemove} style={{ flex: 1, minHeight: 40 }} />}
        </View>
      </View>
    </View>
  );
}

/** Resumo depois de terminar. */
export function SessionSummary({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, replace } = useNav();
  const w = useWorkout();
  const s = w.sessions.find((x) => x.id === params.id);
  if (!w.ready) return <Screen title="Resumo"><Loading /></Screen>;
  if (!s) return <Screen title="Resumo"><EmptyState title="Treino não encontrado" action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const prs = s.exercises.flatMap((e) => e.sets.filter((x) => x.pr).map((x) => ({ e, x })));
  return (
    <Screen title="Treino feito">
      <Card tone="invert">
        <Dot size={34} color={theme.onInvert}>Feito.</Dot>
        <T style={{ color: theme.onInvert, marginTop: 4 }}>{s.name}</T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
          <Stat invert value={`${sessionMinutes(s)} min`} label="duração" />
          <Stat invert value={String(sessionSets(s))} label="séries" />
          <Stat invert value={String(Math.round(sessionVolume(s)))} label="kg no total" />
        </View>
      </Card>
      {prs.length > 0 && (
        <>
          <SectionTitle>{prs.length === 1 ? 'Novo recorde' : `${prs.length} recordes novos`}</SectionTitle>
          {prs.map(({ e, x }, i) => (
            <T key={`${e.uid}-${i}`} size={15}>{`${displayName(e.ex)}: ${describeSets([x], e.ex.kind)}`}</T>
          ))}
        </>
      )}
      <SectionTitle>Exercícios</SectionTitle>
      {s.exercises.map((e) => <T key={e.uid} size={15}>{`${displayName(e.ex)}: ${describeSets(e.sets, e.ex.kind)}`}</T>)}
      <Button label="Voltar ao Treino" onPress={back} />
      <Button kind="ghost" label="Ver no histórico" onPress={() => replace('workout', 'treino', { id: s.id })} />
    </Screen>
  );
}
