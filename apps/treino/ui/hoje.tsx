// Separador Hoje: o treino do dia em primeiro lugar, a semana em pontos e o que o treinador propõe.
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { withAlpha } from '@nothing/core/temas/cor';
import { Dot, T, tap } from '@nothing/ui/componentes';
import { DIAS, MES_CURTO, addDays, todayISO } from '@nothing/services/productivity/shared';
import { useBodyNumbersAllowed } from '@nothing/services/treino/ponte';
import { displayName, plannedFor, saveRoutine, useWorkout } from '../store';
import { trainingDays, weeklyStreak, prsIn } from '../logica/registos';
import { adjustments } from '../logica/treinador';
import { sessionMinutes, sessionVolume } from '../logica/volume';
import { BigButton, Hair, Label, Num, Panel, Pill, fmtInt, fmtKg } from './estilo';
import { useStart } from './comum';
import { quickRoutine } from './onboarding';

const LETTER = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** Minutos estimados de uma rotina: séries x (trabalho + descanso). */
export function estimateMin(items: { sets: number; reps: number; seconds: number; rest: number; ex: { kind: string } }[]) {
  const sec = items.reduce((a, it) => a + it.sets * ((it.ex.kind === 'forca' ? it.reps * 3.5 + 15 : it.seconds) + it.rest), 0);
  return Math.max(5, Math.round(sec / 60 / 5) * 5);
}

