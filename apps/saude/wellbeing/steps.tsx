import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform, View } from 'react-native';
import { Ponto, type StepInfo, type StepRead } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, CountUp, Dot, Loading, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { Bars, DotRing, Stepper } from './charts';
import { WEEKDAY_ABBR, addDays, dayKey, fmtInt, pad2, saveStepsHistory, useSettings } from './store';
import { useNav } from '@nothing/core/nav';
import { isConnected, useHealth } from '../health/connect';
import { bestSteps, sourcesText } from '../health/sources';
import { tSaude } from '../i18n';

export type StepsState = { status: 'loading' | 'ok' | 'none' | 'permission' | 'unsupported' | 'error'; info: StepInfo | null; read: StepRead | null };

/** Pede a autorização de actividade física (Android 10 ou superior). */
export async function requestStepPermission(): Promise<'granted' | 'denied' | 'blocked'> {
  if (Platform.OS !== 'android') return 'denied';
  if (Number(Platform.Version) < 29) return 'granted';
  try {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION);
    return r === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
  } catch {
    return 'denied';
  }
}

/** Leitura dos passos de hoje. live liga o detector (telefones sem contador) e relê a cada 10 segundos. */
export function useSteps(live = false) {
  const [state, setState] = useState<StepsState>({ status: 'loading', info: null, read: null });
  const refresh = useCallback(async () => {
    if (!Ponto?.stepInfo || !Ponto?.stepsToday) { setState({ status: 'unsupported', info: null, read: null }); return; }
    try {
      const info = Ponto.stepInfo();
      if (!info.counter && !info.detector) { setState({ status: 'none', info, read: null }); return; }
      if (info.permission === 'denied') { setState({ status: 'permission', info, read: null }); return; }
      const read = await Ponto.stepsToday();
      saveStepsHistory(read.history);
      setState({ status: read.mode === 'permission' ? 'permission' : read.mode === 'none' ? 'none' : 'ok', info, read });
    } catch {
      setState((s) => ({ ...s, status: 'error' }));
    }
  }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    let t: ReturnType<typeof setInterval> | null = null;
    if (live) t = setInterval(refresh, 10000);
    return () => { sub.remove(); if (t) clearInterval(t); };
  }, [refresh, live]);
  // Sem contador, o detector só conta enquanto este ecrã estiver aberto.
  useEffect(() => {
    if (!live || state.info?.counter || !state.info?.detector || state.status !== 'ok') return;
    try { Ponto?.startStepDetector?.(); } catch {}
    return () => { try { Ponto?.stopStepDetector?.(); } catch {} };
  }, [live, state.info?.counter, state.info?.detector, state.status]);
  return { ...state, refresh };
}

