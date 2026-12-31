import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { chat, llmErrorText, stopGenerating, type ChatMsg } from '@nothing/core/llm';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Bubble, Button, Card, Chip, Chips, Dot, Field, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { learnFrom, useAi } from '@nothing/services/ai';
import { useTreino } from '@nothing/services/treino/ponte';
import { useKcal, useWaterToday } from './hooks';
import {
  COACH_SYSTEM, INSIGHT_PROMPT, coachFacts, dayKey, fmtWhen, localTips, mayOfferPlans, mayShowPoints, planOf, ruleInsights, suggestPlan, suggestWindow,
} from './logic';
import { addCoach, clearCoach, setInsight, setPlan, startFast, useFasting } from './store';
import { CareScreen } from './screens';
import { ModelLink } from '@nothing/services/solo/launcherOnly';

const QUICK = ['Em que fase estou e o que significa?', 'O que posso beber durante o jejum?', 'Como termino o jejum sem exageros?', 'Tenho fome, o que faço?'];

/** Variação do peso entre o primeiro e o último registo das últimas 4 semanas (Treino, peso e medidas). */
export function weightTrend(body: { date: string; kg: number }[], now = new Date()): number | null {
  const from = new Date(now.getTime() - 28 * 86400000).toISOString().slice(0, 10);
  const list = body.filter((b) => b.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  if (list.length < 2) return null;
  return Math.round((list[list.length - 1].kg - list[0].kg) * 10) / 10;
}

/**
 * Perguntar ao FDAIE: análise do dia a partir do próprio histórico, sugestão da próxima janela e perguntas
 * sobre o jejum em curso, tudo com o modelo local. Sem modelo, mostra as análises por regras.
 */
export function CoachScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useFasting();
  const ai = useAi();
  const water = useWaterToday();
  const kcal = useKcal();
  const w = useTreino();
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'ask' | 'insight'>(null);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<any>(null);

  if (s.ready && !mayOfferPlans(s.flags)) return <CareScreen />;

  const now = Date.now();
  const plan = planOf(s.plan, s.customH);
  const tips = localTips({ history: s.history, active: s.active, now, waterToday: water.today, waterGoal: water.goal });
  const insights = ruleInsights({ history: s.history, now, water: water.log, waterGoal: water.goal, targetH: plan.fastHours });
  const suggestion = suggestPlan(s.history, s.plan, now);
  const win = suggestWindow(s.history, plan, now, s.active);
  const todayInsight = s.insight?.day === dayKey(now) ? s.insight.text : null;

  const facts = () => coachFacts({
    history: s.history, plan, active: s.active, now: Date.now(), waterToday: water.today, waterGoal: water.goal,
    weightTrendKg: weightTrend(w.body), kcalToday: kcal.today, showStreak: mayShowPoints(s.flags, s.prefs.points),
  });
  const system = () => `${COACH_SYSTEM}\nFactos sobre a pessoa (do próprio telefone):\n- ${facts().join('\n- ')}`;

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText(''); setError(null); setBusy('ask'); setDraft('');
    addCoach({ role: 'user', content: question, at: Date.now() });
    learnFrom('saude', 'pesquisa', question).catch(() => {});
    const msgs: ChatMsg[] = [
      { role: 'system', content: system() },
      ...s.coach.slice(-6).map((m) => ({ role: m.role, content: m.content }) as ChatMsg),
      { role: 'user', content: question },
    ];
    try {
      const r = await chat(msgs, (acc) => setDraft(acc), { maxTokens: 320, temperature: 0.4 });
      addCoach({ role: 'assistant', content: r.trim() || 'Não consegui responder. Tente perguntar de outra forma.', at: Date.now() });
      tap('success');
    } catch (e) {
      setError(llmErrorText(e));
    } finally {
      setBusy(null); setDraft(null);
    }
  };

  const makeInsight = async () => {
    if (busy) return;
    setError(null); setBusy('insight'); setDraft('');
    try {
      const r = await chat([{ role: 'system', content: system() }, { role: 'user', content: INSIGHT_PROMPT }], (acc) => setDraft(acc), { maxTokens: 180, temperature: 0.3 });
      if (r.trim()) { setInsight({ day: dayKey(Date.now()), text: r.trim() }); tap('success'); }
      else setError('O modelo não devolveu texto. Tente de novo.');
    } catch (e) {
      setError(llmErrorText(e));
    } finally {
      setBusy(null); setDraft(null);
    }
  };

  return (
    <Screen title="Perguntar ao FDAIE" scroll={false}>
      <ScrollView ref={scroll} onContentSizeChange={() => { if (busy === 'ask' || s.coach.length) scroll.current?.scrollToEnd({ animated: false }); }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 8 }}>
          <T size={12} muted weight="600">{todayInsight ? 'Análise de hoje, pelo FDAIE' : 'Análise do seu histórico'}</T>
          {todayInsight ? <T size={15} style={{ lineHeight: 23 }}>{todayInsight}</T>
            : busy === 'insight' ? <T size={15} style={{ lineHeight: 23 }}>{draft || 'A analisar'}</T>
            : insights.map((x) => <T key={x.id} size={15} style={{ lineHeight: 23 }}>{x.text}</T>)}
          {ai.ready ? (
            !todayInsight && <Button label={busy === 'insight' ? 'A analisar' : 'Pedir análise ao FDAIE'} disabled={!!busy} onPress={makeInsight} />
          ) : (
            <T size={13} muted>Análise feita por regras sobre o seu histórico. Com o modelo local, o FDAIE escreve uma análise do dia.</T>
          )}
        </Card>

        {win && (
          <Card style={{ gap: 8 }}>
            <T size={12} muted weight="600">Próxima janela sugerida</T>
            <T size={15} style={{ lineHeight: 23 }}>{`Começar ${fmtWhen(win.start, now)} e terminar ${fmtWhen(win.end, now)}, com o plano ${plan.name}.`}</T>
            <T size={13} muted>{`${win.reason} É só uma sugestão: escolha o que lhe for mais confortável.`}</T>
            {Math.abs(win.start - now) <= 30 * 60000 && <Button kind="accent" label="Começar agora" onPress={() => { startFast(); tap('success'); go('fasting'); }} />}
          </Card>
        )}

        <Card style={{ gap: 8 }}>
          <T size={12} muted weight="600">Dicas de agora</T>
          {tips.map((t, i) => <T key={i} size={15} style={{ lineHeight: 23 }}>{t}</T>)}
        </Card>

        {suggestion && (
          <Card style={{ gap: 12 }}>
            <T size={12} muted weight="600">Sugestão de plano</T>
            <T size={15} style={{ lineHeight: 23 }}>{suggestion.reason}</T>
            <Button kind="accent" label={`Usar ${planOf(suggestion.plan).name}`} onPress={() => { setPlan(suggestion.plan); tap('success'); }} />
          </Card>
        )}

        <SectionTitle action={s.coach.length ? <Button kind="ghost" label="Limpar" onPress={clearCoach} style={{ minHeight: 36 }} /> : undefined}>Perguntas</SectionTitle>
        {!ai.ready ? (
          <Card style={{ gap: 12 }}>
            <Dot size={22}>Modelo local em falta</Dot>
            <T size={15} muted style={{ lineHeight: 22 }}>As respostas usam o modelo do FDAIE no próprio telefone, sem internet e sem enviar nada. Descarregue um modelo para fazer perguntas sobre o jejum em curso.</T>
            <ModelLink kind="solid" label="Descarregar modelo" />
          </Card>
        ) : (
          <>
            {!s.coach.length && busy !== 'ask' && <T size={14} muted>Pergunte sobre a fase em que está, a fome, a água, as calorias de hoje ou como terminar o jejum. O FDAIE usa o seu histórico, que fica no telefone.</T>}
            {s.coach.map((m, i) => <Bubble key={`${m.at}-${i}`} mine={m.role === 'user'} text={m.content} />)}
            {busy === 'ask' && <Bubble mine={false} text={draft || 'A pensar'} />}
            <Chips>{QUICK.map((q) => <Chip key={q} label={q} onPress={() => ask(q)} />)}</Chips>
          </>
        )}
        {!!error && <T size={14} style={{ color: theme.accent }}>{error}</T>}
        <T size={12} muted>Informação geral, não substitui aconselhamento médico.</T>
      </ScrollView>
      {ai.ready && (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'flex-end', borderTopWidth: 0.5, borderColor: theme.line }}>
          <Field value={text} onChangeText={setText} placeholder="Escreva a sua pergunta" multiline maxHeight={120} containerStyle={{ flex: 1 }} accessibilityLabel="Pergunta ao FDAIE" />
          {busy ? <Button kind="ghost" label="Parar" onPress={() => stopGenerating()} /> : <Button kind="accent" label="Enviar" disabled={!text.trim()} onPress={() => ask(text)} />}
        </View>
      )}
    </Screen>
  );
}