export function Hoje({ onTab }: { onTab: (t: 'planos' | 'progresso' | 'exercicios') => void }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const start = useStart();
  const bodyOk = useBodyNumbersAllowed();
  const today = todayISO();
  const days = useMemo(() => trainingDays(w.sessions, w.circuits), [w.sessions, w.circuits]);
  const planned = plannedFor(today, w);
  const doneToday = days.has(today);
  const streak = weeklyStreak(days, w.prefs.weeklyTarget ?? 3);
  const adj = useMemo(() => (planned ? adjustments(planned, w.sessions).filter((a) => a.target.kind === 'subir' || a.target.kind === 'aliviar').slice(0, 3) : []), [planned, w.sessions]);
  const last = w.sessions.length ? w.sessions[w.sessions.length - 1] : null;
  const d = new Date();
  const weekStart = addDays(today, -((d.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const nextPlanned = !planned ? week.concat(Array.from({ length: 7 }, (_, i) => addDays(weekStart, 7 + i))).find((x) => x > today && plannedFor(x, w)) : null;
  const quick = () => { const r = quickRoutine(w.perfil); if (r) { saveRoutine(r); start(r); } else start(null); };

  return (
    <View style={{ gap: 24 }}>
      <Label>{`${DIAS[d.getDay()]}, ${d.getDate()} ${MES_CURTO[d.getMonth()]}`}</Label>

      {/* Herói: o que fazer agora. */}
      {w.active ? (
        <View style={{ gap: 16 }}>
          <Label color={theme.accent}>Treino em curso</Label>
          <Dot size={40} numberOfLines={2}>{w.active.name}</Dot>
          <BigButton label="Continuar" onPress={() => go('workout', 'agora')} />
        </View>
      ) : planned ? (
        <View style={{ gap: 12 }}>
          <Label>{doneToday ? 'Hoje, já treinou' : 'Treino de hoje'}</Label>
          <Dot size={44} numberOfLines={2} accessibilityRole="header">{planned.name}</Dot>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Pill label={`${planned.items.length} exercícios`} />
            <Pill label={`cerca de ${estimateMin(planned.items)} min`} />
            {planned.items.some((i) => i.group) && <Pill label="Com circuito" />}
          </View>
          <View style={{ gap: 8, marginTop: 4 }}>
            {planned.items.slice(0, 5).map((it, i) => (
              <View key={it.uid} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <T size={12} muted style={{ width: 16 }}>{String(i + 1)}</T>
                <T size={15} style={{ flex: 1 }} numberOfLines={1}>{displayName(it.ex)}</T>
                <T size={13} muted>{it.ex.kind === 'forca' ? `${it.sets} x ${it.reps}` : `${it.sets} x ${it.seconds >= 120 ? `${Math.round(it.seconds / 60)} min` : `${it.seconds} s`}`}</T>
              </View>
            ))}
            {planned.items.length > 5 && <T size={13} muted>{`e mais ${planned.items.length - 5}`}</T>}
          </View>
          <BigButton label={doneToday ? 'Treinar outra vez' : 'Começar'} kind={doneToday ? 'ghost' : 'accent'} disabled={!planned.items.length} onPress={() => start(planned)} style={{ marginTop: 8 }} />
        </View>
      ) : w.routines.length ? (
        <View style={{ gap: 12 }}>
          <Label>Hoje</Label>
          <Dot size={44}>{doneToday ? 'Treino feito' : 'Dia de descanso'}</Dot>
          <T size={15} muted>{doneToday ? 'Bom trabalho. Descansar também faz parte.' : nextPlanned ? `Próximo treino: ${plannedFor(nextPlanned, w)!.name}, ${DIAS[new Date(nextPlanned + 'T12:00').getDay()]}.` : 'Nada marcado para hoje no plano.'}</T>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
            <BigButton kind="solid" label="Treinar na mesma" onPress={() => onTab('planos')} style={{ flex: 1 }} />
            <BigButton kind="ghost" label="Livre" onPress={() => start(null)} style={{ minWidth: 100 }} />
          </View>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <Label>Comece hoje</Label>
          <Dot size={44}>Primeiro treino</Dot>
          <T size={15} muted>Um treino curto de corpo inteiro, ajustado ao que respondeu. Ou escolha um plano para a semana.</T>
          <BigButton label="Treino rápido de 20 a 30 minutos" onPress={quick} style={{ marginTop: 8 }} />
          <BigButton kind="ghost" label="Escolher um plano" onPress={() => onTab('planos')} />
        </View>
      )}

      {/* Semana em pontos, sem pressão. */}
      <Pressable onPress={() => { tap('select'); onTab('progresso'); }} accessibilityRole="button" accessibilityLabel={`Esta semana: ${streak.thisWeek} de ${streak.target} treinos. Ver progresso`} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <Label>Esta semana</Label>
          <T size={13} muted>{streak.weeks > 1 ? `${streak.weeks} semanas seguidas` : `${streak.thisWeek} de ${streak.target}`}</T>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {week.map((x) => {
            const on = days.has(x);
            const plan = !!plannedFor(x, w);
            const isToday = x === today;
            return (
              <View key={x} style={{ alignItems: 'center', gap: 8, flex: 1 }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? theme.accent : 'transparent', borderWidth: on ? 0 : plan ? 1.5 : 0, borderColor: theme.ink }}>
                  {!on && !plan && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: withAlpha(theme.ink, 0.2) }} />}
                </View>
                <T size={12} weight={isToday ? '700' : '400'} style={{ color: isToday ? theme.ink : theme.muted }}>{LETTER[new Date(x + 'T12:00').getDay()]}</T>
              </View>
            );
          })}
        </View>
      </Pressable>

      {adj.length > 0 && !w.active && (
        <Panel onPress={() => go('workout', 'treinador')} label="Abrir o treinador">
          <Label>Hoje o treinador propõe</Label>
          <View style={{ gap: 8, marginTop: 12 }}>
            {adj.map((a) => (
              <View key={a.uid} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 8, backgroundColor: a.target.kind === 'aliviar' ? theme.ink : theme.accent }} />
                <T size={14} style={{ flex: 1 }}><T size={14} weight="700">{displayName(planned!.items.find((i) => i.uid === a.uid)!.ex)}</T>{`  ${a.target.reason}`}</T>
              </View>
            ))}
          </View>
        </Panel>
      )}

      {last && (
        <View style={{ gap: 12 }}>
          <Label>Último treino</Label>
          <Pressable onPress={() => { tap(); go('workout', 'treino', { id: last.id }); }} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size={16} weight="700" numberOfLines={1}>{last.name}</T>
              <T size={13} muted>{new Date(last.startedAt).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</T>
            </View>
            <Num value={String(sessionMinutes(last))} unit="min" size={24} />
            <Num value={fmtInt(sessionVolume(last))} unit="kg" size={24} />
            {prsIn(last) > 0 && <Pill tone="accent" label={`${prsIn(last)} recorde${prsIn(last) > 1 ? 's' : ''}`} />}
          </Pressable>
        </View>
      )}

      <Hair />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable onPress={() => { tap(); go('workout', 'treinador'); }} accessibilityRole="button" style={{ flex: 1, minHeight: 64, borderRadius: theme.r.m, borderWidth: 1, borderColor: theme.line, padding: 16, justifyContent: 'center' }}>
          <T size={15} weight="700">Treinador</T>
          <T size={12} muted>Perguntas e ajustes</T>
        </Pressable>
        <Pressable onPress={() => { tap(); go('workout', 'corpo'); }} accessibilityRole="button" style={{ flex: 1, minHeight: 64, borderRadius: theme.r.m, borderWidth: 1, borderColor: theme.line, padding: 16, justifyContent: 'center' }}>
          <T size={15} weight="700">Peso e medidas</T>
          <T size={12} muted>{w.body.length && bodyOk ? `${fmtKg(w.body[w.body.length - 1].kg)} kg` : 'Registar'}</T>
        </Pressable>
      </View>
    </View>
  );
}
