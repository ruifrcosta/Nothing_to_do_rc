import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Vibration, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson } from '../../core/http';
import { load, save } from '../../core/storage';
import { useResource } from '../../core/useResource';
import { useBackIntercept, useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { EXERCISES, PLANS, type Exercise } from '../../data/offline';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Loading, Row, Screen, SectionTitle, SourceNote, T, tap } from '../../ui/kit';
import { Biblioteca, ExercicioLivre, MUSCULOS } from './biblioteca';

type Session = { at: string; planId: string; minutes: number; partial?: boolean };

function useHistory() {
  const [history, setHistory] = useState<Session[]>([]);
  useEffect(() => { load<Session[]>('workout:history', []).then(setHistory); }, []);
  return history;
}

function stats(history: Session[]) {
  const days = new Set(history.map((s) => new Date(s.at).toDateString()));
  let streak = 0;
  const d = new Date();
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1); }
  const week = Array.from({ length: 7 }, (_, i) => {
    const x = new Date();
    x.setDate(x.getDate() - (6 - i));
    return days.has(x.toDateString());
  });
  return { streak, total: history.length, minutes: history.reduce((a, s) => a + s.minutes, 0), week };
}

function WeekDots({ week, invert }: { week: boolean[]; invert?: boolean }) {
  const { theme } = useTheme();
  const off = invert ? theme.onInvert : theme.line;
  const labels = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const today = new Date().getDay();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }} accessibilityLabel={`Treinos nos últimos 7 dias: ${week.filter(Boolean).length}`}>
      {week.map((on, i) => (
        <View key={i} style={{ alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: on ? theme.accent : off, opacity: on || !invert ? 1 : 0.3 }} />
          <T size={11} muted={!invert} style={invert ? { color: theme.onInvert, opacity: 0.75 } : undefined}>{labels[(today - 6 + i + 7) % 7]}</T>
        </View>
      ))}
    </View>
  );
}

// wger: base de dados aberta de exercícios (leitura pública sem chave; textos CC BY-SA).
type WgerInfo = { id: number; category?: { name: string }; translations: { name: string; description: string; language: number }[] };
const WGER = 'https://wger.de/api/v2/exerciseinfo/?limit=40&offset=0';

function WorkoutHome() {
  const { go } = useNav();
  const { theme } = useTheme();
  const history = useHistory();
  const st = stats(history);
  const lib = useResource({
    load: async () => {
      const res = await getJson<{ results: WgerInfo[] }>(WGER, { ttlMs: 7 * 86400000 });
      return res.results
        .map((e) => {
          const t = e.translations.find((x) => x.language === 7) ?? e.translations.find((x) => x.language === 2);
          return t ? { id: `wger-${e.id}`, name: t.name, muscles: e.category?.name ?? '', steps: t.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() } : null;
        })
        .filter(Boolean) as Exercise[];
    },
    cacheUrl: WGER,
    offline: EXERCISES,
  });

  return (
    <Screen title="Treino" onRefresh={lib.reload} refreshing={lib.status === 'loading' && !!lib.data}>
      <Card tone="invert">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[['Sequência', `${st.streak} d`], ['Treinos', String(st.total)], ['Minutos', String(st.minutes)]].map(([k, v]) => (
            <View key={k}><Dot size={30} color={theme.accent}>{v}</Dot><Label>{k}</Label></View>
          ))}
        </View>
        <InvertWeek week={st.week} />
      </Card>
      <SectionTitle>Planos</SectionTitle>
      {PLANS.map((p, i) => (
        <Card key={p.id} delay={i * 60} onPress={() => go('workout', 'session', { planId: p.id })}>
          <Dot size={22}>{p.name}</Dot>
          <T size={14} muted>{p.minutes} min, {p.level}, {p.rounds} voltas de {p.items.length} exercícios</T>
        </Card>
      ))}
      <SectionTitle>Biblioteca de exercícios</SectionTitle>
      <Card onPress={() => go('workout', 'biblioteca')} accessibilityLabel="Abrir a biblioteca de exercícios">
        <Dot size={22}>Mais de 800 exercícios</Dot>
        <T size={14} muted>Por músculo, em casa ou no ginásio, com demonstração animada e registo de séries e cargas.</T>
      </Card>
      <Chips>{Object.entries(MUSCULOS).slice(0, 10).map(([k, v]) => <Chip key={k} label={v} onPress={() => go('workout', 'biblioteca', { muscle: k })} />)}</Chips>
      <SectionTitle>Exercícios dos planos</SectionTitle>
      <SourceNote source={lib.source} error={lib.error} onRetry={lib.reload} />
      {lib.status === 'loading' && <Loading />}
      {lib.data?.slice(0, 10).map((e) => <Row key={e.id} title={e.name} subtitle={e.muscles || e.steps.slice(0, 80)} onPress={() => go('workout', 'exercise', { exercise: e })} />)}
      <Attribution>Planos e instruções: NOTHING. Biblioteca alargada: wger, textos CC BY-SA. Consulte um profissional de saúde antes de começar um plano novo.</Attribution>
    </Screen>
  );
}

