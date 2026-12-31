import React from 'react';
import { View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Card, Chip, Dot, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { Group, Line, Stat } from '@nothing/services/productivity/shared';
import { DotRing } from '../wellbeing/charts';
import { useHabits } from '../wellbeing/habits';
import { lastNight, useNights } from '../wellbeing/sleep';
import { useSteps } from '../wellbeing/steps';
import { MONTH_NAME, WEEKDAY_NAME, addDays, dayKey, doneValue, dueToday, fmtDuration, fmtInt, nightMinutes, todayKey, useSettings, valueOn, waterGoalOf, waterOn } from '../wellbeing/store';
import { fmtMl, useWater } from '../wellbeing/water';
import { hasModule } from '@nothing/core/registry';
import { plannedTreino, useTreino } from '@nothing/services/treino/ponte';
import { fmtHours, hoursBetween, mayOfferPlans, planOf } from '../fasting/logic';
import { useFasting } from '../fasting/store';
import { isConnected, useHealth } from './connect';
import { dayScore } from './insights';
import { MeScreen, PrivacyScreen } from './me';
import { bestSteps, lastNightSleep, sourcesText } from './sources';
import { WatchScreen } from './watch';

/** Saúde: uma entrada para Treino, Bem-estar e Jejum, com o resumo do dia e o relógio. */
function HealthHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const [settings] = useSettings();
  const phone = useSteps(false);
  const hc = useHealth();
  const { log, add } = useWater();
  const { nights } = useNights();
  const { habits, checks } = useHabits();
  const w = useTreino();
  const fast = useFasting();

  const now = new Date();
  const k = todayKey();
  const y = dayKey(addDays(now, -1));
  const hcToday = hc.days[k] ?? {};
  const steps = bestSteps(phone.read?.steps, hcToday.steps);
  const waterGoal = waterGoalOf(settings);
  const water = Math.max(waterOn(log, k), hcToday.waterMl ?? 0);
  const night = lastNight(nights);
  const sleepMin = night ? nightMinutes(night.bed, night.wake) : lastNightSleep(hc.days, k, y);
  const due = habits.filter((h) => dueToday(h, checks));
  const done = due.filter((h) => doneValue(h, valueOn(checks, h, k)));
  const trained = w.ready && (w.sessions.some((s) => dayKey(new Date(s.startedAt)) === k) || w.circuits.some((c) => dayKey(new Date(c.at)) === k));
  const planned = w.ready ? plannedTreino(k) : null;
  const score = dayScore({
    steps: steps.from ? steps.steps : null, stepGoal: settings.stepGoal, waterMl: water, waterGoal, sleepMin, sleepGoal: settings.sleepGoal,
    habitsFrac: due.length ? done.length / due.length : null, moved: trained || (hcToday.exerciseMin ?? 0) >= 20 || undefined,
  });
  const fa = fast.active;
  const fastOk = fast.ready && fast.checked && mayOfferPlans(fast.flags);
  const connected = isConnected(hc);

  return (
    <Screen title="Saúde" subtitle={`${WEEKDAY_NAME[now.getDay()].replace(/^./, (c) => c.toUpperCase())}, ${now.getDate()} de ${MONTH_NAME[now.getMonth()].toLowerCase()}`}>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={score / 100} size={200} label={`Dia: ${score} por cento das metas`}>
          <Dot size={42}>{`${score}`}</Dot>
          <T muted size={13}>pontos do dia</T>
        </DotRing>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: 20, paddingHorizontal: 8 }}>
          <Stat value={steps.from ? fmtInt(steps.steps) : '0'} label={steps.from === 'relógio' ? 'passos, relógio' : 'passos'} accent={steps.steps >= settings.stepGoal} />
          <Stat value={fmtMl(water)} label="água" accent={water >= waterGoal} />
          <Stat value={sleepMin ? fmtDuration(sleepMin) : 'Sem registo'} label="sono" />
        </View>
      </Card>

      <SectionTitle>Hoje</SectionTitle>
      <Group>
        <Line title="Passos" subtitle={steps.from ? `${fmtInt(steps.steps)} de ${fmtInt(settings.stepGoal)}, do ${steps.from}` : phone.status === 'permission' ? 'Falta autorização de actividade física' : 'Sem contagem hoje'} onPress={() => go('wellbeing', 'passos')} />
        <Line title="Água" subtitle={`${fmtMl(water)} de ${fmtMl(waterGoal)}`} onPress={() => go('wellbeing', 'agua')}
          right={<Chip label="+ 250 ml" onPress={() => { add(250); tap(water < waterGoal && water + 250 >= waterGoal ? 'success' : 'light'); }} />} />
        <Line title="Sono" subtitle={sleepMin ? `${fmtDuration(sleepMin)} na última noite${!night ? ', do relógio' : ''}` : 'Sem registo da última noite'} onPress={() => go('wellbeing', 'sono')} />
        <Line title="Treino" subtitle={w.active ? 'Treino em curso' : trained ? 'Treino feito hoje' : planned ? `Previsto: ${planned.name}` : 'Sem treino marcado'} onPress={hasModule('workout') ? () => go('workout', w.active ? 'agora' : 'index') : undefined} />
        <Line title="Jejum" subtitle={fa ? `${fmtHours(hoursBetween(fa.start, Date.now()))} de ${fa.targetH} h` : fastOk ? `Plano ${planOf(fast.plan, fast.customH).name}, sem jejum em curso` : 'Ver planos e segurança'} onPress={() => go('fasting')} />
        <Line last title="Hábitos" subtitle={due.length ? `${done.length} de ${due.length} feitos` : 'Nada previsto para hoje'} onPress={() => go('wellbeing', 'habitos')} />
      </Group>

      {connected && (typeof hcToday.restingHr === 'number' || hc.heart || typeof hcToday.kcal === 'number') && (
        <>
          <SectionTitle>Do relógio</SectionTitle>
          <Group>
            {(hc.heart || typeof hcToday.restingHr === 'number') && <Line title="Coração" subtitle={[hc.heart ? `último ${Math.round(hc.heart.bpm)} bpm` : '', typeof hcToday.restingHr === 'number' ? `repouso ${Math.round(hcToday.restingHr)} bpm` : ''].filter(Boolean).join(', ')} onPress={() => go('health', 'relogio')} />}
            <Line last title="Calorias e exercício" subtitle={[typeof hcToday.kcal === 'number' ? `${fmtInt(hcToday.kcal)} kcal` : '', typeof hcToday.exerciseMin === 'number' ? `${fmtDuration(hcToday.exerciseMin)} de exercício` : ''].filter(Boolean).join(', ') || 'Sem dados hoje'} onPress={() => go('health', 'relogio')} />
          </Group>
        </>
      )}

      <SectionTitle>Apps</SectionTitle>
      <Group>
        {hasModule('workout') && <Line title="Treino" subtitle="Planos, sessão guiada, recordes e circuitos" onPress={() => go('workout')} />}
        <Line title="Bem-estar" subtitle="Água, sono, hábitos, respiração e diário" onPress={() => go('wellbeing')} />
        <Line last title="Jejum" subtitle="Planos, fases e treinador local" onPress={() => go('fasting')} />
      </Group>

      <SectionTitle>Relógio e privacidade</SectionTitle>
      <Group>
        <Line title="Relógio" subtitle={connected ? `Ligado: ${sourcesText(hc.sources) || 'Health Connect'}` : hc.status === 'none' ? 'Só na app Android' : 'Ligar pelo Health Connect'} onPress={() => go('health', 'relogio')}
          right={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: connected ? theme.accent : theme.line }} accessibilityLabel={connected ? 'Ligado' : 'Desligado'} />} />
        <Line title="Eu" subtitle="Visão 360 dos seus dados, só neste telefone" onPress={() => go('health', 'eu')} />
        <Line last title="Privacidade" subtitle="O que é usado, onde fica e como apagar" onPress={() => go('health', 'privacidade')} />
      </Group>
      <T size={12} muted>Informação geral, não substitui aconselhamento médico.</T>
    </Screen>
  );
}

registerModule({
  id: 'health',
  title: 'Saúde',
  glyph: 'S',
  tagline: 'Treino, bem-estar, jejum e relógio num só resumo',
  order: 2,
  screens: { index: HealthHome, relogio: WatchScreen, eu: MeScreen, privacidade: PrivacyScreen },
  sources: [
    { name: 'Health Connect (Android Jetpack)', url: 'https://developer.android.com/health-and-fitness/health-connect', licence: 'Apache-2.0' },
  ],
});
