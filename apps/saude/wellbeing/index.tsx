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
import { tSaude } from '../i18n';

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
    <Screen title={tSaude('wellbeing_index.bem_estar')} subtitle={tSaude('wellbeing_index.de', { v: WEEKDAY_NAME[now.getDay()].replace(/^./, (c) => c.toUpperCase()), now: now.getDate(), v2: MONTH_NAME[now.getMonth()].toLowerCase() })}>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={overall} size={190} label={tSaude('wellbeing_index.metas_dia_cento', { Math: Math.round(overall * 100) })}>
          <Dot size={40}>{`${Math.round(overall * 100)}%`}</Dot>
          <T muted size={13}>{tSaude('wellbeing_index.metas_hoje')}</T>
        </DotRing>
        <T size={14} muted style={{ marginTop: 12, textAlign: 'center' }}>
          {overall >= 1 ? tSaude('wellbeing_index.todas_metas_hoje_estao') : tSaude('wellbeing_index.media_passos_agua_habitos')}
        </T>
      </Card>

      <SectionTitle>{tSaude('wellbeing_index.hoje')}</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={tSaude('wellbeing_index.passos')} subtitle={stepsText} onPress={() => go('wellbeing', 'passos')} />
        <Row title={tSaude('wellbeing_index.agua')} subtitle={`${fmtMl(water)} de ${fmtMl(waterGoal)}`} onPress={() => go('wellbeing', 'agua')}
          right={<Chip label={tSaude('wellbeing_index.250_ml')} onPress={quickWater} />} />
        <Row title={tSaude('wellbeing_index.habitos')} subtitle={habits.length === 0 ? tSaude('wellbeing_index.ainda_sem_habitos') : due.length === 0 ? tSaude('wellbeing_index.nada_previsto_hoje') : tSaude('wellbeing_index.feitos', { doneLength: done.length, dueLength: due.length })} onPress={() => go('wellbeing', 'habitos')} />
        <Row title={tSaude('wellbeing_index.sono')} subtitle={sleepMin ? tSaude('wellbeing_index.ultima_noite', { v: fmtDuration(sleepMin), v2: night ? '' : tSaude('wellbeing_index.relogio') }) : tSaude('wellbeing_index.sem_registo_ultima_noite')} onPress={() => go('wellbeing', 'sono')} />
        <Row title={tSaude('wellbeing_index.respiracao')} subtitle={breath ? tSaude('wellbeing_index.min_hoje', { Math: Math.round(breath) }) : tSaude('wellbeing_index.ainda_sem_sessoes_hoje')} onPress={() => go('wellbeing', 'respirar')} />
        <Row title={tSaude('wellbeing_index.diario')} subtitle={mood ? tSaude('wellbeing_index.humor', { v: MOODS[mood.mood - 1] }) : canLock() && settings.journalLock ? tSaude('wellbeing_index.protegido_pelo_bloqueio_telefone') : tSaude('wellbeing_index.sem_entrada_hoje')} onPress={() => go('wellbeing', 'diario')} />
      </Card>

      {due.length > 0 && (
        <>
          <SectionTitle>{tSaude('wellbeing_index.habitos_hoje')}</SectionTitle>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {due.map((h: Habit) => {
              const v = valueOn(checks, h, k);
              const f = fraction(h, v);
              return (
                <Row key={h.id} title={h.name} subtitle={h.kind === 'measure' ? `${v} de ${h.target} ${h.unit}` : f >= 1 ? tSaude('wellbeing_index.feito') : tSaude('wellbeing_index.fazer')}
                  onPress={() => go('wellbeing', 'habito', { id: h.id })}
                  right={<CheckDot f={f} text={h.kind === 'measure' && v > 0 && f < 1 ? String(v) : undefined} label={`${h.name}: ${f >= 1 ? 'feito' : 'marcar'}`} onPress={() => checkIn(h, checks, setValue)} />} />
              );
            })}
          </Card>
        </>
      )}

      <SectionTitle>{tSaude('wellbeing_index.mais')}</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={tSaude('wellbeing_index.relogio_2')} subtitle={isConnected(hc) ? tSaude('wellbeing_index.ligado', { v: sourcesText(hc.sources) || tSaude('wellbeing_index.health_connect') }) : tSaude('wellbeing_index.passos_sono_coracao_relogio')} onPress={() => go('health', 'relogio')} />
        <Row title={tSaude('wellbeing_index.saude')} subtitle={tSaude('wellbeing_index.resumo_treino_jejum_visao')} onPress={() => go('health')} />
        <Row title={tSaude('wellbeing_index.definicoes')} subtitle={tSaude('wellbeing_index.peso_metas_bloqueio_diario')} onPress={() => go('wellbeing', 'definicoes')} />
      </Card>
    </Screen>
  );
}

registerModule({
  id: 'wellbeing',
  en: { title: "Wellbeing", tagline: "Habits, water, sleep, breathing, journal and steps" },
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
