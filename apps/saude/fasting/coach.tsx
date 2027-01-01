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
import { tSaude } from '../i18n';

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
      else setError(tSaude('fasting_coach.modelo_nao_devolveu_texto'));
    } catch (e) {
      setError(llmErrorText(e));
    } finally {
      setBusy(null); setDraft(null);
    }
  };

  return (
    <Screen title={tSaude('fasting_coach.perguntar_ao_fdaie')} scroll={false}>
      <ScrollView ref={scroll} onContentSizeChange={() => { if (busy === 'ask' || s.coach.length) scroll.current?.scrollToEnd({ animated: false }); }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 8 }}>
          <T size={12} muted weight="600">{todayInsight ? tSaude('fasting_coach.analise_hoje_pelo_fdaie') : tSaude('fasting_coach.analise_seu_historico')}</T>
          {todayInsight ? <T size={15} style={{ lineHeight: 23 }}>{todayInsight}</T>
            : busy === 'insight' ? <T size={15} style={{ lineHeight: 23 }}>{draft || tSaude('fasting_coach.analisar')}</T>
            : insights.map((x) => <T key={x.id} size={15} style={{ lineHeight: 23 }}>{x.text}</T>)}
          {ai.ready ? (
            !todayInsight && <Button label={busy === 'insight' ? tSaude('fasting_coach.analisar') : tSaude('fasting_coach.pedir_analise_ao_fdaie')} disabled={!!busy} onPress={makeInsight} />
          ) : (
            <T size={13} muted>{tSaude('fasting_coach.analise_feita_regras_sobre')}</T>
          )}
        </Card>

        {win && (
          <Card style={{ gap: 8 }}>
            <T size={12} muted weight="600">{tSaude('fasting_coach.proxima_janela_sugerida')}</T>
            <T size={15} style={{ lineHeight: 23 }}>{tSaude('fasting_coach.comecar_terminar_plano', { v: fmtWhen(win.start, now), v2: fmtWhen(win.end, now), planName: plan.name })}</T>
            <T size={13} muted>{tSaude('fasting_coach.so_sugestao_escolha_lhe', { reason: win.reason })}</T>
            {Math.abs(win.start - now) <= 30 * 60000 && <Button kind="accent" label={tSaude('fasting_coach.comecar_agora')} onPress={() => { startFast(); tap('success'); go('fasting'); }} />}
          </Card>
        )}

        <Card style={{ gap: 8 }}>
          <T size={12} muted weight="600">{tSaude('fasting_coach.dicas_agora')}</T>
          {tips.map((t, i) => <T key={i} size={15} style={{ lineHeight: 23 }}>{t}</T>)}
        </Card>

        {suggestion && (
          <Card style={{ gap: 12 }}>
            <T size={12} muted weight="600">{tSaude('fasting_coach.sugestao_plano')}</T>
            <T size={15} style={{ lineHeight: 23 }}>{suggestion.reason}</T>
            <Button kind="accent" label={tSaude('fasting_coach.usar', { name: planOf(suggestion.plan).name })} onPress={() => { setPlan(suggestion.plan); tap('success'); }} />
          </Card>
        )}

        <SectionTitle action={s.coach.length ? <Button kind="ghost" label={tSaude('fasting_coach.limpar')} onPress={clearCoach} style={{ minHeight: 36 }} /> : undefined}>{tSaude('fasting_coach.perguntas')}</SectionTitle>
        {!ai.ready ? (
          <Card style={{ gap: 12 }}>
            <Dot size={22}>{tSaude('fasting_coach.modelo_local_falta')}</Dot>
            <T size={15} muted style={{ lineHeight: 22 }}>{tSaude('fasting_coach.respostas_usam_modelo_fdaie')}</T>
            <ModelLink kind="solid" label={tSaude('fasting_coach.descarregar_modelo')} />
          </Card>
        ) : (
          <>
            {!s.coach.length && busy !== 'ask' && <T size={14} muted>{tSaude('fasting_coach.pergunte_sobre_fase_esta')}</T>}
            {s.coach.map((m, i) => <Bubble key={`${m.at}-${i}`} mine={m.role === 'user'} text={m.content} />)}
            {busy === 'ask' && <Bubble mine={false} text={draft || 'A pensar'} />}
            <Chips>{QUICK.map((q) => <Chip key={q} label={q} onPress={() => ask(q)} />)}</Chips>
          </>
        )}
        {!!error && <T size={14} style={{ color: theme.accent }}>{error}</T>}
        <T size={12} muted>{tSaude('fasting_coach.informacao_geral_nao_substitui')}</T>
      </ScrollView>
      {ai.ready && (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'flex-end', borderTopWidth: 0.5, borderColor: theme.line }}>
          <Field value={text} onChangeText={setText} placeholder={tSaude('fasting_coach.escreva_sua_pergunta')} multiline maxHeight={120} containerStyle={{ flex: 1 }} accessibilityLabel={tSaude('fasting_coach.pergunta_ao_fdaie')} />
          {busy ? <Button kind="ghost" label={tSaude('fasting_coach.parar')} onPress={() => stopGenerating()} /> : <Button kind="accent" label={tSaude('fasting_coach.enviar')} disabled={!text.trim()} onPress={() => ask(text)} />}
        </View>
      )}
    </Screen>
  );
}
