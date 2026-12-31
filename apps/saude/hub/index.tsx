import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { stopGenerating } from '@nothing/core/llm';
import { Bubble, Button, Card, Chip, Chips, CountUp, Dot, Field, Loading, Screen, SectionTitle, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import { askAbout, learnFrom, useAi } from '@nothing/services/ai';
import { Bars, DotRing, LevelPicker } from '../wellbeing/charts';
import { useJournal } from '../wellbeing/journal';
import { MONTH_NAME, WEEKDAY_ABBR, WEEKDAY_NAME, parseDay, uid, todayKey } from '../wellbeing/store';
import { useWater } from '../wellbeing/water';
import { endFast, startFast } from '../fasting/store';
import { fmtHours, fmtTime, isComplete, snapshot } from '../fasting/logic';
import { hasModule } from '@nothing/core/registry';
import { plannedTreino, treino, useTreino } from '@nothing/services/treino/ponte';
import { useHubData, type HubData } from './data';
import {
  MOOD_NAMES, PART_LABEL, WEIGHTS, askPrompt, contextText, dayKey, dayPlan, dayScore, fmtDuration, fmtMl, hubFacts, planPrompt, rules, timeline,
  weekReview, weekSeries, type Advice, type HubCtx, type ScorePartId, type TimelineItem,
} from './logic';
import { registerHealthMetrics } from './metrics';
import { ModelLink } from '@nothing/services/solo/launcherOnly';

/*
 * Saúde Hoje: a entrada da família Saúde. Junta o Jejum, o Treino, o Bem-estar e as Calorias num só dia:
 * pontuação transparente, linha do tempo, regras entre apps, plano do dia, acções rápidas e a semana.
 * Os dados ficam no telefone; o modelo local só é usado se estiver descarregado.
 */

const MODULE_ID = 'health-today';
const NOTE = 'Informação geral, não substitui aconselhamento médico.';

/** Módulo onde o Saúde Hoje está aberto: o próprio, ou a Saúde, que abre nele. */
function useSelf() {
  const { route } = useNav();
  return route?.moduleId ?? MODULE_ID;
}

const dateLine = (now: number) => {
  const d = new Date(now);
  return `${WEEKDAY_NAME[d.getDay()].replace(/^./, (c) => c.toUpperCase())}, ${d.getDate()} de ${MONTH_NAME[d.getMonth()].toLowerCase()}`;
};

/** Acções partilhadas pelo início e pelos conselhos: água, jejum e humor. */
function useActions(ctx: HubCtx) {
  const { add } = useWater();
  const { setEntries } = useJournal();
  const addWater = () => {
    add(250);
    const today = dayKey(ctx.now);
    const before = (ctx.water.log[today] ?? []).reduce((a, b) => a + b, 0);
    tap(before < ctx.water.goal && before + 250 >= ctx.water.goal ? 'success' : 'light');
  };
  const finishFast = () => {
    const a = ctx.fasting.active;
    if (!a) return;
    const done = () => { const f = endFast(); if (f) { tap(isComplete(f) ? 'success' : 'select'); if (isComplete(f)) learnFrom('saude', 'lido', `jejum ${f.plan}`, ['jejum']).catch(() => {}); } };
    const sn = snapshot(a, Date.now());
    if (sn.reached) { done(); return; }
    alerta('Terminar o jejum?', `Fez ${fmtHours(sn.elapsedH)}. O jejum fica guardado com as horas feitas. Terminar antes da meta é sempre uma opção válida.`, [
      { text: 'Continuar', style: 'cancel' }, { text: 'Terminar', onPress: done },
    ]);
  };
  const saveMood = (mood: number) => {
    setEntries((prev) => [...(Array.isArray(prev) ? prev : []), { id: uid(), day: todayKey(), at: Date.now(), mood, text: '', tags: [] }]);
    tap('success');
  };
  return { addWater, finishFast, saveMood };
}

// ---------------------------------------------------------------- início

function HubHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const self = useSelf();
  const data = useHubData();
  const { ctx } = data;
  const w = useTreino();
  const withTreino = hasModule('workout');
  const ai = useAi();
  const act = useActions(ctx);
  const [moodOpen, setMoodOpen] = useState(false);
  const [plan, setPlan] = useState<{ text: string; busy: boolean; error: string | null }>({ text: '', busy: false, error: null });

  const score = useMemo(() => dayScore(ctx), [ctx]);
  const advice = useMemo(() => rules(ctx), [ctx]);
  const lines = useMemo(() => dayPlan(ctx), [ctx]);
  const events = useMemo(() => timeline(ctx), [ctx]);

  if (!data.ready) return <Screen title="Saúde Hoje"><Loading /></Screen>;

  const s = ctx.safety;
  const a = s.fastingAllowed ? ctx.fasting.active : null;
  const sn = a ? snapshot(a, ctx.now) : null;
  const planned = w.ready ? plannedTreino(todayKey()) : null;

  const runAdvice = (x: Advice) => {
    if (!x.action) return;
    if (x.action.do === 'agua') act.addWater();
    else if (x.action.do === 'terminar-jejum') act.finishFast();
    else if (x.action.go) go(x.action.go.module, x.action.go.screen, x.action.go.params);
  };

  const makePlan = async () => {
    if (plan.busy) return;
    setPlan({ text: '', busy: true, error: null });
    const r = await askAbout(contextText(hubFacts(ctx, score)), planPrompt(s), (acc) => setPlan((p) => ({ ...p, text: acc })));
    if (r) { setPlan({ text: r, busy: false, error: null }); tap('success'); }
    else setPlan({ text: '', busy: false, error: 'O modelo não respondeu. Fica o plano feito por regras.' });
  };

  return (
    <Screen title="Saúde Hoje" subtitle={dateLine(ctx.now)}>
      {data.errors.map((e) => <T key={e} size={13} muted>{e}</T>)}

      {s.showScore && (
        score && score.score !== null ? (
          <Card onPress={() => go(self, 'pontuacao')} accessibilityLabel={`Pontuação de hoje: ${score.score} de 100. Ver como é calculada`} style={{ alignItems: 'center', paddingVertical: 24 }}>
            <DotRing value={score.score / 100} size={188} label={`Pontuação de hoje: ${score.score} de 100`}>
              <CountUp value={score.score} dot size={42} />
              <T muted size={13}>de 100, hoje</T>
            </DotRing>
            <T size={13} muted style={{ marginTop: 12, textAlign: 'center' }}>
              {`Com ${score.parts.map((p) => p.label.toLowerCase()).join(', ')}. Toque para ver o cálculo.`}
            </T>
          </Card>
        ) : (
          <Card onPress={() => go(self, 'pontuacao')} accessibilityLabel="Ainda sem pontuação. Ver como é calculada" style={{ gap: 8 }}>
            <T size={12} muted weight="600">Pontuação de hoje</T>
            {/* Frase em letra normal: a letra em pontos fica para números e títulos curtos. */}
            <T size={18} weight="700">Ainda sem dados de hoje</T>
            <T size={14} muted style={{ lineHeight: 21 }}>Registe água, sono, humor, um treino ou um jejum e a pontuação aparece aqui. Só entram os dados que tiver.</T>
          </Card>
        )
      )}

      {a && sn && (
        <Card onPress={() => go('fasting')} accessibilityLabel={`Jejum em curso: ${fmtHours(sn.elapsedH)} de ${a.targetH} horas. Abrir o Jejum`} style={{ gap: 4 }}>
          <T size={12} muted weight="600">Jejum em curso</T>
          <Dot size={26}>{fmtHours(sn.elapsedH)}</Dot>
          <T size={13} muted>{sn.reached ? 'Meta cumprida. Termine quando quiser.' : `${sn.stage.title}, meta às ${fmtTime(sn.goalAt)}`}</T>
        </Card>
      )}

      <SectionTitle>Acções rápidas</SectionTitle>
      <Chips>
        {!s.fastingChecked ? <Chip label="Jejum" onPress={() => go('fasting')} />
          : s.fastingAllowed ? (a ? <Chip label="Terminar jejum" onPress={act.finishFast} /> : <Chip label="Começar jejum" onPress={() => { startFast(); tap('success'); }} />)
          : null}
        <Chip label="Água + 250 ml" onPress={act.addWater} />
        <Chip label="Registar refeição" onPress={() => go('calories')} />
        {withTreino && (w.active ? <Chip label="Treino em curso" onPress={() => { if (hasModule('workout')) go('workout', 'agora'); }} />
          : <Chip label={planned ? `Começar ${planned.name}` : 'Começar treino'} onPress={() => { if (planned) treino()?.startToday(); if (hasModule('workout')) go('workout', planned ? 'agora' : 'index'); }} />)}
        <Chip label="Como se sente?" onPress={() => setMoodOpen(true)} />
      </Chips>

      {advice.length > 0 && (
        <>
          <SectionTitle>Para hoje</SectionTitle>
          {advice.map((x, i) => (
            <Card key={x.id} delay={Math.min(i, 3) * 24} style={{ gap: 8 }}>
              <T size={12} muted weight="600" style={x.tone === 'cuidado' ? { color: theme.accent } : undefined}>{x.title}</T>
              <T size={15} style={{ lineHeight: 22 }}>{x.text}</T>
              {x.action && <Button kind="ghost" label={x.action.label} onPress={() => runAdvice(x)} style={{ alignSelf: 'flex-start', minHeight: 40, marginTop: 4 }} />}
            </Card>
          ))}
        </>
      )}

      <SectionTitle>Plano de hoje</SectionTitle>
      <Card style={{ gap: 8 }}>
        {plan.text ? <T size={15} style={{ lineHeight: 23 }}>{plan.text}</T>
          : lines.map((l) => <T key={l.id} size={15} style={{ lineHeight: 22 }}>{l.text}</T>)}
        <T size={12} muted>{plan.text && !plan.busy ? 'Plano escrito pelo FDAIE no telefone, com os seus dados.' : 'Plano feito por regras, com os dados das suas apps de saúde.'}</T>
        {ai.ready ? (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button label={plan.busy ? 'A preparar' : plan.text ? 'Refazer com o FDAIE' : 'Plano do FDAIE'} disabled={plan.busy} onPress={makePlan} />
            <Button kind="ghost" label="Perguntar ao FDAIE" onPress={() => go(self, 'perguntar')} />
          </View>
        ) : (
          <>
            <T size={13} muted style={{ lineHeight: 19 }}>Com o modelo local, o FDAIE escreve um plano à medida e responde a perguntas sobre o seu dia, sem internet.</T>
            <ModelLink kind="solid" label="Descarregar modelo" style={{ alignSelf: 'flex-start' }} />
          </>
        )}
        {!!plan.error && <T size={13} style={{ color: theme.accent }}>{plan.error}</T>}
      </Card>

      <SectionTitle>Hoje, por ordem</SectionTitle>
      <Timeline items={events} />

      <SectionTitle action={<Button kind="ghost" label="Semana" onPress={() => go(self, 'semana')} style={{ minHeight: 36 }} />}>Últimos 7 dias</SectionTitle>
      <WeekGrid data={data} compact />

      <SectionTitle>As suas apps</SectionTitle>
      <Group>
        {s.fastingChecked && !s.fastingAllowed ? <Line title="Jejum" subtitle="Segurança e informação" onPress={() => go('fasting')} />
          : <Line title="Jejum" subtitle="Planos, fases e avisos" onPress={() => go('fasting')} />}
        {withTreino && <Line title="Treino" subtitle="Planos, sessão guiada e recordes" onPress={() => { if (hasModule('workout')) go('workout'); }} />}
        <Line title="Bem-estar" subtitle="Água, sono, hábitos, respiração e diário" onPress={() => go('wellbeing')} />
        <Line title="Calorias" subtitle="Diário de refeições" onPress={() => go('calories')} />
        <Line last title="Resumo e relógio" subtitle="Passos, coração, visão 360 e privacidade" onPress={() => go('health', 'resumo')} />
      </Group>
      <T size={12} muted>{`${NOTE} Se sentir tonturas, fraqueza ou mal-estar, pare e procure ajuda.`}</T>

      <Sheet visible={moodOpen} onClose={() => setMoodOpen(false)}>
        <View style={{ gap: 16 }}>
          <Dot size={22}>Como se sente?</Dot>
          <LevelPicker value={0} names={MOOD_NAMES} onChange={(m) => { act.saveMood(m); setMoodOpen(false); }} />
          <T size={13} muted>Fica no diário do Bem-estar, só neste telefone. Pode acrescentar uma nota no diário.</T>
          <Button kind="ghost" label="Abrir o diário" onPress={() => { setMoodOpen(false); go('wellbeing', 'diario'); }} />
        </View>
      </Sheet>
    </Screen>
  );
}

