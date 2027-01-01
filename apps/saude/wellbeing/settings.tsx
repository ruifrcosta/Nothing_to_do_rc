import React, { useState } from 'react';
import { Share, View } from 'react-native';
import { Ponto } from '@nothing/native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Field, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { Stepper } from './charts';
import { useHabits } from './habits';
import { canLock } from './journal';
import { fmtInt, habitsCsv, useSettings, waterGoalFromWeight, waterGoalOf } from './store';
import { fmtMl } from './water';
import { tSaude } from '../i18n';

/** Definições da app Bem-estar: peso e metas, bloqueio do diário, exportação e ligação ao relógio. */
export function WellbeingSettings() {
  const { theme } = useTheme();
  const { go } = useNav();
  const [settings, patch] = useSettings();
  const { habits, checks } = useHabits();
  const [weight, setWeight] = useState(settings.weightKg ? String(settings.weightKg) : '');
  const [weightError, setWeightError] = useState<string | null>(null);
  const [lockMsg, setLockMsg] = useState<string | null>(null);
  const lockable = canLock();

  const saveWeight = (text: string) => {
    setWeight(text);
    const t = text.replace(',', '.').trim();
    if (!t) { setWeightError(null); patch({ weightKg: null }); return; }
    const n = parseFloat(t);
    if (!isFinite(n) || n < 25 || n > 300) { setWeightError('Escreva o peso em quilos, entre 25 e 300.'); return; }
    setWeightError(null);
    patch({ weightKg: Math.round(n * 10) / 10 });
  };

  const toggleLock = async (on: boolean) => {
    setLockMsg(null);
    if (!on) { patch({ journalLock: false }); return; }
    if (!lockable || !Ponto?.confirmDevice) { setLockMsg('O telefone não tem PIN, padrão ou palavra-passe configurados, por isso não há bloqueio para usar.'); return; }
    try {
      const r = await Ponto.confirmDevice('Bloquear o diário', 'Confirme para passar a pedir o bloqueio do telefone ao abrir o diário.');
      if (r === 'ok') { patch({ journalLock: true }); tap('success'); }
      else setLockMsg(r === 'cancelled' ? 'Confirmação cancelada. O diário continua sem bloqueio.' : 'O bloqueio do telefone não está disponível.');
    } catch {
      setLockMsg('Não foi possível pedir a confirmação. Tente de novo.');
    }
  };

  const exportCsv = async () => { try { await Share.share({ get title() { return tSaude('wellbeing_settings.habitos_fdaie'); }, message: habitsCsv(habits, checks) }); } catch {} };

  return (
    <Screen title={tSaude('wellbeing_settings.definicoes')}>
      <SectionTitle>{tSaude('wellbeing_settings.corpo_agua')}</SectionTitle>
      <Field label={tSaude('wellbeing_settings.peso_kg')} value={weight} onChangeText={saveWeight} keyboardType="decimal-pad" placeholder={tSaude('wellbeing_settings.opcional_calcular_meta_agua')} maxLength={5} error={weightError}
        helper={settings.weightKg ? tSaude('wellbeing_settings.meta_calculada_dia_35', { v: fmtMl(waterGoalFromWeight(settings.weightKg)) }) : tSaude('wellbeing_settings.fica_so_neste_telefone')} />
      <T muted size={14}>{tSaude('wellbeing_settings.meta_agua')}</T>
      <Chips>
        <Chip label={tSaude('wellbeing_settings.calcular')} active={settings.waterGoal === null} onPress={() => patch({ waterGoal: null })} />
        <Chip label={tSaude('wellbeing_settings.escolher')} active={settings.waterGoal !== null} onPress={() => patch({ waterGoal: waterGoalOf(settings) })} />
      </Chips>
      {settings.waterGoal !== null && (
        <View style={{ alignItems: 'center' }}>
          <Stepper value={settings.waterGoal} onChange={(waterGoal) => patch({ waterGoal })} step={250} min={500} max={6000} format={fmtMl} label={tSaude('wellbeing_settings.meta_agua')} />
        </View>
      )}

      <SectionTitle>{tSaude('wellbeing_settings.passos')}</SectionTitle>
      <View style={{ alignItems: 'center' }}>
        <Stepper value={settings.stepGoal} onChange={(stepGoal) => patch({ stepGoal })} step={500} min={1000} max={40000} format={fmtInt} label={tSaude('wellbeing_settings.meta_passos')} />
      </View>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={tSaude('wellbeing_settings.relogio_health_connect')} subtitle={tSaude('wellbeing_settings.passos_sono_coracao_relogio')} onPress={() => go('health', 'relogio')} />
      </Card>

      <SectionTitle>{tSaude('wellbeing_settings.diario')}</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={tSaude('wellbeing_settings.pedir_bloqueio_telefone')} subtitle={lockable ? tSaude('wellbeing_settings.pin_padrao_palavra_passe') : tSaude('wellbeing_settings.indisponivel_telefone_nao_tem')}
          right={<Chip label={settings.journalLock && lockable ? tSaude('wellbeing_settings.ligado') : tSaude('wellbeing_settings.desligado')} active={settings.journalLock && lockable} onPress={() => toggleLock(!(settings.journalLock && lockable))} />} />
      </Card>
      {!!lockMsg && <T size={14}>{lockMsg}</T>}
      <T size={12} muted>{tSaude('wellbeing_settings.bloqueio_impede_abrir_diario')}</T>

      <SectionTitle>{tSaude('wellbeing_settings.dados')}</SectionTitle>
      <Button kind="ghost" label={tSaude('wellbeing_settings.exportar_habitos_csv')} onPress={exportCsv} disabled={!habits.length} />
      <T size={12} muted style={{ color: theme.muted }}>{tSaude('wellbeing_settings.todos_dados_app_bem')}</T>
    </Screen>
  );
}
