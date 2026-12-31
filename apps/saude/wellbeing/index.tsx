import React from 'react';
import { View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { Card, Chip, Dot, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { BreatheScreen, minutesOn, useBreath } from './breathe';
import { CheckDot, DotRing } from './charts';
import { HabitEditScreen, HabitScreen, HabitsScreen, checkIn, useHabits } from './habits';
import { EntryScreen, JournalScreen, canLock, useJournal } from './journal';
import { WellbeingSettings } from './settings';
import { SleepScreen, lastNight, useNights } from './sleep';
import { StepsScreen, useSteps } from './steps';
import { KEYS, MOODS, MONTH_NAME, WEEKDAY_NAME, addDays, dayKey, doneValue, dueToday, fmtDuration, fmtInt, fraction, nightMinutes, read, todayKey, useSettings, valueOn, waterGoalOf, waterOn, type Habit } from './store';
import { WaterScreen, fmtMl, useWater } from './water';
import { isConnected, useHealth } from '../health/connect';
import { bestSteps, lastNightSleep, sourcesText } from '../health/sources';

/** Metas do dia: passos, água, hábitos, sono e respiração num só ecrã. É o início da app Bem-estar. */
function TodayScreen() {
  const { go } = useNav();
  const [settings] = useSettings();
  const steps = useSteps(false);
  const hc = useHealth();
  const { log, add } = useWater();
  const { habits, checks, setValue } = useHabits();
  const { nights } = useNights();
  const { sessions } = useBreath();
  const { entries } = useJournal();

  const now = new Date();
  const k = todayKey();
  const waterGoal = waterGoalOf(settings);
  const water = waterOn(log, k);
  const due = habits.filter((h) => dueToday(h, checks));
  const done = due.filter((h) => doneValue(h, valueOn(checks, h, k)));
  const night = lastNight(nights);
  const watchSleep = lastNightSleep(hc.days, k, dayKey(addDays(now, -1)));
  const sleepMin = night ? nightMinutes(night.bed, night.wake) : watchSleep ?? 0;
  const breath = minutesOn(sessions, k);
  const mood = entries.find((e) => e.day === k);
  const best = bestSteps(steps.status === 'ok' ? steps.read?.steps : 0, hc.days[k]?.steps);
  const stepsOk = steps.status === 'ok' || best.from === 'relógio';
  const stepCount = best.steps;

  const parts = [
    ...(stepsOk ? [Math.min(1, stepCount / Math.max(1, settings.stepGoal))] : []),
    Math.min(1, water / Math.max(1, waterGoal)),
    ...(due.length ? [done.length / due.length] : []),
    sleepMin ? Math.min(1, sleepMin / Math.max(60, settings.sleepGoal)) : 0,
    Math.min(1, breath / 5),
  ];
  const overall = parts.reduce((a, b) => a + b, 0) / parts.length;

  const stepsText = stepsOk ? `${fmtInt(stepCount)} de ${fmtInt(settings.stepGoal)}${best.from === 'relógio' ? ', do relógio' : ''}` : steps.status === 'loading' ? 'A ler o sensor'
    : steps.status === 'permission' ? 'Falta autorização' : steps.status === 'none' ? 'Sem sensor de passos neste telefone' : steps.status === 'unsupported' ? 'Só no telefone Android' : 'Leitura falhou';

  const quickWater = () => { add(250); if (water < waterGoal && water + 250 >= waterGoal) tap('success'); };

  return (
    <Screen title="Bem-estar" subtitle={`${WEEKDAY_NAME[now.getDay()].replace(/^./, (c) => c.toUpperCase())}, ${now.getDate()} de ${MONTH_NAME[now.getMonth()].toLowerCase()}`}>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={overall} size={190} label={`Metas do dia: ${Math.round(overall * 100)} por cento`}>
          <Dot size={40}>{`${Math.round(overall * 100)}%`}</Dot>
          <T muted size={13}>das metas de hoje</T>
        </DotRing>
        <T size={14} muted style={{ marginTop: 12, textAlign: 'center' }}>
          {overall >= 1 ? 'Todas as metas de hoje estão cumpridas.' : 'Média de passos, água, hábitos, sono e cinco minutos de respiração.'}
        </T>
      </Card>

      <SectionTitle>Hoje</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title="Passos" subtitle={stepsText} onPress={() => go('wellbeing', 'passos')} />
        <Row title="Água" subtitle={`${fmtMl(water)} de ${fmtMl(waterGoal)}`} onPress={() => go('wellbeing', 'agua')}
          right={<Chip label="+ 250 ml" onPress={quickWater} />} />
        <Row title="Hábitos" subtitle={habits.length === 0 ? 'Ainda sem hábitos' : due.length === 0 ? 'Nada previsto para hoje' : `${done.length} de ${due.length} feitos`} onPress={() => go('wellbeing', 'habitos')} />
        <Row title="Sono" subtitle={sleepMin ? `${fmtDuration(sleepMin)} na última noite${night ? '' : ', do relógio'}` : 'Sem registo da última noite'} onPress={() => go('wellbeing', 'sono')} />
        <Row title="Respiração" subtitle={breath ? `${Math.round(breath)} min hoje` : 'Ainda sem sessões hoje'} onPress={() => go('wellbeing', 'respirar')} />
        <Row title="Diário" subtitle={mood ? `Humor: ${MOODS[mood.mood - 1]}` : canLock() && settings.journalLock ? 'Protegido pelo bloqueio do telefone' : 'Sem entrada hoje'} onPress={() => go('wellbeing', 'diario')} />
      </Card>

      {due.length > 0 && (
        <>
          <SectionTitle>Hábitos de hoje</SectionTitle>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {due.map((h: Habit) => {
              const v = valueOn(checks, h, k);
              const f = fraction(h, v);
              return (
                <Row key={h.id} title={h.name} subtitle={h.kind === 'measure' ? `${v} de ${h.target} ${h.unit}` : f >= 1 ? 'Feito' : 'Por fazer'}
                  onPress={() => go('wellbeing', 'habito', { id: h.id })}
                  right={<CheckDot f={f} text={h.kind === 'measure' && v > 0 && f < 1 ? String(v) : undefined} label={`${h.name}: ${f >= 1 ? 'feito' : 'marcar'}`} onPress={() => checkIn(h, checks, setValue)} />} />
              );
            })}
          </Card>
        </>
      )}

      <SectionTitle>Mais</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title="Relógio" subtitle={isConnected(hc) ? `Ligado: ${sourcesText(hc.sources) || 'Health Connect'}` : 'Passos, sono e coração do relógio pelo Health Connect'} onPress={() => go('health', 'relogio')} />
        <Row title="Saúde" subtitle="Resumo com Treino e Jejum, e a visão 360" onPress={() => go('health')} />
        <Row title="Definições" subtitle="Peso, metas, bloqueio do diário e exportação" onPress={() => go('wellbeing', 'definicoes')} />
      </Card>
    </Screen>
  );
}

registerModule({
  id: 'wellbeing',
  title: 'Bem-estar',
  glyph: 'B',
  tagline: 'Hábitos, água, sono, respiração, diário e passos',
  order: 9,
  screens: {
    index: TodayScreen,
    habitos: HabitsScreen,
    habito: HabitScreen,
    editar: HabitEditScreen,
    agua: WaterScreen,
    sono: SleepScreen,
    respirar: BreatheScreen,
    diario: JournalScreen,
    entrada: EntryScreen,
    passos: StepsScreen,
    definicoes: WellbeingSettings,
  },
  // Só os nomes dos hábitos entram na pesquisa global; o diário fica de fora por ser privado.
  search: async (q: string) => {
    const habits = await read<Habit[]>(KEYS.habits, []);
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return habits.filter((h) => !h.archived && h.name.toLowerCase().includes(s)).slice(0, 5)
      .map((h) => ({ id: `wellbeing-${h.id}`, moduleId: 'wellbeing', title: h.name, subtitle: 'Hábito', screen: 'habito', params: { id: h.id } }));
  },
  sources: [
    { name: 'Loop Habit Tracker (ideias de funcionalidades, código não reutilizado)', url: 'https://github.com/iSoron/uhabits', licence: 'GPL-3.0, só como referência' },
  ],
});
