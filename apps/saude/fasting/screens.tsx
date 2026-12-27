import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { Group, Line } from '@nothing/services/productivity/shared';
import { Stepper } from '../wellbeing/charts';
import { createReminder, removeReminder } from '../wellbeing/reminders';
import { WEEKDAY_ABBR, fmtDay } from '../wellbeing/store';
import { useUndo } from '@nothing/services/undo';
import {
  CUSTOM_MAX, CUSTOM_MIN, FLAG_LABEL, NO_FLAGS, PLANS, STAGES, STAGES_NOTE, dayKey, fmtHours, hoursBetween, isComplete, mayOfferPlans, planOf, stageIndex,
  type Flags, type PlanId,
} from './logic';
import { removeFast, saveFast, setFiveTwoDays, setFlags, setPlan, setReminder, useFasting, wipeFasting } from './store';

const pad = (n: number) => String(n).padStart(2, '0');

/** Linha com caixa de marcar, para as perguntas de segurança. */
function CheckLine({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onToggle(); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: on ? 0 : 1.5, borderColor: theme.line, backgroundColor: on ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on && <View style={{ width: 11, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: '#FFFFFF', transform: [{ rotate: '-45deg' }], marginTop: -2 }} />}
      </View>
      <T size={16} style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
}

/** Pergunta de segurança, feita uma vez antes de propor planos. */
export function SafetyScreen({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { back, replace } = useNav();
  const s = useFasting();
  const [flags, setF] = useState<Flags>(s.checked ? s.flags : NO_FLAGS);
  const toggle = (k: keyof Flags) => setF((f) => ({ ...f, [k]: !f[k] }));
  const done = () => {
    setFlags(flags);
    tap('success');
    if (params?.fromSettings) back(); else replace('fasting', 'index');
  };
  return (
    <Screen title="Antes de começar">
      <T size={16} style={{ lineHeight: 25 }}>O jejum intermitente não é indicado para todas as pessoas. Marque o que se aplica a si. As respostas ficam só neste telefone.</T>
      <Card style={{ paddingVertical: 4 }}>
        {(Object.keys(FLAG_LABEL) as (keyof Flags)[]).map((k) => <CheckLine key={k} label={FLAG_LABEL[k]} on={flags[k]} onToggle={() => toggle(k)} />)}
      </Card>
      <T size={13} muted>Se toma medicação regular, tem outra doença crónica ou dúvidas, fale com o seu médico antes de começar.</T>
      <Button kind="accent" label={Object.values(flags).some(Boolean) ? 'Continuar' : 'Nenhuma se aplica, continuar'} onPress={done} />
      <T size={12} muted style={{ color: theme.muted }}>Informação geral, não substitui aconselhamento médico.</T>
    </Screen>
  );
}

/** Mensagem quando o jejum não é indicado: sem planos, com sugestão de falar com um profissional. */
export function CareScreen() {
  const { go } = useNav();
  const s = useFasting();
  const why = (Object.keys(FLAG_LABEL) as (keyof Flags)[]).filter((k) => s.flags[k]);
  return (
    <Screen title="Jejum">
      <Card style={{ paddingVertical: 28, gap: 12 }}>
        <Dot size={28}>Cuide de si primeiro</Dot>
        <T size={16} style={{ lineHeight: 25 }}>
          {s.flags.eatingDisorder
            ? 'Obrigado por partilhar. Nesta situação, contar horas sem comer pode fazer mal. A app não propõe planos de jejum.'
            : 'Obrigado por partilhar. Nesta situação, o jejum pode trazer riscos. A app não propõe planos de jejum.'}
        </T>
        <T size={16} style={{ lineHeight: 25 }}>Fale com um médico, nutricionista ou outro profissional de saúde sobre a alimentação que mais lhe convém. Se estiver a passar por um momento difícil com a comida, procure apoio junto do seu médico de família ou de alguém de confiança.</T>
      </Card>
      {why.length > 0 && <T size={13} muted>{`Respondeu: ${why.map((k) => FLAG_LABEL[k].toLowerCase()).join('; ')}.`}</T>}
      <SectionTitle>Pode continuar a usar</SectionTitle>
      <Group>
        <Line title="Água" subtitle="Registo e meta diária no Bem-estar" onPress={() => go('wellbeing', 'agua')} />
        <Line title="Sono" subtitle="Horas e qualidade do sono" onPress={() => go('wellbeing', 'sono')} />
        <Line last title="Respiração" subtitle="Exercícios curtos para acalmar" onPress={() => go('wellbeing', 'respirar')} />
      </Group>
      <Button kind="ghost" label="Mudar as respostas" onPress={() => go('fasting', 'seguranca', { fromSettings: true })} />
    </Screen>
  );
}

/** Escolha do plano. Planos avançados ficam visíveis mas com aviso. */
export function PlansScreen() {
  const { theme } = useTheme();
  const { back } = useNav();
  const s = useFasting();
  const [customH, setCustomH] = useState(s.customH);
  const pick = (id: PlanId) => {
    const p = planOf(id, customH);
    const apply = () => { setPlan(id, id === 'custom' ? customH : undefined); tap('success'); back(); };
    if (p.level === 'Avançado') {
      Alert.alert('Plano avançado', `${p.hint} Se sentir tonturas, fraqueza ou mal-estar, termine o jejum. Informação geral, não substitui aconselhamento médico.`, [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Escolher', onPress: apply },
      ]);
    } else apply();
  };
  if (!mayOfferPlans(s.flags)) return <CareScreen />;
  return (
    <Screen title="Planos">
      <Group>
        {PLANS.filter((p) => p.id !== 'custom').map((p, i, arr) => (
          <Line key={p.id} last={i === arr.length - 1} title={`${p.name}, ${p.level.toLowerCase()}`} subtitle={p.hint} onPress={() => pick(p.id)}
            right={s.plan === p.id ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} accessibilityLabel="Plano actual" /> : undefined} />
        ))}
      </Group>
      {s.plan === '5:2' && (
        <>
          <SectionTitle>Dias do 5:2</SectionTitle>
          <T size={14} muted>Escolha dois dias não seguidos.</T>
          <Chips>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = s.fiveTwoDays.includes(d);
              return <Chip key={d} label={WEEKDAY_ABBR[d]} active={on} onPress={() => setFiveTwoDays(on ? s.fiveTwoDays.filter((x) => x !== d) : [...s.fiveTwoDays, d].slice(-2))} />;
            })}
          </Chips>
        </>
      )}
      <SectionTitle>À medida</SectionTitle>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Stepper value={customH} onChange={setCustomH} min={CUSTOM_MIN} max={CUSTOM_MAX} format={(v) => `${v} h`} label="Horas de jejum" />
        <Button kind={s.plan === 'custom' ? 'solid' : 'ghost'} label={`Usar ${customH}:${24 - customH}`} onPress={() => pick('custom')} />
      </View>
      <T size={12} muted>Jejuns com mais de 24 horas não estão disponíveis: só com acompanhamento médico.</T>
    </Screen>
  );
}