function Label({ children }: { children: string }) {
  const { theme } = useTheme();
  return <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>{children}</T>;
}
/** Semana no cartão invertido: pontos e letras na cor de texto do fundo invertido. */
function InvertWeek({ week }: { week: boolean[] }) {
  return <WeekDots week={week} invert />;
}

function ExerciseScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const e: Exercise | undefined = params.exercise;
  if (!e) {
    return (
      <Screen title="Exercício">
        <EmptyState title="Exercício não encontrado" hint="Volte à lista e escolha outro exercício." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }
  return (
    <Screen title={e.name}>
      <Card>
        <T size={13} muted weight="600">{e.muscles}</T>
        <T size={17} style={{ marginTop: 8 }}>{e.steps}</T>
        {!!(e.reps || e.seconds) && <Dot size={26} style={{ marginTop: 14 }}>{e.reps ? `${e.reps} repetições` : `${e.seconds} segundos`}</Dot>}
      </Card>
    </Screen>
  );
}

async function saveSession(planId: string, startedAt: number, partial: boolean) {
  const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
  const history = await load<Session[]>('workout:history', []);
  await save('workout:history', [...history, { at: new Date().toISOString(), planId, minutes, ...(partial ? { partial: true } : {}) }]);
}

function SessionScreen({ params }: ScreenProps) {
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
    Alert.alert('Sair do treino?', 'O treino ainda não terminou. Pode guardar o que fez no histórico.', [
      { text: 'Continuar', style: 'cancel', onPress: () => setPaused(false) },
      { text: 'Sair sem guardar', style: 'destructive', onPress: () => { handled.current = true; back(); } },
      { text: 'Guardar e sair', onPress: async () => { handled.current = true; await saveSession(plan.id, started.current, true); back(); } },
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
    Alert.alert('Treino interrompido', 'Quer guardar no histórico o que fez até agora?', [
      { text: 'Descartar', style: 'cancel' },
      { text: 'Guardar', onPress: () => { saveSession(planId, at, true); } },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (done) {
    return (
      <Screen title={plan.name}>
        <Card tone="invert"><Dot size={34} color={theme.onInvert}>Feito.</Dot><T style={{ color: theme.onInvert, marginTop: 8 }}>Treino guardado no seu progresso.</T></Card>
        <Button label="Voltar ao treino" onPress={back} />
      </Screen>
    );
  }

  if (!step) {
    return (
      <Screen title={plan.name}>
        <EmptyState title="Plano sem exercícios disponíveis" hint="Os exercícios deste plano não foram encontrados. Escolha outro plano." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }

  const timed = !!step.ex.seconds;
  const last = i + 1 >= steps.length;
  return (
    <Screen title={plan.name}>
      <T size={13} muted>Volta {step.round} de {plan.rounds}, exercício {i + 1} de {steps.length}</T>
      <View style={{ height: 4, backgroundColor: theme.line, borderRadius: 2 }}>
        <View style={{ width: `${((i + 1) / steps.length) * 100}%`, height: 4, backgroundColor: theme.accent, borderRadius: 2 }} />
      </View>
      <Card>
        <Dot size={36}>{step.ex.name}</Dot>
        <T muted style={{ marginTop: 8 }}>{step.ex.steps}</T>
        {countdown !== null ? (
          <>
            <T size={13} muted style={{ marginTop: 24, textAlign: 'center' }}>{last ? 'O treino termina em' : 'A seguir em'}</T>
            <Dot size={64} style={{ textAlign: 'center' }} color={theme.accent} accessibilityLiveRegion="polite">{String(Math.max(0, countdown))}</Dot>
            {!last && <T size={13} muted style={{ textAlign: 'center' }}>{`Próximo: ${steps[i + 1].ex.name}`}</T>}
          </>
        ) : (
          <>
            <Dot size={64} style={{ marginTop: 24, textAlign: 'center' }} color={left === 0 ? theme.accent : undefined} accessibilityLiveRegion="polite">
              {timed ? String(left ?? step.ex.seconds) : step.ex.reps ? `x${step.ex.reps}` : 'Ao seu ritmo'}
            </Dot>
            {timed && <T size={13} muted style={{ textAlign: 'center' }}>{paused ? 'segundos, em pausa' : 'segundos'}</T>}
          </>
        )}
      </Card>
      {timed || countdown !== null ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label={paused ? 'Retomar' : 'Pausa'} onPress={() => setPaused((p) => !p)} style={{ flex: 1 }} />
          <Button label={last ? 'Terminar' : 'Saltar'} onPress={next} style={{ flex: 1 }} />
        </View>
      ) : (
        <Button label={last ? 'Terminar treino' : 'Seguinte'} onPress={next} />
      )}
      {i > 0 && <Button kind="ghost" label="Anterior" onPress={() => goTo(i - 1)} />}
      <Button kind="ghost" label="Sair do treino" onPress={askExit} />
    </Screen>
  );
}

function WorkoutCard() {
  const { go } = useNav();
  const st = stats(useHistory());
  return (
    <Card onPress={() => go('workout')}>
      <T size={12} muted weight="600">Treino</T>
      <Dot size={26} style={{ marginTop: 4 }}>{st.streak ? `${st.streak} dias seguidos` : 'Comece hoje'}</Dot>
      <WeekDots week={st.week} />
    </Card>
  );
}

registerModule({
  id: 'workout',
  title: 'Treino',
  glyph: 'T',
  tagline: 'Planos, cronómetro e progresso',
  order: 3,
  screens: { index: WorkoutHome, session: SessionScreen, exercise: ExerciseScreen, biblioteca: Biblioteca, livre: ExercicioLivre },
  HomeCard: WorkoutCard,
  search: async (q) => {
    const n = q.toLowerCase();
    return [
      ...PLANS.filter((p) => p.name.toLowerCase().includes(n)).map((p) => ({ id: p.id, moduleId: 'workout', title: p.name, subtitle: 'Plano de treino', screen: 'session', params: { planId: p.id } })),
      ...EXERCISES.filter((e) => e.name.toLowerCase().includes(n) || e.muscles.toLowerCase().includes(n)).map((e) => ({ id: e.id, moduleId: 'workout', title: e.name, subtitle: e.muscles, screen: 'exercise', params: { exercise: e } })),
    ];
  },
  sources: [
    { name: 'free-exercise-db', url: 'https://github.com/yuhonas/free-exercise-db', licence: 'Domínio público (The Unlicense)' },
    { name: 'wger', url: 'https://wger.de/en/software/api', licence: 'Leitura pública; textos CC BY-SA' },
  ],
});
