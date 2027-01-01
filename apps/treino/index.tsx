// Treino 2.0: app própria do FDAIE (antes dentro da Saúde). O id do módulo continua 'workout' para os dados,
// as ligações, os widgets e as ferramentas do FDAIE continuarem a funcionar.
// Ideias de funcionalidades do openGym (AGPL), reescritas de raiz: nenhum código, texto ou imagem copiado.
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerModule } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Card, Dot, Screen, T } from '@nothing/ui/componentes';
import { PLANS } from '@nothing/services/offline';
import { todayISO } from '@nothing/services/productivity/shared';
import { getWorkout, plannedFor, useWorkout, displayName } from './store';
import { CATALOGO } from './catalogo';
import { trainingDays, weeklyStreak } from './logica/registos';
import { ActiveBar } from './ui/comum';
import { SkeletonList, TAB_H, TabBar, type TabKey } from './ui/estilo';
import { Hoje } from './ui/hoje';
import { Planos, PlanoScreen, ProgramaScreen } from './ui/planos';
import { Biblioteca, ExercicioScreen, Exercicios } from './ui/exercicios';
import { CorpoScreen, HistoricoScreen, Progresso, ProgressoAntigo, RecordesScreen, SessionDetail, SessionSummary } from './ui/progresso';
import { LiveSession } from './ui/sessao';
import { RoutineScreen } from './ui/construtor';
import { TreinadorScreen } from './ui/treinador';
import { Onboarding } from './ui/onboarding';
import { BaseCompleta, ExercicioLivre } from './ui/base';
import { ExerciseScreen, SessionScreen } from './ui/circuito';
import './ponte';
import './metrics';
import './tools';
import { tTreino } from './i18n';
import { formatDate } from '@nothing/core/i18n';

const TITLES: Record<TabKey, string> = { hoje: 'Treino', planos: 'Planos', exercicios: 'Exercícios', progresso: 'Progresso' };
const SUBS: Record<TabKey, string> = {
  hoje: 'Planos, sessão guiada e recordes', planos: 'Rotinas, programas e a semana', exercicios: 'Catálogo em português, com demonstração', progresso: 'Recordes, músculos e calendário',
};

function TreinoHome() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const w = useWorkout();
  const [tab, setTab] = useRouteState<TabKey>('tab', 'hoje');
  const [skipped, setSkipped] = useRouteState<boolean>('ob', false);
  if (!w.ready) return <Screen title={tTreino('index.treino')}><SkeletonList /></Screen>;
  // Perguntas iniciais só para quem ainda não tem nada; quem vem da versão 1 entra directo.
  if (!w.perfil.feito && !w.routines.length && !w.sessions.length && !skipped) return <Onboarding onDone={() => setSkipped(true)} />;
  const bottom = TAB_H + Math.max(8, insets.bottom);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Screen title={TITLES[tab]} subtitle={SUBS[tab]}>
        {tab === 'hoje' && <Hoje onTab={setTab} />}
        {tab === 'planos' && <Planos />}
        {tab === 'exercicios' && <Exercicios />}
        {tab === 'progresso' && <Progresso />}
        <View style={{ height: bottom + (w.active ? 64 : 8) }} />
      </Screen>
      <ActiveBar bottom={bottom + 8} />
      <TabBar value={tab} onChange={setTab} />
    </View>
  );
}

function TreinoCard() {
  const { go } = useNav();
  const w = useWorkout();
  const days = useMemo(() => trainingDays(w.sessions, w.circuits), [w.sessions, w.circuits]);
  const planned = plannedFor(todayISO(), w);
  const s = weeklyStreak(days, w.prefs.weeklyTarget ?? 3);
  return (
    <Card onPress={() => go('workout', w.active ? 'agora' : 'index')}>
      <T size={12} muted weight="600">{tTreino('index.treino')}</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{w.active ? tTreino('index.treino_curso') : planned ? planned.name : tTreino('index.dia_descanso')}</Dot>
      <T size={13} muted>{tTreino('index.esta_semana', { thisWeek: s.thisWeek, target: s.target, v: s.weeks > 1 ? tTreino('index.semanas_seguidas', { weeks: s.weeks }) : '' })}</T>
    </Card>
  );
}

registerModule({
  id: 'workout',
  en: { title: "Workout", tagline: "Plans, guided sessions, records and a coach" },
  title: 'Treino',
  glyph: 'T',
  tagline: 'Planos, sessão guiada, recordes e treinador',
  order: 3,
  screens: {
    index: TreinoHome, agora: LiveSession, resumo: SessionSummary, treino: SessionDetail, historico: HistoricoScreen, recordes: RecordesScreen,
    corpo: CorpoScreen, rotina: RoutineScreen, plano: PlanoScreen, programa: ProgramaScreen, treinador: TreinadorScreen,
    biblioteca: Biblioteca, exercicio: ExercicioScreen, base: BaseCompleta, livre: ExercicioLivre,
    // Rotas da versão 1, para ligações e atalhos antigos.
    progresso: ProgressoAntigo, evolucao: ({ params }) => <ExercicioScreen params={{ id: params.ex?.id, ex: params.ex }} />,
    session: SessionScreen, exercise: ExerciseScreen,
  },
  HomeCard: TreinoCard,
  search: async (q) => {
    const n = q.toLowerCase();
    const w = await getWorkout();
    return [
      ...w.routines.filter((r) => r.name.toLowerCase().includes(n)).map((r) => ({ id: r.id, moduleId: 'workout', title: r.name, subtitle: `Rotina, ${r.items.length} exercícios`, screen: 'rotina', params: { id: r.id } })),
      ...CATALOGO.filter((e) => e.nome.toLowerCase().includes(n)).slice(0, 6).map((e) => ({ id: e.id, moduleId: 'workout', title: e.nome, subtitle: 'Exercício', screen: 'exercicio', params: { id: e.id } })),
      ...PLANS.filter((p) => p.name.toLowerCase().includes(n)).map((p) => ({ id: p.id, moduleId: 'workout', title: p.name, subtitle: 'Circuito guiado', screen: 'session', params: { planId: p.id } })),
      ...w.sessions.filter((s) => s.name.toLowerCase().includes(n)).slice(-3).reverse().map((s) => ({ id: s.id, moduleId: 'workout', title: s.name, subtitle: `Treino de ${formatDate(new Date(s.startedAt), { day: 'numeric', month: 'long', year: 'numeric' })}`, screen: 'treino', params: { id: s.id } })),
    ];
  },
  sources: [
    { name: 'free-exercise-db (imagens e dados dos exercícios)', url: 'https://github.com/yuhonas/free-exercise-db', licence: 'Domínio público (The Unlicense)' },
    { name: 'openGym (só ideias de funcionalidades)', url: 'https://github.com/DuarteSantos8/openGym', licence: 'AGPL-3.0; nenhum código, texto ou imagem copiado' },
    { name: 'openGym com treinador (só ideias)', url: 'https://github.com/alexpcosta/opengym', licence: 'AGPL-3.0; nenhum código copiado' },
  ],
});

export { displayName };
