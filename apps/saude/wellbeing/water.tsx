import React, { useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, CountUp, Field, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { useUndo } from '@nothing/services/undo';
import { hcWriteWater } from '../health/connect';
import { Bars, DotRing } from './charts';
import { KEYS, WEEKDAY_ABBR, addDays, dayKey, fmtDay, fmtInt, todayKey, useSettings, useStored, waterGoalOf, waterOn, type WaterLog } from './store';
import { tSaude } from '../i18n';
import { formatNumber } from '@nothing/core/i18n';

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

export const fmtMl = (ml: number) => (ml >= 1000 ? `${formatNumber(ml / 1000, { maximumFractionDigits: 2 })} l` : `${Math.round(ml)} ml`);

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
    <Screen title={tSaude('wellbeing_water.agua')}>
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <DotRing value={f} size={200} label={`${fmtMl(today)} de ${fmtMl(goal)}`}>
          <CountUp value={today} dot size={34} format={(n) => fmtMl(n)} />
          <T muted size={13}>{`de ${fmtMl(goal)}`}</T>
        </DotRing>
        <T size={14} muted style={{ marginTop: 12, textAlign: 'center' }}>
          {today >= goal ? tSaude('wellbeing_water.meta_hoje_cumprida') : tSaude('wellbeing_water.faltam_cerca_copos', { v: fmtMl(goal - today), Math: Math.ceil((goal - today) / 250) })}
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 20, alignSelf: 'stretch' }}>
          <Button kind="accent" label={tSaude('wellbeing_water.copo_250_ml')} onPress={() => quick(250)} style={{ flex: 1 }} />
          <Button label={tSaude('wellbeing_water.garrafa_500_ml')} onPress={() => quick(500)} style={{ flex: 1 }} />
        </View>
      </Card>
      {undo.bar}

      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Field value={custom} onChangeText={setCustom} placeholder={tSaude('wellbeing_water.outra_quantidade_ml')} keyboardType="number-pad" maxLength={4} onSubmitEditing={addCustom} returnKeyType="done" style={{ flex: 1 }} />
        <Button kind="ghost" label={tSaude('wellbeing_water.juntar')} onPress={addCustom} disabled={!parseInt(custom, 10)} />
      </View>

      {entries.length > 0 && (
        <>
          <SectionTitle action={<Button kind="ghost" label={tSaude('wellbeing_water.desfazer_ultimo')} onPress={() => { undoLast(); tap('select'); }} style={{ minHeight: 36 }} />}>{tSaude('wellbeing_water.hoje')}</SectionTitle>
          <T size={14} muted>{entries.map(fmtMl).join(', ')}</T>
        </>
      )}

      <SectionTitle>{tSaude('wellbeing_water.ultimos_7_dias')}</SectionTitle>
      <Bars data={bars} goal={goal} format={fmtMl} />
      <T size={12} muted>{avg > 0 ? tSaude('wellbeing_water.media_dias_anteriores_registo', { v: fmtMl(avg) }) : tSaude('wellbeing_water.linha_marca_meta_diaria')}</T>

      <SectionTitle>{tSaude('wellbeing_water.historico')}</SectionTitle>
      {history.length === 0 ? <T muted size={14}>{tSaude('wellbeing_water.dias_anteriores_aparecem_aqui')}</T> : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {history.map((k) => {
            const v = waterOn(log, k);
            return <Row key={k} title={fmtDay(k)} subtitle={`${(log[k] ?? []).length} registos`} right={<T size={15} weight="600" style={{ color: v >= goal ? theme.accent : theme.ink }}>{fmtMl(v)}</T>} />;
          })}
        </Card>
      )}

      <SectionTitle>{tSaude('wellbeing_water.meta')}</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={tSaude('wellbeing_water.meta_diaria', { v: fmtMl(goal) })} subtitle={settings.waterGoal ? tSaude('wellbeing_water.escolhida_si') : settings.weightKg ? tSaude('wellbeing_water.calculada_pelo_peso_kg', { v: fmtInt(settings.weightKg) }) : tSaude('wellbeing_water.valor_referencia_escreva_peso')}
          onPress={() => go('wellbeing', 'definicoes')} />
      </Card>
    </Screen>
  );
}
