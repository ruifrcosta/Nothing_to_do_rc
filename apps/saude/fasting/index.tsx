import React, { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { hasModule, registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { Button, Card, Chip, Dot, ESPACO, Loading, Screen, SectionTitle, T, tap, alerta } from '@nothing/ui/componentes';
import { Group, Line, Stat } from '@nothing/services/productivity/shared';
import { learnFrom } from '@nothing/services/ai';
import { Bars } from '../wellbeing/charts';
import { WEEKDAY_ABBR, parseDay } from '../wellbeing/store';
import { fmtMl } from '../wellbeing/water';
import { CoachScreen } from './coach';
import { useAfterFirstPaint, useKcal, useNow, useWaterToday } from './hooks';
import {
  daySeries, fastPoints, fmtClock, fmtHours, fmtWhen, isComplete, levelOf, mayOfferPlans, mayShowPoints, planOf, pointsBetween, pointsByDay,
  ruleInsights, snapshot, stats, streak, suggestWindow, totalPoints, dayKey, shiftDay, type Fast,
} from './logic';
import { askPermission, permission } from './notify';
import { CareScreen, FastingSettings, HistoryScreen, PlansScreen, PointsScreen, SafetyScreen, StagesScreen } from './screens';
import { cancelFast, endFast, ensureFasting, moveStart, resyncNotifications, setPrefs, startFast, useFasting, type FastingState } from './store';
import { Meter, StageRing, StartTimeSheet } from './ui';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';

export { useNow } from './hooks';

function FastingHome() {
  const { go } = useNav();
  const s = useFasting();
  const water = useWaterToday();
  // O ecrã inteiro só muda ao minuto; o relógio ao segundo vive no cartão do anel (LiveCard).
  const now = useNow(!!s.active, 60000);
  const rest = useAfterFirstPaint();
  const [editStart, setEditStart] = useState<null | 'move' | 'new'>(null);
  const [saved, setSaved] = useState<Fast | null>(null);
  const plan = useMemo(() => planOf(s.plan, s.customH), [s.plan, s.customH]);

  if (!s.ready) return <Screen title="Jejum"><Loading label="A abrir o jejum" /></Screen>;
  if (!s.checked) return <SafetyScreen params={{}} />;
  if (!mayOfferPlans(s.flags)) return <CareScreen />;

  const a = s.active;
  const sn = a ? snapshot(a, now) : null;
  const showPoints = mayShowPoints(s.flags, s.prefs.points);

  /** Explica os avisos antes de pedir a autorização do sistema, só na primeira vez. */
  const maybeAskNotifs = async () => {
    if (s.prefs.notifAsked || (!s.prefs.stageNotifs && !s.prefs.goalNotif) || Platform.OS === 'web') return;
    const p = await permission();
    if (p === 'granted' || p === 'unavailable') { setPrefs({ notifAsked: true }); return; }
    alerta(
      'Avisos das fases',
      'O Jejum pode avisar quando entra numa nova fase e quando chega à meta. Os avisos são preparados no telefone, sem internet, e pode desligá-los nas definições do Jejum.',
      [
        { text: 'Agora não', style: 'cancel', onPress: () => setPrefs({ notifAsked: true }) },
        { text: 'Permitir', onPress: async () => { setPrefs({ notifAsked: true }); if ((await askPermission()) === 'granted') resyncNotifications(); } },
      ],
    );
  };

  const start = (at?: number) => { setSaved(null); startFast(at); tap('success'); maybeAskNotifs(); };
  const finish = () => {
    if (!a) return;
    const live = snapshot(a, Date.now());
    const done = () => {
      const f = endFast();
      if (!f) return;
      setSaved(f);
      tap(isComplete(f) ? 'success' : 'select');
      if (isComplete(f)) learnFrom('saude', 'lido', `jejum ${f.plan}`, ['jejum']).catch(() => {});
    };
    if (live.reached) { done(); return; }
    alerta('Terminar o jejum?', `Fez ${fmtHours(live.elapsedH)}. O jejum fica guardado com as horas feitas. Terminar antes da meta é sempre uma opção válida.`, [
      { text: 'Continuar', style: 'cancel' }, { text: 'Terminar', onPress: done }, { text: 'Descartar', style: 'destructive', onPress: () => cancelFast() },
    ]);
  };
  const addWater = () => { water.add(250); tap(water.today < water.goal && water.today + 250 >= water.goal ? 'success' : 'light'); };

  return (
    <Screen title="Jejum" subtitle={`Plano ${plan.name}`} right={<AccaoTopo icon="ajustes" label="Ajustes do jejum" onPress={() => go('fasting', 'definicoes')} />}>
      {saved && !a && (
        <Card style={{ gap: ESPACO.s }}>
          <T size="legenda" muted weight="600">Jejum guardado</T>
          <T size="corpo" style={{ lineHeight: 23 }}>
            {`${fmtHours((saved.end - saved.start) / 3600000)} de jejum${isComplete(saved) ? ', meta cumprida.' : '.'}${showPoints && fastPoints(saved) > 0 ? ` Mais ${fastPoints(saved)} pontos.` : ''}`}
          </T>
          <T size="nota" muted>Termine com uma refeição equilibrada e sem pressa.</T>
        </Card>
      )}

      <LiveCard active={a} plan={plan} fiveTwoToday={plan.id === '5:2' && s.fiveTwoDays.includes(new Date(now).getDay())}
        window={!a ? suggestWindow(s.history, plan, now, a) : null}
        onStart={() => start()} onFinish={finish} onEditStart={() => setEditStart(a ? 'move' : 'new')} onWater={addWater} />

      {a && sn && (
        <Card onPress={() => go('fasting', 'fases')} accessibilityLabel={`Fase actual: ${sn.stage.title}. Ver todas as fases`} style={{ gap: ESPACO.s }}>
          <T size="legenda" muted weight="600">{`Fase actual, desde as ${sn.stage.from} horas`}</T>
          <Dot size={22}>{sn.stage.title}</Dot>
          <T size="apoio" style={{ lineHeight: 22 }} numberOfLines={4}>{sn.stage.text}</T>
          <T size="nota" muted style={{ lineHeight: 19 }}>{sn.stage.tip}</T>
          {/* A fase seguinte só aparece se couber na meta: a app não incentiva prolongar o jejum. */}
          {sn.next && sn.nextAt && sn.next.from <= a.targetH && (
            <T size="nota" muted>{`Fase seguinte: ${sn.next.title.toLowerCase()}, ${fmtWhen(sn.nextAt, now)}.`}</T>
          )}
        </Card>
      )}

      {rest ? <FastingRest s={s} water={water} plan={plan} now={now} showPoints={showPoints} onWater={addWater} /> : <View style={{ height: 480 }} />}

      <StartTimeSheet visible={editStart !== null} initial={editStart === 'move' && a ? a.start : Date.now() - 3600000}
        title={editStart === 'move' ? 'Hora de início do jejum' : 'Quando começou o jejum?'}
        onClose={() => setEditStart(null)}
        onPick={(ms) => { if (editStart === 'move') moveStart(ms); else start(ms); }} />
    </Screen>
  );
}

/** Anel, relógio e botão principal: a única parte que muda a cada segundo. */
const LiveCard = React.memo(function LiveCard({ active: a, plan, fiveTwoToday, window: win, onStart, onFinish, onEditStart, onWater }: {
  active: FastingState['active']; plan: ReturnType<typeof planOf>; fiveTwoToday: boolean; window: { start: number; end: number } | null;
  onStart: () => void; onFinish: () => void; onEditStart: () => void; onWater: () => void;
}) {
  const now = useNow(!!a);
  const sn = a ? snapshot(a, now) : null;
  return (
    <Card style={{ alignItems: 'center', paddingVertical: ESPACO.xl }}>
      <StageRing value={sn ? sn.fraction : 0} targetH={a ? a.targetH : plan.fastHours}
        label={sn ? `Jejum em curso: ${fmtHours(sn.elapsedH)} de ${a!.targetH} horas, fase ${sn.stage.title}` : 'Sem jejum em curso'}>
        <T size="nota" muted>{sn ? (sn.reached ? 'Meta cumprida' : sn.stage.title) : 'Pronto para começar'}</T>
        <Dot size={sn ? 38 : 34} style={{ fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="none">{a ? fmtClock(now - a.start) : `${plan.fastHours} h`}</Dot>
        <T size="nota" muted>{sn ? (sn.reached ? `mais ${fmtHours(sn.elapsedH - a!.targetH)} além da meta` : `faltam ${fmtHours(sn.remainingH)}`) : plan.id === '5:2' ? '5:2, dois dias por semana' : `${plan.eatHours} h para refeições`}</T>
      </StageRing>

      {a && sn && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: ESPACO.l, paddingHorizontal: ESPACO.xs }}>
          <View style={{ flex: 1 }}><T size="legenda" muted>Início</T><T size="apoio" weight="600">{fmtWhen(a.start, now)}</T></View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}><T size="legenda" muted>Meta</T><T size="apoio" weight="600">{fmtWhen(sn.goalAt, now)}</T></View>
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: ESPACO.s, marginTop: ESPACO.l, alignSelf: 'stretch' }}>
        {a ? <Button kind="accent" label={sn?.reached ? 'Terminar jejum' : 'Terminar antes'} onPress={onFinish} style={{ flex: 1 }} />
          : <Button kind="accent" label="Começar agora" onPress={onStart} style={{ flex: 1 }} />}
      </View>
      <View style={{ flexDirection: 'row', gap: ESPACO.s, marginTop: ESPACO.m, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Chip label={a ? 'Editar início' : 'Já comecei mais cedo'} onPress={onEditStart} />
        <Chip label="Água + 250 ml" onPress={onWater} />
      </View>
      {fiveTwoToday && !a && <T size="nota" muted style={{ marginTop: ESPACO.m, textAlign: 'center' }}>Hoje é um dos seus dias de 5:2: cerca de um quarto da alimentação habitual.</T>}
      {!a && win && (
        <T size="nota" muted style={{ marginTop: ESPACO.m, textAlign: 'center' }}>{`Próxima janela sugerida: ${fmtWhen(win.start, now)} até ${fmtWhen(win.end, now)}.`}</T>
      )}
    </Card>
  );
});

/**
 * O resto do ecrã (hoje, pontos, gráfico, análise, mais), desenhado depois do primeiro fotograma.
 * As calorias abrem aqui o diário em SQLite, para não atrasarem a abertura do Jejum.
 */
const FastingRest = React.memo(function FastingRest({ s, water, plan, now, showPoints, onWater }: {
  s: FastingState; water: ReturnType<typeof useWaterToday>; plan: ReturnType<typeof planOf>; now: number; showPoints: boolean; onWater: () => void;
}) {
  const { go } = useNav();
  const kcal = useKcal();
  const a = s.active;
  const day = dayKey(now);
  const dayPoints = useMemo(() => pointsByDay(s.history, water.log, water.goal), [s.history, water.log, water.goal]);
  const st30 = useMemo(() => stats(s.history, now), [s.history, now]);
  const series = useMemo(() => daySeries(s.history, now, 7, a), [s.history, now, a]);
  const bars = useMemo(() => series.map((d) => ({ label: WEEKDAY_ABBR[parseDay(d.day).getDay()], value: d.hours, highlight: d.today })), [series]);
  const insight = useMemo(
    () => (s.insight?.day === day ? s.insight.text : ruleInsights({ history: s.history, now, water: water.log, waterGoal: water.goal, targetH: plan.fastHours })[0]?.text),
    [s.insight, day, s.history, now, water.log, water.goal, plan.fastHours],
  );
  const total = totalPoints(dayPoints);
  const lv = levelOf(total);
  const weekPts = pointsBetween(dayPoints, shiftDay(day, 6), day);
  const seq = useMemo(() => streak(s.history, now), [s.history, now]);

  return (
    <>
      <SectionTitle>Hoje</SectionTitle>
      <Group>
        <Line title="Água" subtitle={`${fmtMl(water.today)} de ${fmtMl(water.goal)}. Água não quebra o jejum.`} onPress={() => go('wellbeing', 'agua')}
          right={<Chip label="+ 250 ml" onPress={onWater} />} />
        {kcal.today !== null && (
          <Line title="Calorias" subtitle={`Cerca de ${kcal.today} kcal em ${kcal.mealsToday} ${kcal.mealsToday === 1 ? 'refeição' : 'refeições'}, no diário das Calorias`} onPress={() => go('calories')} />
        )}
        <Line last title="Peso" subtitle="Registo partilhado com o Treino e o Health Connect" onPress={hasModule('workout') ? () => go('workout', 'progresso', { tab: 'corpo' }) : undefined} />
      </Group>

      {showPoints && (
        <Card onPress={() => go('fasting', 'pontos')} accessibilityLabel={`Nível ${lv.level.name}, ${total} pontos. Ver pontos`} style={{ gap: ESPACO.m }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View>
              <T size="legenda" muted weight="600">Nível</T>
              <Dot size={24}>{lv.level.name}</Dot>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T size="apoio" weight="600">{`${total} pontos`}</T>
              <T size="legenda" muted>{`${weekPts} nos últimos 7 dias`}</T>
            </View>
          </View>
          <Meter value={lv.fraction} label={lv.next ? `Faltam ${lv.toNext} pontos para ${lv.next.name}` : 'Nível máximo'} />
          <T size="legenda" muted>{lv.next ? `Faltam ${lv.toNext} pontos para ${lv.next.name}.` : 'Chegou ao nível mais alto.'}</T>
        </Card>
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: ESPACO.xs }}>
        {showPoints && <Stat value={`${seq} d`} label="sequência" accent />}
        <Stat value={`${st30.completed}/${st30.count}`} label="cumpridos, 30 dias" />
        <Stat value={st30.count ? fmtHours(st30.avgH) : '0 h'} label="média" />
      </View>

      <SectionTitle action={<Button kind="text" size="s" label="Gráficos" onPress={() => go('fasting', 'historico')} />}>Últimos 7 dias</SectionTitle>
      <Bars data={bars} goal={plan.fastHours} format={(v) => fmtHours(v)} />
      <T size="legenda" muted>Horas do maior jejum terminado em cada dia; hoje inclui o jejum em curso. A linha marca a meta do plano.</T>

      {!!insight && (
        <Card onPress={() => go('fasting', 'treinador')} accessibilityLabel="Abrir Perguntar ao FDAIE">
          <T size="legenda" muted weight="600">{s.insight?.day === day ? 'Análise do FDAIE' : 'Análise do seu histórico'}</T>
          <T size="apoio" style={{ marginTop: ESPACO.xs, lineHeight: 22 }}>{insight}</T>
        </Card>
      )}

      <SectionTitle>Mais</SectionTitle>
      <Group>
        <Line title="Perguntar ao FDAIE" subtitle="Perguntas sobre o jejum em curso, com o modelo local, sem internet" onPress={() => go('fasting', 'treinador')} />
        <Line title="Fases do jejum" subtitle="O que acontece no corpo, em termos gerais" onPress={() => go('fasting', 'fases')} />
        <Line title="Histórico e gráficos" subtitle={s.history.length ? `${s.history.length} jejuns registados` : 'Ainda sem jejuns'} onPress={() => go('fasting', 'historico')} />
        {showPoints && <Line title="Pontos e nível" subtitle="Resumo da semana e como se ganham pontos" onPress={() => go('fasting', 'pontos')} />}
        <Line last title="Planos" subtitle={`${plan.name}: ${plan.hint}`} onPress={() => go('fasting', 'planos')} />
      </Group>
      <T size="legenda" muted>Informação geral, não substitui aconselhamento médico. Se sentir tonturas, fraqueza ou mal-estar, termine o jejum.</T>
    </>
  );
});

/** Cartão do ecrã inicial: horas, fase actual e o que falta. */
function FastingCard() {
  const { go } = useNav();
  const s = useFasting();
  const now = useNow(!!s.active, 30000);
  if (!s.ready || !s.checked || !mayOfferPlans(s.flags)) return null;
  const a = s.active;
  const sn = a ? snapshot(a, now) : null;
  return (
    <Card onPress={() => go('fasting')}>
      <T size={12} muted weight="600">Jejum</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{sn ? fmtHours(sn.elapsedH) : `Plano ${planOf(s.plan, s.customH).name}`}</Dot>
      <T size={13} muted numberOfLines={1}>{sn ? (sn.reached ? `Meta cumprida, ${sn.stage.title.toLowerCase()}` : `${sn.stage.title}, faltam ${fmtHours(sn.remainingH)}`) : 'Toque para começar'}</T>
    </Card>
  );
}

registerModule({
  id: 'fasting',
  title: 'Jejum',
  glyph: 'J',
  tagline: 'Jejum intermitente com fases, avisos, gráficos e o FDAIE local',
  order: 10,
  screens: {
    index: FastingHome, planos: PlansScreen, fases: StagesScreen, historico: HistoryScreen, treinador: CoachScreen,
    definicoes: FastingSettings, seguranca: SafetyScreen, pontos: PointsScreen,
  },
  HomeCard: FastingCard,
  sources: [
    { name: 'Fastic (só ideias de funcionalidades; nenhum texto, marca ou imagem usados)', url: 'https://fastic.com', licence: 'Referência; código e textos próprios do FDAIE' },
  ],
});

// Lê o estado do Jejum logo que o pacote fica livre, para o ecrã abrir já com os dados (sem passar pelo "a abrir").
if (process.env.NODE_ENV !== 'test') setTimeout(() => { ensureFasting(); }, 1500);
