import React, { useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, CountUp, Field, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { useUndo } from '@nothing/services/undo';
import { hcWriteWater } from '../health/connect';
import { Bars, DotRing } from './charts';
import { KEYS, WEEKDAY_ABBR, addDays, dayKey, fmtDay, fmtInt, todayKey, useSettings, useStored, waterGoalOf, waterOn, type WaterLog } from './store';

export function useWater() {
  const [log, setLog] = useStored<WaterLog>(KEYS.water, {});
  const add = (ml: number, k = todayKey()) => {
    setLog((prev) => ({ ...prev, [k]: [...(prev[k] ?? []), ml] }));
    // Com a opção ligada na app Saúde, o registo de hoje vai também para o Health Connect.
    if (k === todayKey()) hcWriteWater(ml).catch(() => {});
  };
  const undoLast = (k = todayKey()) => setLog((prev) => ({ ...prev, [k]: (prev[k] ?? []).slice(0, -1) }));
  return { log, setLog, add, undoLast };
}

export const fmtMl = (ml: number) => (ml >= 1000 ? `${(ml / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 2 })} l` : `${Math.round(ml)} ml`);

/** Água: meta pelo peso, botões rápidos, anel de progresso e histórico. */
export function WaterScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const [settings] = useSettings();
  const { log, add, undoLast } = useWater();
  const undo = useUndo();
  const [custom, setCustom] = useState('');
  const goal = waterGoalOf(settings);
  const today = waterOn(log, todayKey());
  const f = goal ? today / goal : 0;

  const quick = (ml: number) => {
    const before = today;
    add(ml);
    if (before < goal && before + ml >= goal) tap('success'); else tap('light');
    undo.show(`${fmtMl(ml)} registados.`, () => undoLast());
  };
  const addCustom = () => {
    const n = parseInt(custom.replace(/\D/g, ''), 10);
    if (!n || n <= 0 || n > 3000) return;
    quick(n);
    setCustom('');
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
  const bars = days.map((d, i) => ({ label: WEEKDAY_ABBR[d.getDay()], value: waterOn(log, dayKey(d)), highlight: i === 6 }));
  const history = Object.keys(log).filter((k) => k !== todayKey() && waterOn(log, k) > 0).sort().reverse().slice(0, 14);
  const week = days.slice(0, 6).map((d) => waterOn(log, dayKey(d)));
  const avg = week.filter((x) => x > 0).length ? week.reduce((a, b) => a + b, 0) / Math.max(1, week.filter((x) => x > 0).length) : 0;
  const entries = log[todayKey()] ?? [];

  return (
    <Screen title="Água">
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={f} size={200} label={`${fmtMl(today)} de ${fmtMl(goal)}`}>
          <CountUp value={today} dot size={34} format={(n) => fmtMl(n)} />
          <T muted size={13}>{`de ${fmtMl(goal)}`}</T>
        </DotRing>
        <T size={14} muted style={{ marginTop: 12, textAlign: 'center' }}>
          {today >= goal ? 'Meta de hoje cumprida.' : `Faltam ${fmtMl(goal - today)}, cerca de ${Math.ceil((goal - today) / 250)} copos.`}
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 20, alignSelf: 'stretch' }}>
          <Button kind="accent" label="Copo 250 ml" onPress={() => quick(250)} style={{ flex: 1 }} />
          <Button label="Garrafa 500 ml" onPress={() => quick(500)} style={{ flex: 1 }} />
        </View>
      </Card>
      {undo.bar}

      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Field value={custom} onChangeText={setCustom} placeholder="Outra quantidade em ml" keyboardType="number-pad" maxLength={4} onSubmitEditing={addCustom} returnKeyType="done" style={{ flex: 1 }} />
        <Button kind="ghost" label="Juntar" onPress={addCustom} disabled={!parseInt(custom, 10)} />
      </View>

      {entries.length > 0 && (
        <>
          <SectionTitle action={<Button kind="ghost" label="Desfazer último" onPress={() => { undoLast(); tap('select'); }} style={{ minHeight: 36 }} />}>Hoje</SectionTitle>
          <T size={14} muted>{entries.map(fmtMl).join(', ')}</T>
        </>
      )}

      <SectionTitle>Últimos 7 dias</SectionTitle>
      <Bars data={bars} goal={goal} format={fmtMl} />
      <T size={12} muted>{avg > 0 ? `Média dos dias anteriores com registo: ${fmtMl(avg)}. A linha marca a meta.` : 'A linha marca a meta diária.'}</T>

      <SectionTitle>Histórico</SectionTitle>
      {history.length === 0 ? <T muted size={14}>Os dias anteriores aparecem aqui.</T> : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {history.map((k) => {
            const v = waterOn(log, k);
            return <Row key={k} title={fmtDay(k)} subtitle={`${(log[k] ?? []).length} registos`} right={<T size={15} weight="600" style={{ color: v >= goal ? theme.accent : theme.ink }}>{fmtMl(v)}</T>} />;
          })}
        </Card>
      )}

      <SectionTitle>Meta</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={`Meta diária: ${fmtMl(goal)}`} subtitle={settings.waterGoal ? 'Escolhida por si' : settings.weightKg ? `Calculada pelo peso (${fmtInt(settings.weightKg)} kg, 35 ml por quilo)` : 'Valor de referência. Escreva o peso nas definições para a calcular.'}
          onPress={() => go('wellbeing', 'definicoes')} />
      </Card>
    </Screen>
  );
}