const KIND_MARK: Record<TimelineItem['kind'], string> = { jejum: 'J', fase: 'F', refeicao: 'R', agua: 'A', treino: 'T', sono: 'S', humor: 'H' };

function Timeline({ items }: { items: TimelineItem[] }) {
  const { theme } = useTheme();
  if (!items.length) return <T size={14} muted>Ainda não há registos de hoje. O que registar no Jejum, no Treino, no Bem-estar ou nas Calorias aparece aqui, por ordem.</T>;
  return (
    <Group>
      {items.map((it, i) => (
        <Line key={it.id} last={i === items.length - 1} title={it.title} subtitle={it.detail}
          left={
            <View style={{ width: 52, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: it.kind === 'fase' || it.kind === 'jejum' ? theme.accent : theme.ink, opacity: it.kind === 'fase' ? 0.6 : 1 }}
                accessibilityLabel={KIND_MARK[it.kind]} />
              <T size={13} muted style={{ fontVariant: ['tabular-nums'] }}>{it.at !== null ? fmtTime(it.at) : 'Dia'}</T>
            </View>
          } />
      ))}
    </Group>
  );
}

// ---------------------------------------------------------------- semana

function WeekGrid({ data, compact }: { data: HubData; compact?: boolean }) {
  const { ctx } = data;
  const days = useMemo(() => weekSeries(ctx, dayKey(ctx.now), 7, data.phoneSteps), [ctx, data.phoneSteps]);
  const today = dayKey(ctx.now);
  const label = (d: string) => WEEKDAY_ABBR[parseDay(d).getDay()].slice(0, compact ? 1 : 3);
  const tiles: { id: string; title: string; summary: string; values: number[]; goal?: number; format: (v: number) => string }[] = [];
  if (ctx.safety.fastingAllowed) {
    const v = days.map((d) => d.fastH);
    tiles.push({ id: 'jejum', title: 'Jejum', summary: `${v.filter((x) => x > 0).length} dias`, values: v, goal: ctx.fasting.plan.fastHours, format: (x) => fmtHours(x) });
  }
  const tv = days.map((d) => d.workoutMin);
  tiles.push({ id: 'treino', title: 'Treino', summary: `${tv.reduce((a, b) => a + b, 0)} min`, values: tv, format: (x) => `${Math.round(x)} min` });
  const wv = days.map((d) => d.waterMl);
  const wd = wv.filter((x) => x > 0);
  tiles.push({ id: 'agua', title: 'Água', summary: wd.length ? `média ${fmtMl(wd.reduce((a, b) => a + b, 0) / wd.length)}` : 'sem registo', values: wv, goal: ctx.water.goal, format: (x) => fmtMl(x) });
  const sv = days.map((d) => d.sleepH ?? 0);
  const sd = days.map((d) => d.sleepH).filter((x): x is number => x !== null);
  tiles.push({ id: 'sono', title: 'Sono', summary: sd.length ? `média ${fmtDuration((sd.reduce((a, b) => a + b, 0) / sd.length) * 60)}` : 'sem registo', values: sv, goal: ctx.sleep.goal / 60, format: (x) => (x ? fmtDuration(x * 60) : 'sem registo') });

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {tiles.map((t) => (
        <View key={t.id} style={{ width: '48%', flexGrow: 1 }}>
          <Card style={{ padding: 16, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <T size={13} weight="600">{t.title}</T>
              <T size={11} muted numberOfLines={1} style={{ flexShrink: 1, marginLeft: 8 }}>{t.summary}</T>
            </View>
            <Bars height={compact ? 48 : 72} goal={t.goal} format={t.format}
              data={days.map((d, i) => ({ label: label(d.day), value: t.values[i], highlight: d.day === today }))} />
          </Card>
        </View>
      ))}
    </View>
  );
}

function WeekScreen() {
  const data = useHubData();
  const lines = useMemo(() => weekReview(data.ctx, data.phoneSteps), [data.ctx, data.phoneSteps]);
  if (!data.ready) return <Screen title="Semana"><Loading /></Screen>;
  return (
    <Screen title="Semana" subtitle="Últimos 7 dias, hoje incluído">
      <WeekGrid data={data} />
      <T size={12} muted>Hoje fica em destaque. A linha tracejada marca a meta, quando existe. O jejum conta o maior jejum terminado em cada dia.</T>
      <SectionTitle>Revisão</SectionTitle>
      <Card style={{ gap: 8 }}>
        {lines.length ? lines.map((l) => <T key={l} size={15} style={{ lineHeight: 22 }}>{l}</T>)
          : <T size={15} muted style={{ lineHeight: 22 }}>Ainda há poucos registos nesta semana. Com mais alguns dias, a revisão mostra o jejum, o treino, a água e o sono lado a lado.</T>}
      </Card>
      <T size={12} muted>{NOTE}</T>
    </Screen>
  );
}

// ---------------------------------------------------------------- pontuação

const ORDER: ScorePartId[] = ['jejum', 'movimento', 'agua', 'sono', 'humor', 'calorias'];

function ScoreScreen() {
  const data = useHubData();
  const score = useMemo(() => dayScore(data.ctx), [data.ctx]);
  if (!data.ready) return <Screen title="Pontuação"><Loading /></Screen>;
  if (!data.ctx.safety.showScore || !score) {
    return (
      <Screen title="Pontuação">
        <Card style={{ gap: 8 }}>
          <Dot size={22}>Sem pontuação</Dot>
          <T size={15} muted style={{ lineHeight: 22 }}>Com as respostas que deu no Jejum, o Saúde Hoje não mostra pontuações nem metas de calorias. A linha do tempo e as apps continuam disponíveis.</T>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen title="Pontuação" subtitle="Como é calculada a de hoje">
      <Card style={{ alignItems: 'center', gap: 4 }}>
        <Dot size={44}>{score.score === null ? 'Sem dados' : `${score.score}`}</Dot>
        <T size={13} muted>{score.score === null ? 'Ainda não há dados de hoje' : 'de 100, com os dados de hoje'}</T>
      </Card>
      {score.parts.length > 0 && (
        <>
          <SectionTitle>Entram na conta</SectionTitle>
          <Group>
            {score.parts.map((p, i) => (
              <Line key={p.id} last={i === score.parts.length - 1} title={`${p.label}: ${Math.round(p.value * 100)}%`}
                subtitle={`${p.detail} Pesa ${Math.round(p.share * 100)}% e dá ${Math.round(p.points)} pontos.`} />
            ))}
          </Group>
        </>
      )}
      {score.missing.length > 0 && (
        <>
          <SectionTitle>Fora da conta hoje</SectionTitle>
          <Group>
            {score.missing.map((m, i) => <Line key={m.id} last={i === score.missing.length - 1} title={m.label} subtitle={m.reason} />)}
          </Group>
        </>
      )}
      <SectionTitle>Regras</SectionTitle>
      <Card style={{ gap: 8 }}>
        <T size={14} style={{ lineHeight: 21 }}>{`Cada parte vale o seu progresso, de 0 a 100%. Pesos de base: ${ORDER.map((id) => `${PART_LABEL[id].toLowerCase()} ${WEIGHTS[id]}`).join(', ')}.`}</T>
        <T size={14} style={{ lineHeight: 21 }}>Quando falta um dado, essa parte sai da conta e o peso passa para as outras. Um dado em falta nunca baixa a pontuação.</T>
        <T size={14} style={{ lineHeight: 21 }}>Jejum: progresso face à meta do plano, sem contar além dela. Movimento: o melhor entre os passos e 30 minutos de treino. Água: conta quando regista água nos últimos dias.</T>
        <T size={14} style={{ lineHeight: 21 }}>Humor: peso pequeno e nunca abaixo de metade. Calorias: só com um valor de referência definido por si; ficar abaixo não penaliza nem dá mais pontos.</T>
      </Card>
      <T size={12} muted>{`A pontuação é só uma forma de ver o dia, não uma avaliação. ${NOTE}`}</T>
    </Screen>
  );
}

// ---------------------------------------------------------------- perguntar ao FDAIE

type Msg = { mine: boolean; text: string };
const QUICK = ['O que devo priorizar hoje?', 'Posso treinar durante o jejum?', 'Como recupero de uma noite curta?', 'O que como depois do treino?'];
const QUICK_ED = ['O que devo priorizar hoje?', 'Como recupero de uma noite curta?', 'Como encaixo uma caminhada no dia?'];

function AskScreen(_: ScreenProps) {
  const { theme } = useTheme();
  const { go } = useNav();
  const data = useHubData();
  const ai = useAi();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<any>(null);
  const s = data.ctx.safety;

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || draft !== null) return;
    setText(''); setError(null); setDraft('');
    setMsgs((m) => [...m, { mine: true, text: question }]);
    learnFrom('saude', 'pesquisa', question).catch(() => {});
    const r = await askAbout(contextText(hubFacts(data.ctx)), askPrompt(question, s), (acc) => setDraft(acc));
    setDraft(null);
    if (r) { setMsgs((m) => [...m, { mine: false, text: r }]); tap('success'); }
    else setError('O modelo não respondeu. Tente de novo ou pergunte de outra forma.');
  };

  return (
    <Screen title="Perguntar ao FDAIE" scroll={false}>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }} keyboardShouldPersistTaps="handled">
        {!ai.ready ? (
          <Card style={{ gap: 12 }}>
            <Dot size={22}>Modelo local em falta</Dot>
            <T size={15} muted style={{ lineHeight: 22 }}>As respostas usam o modelo do FDAIE no próprio telefone, sem internet e sem enviar nada. Descarregue um modelo para perguntar sobre o seu dia.</T>
            <ModelLink kind="solid" label="Descarregar modelo" />
          </Card>
        ) : (
          <>
            {!msgs.length && draft === null && <T size={14} muted style={{ lineHeight: 21 }}>O FDAIE responde com os dados de hoje do Jejum, do Treino, do Bem-estar e das Calorias, que ficam no telefone.</T>}
            {msgs.map((m, i) => <Bubble key={i} mine={m.mine} text={m.text} />)}
            {draft !== null && <Bubble mine={false} text={draft || 'A pensar'} />}
            <Chips>{(s.ed || !s.fastingAllowed ? QUICK_ED : QUICK).map((q) => <Chip key={q} label={q} onPress={() => ask(q)} />)}</Chips>
          </>
        )}
        {!!error && <T size={14} style={{ color: theme.accent }}>{error}</T>}
        <T size={12} muted>{NOTE}</T>
      </ScrollView>
      {ai.ready && (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'flex-end', borderTopWidth: 0.5, borderColor: theme.line }}>
          <Field value={text} onChangeText={setText} placeholder="Escreva a sua pergunta" multiline maxHeight={120} containerStyle={{ flex: 1 }} accessibilityLabel="Pergunta ao FDAIE" />
          {draft !== null ? <Button kind="ghost" label="Parar" onPress={() => stopGenerating()} /> : <Button kind="accent" label="Enviar" disabled={!text.trim()} onPress={() => ask(text)} />}
        </View>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------- cartão do ecrã inicial

