// Sessão guiada: o centro do Treino. Um exercício de cada vez, a série actual em grande, os valores anteriores já
// preenchidos, mais e menos para o polegar, descanso automático com anel em pontos, vibração e aviso do sistema.
// Em baixo, a tabela de todas as séries para saltar, corrigir ou juntar exercícios.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, TextInput, Vibration, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { Ponto } from '@nothing/native';
import { Dot, EmptyState, Field, Screen, Sheet, T, tap, useLetra, alerta } from '@nothing/ui/componentes';
import { useReduceMotion } from '@nothing/ui/motion';
import { withAlpha } from '@nothing/core/temas/cor';
import {
  addToActive, completeSet, discardActive, displayName, finishActive, startSession, updateActive, useWorkout, workoutNow,
  type SessionEx, type SetLog, type WorkoutSession,
} from '../store';
import { catById } from '../catalogo';
import { adjust, blocksOf, mmss, nextPending, progressOf, remaining, restAfter, shouldNotify, startTimer, type RestTimer, type Step } from '../logica/descanso';
import { lastSetsFor, nextTarget } from '../logica/progressao';
import { plates, platesText } from '../logica/discos';
import { SET_LABEL, SET_SHORT, SET_TYPES, musclesPt, type SetType } from '../logica/tipos';
import { askPermission, cancelRestEnd, permission, scheduleRestEnd } from '../avisos';
import { BigButton, DotRing, DotRow, ExImage, Hair, Label, Pill, Stepper, fmtKg, parseNum } from './estilo';
import { elapsed, useTick } from './comum';

// ---------------------------------------------------------------- descanso (fora do ecrã, continua a contar)

let timer: RestTimer | null = null;
let cursor: { session: string; step: Step } | null = null;
const timerSubs = new Set<() => void>();
function setTimer(t: RestTimer | null, notify: boolean) {
  timer = t;
  timerSubs.forEach((f) => f());
  if (t && shouldNotify(t, notify)) scheduleRestEnd(t.endAt, t.label).catch(() => {}); else cancelRestEnd().catch(() => {});
}
function useRestTimer() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); timerSubs.add(f); return () => { timerSubs.delete(f); }; }, []);
  return timer;
}

const describe = (st: SetLog, kind: string) => (kind === 'forca' ? `${st.kg ? `${fmtKg(st.kg)} kg x ` : ''}${st.reps}` : kind === 'cardio' ? `${Math.round(st.seconds / 60)} min${st.km ? `, ${fmtKg(st.km)} km` : ''}` : `${st.seconds} s`);
const nextType = (t?: SetType): SetType => SET_TYPES[(SET_TYPES.indexOf(t ?? 'normal') + 1) % SET_TYPES.length];

