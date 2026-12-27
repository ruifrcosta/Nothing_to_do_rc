import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { chat, llmErrorText, stopGenerating, useLlm, type ChatMsg } from '@nothing/core/llm';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Bubble, Button, Card, Chip, Chips, Dot, Field, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { useSettings, waterGoalOf, waterOn, todayKey } from '../wellbeing/store';
import { useWater } from '../wellbeing/water';
import { useWorkout } from '../workout/store';
import { COACH_SYSTEM, coachFacts, localTips, mayOfferPlans, planOf, suggestPlan } from './logic';
import { addCoach, clearCoach, setPlan, useFasting } from './store';

const QUICK = ['O que posso beber durante o jejum?', 'Como termino o jejum sem exageros?', 'Que plano me aconselhas?', 'Tenho fome, o que faço?'];

/** Variação do peso entre o primeiro e o último registo das últimas 4 semanas (Treino, peso e medidas). */
export function weightTrend(body: { date: string; kg: number }[], now = new Date()): number | null {
  const from = new Date(now.getTime() - 28 * 86400000).toISOString().slice(0, 10);
  const list = body.filter((b) => b.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  if (list.length < 2) return null;
  return Math.round((list[list.length - 1].kg - list[0].kg) * 10) / 10;
}

/** Treinador de jejum: dicas do próprio histórico e perguntas, tudo com o modelo local do FDAIE. */
export function CoachScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useFasting();
  const llm = useLlm();
  const [settings] = useSettings();
  const { log } = useWater();
  const w = useWorkout();
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<any>(null);

  const now = Date.now();
  const plan = planOf(s.plan, s.customH);
  const waterGoal = waterGoalOf(settings);
  const waterToday = waterOn(log, todayKey());
  const tips = localTips({ history: s.history, active: s.active, now, waterToday, waterGoal });
  const suggestion = mayOfferPlans(s.flags) ? suggestPlan(s.history, s.plan, now) : null;
  const ready = llm.status === 'ready';

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText(''); setError(null); setBusy(true); setDraft('');
    addCoach({ role: 'user', content: question, at: Date.now() });
    const facts = coachFacts({ history: s.history, plan, active: s.active, now: Date.now(), waterToday, waterGoal, weightTrendKg: weightTrend(w.body) });
    const msgs: ChatMsg[] = [
      { role: 'system', content: `${COACH_SYSTEM}\nFactos sobre a pessoa (do próprio telefone):\n- ${facts.join('\n- ')}` },
      ...s.coach.slice(-6).map((m) => ({ role: m.role, content: m.content }) as ChatMsg),
      { role: 'user', content: question },
    ];
    try {
      const r = await chat(msgs, (acc) => setDraft(acc), { maxTokens: 300, temperature: 0.4 });
      addCoach({ role: 'assistant', content: r || 'Não consegui responder. Tente perguntar de outra forma.', at: Date.now() });
      tap('success');
    } catch (e) {
      setError(llmErrorText(e));
    } finally {
      setBusy(false); setDraft(null);
    }
  };

  return (
    <Screen title="Treinador" scroll={false}>
      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 8 }}>
          <T size={12} muted weight="600">Dicas de hoje</T>
          {tips.map((t, i) => <T key={i} size={15} style={{ lineHeight: 23 }}>{t}</T>)}
        </Card>
        {suggestion && (
          <Card style={{ gap: 10 }}>
            <T size={12} muted weight="600">Sugestão de plano</T>
            <T size={15} style={{ lineHeight: 23 }}>{suggestion.reason}</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="accent" label={`Usar ${planOf(suggestion.plan).name}`} onPress={() => { setPlan(suggestion.plan); tap('success'); }} style={{ flex: 1 }} />
            </View>
          </Card>
        )}

        <SectionTitle action={s.coach.length ? <Button kind="ghost" label="Limpar" onPress={clearCoach} style={{ minHeight: 36 }} /> : undefined}>Perguntas</SectionTitle>
        {!ready ? (
          <Card style={{ gap: 10 }}>
            <Dot size={22}>Modelo local em falta</Dot>
            <T size={15} muted style={{ lineHeight: 22 }}>As respostas usam o modelo do FDAIE no próprio telefone, sem internet e sem enviar nada. Descarregue um modelo para conversar com o treinador.</T>
            <Button label="Escolher modelo" onPress={() => go('assistant', 'models')} />
          </Card>
        ) : (
          <>
            {!s.coach.length && !draft && <T size={14} muted>Pergunte sobre o seu plano, a fome, a água ou como terminar o jejum. As respostas usam o seu histórico e ficam no telefone.</T>}
            {s.coach.map((m, i) => <Bubble key={`${m.at}-${i}`} mine={m.role === 'user'} text={m.content} />)}
            {draft !== null && <Bubble mine={false} text={draft || 'A pensar'} />}
            {!!error && <T size={14} style={{ color: theme.accent }}>{error}</T>}
            <Chips>{QUICK.map((q) => <Chip key={q} label={q} onPress={() => ask(q)} />)}</Chips>
          </>
        )}
        <T size={12} muted>Informação geral, não substitui aconselhamento médico.</T>
      </ScrollView>
      {ready && (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 10, alignItems: 'flex-end', borderTopWidth: 0.5, borderColor: theme.line }}>
          <Field value={text} onChangeText={setText} placeholder="Escreva a sua pergunta" multiline maxHeight={120} containerStyle={{ flex: 1 }} accessibilityLabel="Pergunta ao treinador" />
          {busy ? <Button kind="ghost" label="Parar" onPress={() => stopGenerating()} /> : <Button kind="accent" label="Enviar" disabled={!text.trim()} onPress={() => ask(text)} />}
        </View>
      )}
    </Screen>
  );
}
