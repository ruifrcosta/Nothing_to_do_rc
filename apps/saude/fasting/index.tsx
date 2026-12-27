import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Dot, Loading, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { Group, Line, Stat } from '@nothing/services/productivity/shared';
import { Bars, DotRing } from '../wellbeing/charts';
import { WEEKDAY_ABBR, parseDay, todayKey, useSettings, waterGoalOf, waterOn } from '../wellbeing/store';
import { fmtMl, useWater } from '../wellbeing/water';
import { CoachScreen } from './coach';
import { STAGES, fmtClock, fmtHours, hoursBetween, localTips, mayOfferPlans, planOf, progressOf, stageIndex, stats, streak, week } from './logic';
import { CareScreen, FastingSettings, HistoryScreen, PlansScreen, SafetyScreen, StagesScreen } from './screens';
import { cancelFast, endFast, moveStart, startFast, useFasting } from './store';

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Relógio que avança enquanto há jejum em curso. */
export function useNow(active: boolean, ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [active, ms]);
  return now;
}

function FastingHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useFasting();
  const [settings] = useSettings();
  const { log, add } = useWater();
  const now = useNow(!!s.active);

  if (!s.ready) return <Screen title="Jejum"><Loading /></Screen>;
  if (!s.checked) return <SafetyScreen params={{}} />;
  if (!mayOfferPlans(s.flags)) return <CareScreen />;

  const plan = planOf(s.plan, s.customH);
  const a = s.active;
  const h = a ? hoursBetween(a.start, now) : 0;
  const f = a ? progressOf(a, now) : 0;
  const st = STAGES[stageIndex(h)];
  const goalAt = a ? a.start + a.targetH * 3600000 : 0;
  const reached = !!a && now >= goalAt;
  const st30 = stats(s.history, now);
  const wk = week(s.history, now);
  const waterGoal = waterGoalOf(settings);
  const water = waterOn(log, todayKey());
  const tip = localTips({ history: s.history, active: a, now, waterToday: water, waterGoal })[0];
  const fiveTwoToday = plan.id === '5:2' && s.fiveTwoDays.includes(new Date().getDay());

  const start = () => { startFast(); tap('success'); };
  const finish = () => {
    if (!a) return;
    const done = () => { endFast(); tap(reached ? 'success' : 'select'); };
    if (reached) { done(); return; }
    Alert.alert('Terminar o jejum?', `Faltam ${fmtHours(a.targetH - h)} para a meta. O jejum fica guardado como parcial.`, [
      { text: 'Continuar', style: 'cancel' }, { text: 'Terminar', onPress: done }, { text: 'Descartar', style: 'destructive', onPress: () => cancelFast() },
    ]);
  };

  return (
    <Screen title="Jejum" subtitle={`Plano ${plan.name}`} right={<Button kind="ghost" label="Ajustes" onPress={() => go('fasting', 'definicoes')} style={{ minHeight: 40 }} />}>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={f} size={260} dots={60} label={a ? `Jejum em curso: ${fmtHours(h)} de ${a.targetH} horas` : 'Sem jejum em curso'}>
          <T size={13} muted>{a ? (reached ? 'Meta cumprida' : 'Em jejum') : 'Pronto para começar'}</T>
          <Dot size={a ? 38 : 34} style={{ fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="none">{a ? fmtClock(now - a.start) : `${plan.fastHours} h`}</Dot>
          <T size={13} muted>{a ? `meta ${a.targetH} h, até às ${clock(goalAt)}` : plan.id === '5:2' ? '5:2, dois dias por semana' : `${plan.eatHours} h para refeições`}</T>
        </DotRing>
        {a && <T size={15} weight="600" style={{ marginTop: 14 }}>{st.title}</T>}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 18, alignSelf: 'stretch' }}>
          {a ? <Button kind="accent" label={reached ? 'Terminar jejum' : 'Terminar antes'} onPress={finish} style={{ flex: 1 }} />
            : <Button kind="accent" label="Começar jejum" onPress={start} style={{ flex: 1 }} />}
        </View>
        {a && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <T size={13} muted style={{ alignSelf: 'center' }}>{`Começou às ${clock(a.start)}`}</T>
            <Chip label="Mais cedo 30 min" onPress={() => moveStart(a.start - 30 * 60000)} />
            <Chip label="Mais tarde 15 min" onPress={() => moveStart(Math.min(Date.now(), a.start + 15 * 60000))} />
          </View>
        )}
        {fiveTwoToday && !a && <T size={13} muted style={{ marginTop: 10, textAlign: 'center' }}>Hoje é um dos seus dias de 5:2: cerca de um quarto da alimentação habitual.</T>}
      </Card>

      {a && (
        <Card onPress={() => go('fasting', 'fases')} accessibilityLabel={`Fase actual: ${st.title}`}>
          <T size={12} muted weight="600">{`Fase actual, desde as ${st.from} h`}</T>
          <T size={15} style={{ marginTop: 4, lineHeight: 23 }}>{st.text}</T>
          <T size={12} muted style={{ marginTop: 6 }}>Informação geral, não substitui aconselhamento médico.</T>
        </Card>
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Stat value={`${streak(s.history, now)} d`} label="sequência" accent />
        <Stat value={`${st30.completed}/${st30.count}`} label="cumpridos, 30 dias" />
        <Stat value={st30.count ? fmtHours(st30.avgH) : '0 h'} label="média" />
      </View>

      <SectionTitle>Últimos 7 dias</SectionTitle>
      <Bars data={wk.map((d) => ({ label: WEEKDAY_ABBR[parseDay(d.day).getDay()], value: d.hours, highlight: d.today }))} goal={plan.fastHours} format={(v) => fmtHours(v)} />
      <T size={12} muted>Horas do maior jejum terminado em cada dia. A linha marca a meta do plano.</T>

      {!!tip && (
        <Card onPress={() => go('fasting', 'treinador')} accessibilityLabel="Abrir o treinador">
          <T size={12} muted weight="600">Treinador</T>
          <T size={15} style={{ marginTop: 4, lineHeight: 23 }}>{tip}</T>
        </Card>
      )}

      <SectionTitle>Hoje</SectionTitle>
      <Group>
        <Line title="Água" subtitle={`${fmtMl(water)} de ${fmtMl(waterGoal)}. Água não quebra o jejum.`} onPress={() => go('wellbeing', 'agua')}
          right={<Chip label="+ 250 ml" onPress={() => { add(250); tap('light'); }} />} />
        <Line last title="Peso" subtitle="Registo partilhado com o Treino e o Health Connect" onPress={() => go('workout', 'progresso', { tab: 'corpo' })} />
      </Group>

      <SectionTitle>Mais</SectionTitle>
      <Group>
        <Line title="Planos" subtitle={`${plan.name}: ${plan.hint}`} onPress={() => go('fasting', 'planos')} />
        <Line title="Fases do jejum" subtitle="O que acontece no corpo, em termos gerais" onPress={() => go('fasting', 'fases')} />
        <Line title="Histórico" subtitle={s.history.length ? `${s.history.length} jejuns registados` : 'Ainda sem jejuns'} onPress={() => go('fasting', 'historico')} />
        <Line last title="Treinador" subtitle="Dicas e perguntas com o modelo local, sem internet" onPress={() => go('fasting', 'treinador')} />
      </Group>
      <T size={12} muted style={{ color: theme.muted }}>Informação geral, não substitui aconselhamento médico. Se sentir tonturas, fraqueza ou mal-estar, termine o jejum.</T>
    </Screen>
  );
}

function FastingCard() {
  const { go } = useNav();
  const s = useFasting();
  const now = useNow(!!s.active, 30000);
  if (!s.ready || !s.checked || !mayOfferPlans(s.flags)) return null;
  const a = s.active;
  return (
    <Card onPress={() => go('fasting')}>
      <T size={12} muted weight="600">Jejum</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{a ? fmtHours(hoursBetween(a.start, now)) : `Plano ${planOf(s.plan, s.customH).name}`}</Dot>
      <T size={13} muted>{a ? `Meta ${a.targetH} h` : 'Toque para começar'}</T>
    </Card>
  );
}

registerModule({
  id: 'fasting',
  title: 'Jejum',
  glyph: 'J',
  tagline: 'Jejum intermitente com planos, fases e treinador local',
  order: 10,
  screens: {
    index: FastingHome, planos: PlansScreen, fases: StagesScreen, historico: HistoryScreen, treinador: CoachScreen,
    definicoes: FastingSettings, seguranca: SafetyScreen,
  },
  HomeCard: FastingCard,
  sources: [
    { name: 'Fastic (só ideias de funcionalidades; nenhum texto, marca ou imagem usados)', url: 'https://fastic.com', licence: 'Referência; código e textos próprios do NOTHING' },
  ],
});
