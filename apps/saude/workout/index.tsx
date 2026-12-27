import React, { useMemo, useState } from 'react';
import { Switch, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { EXERCISES, PLANS } from '@nothing/services/offline';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Screen, SectionTitle, Sheet, T } from '@nothing/ui/kit';
import { DIA_CURTO, Group, Line, Stat, addDays, fmtDay, isoOf, parseISO, todayISO, uid } from '@nothing/services/productivity/shared';
import { Biblioteca, ExercicioLivre, MUSCULOS } from './biblioteca';
import { ExerciseScreen, SessionScreen } from './circuito';
import { ExerciseProgress, ProgressScreen, SessionDetail } from './progresso';
import { PlanScreen, RoutineScreen, itemSummary, useStart } from './rotinas';
import { LiveSession, SessionSummary } from './sessao';
import { isConnected, useHealth } from '../health/connect';
import { sourcesText } from '../health/sources';
import {
  createFromTemplate, displayName, getWorkout, plannedFor, saveRoutine, sessionMinutes, setPrefs, streakOf, templateNames, trainingDays, useWorkout,
} from './store';

/** Semana em pontos: feito na cor de destaque, planeado com contorno, livre apagado. */
function WeekDots({ invert }: { invert?: boolean }) {
  const { theme } = useTheme();
  const w = useWorkout();
  const days = useMemo(() => trainingDays(w), [w]);
  const today = todayISO();
  const start = addDays(today, -((new Date().getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const off = invert ? theme.onInvert : theme.ink;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }} accessibilityLabel={`Treinos esta semana: ${week.filter((d) => days.has(d)).length}`}>
      {week.map((d) => {
        const on = days.has(d);
        const planned = !!plannedFor(d, w);
        return (
          <View key={d} style={{ alignItems: 'center', gap: 6 }}>
            {on ? <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: theme.accent }} />
              : planned ? <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: off, opacity: 0.8 }} />
                : <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: off, opacity: 0.18 }} />}
            <T size={11} style={{ color: invert ? theme.onInvert : theme.muted, opacity: d === today ? 1 : 0.7, fontWeight: d === today ? '700' : '400' }}>{DIA_CURTO[parseISO(d).getDay()].slice(0, 1).toUpperCase()}</T>
          </View>
        );
      })}
    </View>
  );
}

function WorkoutHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const start = useStart();
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [prefsOpen, setPrefsOpen] = useState(false);
  const hc = useHealth();
  const days = useMemo(() => trainingDays(w), [w]);
  if (!w.ready) return <Screen title="Treino"><Loading /></Screen>;
  const today = todayISO();
  const planned = plannedFor(today, w);
  const doneToday = days.has(today);
  const weekStart = addDays(today, -((new Date().getDay() + 6) % 7));
  const weekCount = [...days.keys()].filter((d) => d >= weekStart).length;
  const weekMin = [...days.entries()].filter(([d]) => d >= weekStart).reduce((a, [, m]) => a + m, 0);
  const createEmpty = () => {
    const r = { id: uid(), name: newName.trim() || 'Rotina nova', items: [], progression: 'dupla' as const, step: 2.5, createdAt: Date.now() };
    saveRoutine(r);
    setNewOpen(false); setNewName('');
    go('workout', 'rotina', { id: r.id });
  };
  const fromTemplate = (n: string) => { const r = createFromTemplate(n); setNewOpen(false); if (r) go('workout', 'rotina', { id: r.id }); };

  return (
    <Screen title="Treino" right={<Button kind="ghost" label="Ajustes" onPress={() => setPrefsOpen(true)} style={{ minHeight: 40 }} />}>
      <Card tone="invert">
        {w.active ? (
          <>
            <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>Treino em curso</T>
            <Dot size={30} color={theme.onInvert} numberOfLines={2} style={{ marginTop: 4 }}>{w.active.name}</Dot>
            <T size={14} style={{ color: theme.onInvert, opacity: 0.8 }}>{`Começou há ${sessionMinutes(w.active)} min`}</T>
            <Button kind="accent" label="Continuar treino" onPress={() => go('workout', 'agora')} style={{ marginTop: 14 }} />
          </>
        ) : planned ? (
          <>
            <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>{doneToday ? 'Hoje, já treinou' : 'Treino de hoje'}</T>
            <Dot size={30} color={theme.onInvert} numberOfLines={2} style={{ marginTop: 4 }}>{planned.name}</Dot>
            <T size={14} style={{ color: theme.onInvert, opacity: 0.8 }} numberOfLines={2}>{planned.items.slice(0, 4).map((i) => displayName(i.ex)).join(', ') || 'Rotina sem exercícios'}</T>
            <Button kind="accent" label="Começar" disabled={!planned.items.length} onPress={() => start(planned)} style={{ marginTop: 14 }} />
          </>
        ) : (
          <>
            <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>Hoje</T>
            <Dot size={30} color={theme.onInvert} style={{ marginTop: 4 }}>{doneToday ? 'Treino feito' : 'Sem treino marcado'}</Dot>
            <T size={14} style={{ color: theme.onInvert, opacity: 0.8 }}>{w.routines.length ? 'Escolha uma rotina abaixo ou faça um treino livre.' : 'Crie uma rotina ou comece um treino livre.'}</T>
            <Button kind="accent" label="Treino livre" onPress={() => start(null)} style={{ marginTop: 14 }} />
          </>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 }}>
          <Stat invert value={`${streakOf(days)} d`} label="sequência" />
          <Stat invert value={String(weekCount)} label="esta semana" />
          <Stat invert value={String(weekMin)} label="minutos" />
        </View>
        <WeekDots invert />
      </Card>

      <SectionTitle action={<Button kind="ghost" label="Nova" onPress={() => setNewOpen(true)} />}>Rotinas</SectionTitle>
      {!w.routines.length ? (
        <EmptyState title="Ainda sem rotinas" hint="Comece com um modelo pronto, como Força 5x5 ou Corpo inteiro em casa, e ajuste à sua medida." action={{ label: 'Criar rotina', onPress: () => setNewOpen(true) }} />
      ) : (
        <Group>
          {w.routines.map((r, i) => {
            const onDays = Object.entries(w.plan.days).filter(([, v]) => v === r.id).map(([k]) => DIA_CURTO[parseInt(k, 10)]);
            return (
              <Line key={r.id} last={i === w.routines.length - 1} title={r.name}
                subtitle={[`${r.items.length} exercícios`, onDays.join(', '), r.items[0] ? itemSummary(r.items[0]) : ''].filter(Boolean).join(', ')}
                onPress={() => go('workout', 'rotina', { id: r.id })} />
            );
          })}
        </Group>
      )}
      <Group>
        <Line title="Plano semanal" subtitle={Object.values(w.plan.days).some(Boolean) ? `${Object.values(w.plan.days).filter(Boolean).length} dias com treino` : 'Uma rotina para cada dia da semana'} onPress={() => go('workout', 'plano')} />
        <Line last title="Treino livre" subtitle="Escolha os exercícios à medida que treina" onPress={() => start(null)} />
      </Group>

      <SectionTitle>Progresso</SectionTitle>
      <Group>
        <Line title="Histórico" subtitle={`${w.sessions.length + w.circuits.length} treinos registados`} onPress={() => go('workout', 'progresso', { tab: 'historico' })} />
        <Line title="Recordes" subtitle="Melhor carga, 1RM estimado e evolução por exercício" onPress={() => go('workout', 'progresso', { tab: 'recordes' })} />
        <Line title="Peso e medidas" subtitle={w.body.length ? `Último peso: ${String(w.body[w.body.length - 1].kg).replace('.', ',')} kg` : 'Peso corporal com meta e medidas'} onPress={() => go('workout', 'progresso', { tab: 'corpo' })} />
        <Line last title="Volume por músculo" subtitle="Séries por grupo muscular na semana ou no mês" onPress={() => go('workout', 'progresso', { tab: 'musculos' })} />
      </Group>

      <SectionTitle>Relógio e Saúde</SectionTitle>
      <Group>
        <Line title="Relógio" subtitle={isConnected(hc) ? `Ligado: ${sourcesText(hc.sources) || 'Health Connect'}${hc.prefs.writeWorkout ? ', treinos enviados para o Health Connect' : ''}` : 'Coração, calorias e treinos do relógio pelo Health Connect'} onPress={() => go('health', 'relogio')} />
        <Line last title="Saúde" subtitle="Resumo do dia com Bem-estar e Jejum" onPress={() => go('health')} />
      </Group>

      <SectionTitle action={<Button kind="ghost" label="Abrir" onPress={() => go('workout', 'biblioteca')} />}>Biblioteca de exercícios</SectionTitle>
      <T size={14} muted>Mais de 800 exercícios com demonstração, por músculo, em casa ou no ginásio.</T>
      <Chips>{Object.entries(MUSCULOS).slice(0, 10).map(([k, v]) => <Chip key={k} label={v} onPress={() => go('workout', 'biblioteca', { muscle: k })} />)}</Chips>

      <SectionTitle>Circuitos guiados</SectionTitle>
      <Group>
        {PLANS.map((p, i) => (
          <Line key={p.id} last={i === PLANS.length - 1} title={p.name} subtitle={`${p.minutes} min, ${p.level}, ${p.rounds} voltas de ${p.items.length} exercícios`} onPress={() => go('workout', 'session', { planId: p.id })} />
        ))}
      </Group>
      <Attribution>Funcionalidades inspiradas no openGym, reescritas para o NOTHING. Exercícios e imagens: free-exercise-db, domínio público. Consulte um profissional de saúde antes de começar um plano novo.</Attribution>

      <Sheet visible={newOpen} onClose={() => setNewOpen(false)}>
        <Dot size={22}>Nova rotina</Dot>
        <Field value={newName} onChangeText={setNewName} placeholder="Nome, por exemplo Peito e costas" accessibilityLabel="Nome da rotina" />
        <Button kind="accent" label="Criar rotina vazia" onPress={createEmpty} />
        <T size={13} muted>Ou comece com um modelo:</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {templateNames().map((n) => <Chip key={n} label={n} onPress={() => fromTemplate(n)} />)}
        </View>
      </Sheet>
      <Sheet visible={prefsOpen} onClose={() => setPrefsOpen(false)}>
        <Dot size={22}>Ajustes do treino</Dot>
        <T size={13} muted>Descanso por omissão nos exercícios novos</T>
        <Chips>{[60, 90, 120, 180].map((s) => <Chip key={s} label={s === 90 ? '1,5 min' : `${s / 60} min`} active={w.prefs.defaultRest === s} onPress={() => setPrefs({ defaultRest: s })} />)}</Chips>
        <PrefSwitch label="Pedir o peso corporal ao começar" value={w.prefs.askWeight} onChange={(v) => setPrefs({ askWeight: v })} />
        <PrefSwitch label="Registar esforço (repetições em reserva)" value={w.prefs.effort} onChange={(v) => setPrefs({ effort: v })} />
      </Sheet>
    </Screen>
  );
}

