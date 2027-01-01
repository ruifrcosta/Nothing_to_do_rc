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
import { tSaude } from '../i18n';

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
    <Screen title={tSaude('health_index.saude')} subtitle={tSaude('health_index.de', { v: WEEKDAY_NAME[now.getDay()].replace(/^./, (c) => c.toUpperCase()), now: now.getDate(), v2: MONTH_NAME[now.getMonth()].toLowerCase() })}>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={score / 100} size={200} label={tSaude('health_index.dia_cento_metas', { score })}>
          <Dot size={42}>{`${score}`}</Dot>
          <T muted size={13}>{tSaude('health_index.pontos_dia')}</T>
        </DotRing>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: 20, paddingHorizontal: 8 }}>
          <Stat value={steps.from ? fmtInt(steps.steps) : '0'} label={steps.from === 'relógio' ? tSaude('health_index.passos_relogio') : 'passos'} accent={steps.steps >= settings.stepGoal} />
          <Stat value={fmtMl(water)} label={tSaude('health_index.agua')} accent={water >= waterGoal} />
          <Stat value={sleepMin ? fmtDuration(sleepMin) : 'Sem registo'} label="sono" />
        </View>
      </Card>

      <SectionTitle>{tSaude('health_index.hoje')}</SectionTitle>
      <Group>
        <Line title={tSaude('health_index.passos')} subtitle={steps.from ? tSaude('health_index.de_do', { v: fmtInt(steps.steps), v2: fmtInt(settings.stepGoal), from: steps.from }) : phone.status === 'permission' ? tSaude('health_index.falta_autorizacao_actividade_fisica') : tSaude('health_index.sem_contagem_hoje')} onPress={() => go('wellbeing', 'passos')} />
        <Line title={tSaude('health_index.agua_2')} subtitle={`${fmtMl(water)} de ${fmtMl(waterGoal)}`} onPress={() => go('wellbeing', 'agua')}
          right={<Chip label={tSaude('health_index.250_ml')} onPress={() => { add(250); tap(water < waterGoal && water + 250 >= waterGoal ? 'success' : 'light'); }} />} />
        <Line title={tSaude('health_index.sono')} subtitle={sleepMin ? tSaude('health_index.ultima_noite', { v: fmtDuration(sleepMin), v2: !night ? tSaude('health_index.relogio') : '' }) : tSaude('health_index.sem_registo_ultima_noite')} onPress={() => go('wellbeing', 'sono')} />
        <Line title={tSaude('health_index.treino')} subtitle={w.active ? tSaude('health_index.treino_curso') : trained ? tSaude('health_index.treino_feito_hoje') : planned ? tSaude('health_index.previsto', { plannedName: planned.name }) : tSaude('health_index.sem_treino_marcado')} onPress={hasModule('workout') ? () => go('workout', w.active ? 'agora' : 'index') : undefined} />
        <Line title={tSaude('health_index.jejum')} subtitle={fa ? tSaude('health_index.h', { v: fmtHours(hoursBetween(fa.start, Date.now())), targetH: fa.targetH }) : fastOk ? tSaude('health_index.plano_sem_jejum_curso', { name: planOf(fast.plan, fast.customH).name }) : tSaude('health_index.ver_planos_seguranca')} onPress={() => go('fasting')} />
        <Line last title={tSaude('health_index.habitos')} subtitle={due.length ? tSaude('health_index.feitos', { doneLength: done.length, dueLength: due.length }) : tSaude('health_index.nada_previsto_hoje')} onPress={() => go('wellbeing', 'habitos')} />
      </Group>

      {connected && (typeof hcToday.restingHr === 'number' || hc.heart || typeof hcToday.kcal === 'number') && (
        <>
          <SectionTitle>{tSaude('health_index.relogio_2')}</SectionTitle>
          <Group>
            {(hc.heart || typeof hcToday.restingHr === 'number') && <Line title={tSaude('health_index.coracao')} subtitle={[hc.heart ? `último ${Math.round(hc.heart.bpm)} bpm` : '', typeof hcToday.restingHr === 'number' ? `repouso ${Math.round(hcToday.restingHr)} bpm` : ''].filter(Boolean).join(', ')} onPress={() => go('health', 'relogio')} />}
            <Line last title={tSaude('health_index.calorias_exercicio')} subtitle={[typeof hcToday.kcal === 'number' ? `${fmtInt(hcToday.kcal)} kcal` : '', typeof hcToday.exerciseMin === 'number' ? `${fmtDuration(hcToday.exerciseMin)} de exercício` : ''].filter(Boolean).join(', ') || tSaude('health_index.sem_dados_hoje')} onPress={() => go('health', 'relogio')} />
          </Group>
        </>
      )}

      <SectionTitle>{tSaude('health_index.apps')}</SectionTitle>
      <Group>
        {hasModule('workout') && <Line title={tSaude('health_index.treino')} subtitle={tSaude('health_index.planos_sessao_guiada_recordes')} onPress={() => go('workout')} />}
        <Line title={tSaude('health_index.bem_estar')} subtitle={tSaude('health_index.agua_sono_habitos_respiracao')} onPress={() => go('wellbeing')} />
        <Line last title={tSaude('health_index.jejum')} subtitle={tSaude('health_index.planos_fases_treinador_local')} onPress={() => go('fasting')} />
      </Group>

      <SectionTitle>{tSaude('health_index.relogio_privacidade')}</SectionTitle>
      <Group>
        <Line title={tSaude('health_index.relogio_3')} subtitle={connected ? tSaude('health_index.ligado', { v: sourcesText(hc.sources) || tSaude('health_index.health_connect') }) : hc.status === 'none' ? tSaude('health_index.so_app_android') : tSaude('health_index.ligar_pelo_health_connect')} onPress={() => go('health', 'relogio')}
          right={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: connected ? theme.accent : theme.line }} accessibilityLabel={connected ? tSaude('health_index.ligado_2') : tSaude('health_index.desligado')} />} />
        <Line title="Eu" subtitle={tSaude('health_index.visao_360_seus_dados')} onPress={() => go('health', 'eu')} />
        <Line last title={tSaude('health_index.privacidade')} subtitle={tSaude('health_index.usado_onde_fica_como')} onPress={() => go('health', 'privacidade')} />
      </Group>
      <T size={12} muted>{tSaude('health_index.informacao_geral_nao_substitui')}</T>
    </Screen>
  );
}

registerModule({
  id: 'health',
  en: { title: "Health", tagline: "Workouts, wellbeing, fasting and your watch in one summary" },
  title: 'Saúde',
  glyph: 'S',
  tagline: 'Treino, bem-estar, jejum e relógio num só resumo',
  order: 2,
  screens: { index: HealthHome, relogio: WatchScreen, eu: MeScreen, privacidade: PrivacyScreen },
  sources: [
    { name: 'Health Connect (Android Jetpack)', url: 'https://developer.android.com/health-and-fitness/health-connect', licence: 'Apache-2.0' },
  ],
});
