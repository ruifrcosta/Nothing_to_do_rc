// Circuitos guiados com cronómetro (planos curtos em casa). Os treinos ficam no histórico do Treino.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Vibration, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { EXERCISES, PLANS, type Exercise } from '@nothing/services/offline';
import { Button, Card, Dot, EmptyState, Screen, T, tap, alerta } from '@nothing/ui/componentes';
import { logCircuit } from '../store';
import { tTreino } from '../i18n';

export function ExerciseScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const e: Exercise | undefined = params.exercise;
  if (!e) {
    return (
      <Screen title={tTreino('ui_circuito.exercicio')}>
        <EmptyState title={tTreino('ui_circuito.exercicio_nao_encontrado')} hint={tTreino('ui_circuito.volte_lista_escolha_outro')} action={{ get label() { return tTreino('ui_circuito.voltar'); }, onPress: back }} />
      </Screen>
    );
  }
  return (
    <Screen title={e.name}>
      <Card>
        <T size={13} muted weight="600">{e.muscles}</T>
        <T size={17} style={{ marginTop: 8 }}>{e.steps}</T>
        {!!(e.reps || e.seconds) && <Dot size={26} style={{ marginTop: 16 }}>{e.reps ? tTreino('ui_circuito.repeticoes', { reps: e.reps }) : `${e.seconds} segundos`}</Dot>}
      </Card>
    </Screen>
  );
}

const saveSession = (planId: string, startedAt: number, partial: boolean) => logCircuit(planId, startedAt, partial);