/** Cartão do ecrã inicial: pontuação de hoje (quando se mostra) e a primeira linha do plano. */
export function HubCard() {
  const { go } = useNav();
  const data = useHubData({ light: true });
  const score = useMemo(() => dayScore(data.ctx), [data.ctx]);
  const first = useMemo(() => dayPlan(data.ctx)[0]?.text ?? '', [data.ctx]);
  if (!data.ready) return null;
  return (
    <Card onPress={() => go('health')} accessibilityLabel="Abrir Saúde Hoje">
      <T size={12} muted weight="600">Saúde Hoje</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{score && score.score !== null ? `${score.score} de 100` : 'O seu dia'}</Dot>
      <T size={13} muted numberOfLines={2}>{first}</T>
    </Card>
  );
}

export const HUB_SCREENS = { index: HubHome, pontuacao: ScoreScreen, semana: WeekScreen, perguntar: AskScreen };

registerModule({
  id: MODULE_ID,
  title: 'Saúde Hoje',
  glyph: 'H',
  tagline: 'Jejum, treino, bem-estar e calorias num só dia',
  order: 1,
  // Abre como início da Saúde (apps/saude/index.ts) e como primeiro ecrã da app autónoma; fica fora da gaveta para não repetir a Saúde.
  hidden: true,
  screens: HUB_SCREENS,
  sources: [],
});

registerHealthMetrics();
