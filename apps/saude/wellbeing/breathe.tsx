import React, { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { EASE_IN_OUT, isReduced } from '@nothing/ui/motion';
import { Bars } from './charts';
import { KEYS, PATTERNS, WEEKDAY_ABBR, addDays, dayKey, fmtDay, pad2, todayKey, uid, useSettings, useStored, type BreathSession } from './store';
import { tSaude } from '../i18n';

export function useBreath() {
  const [sessions, setSessions] = useStored<BreathSession[]>(KEYS.breath, []);
  const list = Array.isArray(sessions) ? sessions.filter((s) => s && typeof s.id === 'string') : [];
  return { sessions: list, setSessions };
}
export const minutesOn = (sessions: BreathSession[], k: string) => sessions.filter((s) => s.day === k).reduce((a, s) => a + s.seconds, 0) / 60;

type Run = { phase: number; left: number; elapsed: number; ending: boolean };

/** Respiração guiada: círculo que cresce e encolhe, vibração em cada fase e fim suave da sessão. */
export function BreatheScreen() {
  const { theme } = useTheme();
  const [settings, patch] = useSettings();
  const { sessions, setSessions } = useBreath();
  const pattern = PATTERNS.find((p) => p.id === settings.breathPattern) ?? PATTERNS[0];
  const total = settings.breathMinutes * 60;
  const [run, setRun] = useState<Run | null>(null);
  const [finished, setFinished] = useState<number | null>(null);
  const scale = useRef(new Animated.Value(0.55)).current;
  const glow = useRef(new Animated.Value(0.35)).current;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const state = useRef<Run | null>(null);
  const startedAt = useRef(0);
  const runPattern = useRef(pattern.id);

  const animate = (to: 'in' | 'out' | 'hold', seconds: number) => {
    if (to === 'hold') return;
    const target = to === 'in' ? 1 : 0.55;
    if (isReduced()) { Animated.timing(glow, { toValue: to === 'in' ? 1 : 0.35, duration: 300, useNativeDriver: true }).start(); scale.setValue(target); return; }
    Animated.parallel([
      Animated.timing(scale, { toValue: target, duration: seconds * 1000, easing: EASE_IN_OUT, useNativeDriver: true }),
      Animated.timing(glow, { toValue: to === 'in' ? 1 : 0.35, duration: seconds * 1000, easing: EASE_IN_OUT, useNativeDriver: true }),
    ]).start();
  };

  const record = (seconds: number) => {
    if (seconds < 20) return;
    const s: BreathSession = { id: uid(), day: todayKey(), at: Date.now(), pattern: runPattern.current, seconds: Math.round(seconds) };
    setSessions((prev) => [s, ...(Array.isArray(prev) ? prev : [])].slice(0, 500));
  };

  const stopTimer = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };

  const finish = (soft: boolean) => {
    stopTimer();
    const seconds = (Date.now() - startedAt.current) / 1000;
    state.current = null;
    setRun(null);
    record(seconds);
    if (soft) {
      tap('success');
      setFinished(Math.round(seconds));
      Animated.parallel([
        Animated.timing(scale, { toValue: 0.7, duration: isReduced() ? 0 : 1600, easing: EASE_IN_OUT, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0.2, duration: isReduced() ? 0 : 1600, easing: EASE_IN_OUT, useNativeDriver: true }),
      ]).start();
    } else {
      scale.setValue(0.55);
      glow.setValue(0.35);
    }
  };

  const start = () => {
    setFinished(null);
    startedAt.current = Date.now();
    runPattern.current = pattern.id;
    const first: Run = { phase: 0, left: pattern.phases[0].seconds, elapsed: 0, ending: false };
    state.current = first;
    setRun(first);
    scale.setValue(0.55);
    tap('select');
    animate(pattern.phases[0].to, pattern.phases[0].seconds);
    stopTimer();
    timer.current = setInterval(() => {
      const r = state.current;
      if (!r) return;
      const elapsed = r.elapsed + 1;
      let { phase, left, ending } = r;
      left -= 1;
      if (elapsed >= total) ending = true;
      if (left <= 0) {
        phase = (phase + 1) % pattern.phases.length;
        // Fim suave: termina sempre no fim de um ciclo completo, depois de expirar.
        if (phase === 0 && ending) { finish(true); return; }
        left = pattern.phases[phase].seconds;
        tap('select');
        animate(pattern.phases[phase].to, pattern.phases[phase].seconds);
      }
      const next = { phase, left, elapsed, ending };
      state.current = next;
      setRun(next);
    }, 1000);
  };

  // Sair do ecrã a meio guarda o tempo feito.
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    if (state.current) record((Date.now() - startedAt.current) / 1000);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const phase = run ? pattern.phases[run.phase] : null;
  const remaining = run ? Math.max(0, total - run.elapsed) : total;
  const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
  const bars = days.map((d, i) => ({ label: WEEKDAY_ABBR[d.getDay()], value: minutesOn(sessions, dayKey(d)), highlight: i === 6 }));
  const today = minutesOn(sessions, todayKey());
  const size = 220;

  return (
    <Screen title={tSaude('wellbeing_breathe.respirar')}>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <T size={13} weight="600" style={{ color: theme.accent, alignSelf: 'flex-start' }}>{pattern.name}</T>
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', marginVertical: 12 }}
          accessible accessibilityLiveRegion="polite" accessibilityLabel={phase ? tSaude('wellbeing_breathe.segundos', { phaseLabel: phase.label, left: run?.left }) : finished ? tSaude('wellbeing_breathe.sessao_terminada') : tSaude('wellbeing_breathe.pronto_comecar')}>
          <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: theme.line }} />
          <Animated.View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: theme.accent, opacity: glow, transform: [{ scale }] }} />
          <Dot size={28} style={{ textAlign: 'center' }}>{phase ? phase.label : finished ? tSaude('wellbeing_breathe.fim') : tSaude('wellbeing_breathe.pronto')}</Dot>
          {run && <T size={16} weight="600" style={{ marginTop: 4 }}>{String(run.left)}</T>}
        </View>
        <T size={14} muted style={{ textAlign: 'center' }}>
          {run ? (run.ending ? tSaude('wellbeing_breathe.terminar_ultimo_ciclo') : tSaude('wellbeing_breathe.faltam', { Math: Math.floor(remaining / 60), v: pad2(remaining % 60) })) : finished ? tSaude('wellbeing_breathe.sessao_min_guardada', { Math: Math.max(1, Math.round(finished / 60)) }) : pattern.hint}
        </T>
        <Button kind={run ? 'ghost' : 'accent'} label={run ? tSaude('wellbeing_breathe.parar') : finished ? tSaude('wellbeing_breathe.outra_sessao') : tSaude('wellbeing_breathe.comecar')} onPress={() => (run ? finish(false) : start())} style={{ marginTop: 20, alignSelf: 'stretch' }} />
      </Card>

      {!run && (
        <>
          <SectionTitle>{tSaude('wellbeing_breathe.padrao')}</SectionTitle>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {PATTERNS.map((p) => (
              <Row key={p.id} title={p.name} subtitle={p.hint} onPress={() => patch({ breathPattern: p.id })}
                right={<View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: p.id === pattern.id ? 6 : 1.5, borderColor: p.id === pattern.id ? theme.accent : theme.line }} />} />
            ))}
          </Card>
          <SectionTitle>{tSaude('wellbeing_breathe.duracao')}</SectionTitle>
          <Chips>
            {[1, 3, 5, 10, 15].map((m) => <Chip key={m} label={`${m} min`} active={settings.breathMinutes === m} onPress={() => patch({ breathMinutes: m })} />)}
          </Chips>
        </>
      )}

      <SectionTitle>{tSaude('wellbeing_breathe.minutos')}</SectionTitle>
      <Bars data={bars} format={(m) => `${Math.round(m)} min`} />
      <T size={13} muted>{tSaude('wellbeing_breathe.hoje_min_ultimos_7', { Math: Math.round(today), Math2: Math.round(bars.reduce((a, b) => a + b.value, 0)) })}</T>

      {sessions.length > 0 && (
        <>
          <SectionTitle>{tSaude('wellbeing_breathe.sessoes')}</SectionTitle>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {sessions.slice(0, 15).map((s) => {
              const d = new Date(s.at);
              return <Row key={s.id} title={PATTERNS.find((p) => p.id === s.pattern)?.name ?? tSaude('wellbeing_breathe.respiracao')} subtitle={`${fmtDay(s.day)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`} right={<T size={15} weight="600">{`${Math.max(1, Math.round(s.seconds / 60))} min`}</T>} />;
            })}
          </Card>
        </>
      )}
    </Screen>
  );
}