export function SessionScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back } = useNav();
  const plan = PLANS.find((p) => p.id === params.planId) ?? PLANS[0];
  // Exercícios que faltem nos dados são ignorados em vez de rebentar a sessão.
  const steps = useMemo(() => {
    const list = plan.items.map((id) => EXERCISES.find((e) => e.id === id)).filter((e): e is Exercise => !!e);
    return Array.from({ length: plan.rounds }, (_, r) => list.map((ex) => ({ round: r + 1, ex }))).flat();
  }, [plan]);
  const [i, setI] = useState(0);
  const [left, setLeft] = useState<number | null>(steps[0]?.ex.seconds ?? null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(Date.now());
  /** true quando a saída já foi tratada (treino guardado ou decisão tomada). */
  const handled = useRef(false);
  const iRef = useRef(0);
  iRef.current = i;
  const step = steps[i];
  const hasProgress = () => iRef.current > 0 || Date.now() - started.current > 30000;

  const goTo = (n: number) => {
    setI(n);
    setLeft(steps[n]?.ex.seconds ?? null);
    setCountdown(null);
    setPaused(false);
  };
  const finish = async () => {
    handled.current = true;
    await saveSession(plan.id, started.current, false);
    setDone(true);
  };
  const next = () => (i + 1 < steps.length ? goTo(i + 1) : finish());

  // Cronómetro: ao chegar a 0 vibra, conta 3 segundos e passa ao exercício seguinte.
  useEffect(() => {
    if (paused || done) return;
    if (countdown !== null) {
      if (countdown <= 0) { next(); return; }
      const t = setTimeout(() => setCountdown((c) => (c ?? 1) - 1), 1000);
      return () => clearTimeout(t);
    }
    if (left === null) return;
    if (left <= 0) {
      Vibration.vibrate([0, 300, 150, 300]);
      tap('success');
      setCountdown(3);
      return;
    }
    const t = setTimeout(() => setLeft((x) => (x ?? 1) - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, countdown, paused, done]);

  const askExit = () => {
    if (!hasProgress()) { handled.current = true; back(); return; }
    setPaused(true);
    alerta(tTreino('ui_circuito.sair_treino'), tTreino('ui_circuito.treino_ainda_nao_terminou'), [
      { text: tTreino('ui_circuito.continuar'), style: 'cancel', onPress: () => setPaused(false) },
      { text: tTreino('ui_circuito.sair_sem_guardar'), style: 'destructive', onPress: () => { handled.current = true; back(); } },
      { text: tTreino('ui_circuito.guardar_sair'), onPress: async () => { handled.current = true; await saveSession(plan.id, started.current, true); back(); } },
    ], { cancelable: true, onDismiss: () => setPaused(false) });
  };
  useBackIntercept(() => {
    if (done || !steps.length) return false;
    askExit();
    return true;
  });

  // Rede de segurança: se o ecrã fechar por outra via a meio, pergunta depois se guarda.
  useEffect(() => () => {
    if (handled.current || !steps.length || !hasProgress()) return;
    const planId = plan.id;
    const at = started.current;
    alerta(tTreino('ui_circuito.treino_interrompido'), tTreino('ui_circuito.quer_guardar_historico_fez'), [
      { text: tTreino('ui_circuito.descartar'), style: 'cancel' },
      { text: tTreino('ui_circuito.guardar'), onPress: () => { saveSession(planId, at, true); } },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (done) {
    return (
      <Screen title={plan.name}>
        <Card tone="invert"><Dot size={34} color={theme.onInvert}>{tTreino('ui_circuito.feito')}</Dot><T style={{ color: theme.onInvert, marginTop: 8 }}>{tTreino('ui_circuito.treino_guardado_seu_progresso')}</T></Card>
        <Button label={tTreino('ui_circuito.voltar_ao_treino')} onPress={back} />
      </Screen>
    );
  }

  if (!step) {
    return (
      <Screen title={plan.name}>
        <EmptyState title={tTreino('ui_circuito.plano_sem_exercicios_disponiveis')} hint={tTreino('ui_circuito.exercicios_deste_plano_nao')} action={{ get label() { return tTreino('ui_circuito.voltar'); }, onPress: back }} />
      </Screen>
    );
  }

  const timed = !!step.ex.seconds;
  const last = i + 1 >= steps.length;
  return (
    <Screen title={plan.name}>
      <T size={13} muted>{tTreino('ui_circuito.volta_exercicio', { round: step.round, rounds: plan.rounds, v: i + 1, stepsLength: steps.length })}</T>
      <View style={{ height: 4, backgroundColor: theme.line, borderRadius: 2 }}>
        <View style={{ width: `${((i + 1) / steps.length) * 100}%`, height: 4, backgroundColor: theme.accent, borderRadius: 2 }} />
      </View>
      <Card>
        <Dot size={36}>{step.ex.name}</Dot>
        <T muted style={{ marginTop: 8 }}>{step.ex.steps}</T>
        {countdown !== null ? (
          <>
            <T size={13} muted style={{ marginTop: 24, textAlign: 'center' }}>{last ? tTreino('ui_circuito.treino_termina') : tTreino('ui_circuito.seguir')}</T>
            <Dot size={64} style={{ textAlign: 'center' }} color={theme.accent} accessibilityLiveRegion="polite">{String(Math.max(0, countdown))}</Dot>
            {!last && <T size={13} muted style={{ textAlign: 'center' }}>{tTreino('ui_circuito.proximo', { exName: steps[i + 1].ex.name })}</T>}
          </>
        ) : (
          <>
            <Dot size={64} style={{ marginTop: 24, textAlign: 'center' }} color={left === 0 ? theme.accent : undefined} accessibilityLiveRegion="polite">
              {timed ? String(left ?? step.ex.seconds) : step.ex.reps ? `x${step.ex.reps}` : tTreino('ui_circuito.ao_seu_ritmo')}
            </Dot>
            {timed && <T size={13} muted style={{ textAlign: 'center' }}>{paused ? tTreino('ui_circuito.segundos_pausa') : 'segundos'}</T>}
          </>
        )}
      </Card>
      {timed || countdown !== null ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label={paused ? tTreino('ui_circuito.retomar') : tTreino('ui_circuito.pausa')} onPress={() => setPaused((p) => !p)} style={{ flex: 1 }} />
          <Button label={last ? tTreino('ui_circuito.terminar') : tTreino('ui_circuito.saltar')} onPress={next} style={{ flex: 1 }} />
        </View>
      ) : (
        <Button label={last ? tTreino('ui_circuito.terminar_treino') : tTreino('ui_circuito.seguinte')} onPress={next} />
      )}
      {i > 0 && <Button kind="ghost" label={tTreino('ui_circuito.anterior')} onPress={() => goTo(i - 1)} />}
      <Button kind="ghost" label={tTreino('ui_circuito.sair_treino_2')} onPress={askExit} />
    </Screen>
  );
}

