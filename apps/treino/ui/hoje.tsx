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
import { tTreino } from '../i18n';
import { formatDate } from '@nothing/core/i18n';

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
          <Label color={theme.accent}>{tTreino('ui_hoje.treino_curso')}</Label>
          <Dot size={40} numberOfLines={2}>{w.active.name}</Dot>
          <BigButton label={tTreino('ui_hoje.continuar')} onPress={() => go('workout', 'agora')} />
        </View>
      ) : planned ? (
        <View style={{ gap: 12 }}>
          <Label>{doneToday ? tTreino('ui_hoje.hoje_ja_treinou') : tTreino('ui_hoje.treino_hoje')}</Label>
          <Dot size={44} numberOfLines={2} accessibilityRole="header">{planned.name}</Dot>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Pill label={tTreino('ui_hoje.exercicios', { itemsLength: planned.items.length })} />
            <Pill label={tTreino('ui_hoje.cerca_min', { v: estimateMin(planned.items) })} />
            {planned.items.some((i) => i.group) && <Pill label={tTreino('ui_hoje.circuito')} />}
          </View>
          <View style={{ gap: 8, marginTop: 4 }}>
            {planned.items.slice(0, 5).map((it, i) => (
              <View key={it.uid} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <T size={12} muted style={{ width: 16 }}>{String(i + 1)}</T>
                <T size={15} style={{ flex: 1 }} numberOfLines={1}>{displayName(it.ex)}</T>
                <T size={13} muted>{it.ex.kind === 'forca' ? `${it.sets} x ${it.reps}` : `${it.sets} x ${it.seconds >= 120 ? `${Math.round(it.seconds / 60)} min` : `${it.seconds} s`}`}</T>
              </View>
            ))}
            {planned.items.length > 5 && <T size={13} muted>{tTreino('ui_hoje.mais', { v: planned.items.length - 5 })}</T>}
          </View>
          <BigButton label={doneToday ? tTreino('ui_hoje.treinar_outra_vez') : tTreino('ui_hoje.comecar')} kind={doneToday ? 'ghost' : 'accent'} disabled={!planned.items.length} onPress={() => start(planned)} style={{ marginTop: 8 }} />
        </View>
      ) : w.routines.length ? (
        <View style={{ gap: 12 }}>
          <Label>{tTreino('ui_hoje.hoje')}</Label>
          <Dot size={44}>{doneToday ? tTreino('ui_hoje.treino_feito') : tTreino('ui_hoje.dia_descanso')}</Dot>
          <T size={15} muted>{doneToday ? tTreino('ui_hoje.bom_trabalho_descansar_tambem') : nextPlanned ? tTreino('ui_hoje.proximo_treino', { name: plannedFor(nextPlanned, w)!.name, v: DIAS[new Date(nextPlanned + 'T12:00').getDay()] }) : tTreino('ui_hoje.nada_marcado_hoje_plano')}</T>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
            <BigButton kind="solid" label={tTreino('ui_hoje.treinar_mesma')} onPress={() => onTab('planos')} style={{ flex: 1 }} />
            <BigButton kind="ghost" label={tTreino('ui_hoje.livre')} onPress={() => start(null)} style={{ minWidth: 100 }} />
          </View>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <Label>{tTreino('ui_hoje.comece_hoje')}</Label>
          <Dot size={44}>{tTreino('ui_hoje.primeiro_treino')}</Dot>
          <T size={15} muted>{tTreino('ui_hoje.treino_curto_corpo_inteiro')}</T>
          <BigButton label={tTreino('ui_hoje.treino_rapido_20_30')} onPress={quick} style={{ marginTop: 8 }} />
          <BigButton kind="ghost" label={tTreino('ui_hoje.escolher_plano')} onPress={() => onTab('planos')} />
        </View>
      )}

      {/* Semana em pontos, sem pressão. */}
      <Pressable onPress={() => { tap('select'); onTab('progresso'); }} accessibilityRole="button" accessibilityLabel={tTreino('ui_hoje.esta_semana_treinos_ver', { thisWeek: streak.thisWeek, target: streak.target })} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <Label>{tTreino('ui_hoje.esta_semana')}</Label>
          <T size={13} muted>{streak.weeks > 1 ? tTreino('ui_hoje.semanas_seguidas', { weeks: streak.weeks }) : `${streak.thisWeek} de ${streak.target}`}</T>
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
        <Panel onPress={() => go('workout', 'treinador')} label={tTreino('ui_hoje.abrir_treinador')}>
          <Label>{tTreino('ui_hoje.hoje_treinador_propoe')}</Label>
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
          <Label>{tTreino('ui_hoje.ultimo_treino')}</Label>
          <Pressable onPress={() => { tap(); go('workout', 'treino', { id: last.id }); }} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size={16} weight="700" numberOfLines={1}>{last.name}</T>
              <T size={13} muted>{formatDate(new Date(last.startedAt), { weekday: 'long', day: 'numeric', month: 'long' })}</T>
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
          <T size={15} weight="700">{tTreino('ui_hoje.treinador')}</T>
          <T size={12} muted>{tTreino('ui_hoje.perguntas_ajustes')}</T>
        </Pressable>
        <Pressable onPress={() => { tap(); go('workout', 'corpo'); }} accessibilityRole="button" style={{ flex: 1, minHeight: 64, borderRadius: theme.r.m, borderWidth: 1, borderColor: theme.line, padding: 16, justifyContent: 'center' }}>
          <T size={15} weight="700">{tTreino('ui_hoje.peso_medidas')}</T>
          <T size={12} muted>{w.body.length && bodyOk ? `${fmtKg(w.body[w.body.length - 1].kg)} kg` : tTreino('ui_hoje.registar')}</T>
        </Pressable>
      </View>
    </View>
  );
}
