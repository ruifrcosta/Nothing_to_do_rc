// Ajudas partilhadas pelos ecrãs do Treino.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Dot, T, tap, alerta } from '@nothing/ui/componentes';
import { startSession, useWorkout, type Routine } from '../store';
import { mmss } from '../logica/descanso';
import { tTreino } from '../i18n';

/** Relógio que muda a cada `ms` enquanto `on`. */
export function useTick(on: boolean, ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return now;
}

/** Começa o treino de uma rotina (ou livre) e abre a sessão; se já houver um em curso, pergunta. */
export function useStart() {
  const { go } = useNav();
  const w = useWorkout();
  return (r: Routine | null) => {
    if (w.active) {
      alerta(tTreino('ui_comum.ja_tem_treino_curso'), tTreino('ui_comum.ainda_nao_terminou', { activeName: w.active.name }), [
        { text: tTreino('ui_comum.cancelar'), style: 'cancel' },
        { text: tTreino('ui_comum.continuar_esse'), onPress: () => go('workout', 'agora') },
      ]);
      return;
    }
    startSession(r);
    tap('success');
    go('workout', 'agora');
  };
}

export const elapsed = (from: number, now: number) => {
  const s = Math.max(0, Math.floor((now - from) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : mmss(s);
};

/** Barra do treino em curso, por cima dos separadores: volta à sessão com um toque. */
export function ActiveBar({ bottom }: { bottom: number }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const now = useTick(!!w.active);
  if (!w.active) return null;
  const done = w.active.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
  const total = w.active.exercises.reduce((n, e) => n + e.sets.length, 0);
  return (
    <Pressable onPress={() => { tap('select'); go('workout', 'agora'); }} accessibilityRole="button" accessibilityLabel={tTreino('ui_comum.treino_curso_series_continuar', { activeName: w.active.name, done, total })}
      style={({ pressed }) => ({ position: 'absolute', left: 16, right: 16, bottom, minHeight: 56, borderRadius: theme.r.pill, backgroundColor: theme.invert, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
      <View style={{ flex: 1 }}>
        <T size={15} weight="700" numberOfLines={1} style={{ color: theme.onInvert }}>{w.active.name}</T>
        <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>{tTreino('ui_comum.series', { done, total })}</T>
      </View>
      <Dot size={22} color={theme.onInvert}>{elapsed(w.active.startedAt, now)}</Dot>
    </Pressable>
  );
}

/** Aviso de saúde curto e calmo, sempre igual. */
export function HealthNote() {
  return <T size={12} muted>{tTreino('ui_comum.informacao_geral_nao_substitui')}</T>;
}