function PrefSwitch({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, gap: 12 }}>
      <T size={15} style={{ flex: 1 }}>{label}</T>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.accent, false: theme.line }} thumbColor="#FFFFFF" accessibilityLabel={label} />
    </View>
  );
}

function WorkoutCard() {
  const { go } = useNav();
  const w = useWorkout();
  const days = useMemo(() => trainingDays(w), [w]);
  const planned = plannedFor(todayISO(), w);
  const streak = streakOf(days);
  return (
    <Card onPress={() => go('workout')}>
      <T size={12} muted weight="600">Treino</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{w.active ? 'Treino em curso' : planned ? planned.name : streak ? `${streak} dias seguidos` : 'Comece hoje'}</Dot>
      <WeekDots />
    </Card>
  );
}

registerModule({
  id: 'workout',
  title: 'Treino',
  glyph: 'T',
  tagline: 'Rotinas, séries, descanso e recordes',
  order: 3,
  screens: {
    index: WorkoutHome, agora: LiveSession, resumo: SessionSummary, rotina: RoutineScreen, plano: PlanScreen,
    progresso: ProgressScreen, treino: SessionDetail, evolucao: ExerciseProgress,
    session: SessionScreen, exercise: ExerciseScreen, biblioteca: Biblioteca, livre: ExercicioLivre,
  },
  HomeCard: WorkoutCard,
  search: async (q) => {
    const n = q.toLowerCase();
    const w = await getWorkout();
    return [
      ...w.routines.filter((r) => r.name.toLowerCase().includes(n)).map((r) => ({ id: r.id, moduleId: 'workout', title: r.name, subtitle: `Rotina, ${r.items.length} exercícios`, screen: 'rotina', params: { id: r.id } })),
      ...PLANS.filter((p) => p.name.toLowerCase().includes(n)).map((p) => ({ id: p.id, moduleId: 'workout', title: p.name, subtitle: 'Circuito guiado', screen: 'session', params: { planId: p.id } })),
      ...EXERCISES.filter((e) => e.name.toLowerCase().includes(n) || e.muscles.toLowerCase().includes(n)).map((e) => ({ id: e.id, moduleId: 'workout', title: e.name, subtitle: e.muscles, screen: 'exercise', params: { exercise: e } })),
      ...w.sessions.filter((s) => s.name.toLowerCase().includes(n)).slice(-3).reverse().map((s) => ({ id: s.id, moduleId: 'workout', title: s.name, subtitle: `Treino, ${fmtDay(isoOf(new Date(s.startedAt)))}`, screen: 'treino', params: { id: s.id } })),
    ];
  },
  sources: [
    { name: 'free-exercise-db', url: 'https://github.com/yuhonas/free-exercise-db', licence: 'Domínio público (The Unlicense)' },
    { name: 'openGym (só ideias de funcionalidades)', url: 'https://github.com/alexpcosta/opengym', licence: 'AGPL; nenhum código copiado' },
  ],
});