/** Fases do jejum, com a fase actual marcada. */
export function StagesScreen() {
  const { theme } = useTheme();
  const s = useFasting();
  const h = s.active ? hoursBetween(s.active.start, Date.now()) : -1;
  const cur = h >= 0 ? stageIndex(h) : -1;
  return (
    <Screen title="Fases do jejum">
      <T size={14} muted>{STAGES_NOTE}</T>
      <Group>
        {STAGES.map((st, i) => (
          <Line key={st.id} last={i === STAGES.length - 1} title={`${st.from} h: ${st.title}`} subtitle={st.text}
            left={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i === cur ? theme.accent : i < cur ? theme.ink : theme.line }} />} />
        ))}
      </Group>
    </Screen>
  );
}

/** Histórico com apagar e desfazer. */
export function HistoryScreen() {
  const { theme } = useTheme();
  const s = useFasting();
  const undo = useUndo();
  const list = [...s.history].sort((a, b) => b.end - a.end).slice(0, 120);
  return (
    <Screen title="Histórico">
      {undo.bar}
      {!list.length ? <EmptyState title="Ainda sem jejuns" hint="Cada jejum terminado aparece aqui com a duração e se chegou à meta." /> : (
        <>
          <T size={13} muted>Toque longo num jejum para o apagar.</T>
          <Group>
            {list.map((f, i) => {
              const ok = isComplete(f);
              const st = new Date(f.start), en = new Date(f.end);
              return (
                <Line key={f.id} last={i === list.length - 1} title={fmtHours(hoursBetween(f.start, f.end))}
                  subtitle={`${fmtDay(dayKey(f.end))}, ${pad(st.getHours())}:${pad(st.getMinutes())} a ${pad(en.getHours())}:${pad(en.getMinutes())}, meta ${f.targetH} h`}
                  right={<T size={13} weight="600" style={{ color: ok ? theme.accent : theme.muted }}>{ok ? 'Cumprido' : 'Parcial'}</T>}
                  onLongPress={() => { const r = removeFast(f.id); if (r) undo.show('Jejum apagado.', () => saveFast(r)); }} />
              );
            })}
          </Group>
        </>
      )}
    </Screen>
  );
}

