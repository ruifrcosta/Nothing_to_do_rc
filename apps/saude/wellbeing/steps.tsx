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
  if (steps.status === 'loading' && !showRing) body = <Loading label="A ler o sensor de passos" />;
  else if (steps.status === 'unsupported' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>Só no telefone Android</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>A contagem de passos usa o sensor do telefone e só existe na app Android instalada.</T>
      </Card>
    );
  } else if (steps.status === 'none' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>Sem sensor de passos</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>Este telefone não tem contador nem detector de passos, por isso a app não consegue contar os passos.</T>
      </Card>
    );
  } else if (steps.status === 'permission' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>Falta autorização</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>
          {blocked ? 'O Android já não mostra o pedido. Abra as definições da app, Autorizações, Actividade física, e escolha Permitir.' : 'Para ler os passos, o Android pede autorização de actividade física.'}
        </T>
        <Button kind="accent" label={blocked ? 'Abrir definições da app' : 'Dar autorização'} onPress={() => (blocked ? Linking.openSettings().catch(() => {}) : ask())} style={{ marginTop: 16 }} />
      </Card>
    );
  } else if (steps.status === 'error' && !showRing) {
    body = (
      <Card style={{ paddingVertical: 24 }}>
        <Dot size={24}>Leitura falhou</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>O sensor de passos não respondeu. Tente de novo dentro de alguns segundos.</T>
        <Button label="Tentar de novo" onPress={steps.refresh} style={{ marginTop: 16 }} />
      </Card>
    );
  } else {
    body = (
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={goal ? today / goal : 0} size={210} label={`${fmtInt(today)} passos de ${fmtInt(goal)}`}>
          <CountUp value={today} dot size={36} />
          <T muted size={13}>{`de ${fmtInt(goal)} passos`}</T>
        </DotRing>
        <T size={14} muted style={{ marginTop: 12, textAlign: 'center' }}>
          {today >= goal ? 'Meta de hoje cumprida.' : `Faltam ${fmtInt(goal - today)} passos.`}
          {best.from === 'relógio' ? ` Contagem do relógio (${sourcesText(hc.sources) || 'Health Connect'}).` : partial && since ? ` A contar desde as ${pad2(since.getHours())}:${pad2(since.getMinutes())}.` : ''}
        </T>
        {best.from === 'telefone' && steps.read?.mode === 'detector' && <T size={13} style={{ marginTop: 8, textAlign: 'center', color: theme.accent }}>Este telefone só tem detector de passos: conta apenas com este ecrã aberto.</T>}
        {best.from === 'telefone' && steps.read?.mode === 'stale' && <T size={13} muted style={{ marginTop: 8, textAlign: 'center' }}>Sem leitura nova do sensor; a mostrar o último valor.</T>}
      </Card>
    );
  }

  return (
    <Screen title="Passos" onRefresh={steps.refresh}>
      {body}
      {showRing && (
        <>
          <SectionTitle>Última semana</SectionTitle>
          <Bars data={bars} goal={goal} format={(v) => `${fmtInt(v)} passos`} />
          <T size={13} muted>{avg ? `Média dos dias com registo: ${fmtInt(avg)} passos.` : 'Os dias anteriores aparecem depois de abrir a app nesses dias.'}</T>
        </>
      )}
      <SectionTitle>Meta diária</SectionTitle>
      <View style={{ alignItems: 'center' }}>
        <Stepper value={goal} onChange={(stepGoal) => patch({ stepGoal })} step={500} min={1000} max={40000} format={fmtInt} label="Meta de passos" />
      </View>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title="Relógio" subtitle={isConnected(hc) ? `Ligado: ${sourcesText(hc.sources) || 'Health Connect'}. Fica o maior valor entre o relógio e o telefone.` : 'Ligar pelo Health Connect para usar os passos do relógio'} onPress={() => go('health', 'relogio')} />
      </Card>
      <T size={12} muted>O contador do telefone recomeça quando o telefone reinicia; a app guarda o que já tinha contado.</T>
    </Screen>
  );
}
