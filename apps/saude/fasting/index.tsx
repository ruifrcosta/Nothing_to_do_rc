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
import { tSaude } from '../i18n';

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

  if (!s.ready) return <Screen title={tSaude('fasting_index.jejum')}><Loading label={tSaude('fasting_index.abrir_jejum')} /></Screen>;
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
      tSaude('fasting_index.avisos_fases'),
      tSaude('fasting_index.jejum_pode_avisar_quando'),
      [
        { text: tSaude('fasting_index.agora_nao'), style: 'cancel', onPress: () => setPrefs({ notifAsked: true }) },
        { text: tSaude('fasting_index.permitir'), onPress: async () => { setPrefs({ notifAsked: true }); if ((await askPermission()) === 'granted') resyncNotifications(); } },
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
    alerta(tSaude('fasting_index.terminar_jejum'), tSaude('fasting_index.fez_jejum_fica_guardado', { v: fmtHours(live.elapsedH) }), [
      { text: tSaude('fasting_index.continuar'), style: 'cancel' }, { text: tSaude('fasting_index.terminar'), onPress: done }, { text: tSaude('fasting_index.descartar'), style: 'destructive', onPress: () => cancelFast() },
    ]);
  };
  const addWater = () => { water.add(250); tap(water.today < water.goal && water.today + 250 >= water.goal ? 'success' : 'light'); };

  return (
    <Screen title={tSaude('fasting_index.jejum')} subtitle={tSaude('fasting_index.plano', { planName: plan.name })} right={<AccaoTopo icon="ajustes" label={tSaude('fasting_index.ajustes_jejum')} onPress={() => go('fasting', 'definicoes')} />}>
      {saved && !a && (
        <Card style={{ gap: ESPACO.s }}>
          <T size="legenda" muted weight="600">{tSaude('fasting_index.jejum_guardado')}</T>
          <T size="corpo" style={{ lineHeight: 23 }}>
            {tSaude('fasting_index.jejum_2', { v: fmtHours((saved.end - saved.start) / 3600000), v2: isComplete(saved) ? tSaude('fasting_index.meta_cumprida') : '.', v3: showPoints && fastPoints(saved) > 0 ? tSaude('fasting_index.mais_pontos', { v: fastPoints(saved) }) : '' })}
          </T>
          <T size="nota" muted>{tSaude('fasting_index.termine_refeicao_equilibrada_sem')}</T>
        </Card>
      )}

      <LiveCard active={a} plan={plan} fiveTwoToday={plan.id === '5:2' && s.fiveTwoDays.includes(new Date(now).getDay())}
        window={!a ? suggestWindow(s.history, plan, now, a) : null}
        onStart={() => start()} onFinish={finish} onEditStart={() => setEditStart(a ? 'move' : 'new')} onWater={addWater} />

      {a && sn && (
        <Card onPress={() => go('fasting', 'fases')} accessibilityLabel={tSaude('fasting_index.fase_actual_ver_todas', { stageTitle: sn.stage.title })} style={{ gap: ESPACO.s }}>
          <T size="legenda" muted weight="600">{tSaude('fasting_index.fase_actual_desde_horas', { from: sn.stage.from })}</T>
          <Dot size={22}>{sn.stage.title}</Dot>
          <T size="apoio" style={{ lineHeight: 22 }} numberOfLines={4}>{sn.stage.text}</T>
          <T size="nota" muted style={{ lineHeight: 19 }}>{sn.stage.tip}</T>
          {/* A fase seguinte só aparece se couber na meta: a app não incentiva prolongar o jejum. */}
          {sn.next && sn.nextAt && sn.next.from <= a.targetH && (
            <T size="nota" muted>{tSaude('fasting_index.fase_seguinte', { title: sn.next.title.toLowerCase(), v: fmtWhen(sn.nextAt, now) })}</T>
          )}
        </Card>
      )}

      {rest ? <FastingRest s={s} water={water} plan={plan} now={now} showPoints={showPoints} onWater={addWater} /> : <View style={{ height: 480 }} />}

      <StartTimeSheet visible={editStart !== null} initial={editStart === 'move' && a ? a.start : Date.now() - 3600000}
        title={editStart === 'move' ? tSaude('fasting_index.hora_inicio_jejum') : tSaude('fasting_index.quando_comecou_jejum')}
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
        label={sn ? tSaude('fasting_index.jejum_curso_horas_fase', { v: fmtHours(sn.elapsedH), targetH: a!.targetH, stageTitle: sn.stage.title }) : tSaude('fasting_index.sem_jejum_curso')}>
        <T size="nota" muted>{sn ? (sn.reached ? tSaude('fasting_index.meta_cumprida_2') : sn.stage.title) : tSaude('fasting_index.pronto_comecar')}</T>
        <Dot size={sn ? 38 : 34} style={{ fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="none">{a ? fmtClock(now - a.start) : `${plan.fastHours} h`}</Dot>
        <T size="nota" muted>{sn ? (sn.reached ? tSaude('fasting_index.mais_alem_meta', { v: fmtHours(sn.elapsedH - a!.targetH) }) : `faltam ${fmtHours(sn.remainingH)}`) : plan.id === '5:2' ? tSaude('fasting_index.5_2_dois_dias') : tSaude('fasting_index.h_refeicoes', { eatHours: plan.eatHours })}</T>
      </StageRing>

      {a && sn && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: ESPACO.l, paddingHorizontal: ESPACO.xs }}>
          <View style={{ flex: 1 }}><T size="legenda" muted>{tSaude('fasting_index.inicio')}</T><T size="apoio" weight="600">{fmtWhen(a.start, now)}</T></View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}><T size="legenda" muted>{tSaude('fasting_index.meta')}</T><T size="apoio" weight="600">{fmtWhen(sn.goalAt, now)}</T></View>
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: ESPACO.s, marginTop: ESPACO.l, alignSelf: 'stretch' }}>
        {a ? <Button kind="accent" label={sn?.reached ? tSaude('fasting_index.terminar_jejum_2') : tSaude('fasting_index.terminar_antes')} onPress={onFinish} style={{ flex: 1 }} />
          : <Button kind="accent" label={tSaude('fasting_index.comecar_agora')} onPress={onStart} style={{ flex: 1 }} />}
      </View>
      <View style={{ flexDirection: 'row', gap: ESPACO.s, marginTop: ESPACO.m, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Chip label={a ? tSaude('fasting_index.editar_inicio') : tSaude('fasting_index.ja_comecei_mais_cedo')} onPress={onEditStart} />
        <Chip label={tSaude('fasting_index.agua_250_ml')} onPress={onWater} />
      </View>
      {fiveTwoToday && !a && <T size="nota" muted style={{ marginTop: ESPACO.m, textAlign: 'center' }}>{tSaude('fasting_index.hoje_seus_dias_5')}</T>}
      {!a && win && (
        <T size="nota" muted style={{ marginTop: ESPACO.m, textAlign: 'center' }}>{tSaude('fasting_index.proxima_janela_sugerida_ate', { v: fmtWhen(win.start, now), v2: fmtWhen(win.end, now) })}</T>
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
      <SectionTitle>{tSaude('fasting_index.hoje')}</SectionTitle>
      <Group>
        <Line title={tSaude('fasting_index.agua')} subtitle={tSaude('fasting_index.agua_nao_quebra_jejum', { v: fmtMl(water.today), v2: fmtMl(water.goal) })} onPress={() => go('wellbeing', 'agua')}
          right={<Chip label={tSaude('fasting_index.250_ml')} onPress={onWater} />} />
        {kcal.today !== null && (
          <Line title={tSaude('fasting_index.calorias')} subtitle={tSaude('fasting_index.cerca_kcal_diario_calorias', { today: kcal.today, mealsToday: kcal.mealsToday, v: kcal.mealsToday === 1 ? tSaude('fasting_index.refeicao') : tSaude('fasting_index.refeicoes') })} onPress={() => go('calories')} />
        )}
        <Line last title={tSaude('fasting_index.peso')} subtitle={tSaude('fasting_index.registo_partilhado_treino_health')} onPress={hasModule('workout') ? () => go('workout', 'progresso', { tab: 'corpo' }) : undefined} />
      </Group>

      {showPoints && (
        <Card onPress={() => go('fasting', 'pontos')} accessibilityLabel={tSaude('fasting_index.nivel_pontos_ver_pontos', { levelName: lv.level.name, total })} style={{ gap: ESPACO.m }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View>
              <T size="legenda" muted weight="600">{tSaude('fasting_index.nivel')}</T>
              <Dot size={24}>{lv.level.name}</Dot>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T size="apoio" weight="600">{`${total} pontos`}</T>
              <T size="legenda" muted>{tSaude('fasting_index.nos_ultimos_7_dias', { weekPts })}</T>
            </View>
          </View>
          <Meter value={lv.fraction} label={lv.next ? tSaude('fasting_index.faltam_pontos', { toNext: lv.toNext, nextName: lv.next.name }) : tSaude('fasting_index.nivel_maximo')} />
          <T size="legenda" muted>{lv.next ? tSaude('fasting_index.faltam_pontos_2', { toNext: lv.toNext, nextName: lv.next.name }) : tSaude('fasting_index.chegou_ao_nivel_mais')}</T>
        </Card>
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: ESPACO.xs }}>
        {showPoints && <Stat value={`${seq} d`} label={tSaude('fasting_index.sequencia')} accent />}
        <Stat value={`${st30.completed}/${st30.count}`} label={tSaude('fasting_index.cumpridos_30_dias')} />
        <Stat value={st30.count ? fmtHours(st30.avgH) : '0 h'} label={tSaude('fasting_index.media')} />
      </View>

      <SectionTitle action={<Button kind="text" size="s" label={tSaude('fasting_index.graficos')} onPress={() => go('fasting', 'historico')} />}>{tSaude('fasting_index.ultimos_7_dias')}</SectionTitle>
      <Bars data={bars} goal={plan.fastHours} format={(v) => fmtHours(v)} />
      <T size="legenda" muted>{tSaude('fasting_index.horas_maior_jejum_terminado')}</T>

      {!!insight && (
        <Card onPress={() => go('fasting', 'treinador')} accessibilityLabel={tSaude('fasting_index.abrir_perguntar_ao_fdaie')}>
          <T size="legenda" muted weight="600">{s.insight?.day === day ? tSaude('fasting_index.analise_fdaie') : tSaude('fasting_index.analise_seu_historico')}</T>
          <T size="apoio" style={{ marginTop: ESPACO.xs, lineHeight: 22 }}>{insight}</T>
        </Card>
      )}

      <SectionTitle>{tSaude('fasting_index.mais')}</SectionTitle>
      <Group>
        <Line title={tSaude('fasting_index.perguntar_ao_fdaie')} subtitle={tSaude('fasting_index.perguntas_sobre_jejum_curso')} onPress={() => go('fasting', 'treinador')} />
        <Line title={tSaude('fasting_index.fases_jejum')} subtitle={tSaude('fasting_index.acontece_corpo_termos_gerais')} onPress={() => go('fasting', 'fases')} />
        <Line title={tSaude('fasting_index.historico_graficos')} subtitle={s.history.length ? tSaude('fasting_index.jejuns_registados', { historyLength: s.history.length }) : tSaude('fasting_index.ainda_sem_jejuns')} onPress={() => go('fasting', 'historico')} />
        {showPoints && <Line title={tSaude('fasting_index.pontos_nivel')} subtitle={tSaude('fasting_index.resumo_semana_como_ganham')} onPress={() => go('fasting', 'pontos')} />}
        <Line last title={tSaude('fasting_index.planos')} subtitle={`${plan.name}: ${plan.hint}`} onPress={() => go('fasting', 'planos')} />
      </Group>
      <T size="legenda" muted>{tSaude('fasting_index.informacao_geral_nao_substitui')}</T>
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
      <T size={12} muted weight="600">{tSaude('fasting_index.jejum')}</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{sn ? fmtHours(sn.elapsedH) : tSaude('fasting_index.plano_2', { name: planOf(s.plan, s.customH).name })}</Dot>
      <T size={13} muted numberOfLines={1}>{sn ? (sn.reached ? tSaude('fasting_index.meta_cumprida_3', { title: sn.stage.title.toLowerCase() }) : tSaude('fasting_index.faltam', { stageTitle: sn.stage.title, v: fmtHours(sn.remainingH) })) : tSaude('fasting_index.toque_comecar')}</T>
    </Card>
  );
}

registerModule({
  id: 'fasting',
  en: { title: "Fasting", tagline: "Intermittent fasting with phases, reminders, charts and FDAIE on the phone" },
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