/** Lembrete diário para começar o jejum (alarme do calendário), respostas de segurança e apagar dados. */
export function FastingSettings() {
  const { go, back } = useNav();
  const s = useFasting();
  const [hour, setHour] = useState(s.reminder?.hour ?? 20);
  const [minute, setMinute] = useState(s.reminder?.minute ?? 0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const saveReminder = async () => {
    setBusy(true); setMsg(null);
    await removeReminder(s.reminder?.ids);
    const r = await createReminder('Começar o jejum', hour, minute, undefined, 'Lembrete da app Jejum do NOTHING.');
    setBusy(false);
    if (r.error) { setMsg(r.error); setReminder(null); return; }
    setReminder({ hour, minute, ids: r.ids });
    setMsg(`Lembrete diário às ${pad(hour)}:${pad(minute)} no calendário do telefone.`);
    tap('success');
  };
  const clearReminder = async () => { await removeReminder(s.reminder?.ids); setReminder(null); setMsg('Lembrete removido.'); };
  const wipe = () => Alert.alert('Apagar dados do Jejum', 'Apaga o histórico, o plano, a conversa com o treinador e as respostas de segurança. Não se pode desfazer.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { await removeReminder(s.reminder?.ids); wipeFasting(); back(); } },
  ]);

  return (
    <Screen title="Definições do jejum">
      <SectionTitle>Lembrete</SectionTitle>
      <T size={14} muted>Hora a que costuma acabar a última refeição. O alarme chega pela app de calendário, mesmo com o NOTHING fechado.</T>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
        <Stepper value={hour} onChange={setHour} min={0} max={23} format={(v) => `${pad(v)} h`} label="Hora" />
        <Stepper value={minute} onChange={setMinute} step={15} min={0} max={45} format={(v) => `${pad(v)} min`} label="Minutos" />
      </View>
      <Button kind="accent" label={busy ? 'A guardar' : s.reminder ? 'Actualizar lembrete' : 'Criar lembrete'} disabled={busy} onPress={saveReminder} />
      {s.reminder && <Button kind="ghost" label="Remover lembrete" onPress={clearReminder} />}
      {!!msg && <T size={14}>{msg}</T>}

      <SectionTitle>Segurança</SectionTitle>
      <Group>
        <Line last title="Rever as respostas de segurança" subtitle="Gravidez, diabetes, idade e perturbações alimentares" onPress={() => go('fasting', 'seguranca', { fromSettings: true })} />
      </Group>

      <SectionTitle>Dados</SectionTitle>
      <T size={13} muted>Os dados do Jejum ficam só neste telefone e não entram na cópia na nuvem do NOTHING.</T>
      <Button kind="ghost" label="Apagar dados do Jejum" onPress={wipe} />
    </Screen>
  );
}