export function LiveSession(_: ScreenProps) {
  const { theme } = useTheme();
  const { go, back, replace } = useNav();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const w = useWorkout();
  const a = w.active;
  const rest = useRestTimer();
  const now = useTick(!!a, rest ? 250 : 1000);
  const [banner, setBanner] = useState<string | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [platesOpen, setPlatesOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [work, setWork] = useState<number | null>(null);
  const [askNotif, setAskNotif] = useState(false);
  const scroll = useRef<any>(null);
  const letra = useLetra('600');

  // Ecrã aceso durante o treino (se a preferência estiver ligada).
  useEffect(() => {
    if (!a || w.prefs.keepAwake === false) return;
    try { Ponto?.keepScreenOn?.(true); } catch {}
    return () => { try { Ponto?.keepScreenOn?.(false); } catch {} };
  }, [!!a, w.prefs.keepAwake]);

  // Fim do descanso com a app aberta: vibra e limpa; o aviso do sistema fica para a app em segundo plano.
  useEffect(() => {
    if (rest && now >= rest.endAt) {
      setTimer(null, false);
      if (AppState.currentState === 'active') { Vibration.vibrate([0, 350, 150, 350]); tap('success'); }
    }
  }, [now, rest]);
  useEffect(() => { if (!banner) return; const t = setTimeout(() => setBanner(null), 3800); return () => clearTimeout(t); }, [banner]);
  useEffect(() => {
    load<boolean>('workout:notifAsked', false).then(async (asked) => { if (!asked && w.prefs.notifyRest !== false && (await permission()) === 'undetermined') setAskNotif(true); });
  }, []);

  if (!w.ready) return <Screen title="Treino"><View /></Screen>;
  if (!a) {
    return (
      <Screen title="Treino">
        <EmptyState title="Sem treino em curso" hint="Comece um treino livre ou escolha uma rotina no separador Planos." action={{ label: 'Começar treino livre', onPress: () => startSession(null) }} />
      </Screen>
    );
  }

  // Série em foco: a guardada (se ainda existir e estiver por fazer), senão a próxima por fazer.
  const stored = cursor?.session === a.id ? cursor.step : null;
  const valid = (s: Step | null) => !!s && !!a.exercises[s.ei]?.sets[s.si];
  const focus: Step | null = valid(stored) && !a.exercises[stored!.ei].sets[stored!.si].done ? stored : nextPending(a, null);
  const setFocus = (s: Step | null) => { cursor = s ? { session: a.id, step: s } : null; };
  if (focus && (!stored || stored.ei !== focus.ei || stored.si !== focus.si)) setFocus(focus);

  const totalSets = a.exercises.reduce((n, e) => n + e.sets.length, 0);
  const doneSets = a.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
  const ex = focus ? a.exercises[focus.ei] : null;
  const st = focus && ex ? ex.sets[focus.si] : null;
  const cat = ex ? catById(ex.ex.id) : undefined;
  const prev = ex ? lastSetsFor(ex.ex.id, w.sessions) : null;
  const prevSet = prev && focus ? prev[focus.si] ?? prev[prev.length - 1] : null;
  const block = focus ? blocksOf(a.exercises).find((b) => b.includes(focus.ei)) ?? [] : [];
  const routine = a.routineId ? w.routines.find((r) => r.id === a.routineId) : null;
  const item = routine && ex ? routine.items.find((i) => i.ex.id === ex.ex.id) : null;
  const target = item ? nextTarget(item, routine!.progression, routine!.step, w.sessions) : null;

  const patchSet = (ei: number, si: number, p: Partial<SetLog>) => {
    const cur = workoutNow().active;
    if (!cur) return;
    updateActive({ ...cur, exercises: cur.exercises.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((x, j) => (j === si ? { ...x, ...p } : x)) })) });
  };
  const setSession = (fn: (s: WorkoutSession) => WorkoutSession) => { const cur = workoutNow().active; if (cur) updateActive(fn(cur)); };

  const complete = (at: Step, extra: Partial<SetLog> = {}) => {
    const kind = completeSet(at.ei, at.si, { ...extra, done: true });
    setWork(null);
    const cur = workoutNow().active!;
    const e = cur.exercises[at.ei];
    if (kind) { tap('success'); setBanner(kind === 'carga' ? `Recorde de carga em ${displayName(e.ex)}` : kind === '1rm' ? `Recorde de 1RM estimado em ${displayName(e.ex)}` : kind === 'reps' ? `Recorde de repetições em ${displayName(e.ex)}` : kind === 'tempo' ? `Recorde de tempo em ${displayName(e.ex)}` : `Recorde de distância em ${displayName(e.ex)}`); }
    else tap('light');
    const next = nextPending(cur, at);
    setFocus(next);
    const sec = restAfter(cur, at);
    if (next && sec > 0) {
      const ne = cur.exercises[next.ei];
      setTimer(startTimer(sec, `${displayName(ne.ex)}, série ${next.si + 1}, ${describe(ne.sets[next.si], ne.ex.kind)}`), w.prefs.notifyRest !== false);
    } else setTimer(null, false);
    if (!reduce) scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const toggleDone = (ei: number, si: number) => {
    const s = a.exercises[ei].sets[si];
    if (s.done) { completeSet(ei, si, { done: false }); setFocus({ ei, si }); return; }
    complete({ ei, si });
  };

  const addSet = (ei: number) => setSession((cur) => ({ ...cur, exercises: cur.exercises.map((x, i) => {
    if (i !== ei) return x;
    const last = x.sets[x.sets.length - 1] ?? { reps: 10, kg: 0, seconds: 0, km: 0, done: false, type: 'normal' as const };
    return { ...x, sets: [...x.sets, { ...last, done: false, pr: false, type: last.type === 'aquecimento' ? 'normal' : last.type }] };
  }) }));
  const removeSet = (ei: number) => setSession((cur) => ({ ...cur, exercises: cur.exercises.map((x, i) => (i === ei && x.sets.length > 1 ? { ...x, sets: x.sets.slice(0, -1) } : x)) }));
  const moveEx = (ei: number, d: number) => setSession((cur) => {
    const j = ei + d;
    if (j < 0 || j >= cur.exercises.length) return cur;
    const list = [...cur.exercises];
    [list[ei], list[j]] = [list[j], list[ei]];
    return { ...cur, exercises: list.map((x) => ({ ...x, group: null, superset: false })) };
  });
  const removeEx = (ei: number) => setSession((cur) => ({ ...cur, exercises: cur.exercises.filter((_, i) => i !== ei) }));

  const end = () => {
    setFinishOpen(false);
    setTimer(null, false);
    const s = finishActive();
    cursor = null;
    if (s && s.exercises.length) replace('workout', 'resumo', { id: s.id }); else back();
  };
  const discard = () => alerta('Descartar o treino', 'As séries deste treino não ficam guardadas.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Descartar', style: 'destructive', onPress: () => { setFinishOpen(false); setTimer(null, false); discardActive(); cursor = null; back(); } },
  ]);

  const imgW = Math.min(width - 40, 420);
  const left = remaining(rest, now);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      {/* Barra de cima: minimizar, tempo, terminar. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: 12 }}>
        <Pressable onPress={() => { tap('select'); back(); }} accessibilityRole="button" accessibilityLabel="Minimizar o treino" hitSlop={10} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 12, height: 12, borderRightWidth: 2.5, borderBottomWidth: 2.5, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginTop: -8 }} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Dot size={22} accessibilityLabel={`Tempo de treino ${elapsed(a.startedAt, now)}`}>{elapsed(a.startedAt, now)}</Dot>
        </View>
        <Pressable onPress={() => { tap('select'); setFinishOpen(true); }} accessibilityRole="button" hitSlop={10} style={{ minWidth: 48, height: 48, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 8 }}>
          <T size={15} weight="700" style={{ color: theme.accent }}>Terminar</T>
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}><DotRow total={Math.min(totalSets, 60)} done={Math.min(doneSets, 60)} size={6} /></View>
      {!!banner && (
        <View style={{ marginHorizontal: 20, marginBottom: 8, borderRadius: theme.r.pill, backgroundColor: theme.accent, paddingHorizontal: 16, paddingVertical: 12 }} accessibilityLiveRegion="polite">
          <T size={14} weight="700" style={{ color: theme.accentInk }}>{banner}</T>
        </View>
      )}

      <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 192 + insets.bottom, gap: 16 }} keyboardShouldPersistTaps="handled">
        {rest ? (
          /* Descanso: anel em pontos, o que vem a seguir e ajustes rápidos. */
          <View style={{ alignItems: 'center', gap: 16, paddingTop: 8 }}>
            <Label>Descanso</Label>
            <DotRing progress={progressOf(rest, now)} size={Math.min(260, width - 80)}>
              <Dot size={64} accessibilityLabel={`Faltam ${left} segundos`}>{mmss(left)}</Dot>
              <T size={13} muted>{`de ${mmss(rest.total)}`}</T>
            </DotRing>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pill label="Menos 15 s" onPress={() => setTimer(adjust(rest, -15), w.prefs.notifyRest !== false)} />
              <Pill label="Mais 15 s" onPress={() => setTimer(adjust(rest, 15), w.prefs.notifyRest !== false)} />
            </View>
            <View style={{ alignSelf: 'stretch', gap: 4, marginTop: 8 }}>
              <Label>A seguir</Label>
              <T size={17} weight="600">{rest.label}</T>
            </View>
            {askNotif && (
              <View style={{ alignSelf: 'stretch', borderWidth: 1, borderColor: theme.line, borderRadius: theme.r.m, padding: 16, gap: 12 }}>
                <T size={14}>Quer um aviso quando o descanso acabar, mesmo com o ecrã apagado?</T>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Pill tone="ink" label="Sim, avisar" onPress={async () => { setAskNotif(false); save('workout:notifAsked', true); const p = await askPermission(); if (p === 'granted' && timer) setTimer(timer, true); }} />
                  <Pill label="Agora não" onPress={() => { setAskNotif(false); save('workout:notifAsked', true); }} />
                </View>
              </View>
            )}
          </View>
        ) : ex && st && focus ? (
          /* Série em foco. */
          <View style={{ gap: 16 }}>
            <Pressable onPress={() => go('workout', 'exercicio', { id: ex.ex.id, ex: ex.ex })} accessibilityRole="button" accessibilityLabel={`Ver como se faz ${displayName(ex.ex)}`}>
              <ExImage images={cat?.img ?? [ex.ex.image]} seed={ex.ex.id} size={imgW} radius={theme.r.l} animate label={`Demonstração de ${displayName(ex.ex)}`} />
            </Pressable>
            <View style={{ gap: 4 }}>
              <Label color={block.length > 1 ? theme.accent : undefined}>{block.length > 1 ? `${block.length >= 3 ? 'Circuito' : 'Superconjunto'}, ${block.indexOf(focus.ei) + 1} de ${block.length}` : `Exercício ${focus.ei + 1} de ${a.exercises.length}`}</Label>
              <Dot size={30} numberOfLines={2}>{displayName(ex.ex)}</Dot>
              <T size={13} muted numberOfLines={1}>{musclesPt(ex.ex.muscles)}</T>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Pill tone="ink" label={`Série ${focus.si + 1} de ${ex.sets.length}`} />
              <Pill label={SET_LABEL[st.type ?? 'normal']} onPress={() => patchSet(focus.ei, focus.si, { type: nextType(st.type) })} />
              {prevSet && <T size={13} muted>{`Anterior: ${describe(prevSet, ex.ex.kind)}`}</T>}
            </View>
            {target && focus.si === ex.sets.findIndex((s) => (s.type ?? 'normal') !== 'aquecimento') && target.kind !== 'primeira' && <T size={13} style={{ color: target.kind === 'subir' ? theme.accent : theme.muted }}>{target.reason}</T>}
            {!!ex.note && <T size={13} muted>{`Nota: ${ex.note}`}</T>}

            {ex.ex.kind === 'forca' ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <Stepper label="Carga" value={st.kg} step={ex.ex.equipment === 'dumbbell' || ex.ex.equipment === 'kettlebells' ? 1 : 2.5} unit="kg" onChange={(v) => patchSet(focus.ei, focus.si, { kg: v })} />
                <Stepper label="Repetições" value={st.reps} step={1} decimals={false} onChange={(v) => patchSet(focus.ei, focus.si, { reps: v })} />
              </View>
            ) : ex.ex.kind === 'cardio' ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Stepper label="Minutos" value={Math.round(st.seconds / 60)} step={1} decimals={false} onChange={(v) => patchSet(focus.ei, focus.si, { seconds: v * 60 })} />
                <Stepper label="Distância" value={st.km} step={0.5} unit="km" onChange={(v) => patchSet(focus.ei, focus.si, { km: v })} />
              </View>
            ) : (
              <View style={{ alignItems: 'center', gap: 12 }}>
                {work ? (
                  <Pressable onPress={() => { const sec = Math.max(1, Math.round((now - work) / 1000)); complete(focus, { seconds: sec }); }} accessibilityRole="button" accessibilityLabel="Parar e registar o tempo">
                    <DotRing progress={st.seconds ? Math.min(1, (now - work) / 1000 / st.seconds) : 0} size={200}>
                      <Dot size={52}>{mmss(Math.floor((now - work) / 1000))}</Dot>
                      <T size={13} muted>{`alvo ${st.seconds} s, tocar para parar`}</T>
                    </DotRing>
                  </Pressable>
                ) : <Stepper label="Segundos" value={st.seconds} step={5} decimals={false} onChange={(v) => patchSet(focus.ei, focus.si, { seconds: v })} />}
              </View>
            )}
            {w.prefs.effort && ex.ex.kind === 'forca' && (
              <View style={{ gap: 8 }}>
                <Label>{w.prefs.effortScale === 'rpe' ? 'Esforço (RPE)' : 'Repetições em reserva'}</Label>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {(w.prefs.effortScale === 'rpe' ? [6, 7, 8, 9, 10] : [0, 1, 2, 3, 4]).map((v) => {
                    const on = w.prefs.effortScale === 'rpe' ? st.rpe === v : st.rir === v;
                    return <Pill key={v} label={w.prefs.effortScale === 'rpe' ? String(v) : v === 4 ? '4 ou mais' : String(v)} tone={on ? 'ink' : 'line'} onPress={() => patchSet(focus.ei, focus.si, w.prefs.effortScale === 'rpe' ? { rpe: on ? null : v } : { rir: on ? null : v })} />;
                  })}
                </View>
              </View>
            )}
          </View>
        ) : (
          <View style={{ alignItems: 'center', gap: 12, paddingVertical: 24 }}>
            <Dot size={36}>{a.exercises.length ? 'Tudo feito' : 'Treino livre'}</Dot>
            <T size={15} muted style={{ textAlign: 'center' }}>{a.exercises.length ? 'Todas as séries estão feitas. Termine quando quiser ou junte mais um exercício.' : 'Junte o primeiro exercício para começar.'}</T>
          </View>
        )}

        <Hair style={{ marginTop: 8 }} />
        <Label>Todas as séries</Label>
        {a.exercises.map((e, ei) => (
          <ExerciseTable key={e.uid} e={e} ei={ei} focus={focus} prev={lastSetsFor(e.ex.id, w.sessions)} grouped={!!e.group && (a.exercises[ei - 1]?.group === e.group || a.exercises[ei + 1]?.group === e.group)}
            onFocus={(si) => { setTimer(null, false); setFocus({ ei, si }); tap('select'); scroll.current?.scrollTo({ y: 0, animated: !reduce }); }}
            onToggle={(si) => toggleDone(ei, si)} onAdd={() => addSet(ei)} onRemove={() => removeSet(ei)} onMenu={() => setMenu(ei)} />
        ))}
        <BigButton kind="ghost" label="Juntar exercício" onPress={() => go('workout', 'biblioteca', { pick: { kind: 'session' } })} />
      </ScrollView>

      {/* Zona do polegar. */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 + insets.bottom, backgroundColor: withAlpha(theme.bg, 0.96), borderTopWidth: 1, borderColor: theme.line, gap: 12 }}>
        {rest ? (
          <BigButton label="Começar já" onPress={() => setTimer(null, false)} />
        ) : ex && st && focus ? (
          ex.ex.kind === 'tempo' && !work ? (
            <BigButton label="Começar o tempo" sub={`${st.seconds} s`} onPress={() => setWork(Date.now())} />
          ) : (
            <BigButton label="Concluir série" sub={describe(st, ex.ex.kind)} onPress={() => (work ? complete(focus, { seconds: Math.max(1, Math.round((Date.now() - work) / 1000)) }) : complete(focus))} />
          )
        ) : (
          <BigButton label={a.exercises.length ? 'Terminar treino' : 'Juntar exercício'} onPress={() => (a.exercises.length ? setFinishOpen(true) : go('workout', 'biblioteca', { pick: { kind: 'session' } }))} />
        )}
        {!rest && ex && focus && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            <SmallAction label="Saltar" onPress={() => { const n = nextPending(a, focus); setFocus(n ?? focus); tap('select'); }} />
            <SmallAction label="Trocar" onPress={() => go('workout', 'biblioteca', { pick: { kind: 'swap', exUid: ex.uid }, muscle: ex.ex.muscles[0] ?? '' })} />
            {ex.ex.kind === 'forca' && (ex.ex.equipment === 'barbell' || ex.ex.equipment === 'e-z curl bar') && <SmallAction label="Discos" onPress={() => setPlatesOpen(true)} />}
            <SmallAction label="Nota" onPress={() => setNoteOpen(true)} />
          </View>
        )}
      </View>

      <Sheet visible={menu !== null} onClose={() => setMenu(null)}>
        {menu !== null && a.exercises[menu] && (
          <>
            <Dot size={22} numberOfLines={2}>{displayName(a.exercises[menu].ex)}</Dot>
            <BigButton kind="ghost" label="Ver como se faz" onPress={() => { const e = a.exercises[menu]; setMenu(null); go('workout', 'exercicio', { id: e.ex.id, ex: e.ex }); }} />
            <BigButton kind="ghost" label="Trocar por outro" onPress={() => { const e = a.exercises[menu]; setMenu(null); go('workout', 'biblioteca', { pick: { kind: 'swap', exUid: e.uid }, muscle: e.ex.muscles[0] ?? '' }); }} />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <BigButton kind="ghost" label="Subir" disabled={menu === 0} onPress={() => { moveEx(menu, -1); setMenu(null); }} style={{ flex: 1 }} />
              <BigButton kind="ghost" label="Descer" disabled={menu === a.exercises.length - 1} onPress={() => { moveEx(menu, 1); setMenu(null); }} style={{ flex: 1 }} />
            </View>
            <BigButton kind="ghost" label="Tirar do treino" onPress={() => { removeEx(menu); setMenu(null); }} />
          </>
        )}
      </Sheet>
      <PlatesSheet visible={platesOpen} onClose={() => setPlatesOpen(false)} kg={st?.kg ?? 0} />
      <Sheet visible={noteOpen} onClose={() => setNoteOpen(false)}>
        <Dot size={22}>Notas</Dot>
        {ex && <Field value={ex.note ?? ''} onChangeText={(t) => setSession((cur) => ({ ...cur, exercises: cur.exercises.map((x) => (x.uid === ex.uid ? { ...x, note: t } : x)) }))} placeholder={`Nota sobre ${displayName(ex.ex)}`} multiline accessibilityLabel="Nota do exercício" />}
        <Field value={a.note ?? ''} onChangeText={(t) => setSession((cur) => ({ ...cur, note: t }))} placeholder="Nota sobre o treino de hoje" multiline accessibilityLabel="Nota do treino" />
        {w.prefs.askWeight && (
          <TextInput defaultValue={a.bodyWeight ? fmtKg(a.bodyWeight) : ''} keyboardType="decimal-pad" placeholder="Peso de hoje em kg (opcional)" placeholderTextColor={theme.muted} accessibilityLabel="Peso de hoje"
            onEndEditing={(e) => { const v = parseNum(e.nativeEvent.text); setSession((cur) => ({ ...cur, bodyWeight: v > 0 ? v : null })); }}
            style={[{ minHeight: 52, borderWidth: 1, borderColor: theme.line, borderRadius: theme.r.m, paddingHorizontal: 16, color: theme.ink, fontSize: 16 }, letra]} />
        )}
        <BigButton label="Feito" onPress={() => setNoteOpen(false)} />
      </Sheet>
      <Sheet visible={finishOpen} onClose={() => setFinishOpen(false)}>
        <Dot size={24}>Terminar o treino?</Dot>
        <T size={15} muted>{doneSets < totalSets ? `Fez ${doneSets} de ${totalSets} séries. As que faltam não ficam guardadas.` : `Fez as ${totalSets} séries.`}</T>
        <BigButton label="Terminar e ver o resumo" onPress={end} disabled={doneSets === 0} />
        <BigButton kind="ghost" label="Continuar a treinar" onPress={() => setFinishOpen(false)} />
        <BigButton kind="ghost" label="Descartar o treino" onPress={discard} />
      </Sheet>
    </View>
  );
}

function SmallAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" hitSlop={6} style={{ minHeight: 40, minWidth: 64, alignItems: 'center', justifyContent: 'center' }}>
      <T size={14} weight="600">{label}</T>
    </Pressable>
  );
}

/** Tabela de séries de um exercício: tipo, anterior, valores e o visto. */
function ExerciseTable({ e, ei, focus, prev, grouped, onFocus, onToggle, onAdd, onRemove, onMenu }: {
  e: SessionEx; ei: number; focus: Step | null; prev: SetLog[] | null; grouped: boolean;
  onFocus: (si: number) => void; onToggle: (si: number) => void; onAdd: () => void; onRemove: () => void; onMenu: () => void;
}) {
  const { theme } = useTheme();
  let n = 0;
  return (
    <View style={{ gap: 8, paddingLeft: grouped ? 10 : 0, borderLeftWidth: grouped ? 2 : 0, borderColor: theme.accent }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <ExImage images={[e.ex.image]} seed={e.ex.id} size={36} radius={10} />
        <T size={15} weight="700" style={{ flex: 1 }} numberOfLines={1}>{displayName(e.ex)}</T>
        <Pressable onPress={onMenu} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Opções de ${displayName(e.ex)}`} style={{ width: 44, height: 36, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
          {[0, 1, 2].map((k) => <View key={k} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.muted }} />)}
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', paddingHorizontal: 4 }}>
        <T size={11} muted style={{ width: 34 }}>Série</T>
        <T size={11} muted style={{ flex: 1 }}>Anterior</T>
        <T size={11} muted style={{ width: 96, textAlign: 'center' }}>{e.ex.kind === 'forca' ? 'kg x reps' : e.ex.kind === 'cardio' ? 'tempo' : 'segundos'}</T>
        <View style={{ width: 44 }} />
      </View>
      {e.sets.map((s, si) => {
        const isFocus = focus?.ei === ei && focus?.si === si;
        const label = s.type && s.type !== 'normal' ? SET_SHORT[s.type] : String(++n);
        const p = prev?.[si];
        return (
          <Pressable key={si} onPress={() => onFocus(si)} accessibilityRole="button" accessibilityLabel={`Série ${si + 1}${s.done ? ', feita' : ''}. ${describe(s, e.ex.kind)}`}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 4, borderRadius: theme.r.s, backgroundColor: isFocus ? withAlpha(theme.accent, 0.12) : s.done ? withAlpha(theme.ink, 0.04) : 'transparent' }}>
            <T size={14} weight="700" style={{ width: 34, color: s.type && s.type !== 'normal' ? theme.accent : theme.ink }}>{label}</T>
            <T size={13} muted style={{ flex: 1 }} numberOfLines={1}>{p ? describe(p, e.ex.kind) : 'sem registo'}</T>
            <T size={15} weight="600" style={{ width: 96, textAlign: 'center', opacity: s.done ? 1 : 0.75 }}>{describe(s, e.ex.kind)}{s.pr ? '  R' : ''}</T>
            <Pressable onPress={() => onToggle(si)} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{ checked: s.done }} accessibilityLabel={`Marcar a série ${si + 1} como feita`}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: s.done ? 0 : 1.5, borderColor: theme.line, backgroundColor: s.done ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {s.done && <View style={{ width: 11, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: theme.accentInk, transform: [{ rotate: '-45deg' }], marginTop: -2 }} />}
              </View>
            </Pressable>
          </Pressable>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 16, paddingHorizontal: 4 }}>
        <Pressable onPress={() => { tap('select'); onAdd(); }} hitSlop={8} accessibilityRole="button"><T size={13} weight="600" style={{ color: theme.accent }}>Mais uma série</T></Pressable>
        {e.sets.length > 1 && <Pressable onPress={() => { tap('select'); onRemove(); }} hitSlop={8} accessibilityRole="button"><T size={13} muted>Tirar a última</T></Pressable>}
      </View>
    </View>
  );
}

/** Calculadora de discos para a carga da série. */
function PlatesSheet({ visible, onClose, kg }: { visible: boolean; onClose: () => void; kg: number }) {
  const { theme } = useTheme();
  const w = useWorkout();
  const [bar, setBar] = useState(w.prefs.barKg ?? 20);
  const r = useMemo(() => plates(kg, bar, w.prefs.plates), [kg, bar, w.prefs.plates]);
  const max = Math.max(25, ...(w.prefs.plates ?? [25]));
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Dot size={22}>{`Discos para ${fmtKg(kg)} kg`}</Dot>
      <Label>Barra</Label>
      <View style={{ flexDirection: 'row', gap: 8 }}>{[20, 15, 10, 7].map((b) => <Pill key={b} label={`${b} kg`} tone={bar === b ? 'ink' : 'line'} onPress={() => setBar(b)} />)}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 130, gap: 4, marginVertical: 8 }} accessibilityLabel={platesText(r)}>
        <View style={{ width: 60, height: 8, borderRadius: 4, backgroundColor: theme.muted }} />
        {r.perSide.map((p, i) => (
          <View key={i} style={{ width: 16 + Math.min(10, p / 3), height: 40 + (p / max) * 80, borderRadius: 6, backgroundColor: i === 0 ? theme.accent : theme.ink, alignItems: 'center', justifyContent: 'center' }}>
            <T size={10} weight="700" style={{ color: i === 0 ? theme.accentInk : theme.onInvert, transform: [{ rotate: '-90deg' }] }} numberOfLines={1}>{fmtKg(p)}</T>
          </View>
        ))}
        <View style={{ width: 24, height: 8, borderRadius: 4, backgroundColor: theme.muted }} />
      </View>
      <T size={17} weight="700" style={{ textAlign: 'center' }}>{platesText(r)}</T>
      {r.missing > 0 && !r.belowBar && <T size={13} muted style={{ textAlign: 'center' }}>{`Com os seus discos fica em ${fmtKg(r.total)} kg, faltam ${fmtKg(r.missing)} kg.`}</T>}
      <BigButton label="Fechar" onPress={onClose} />
    </Sheet>
  );
}

export { addToActive };
