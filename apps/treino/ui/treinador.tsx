// Treinador: ajustes do próximo treino (regras), explicação e perguntas com o modelo do telefone, plano proposto pelo
// modelo dentro do catálogo. Sem modelo, tudo funciona pelas regras e há um botão para o descarregar.
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { chat, structured } from '@nothing/core/llm';
import { Bubble, Dot, Field, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { useAi } from '@nothing/services/ai';
import { ModelLink } from '@nothing/services/solo/launcherOnly';
import { todayISO, uid } from '@nothing/services/productivity/shared';
import { adoptProgram, displayName, plannedFor, useWorkout, type Routine } from '../store';
import { PLAN_SCHEMA, SAFETY, adjustments, adjustmentsText, allowedIds, mentionsInjury, INJURY_REPLY, routinesFromModel, ruleAnswer, systemPrompt, techniqueContext } from '../logica/treinador';
import { gerarPrograma } from '../logica/planos';
import { BigButton, Label, Pill } from './estilo';
import { useStart } from './comum';
import { tTreino } from '../i18n';

type Msg = { mine: boolean; text: string };
const SUGGEST = ['Como se faz o peso morto romeno?', 'Quanto tempo descanso?', 'O que são repetições em reserva?', 'Treino para o judo'];

export function TreinadorScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const ai = useAi();
  const start = useStart();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<null | 'ask' | 'explain' | 'plan'>(null);
  const [explain, setExplain] = useState('');
  const [proposal, setProposal] = useState<Routine[] | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  const scroll = useRef<any>(null);
  const r = plannedFor(todayISO(), w) ?? w.routines[0] ?? null;
  const adj = useMemo(() => (r ? adjustments(r, w.sessions) : []), [r, w.sessions]);

  const ask = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setQ('');
    setMsgs((m) => [...m, { mine: true, text: t }]);
    tap('select');
    // Dor e lesões: sempre a mesma resposta prudente, com ou sem modelo.
    if (mentionsInjury(t)) { setMsgs((m) => [...m, { mine: false, text: INJURY_REPLY }]); return; }
    if (!ai.ready) { setMsgs((m) => [...m, { mine: false, text: ruleAnswer(t).text }]); return; }
    setBusy('ask');
    setMsgs((m) => [...m, { mine: false, text: '' }]);
    try {
      const ctx = techniqueContext(t);
      const out = await chat([
        { role: 'system', content: `${systemPrompt(w.perfil)}${ctx ? `\n${ctx}` : ''}` },
        ...msgs.slice(-6).map((x) => ({ role: x.mine ? 'user' as const : 'assistant' as const, content: x.text })),
        { role: 'user', content: t },
      ], (s) => setMsgs((m) => [...m.slice(0, -1), { mine: false, text: s }]), { maxTokens: 260, temperature: 0.4 });
      setMsgs((m) => [...m.slice(0, -1), { mine: false, text: out || ruleAnswer(t).text }]);
    } catch {
      setMsgs((m) => [...m.slice(0, -1), { mine: false, text: ruleAnswer(t).text }]);
    } finally {
      setBusy(null);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    }
  };

  const runExplain = async () => {
    if (!r || busy) return;
    setBusy('explain'); setExplain('');
    try {
      const out = await chat([
        { role: 'system', content: systemPrompt(w.perfil) },
        { role: 'user', content: `Explica em 3 ou 4 frases simples porque o próximo treino ${r.name} muda assim (as regras já decidiram, não mudes números):\n${adjustmentsText(adj)}` },
      ], setExplain, { maxTokens: 220, temperature: 0.3 });
      setExplain(out);
    } catch { setExplain(''); } finally { setBusy(null); }
  };

  const runPlan = async () => {
    if (busy) return;
    setBusy('plan'); setPlanErr(null); setProposal(null);
    const base = gerarPrograma(w.perfil, uid).routines;
    try {
      const raw = await structured<any>([
        { role: 'system', content: systemPrompt(w.perfil) },
        { role: 'user', content: `Propõe um plano semanal com ${Math.min(6, w.perfil.dias)} treinos diferentes no máximo. Usa só estes ids de exercícios: ${allowedIds(w.perfil).slice(0, 90).join('; ')}. Responde só em JSON.` },
      ], PLAN_SCHEMA, 700);
      const routines = routinesFromModel(raw, base, uid);
      if (routines) setProposal(routines);
      else { setProposal(base); setPlanErr('O modelo não deu um plano válido. Este é o plano das regras para o seu perfil.'); }
    } catch {
      setProposal(base);
      setPlanErr('O modelo não respondeu. Este é o plano das regras para o seu perfil.');
    } finally { setBusy(null); }
  };

  return (
    <Screen title={tTreino('ui_treinador.treinador')}>
      <T size={14} muted>{ai.ready ? tTreino('ui_treinador.modelo_corre_telefone_nada') : tTreino('ui_treinador.sem_modelo_descarregado_treinador')}</T>
      {!ai.ready && <ModelLink />}

      {r && adj.length > 0 && (
        <>
          <SectionTitle>{tTreino('ui_treinador.proximo_treino', { rName: r.name })}</SectionTitle>
          <View>
            {adj.map((a, i) => (
              <View key={a.uid} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: theme.line }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: a.target.kind === 'subir' ? theme.accent : a.target.kind === 'aliviar' ? theme.ink : theme.line }} />
                <View style={{ flex: 1 }}>
                  <T size={15} weight="600">{displayName(r.items.find((x) => x.uid === a.uid)?.ex ?? { id: '', name: a.name })}</T>
                  <T size={13} muted>{a.target.reason}</T>
                </View>
              </View>
            ))}
          </View>
          {ai.ready && <BigButton kind="ghost" label={busy === 'explain' ? tTreino('ui_treinador.explicar') : tTreino('ui_treinador.explicar_porque')} disabled={!!busy} onPress={runExplain} />}
          {!!explain && <T size={15} style={{ lineHeight: 23 }}>{explain}</T>}
          <BigButton label={tTreino('ui_treinador.comecar', { rName: r.name })} onPress={() => start(r)} />
        </>
      )}

      <SectionTitle>{tTreino('ui_treinador.plano')}</SectionTitle>
      <T size={14} muted>{tTreino('ui_treinador.plano_novo_partir_suas')}</T>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <BigButton kind="ghost" label={tTreino('ui_treinador.plano_pelas_regras')} onPress={() => go('workout', 'programa', { objectivo: w.perfil.objectivo })} style={{ flex: 1 }} />
        {ai.ready && <BigButton kind="solid" label={busy === 'plan' ? tTreino('ui_treinador.pensar') : tTreino('ui_treinador.proposta_modelo')} disabled={!!busy} onPress={runPlan} style={{ flex: 1 }} />}
      </View>
      {proposal && (
        <View style={{ gap: 12 }}>
          {!!planErr && <T size={13} muted>{planErr}</T>}
          {proposal.map((x) => (
            <View key={x.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: theme.line }}>
              <T size={15} weight="700">{x.name}</T>
              <T size={13} muted>{x.items.map((i) => displayName(i.ex)).join(', ')}</T>
            </View>
          ))}
          <BigButton label={tTreino('ui_treinador.usar_este_plano')} onPress={() => { adoptProgram(w.perfil, proposal); setProposal(null); tap('success'); }} />
        </View>
      )}

      <SectionTitle>{tTreino('ui_treinador.perguntar')}</SectionTitle>
      <ScrollView ref={scroll} style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }} nestedScrollEnabled>
        {!msgs.length && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SUGGEST.map((s) => <Pill key={s} label={s} onPress={() => ask(s)} />)}
          </View>
        )}
        {msgs.map((m, i) => <Bubble key={i} mine={m.mine} text={m.text || 'A pensar'} />)}
      </ScrollView>
      <Field value={q} onChangeText={setQ} onSubmitEditing={() => ask(q)} returnKeyType="send" placeholder={tTreino('ui_treinador.tecnica_descanso_progressao')} accessibilityLabel={tTreino('ui_treinador.pergunta_ao_treinador')} />
      <BigButton label={tTreino('ui_treinador.perguntar')} disabled={!q.trim() || !!busy} onPress={() => ask(q)} />
      <Label>{tTreino('ui_treinador.seguranca')}</Label>
      <T size={12} muted>{tTreino('ui_treinador.dor_ou_lesao_pare', { SAFETY })}</T>
    </Screen>
  );
}