/** Passos: anel do dia, meta, barras da semana e estado claro do sensor e da autorização. */
export function StepsScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const [settings, patch] = useSettings();
  const steps = useSteps(true);
  const hc = useHealth();
  const watchToday = hc.days[dayKey(new Date())]?.steps ?? 0;
  const [blocked, setBlocked] = useState(false);
  const goal = settings.stepGoal;
  const best = bestSteps(steps.status === 'ok' ? steps.read?.steps : 0, watchToday);
  const today = best.steps;
  const showRing = steps.status === 'ok' || watchToday > 0;

  const ask = async () => {
    const r = await requestStepPermission();
    if (r === 'blocked') setBlocked(true);
    steps.refresh();
  };

  const hist = steps.read?.history ?? {};
  const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
  const bars = days.map((d, i) => ({ label: WEEKDAY_ABBR[d.getDay()], value: i === 6 ? today : Math.max(hist[dayKey(d)] ?? 0, hc.days[dayKey(d)]?.steps ?? 0), highlight: i === 6 }));
  const withData = bars.filter((b) => b.value > 0);
  const avg = withData.length ? withData.reduce((a, b) => a + b.value, 0) / withData.length : 0;
  const since = steps.read?.since ? new Date(steps.read.since) : null;
  const partial = since && (since.getHours() > 0 || since.getMinutes() > 0) && dayKey(since) === dayKey(new Date());

  let body: React.ReactNode = null;
  if (steps.status === 'loading' && !showRing) body = <Loading label={tSaude('wellbeing_steps.ler_sensor_passos')} />;
  else if (steps.status === 'unsupported' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>{tSaude('wellbeing_steps.so_telefone_android')}</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>{tSaude('wellbeing_steps.contagem_passos_usa_sensor')}</T>
      </Card>
    );
  } else if (steps.status === 'none' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>{tSaude('wellbeing_steps.sem_sensor_passos')}</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>{tSaude('wellbeing_steps.este_telefone_nao_tem')}</T>
      </Card>
    );
  } else if (steps.status === 'permission' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>{tSaude('wellbeing_steps.falta_autorizacao')}</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>
          {blocked ? tSaude('wellbeing_steps.android_ja_nao_mostra') : tSaude('wellbeing_steps.ler_passos_android_pede')}
        </T>
        <Button kind="accent" label={blocked ? tSaude('wellbeing_steps.abrir_definicoes_app') : tSaude('wellbeing_steps.dar_autorizacao')} onPress={() => (blocked ? Linking.openSettings().catch(() => {}) : ask())} style={{ marginTop: 16 }} />
      </Card>
    );
  } else if (steps.status === 'error' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>{tSaude('wellbeing_steps.leitura_falhou')}</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>{tSaude('wellbeing_steps.sensor_passos_nao_respondeu')}</T>
        <Button label={tSaude('wellbeing_steps.tentar_novo')} onPress={steps.refresh} style={{ marginTop: 16 }} />
      </Card>
    );
  } else {
    body = (
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={goal ? today / goal : 0} size={210} label={tSaude('wellbeing_steps.passos', { v: fmtInt(today), v2: fmtInt(goal) })}>
          <CountUp value={today} dot size={36} />
          <T muted size={13}>{tSaude('wellbeing_steps.passos_2', { v: fmtInt(goal) })}</T>
        </DotRing>
        <T size={14} muted style={{ marginTop: 12, textAlign: 'center' }}>
          {today >= goal ? tSaude('wellbeing_steps.meta_hoje_cumprida') : tSaude('wellbeing_steps.faltam_passos', { v: fmtInt(goal - today) })}
          {best.from === 'relógio' ? tSaude('wellbeing_steps.contagem_relogio', { v: sourcesText(hc.sources) || tSaude('wellbeing_steps.health_connect') }) : partial && since ? tSaude('wellbeing_steps.contar_desde', { v: pad2(since.getHours()), v2: pad2(since.getMinutes()) }) : ''}
        </T>
        {best.from === 'telefone' && steps.read?.mode === 'detector' && <T size={13} style={{ marginTop: 8, textAlign: 'center', color: theme.accent }}>{tSaude('wellbeing_steps.este_telefone_so_tem')}</T>}
        {best.from === 'telefone' && steps.read?.mode === 'stale' && <T size={13} muted style={{ marginTop: 8, textAlign: 'center' }}>{tSaude('wellbeing_steps.sem_leitura_nova_sensor')}</T>}
      </Card>
    );
  }

  return (
    <Screen title={tSaude('wellbeing_steps.passos_3')} onRefresh={steps.refresh}>
      {body}
      {showRing && (
        <>
          <SectionTitle>{tSaude('wellbeing_steps.ultima_semana')}</SectionTitle>
          <Bars data={bars} goal={goal} format={(v) => `${fmtInt(v)} passos`} />
          <T size={13} muted>{avg ? tSaude('wellbeing_steps.media_dias_registo_passos', { v: fmtInt(avg) }) : tSaude('wellbeing_steps.dias_anteriores_aparecem_depois')}</T>
        </>
      )}
      <SectionTitle>{tSaude('wellbeing_steps.meta_diaria')}</SectionTitle>
      <View style={{ alignItems: 'center' }}>
        <Stepper value={goal} onChange={(stepGoal) => patch({ stepGoal })} step={500} min={1000} max={40000} format={fmtInt} label={tSaude('wellbeing_steps.meta_passos')} />
      </View>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={tSaude('wellbeing_steps.relogio')} subtitle={isConnected(hc) ? tSaude('wellbeing_steps.ligado_fica_maior_valor', { v: sourcesText(hc.sources) || tSaude('wellbeing_steps.health_connect') }) : tSaude('wellbeing_steps.ligar_pelo_health_connect')} onPress={() => go('health', 'relogio')} />
      </Card>
      <T size={12} muted>{tSaude('wellbeing_steps.contador_telefone_recomeca_quando')}</T>
    </Screen>
  );
}
