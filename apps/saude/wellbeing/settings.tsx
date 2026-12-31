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

  const exportCsv = async () => { try { await Share.share({ title: 'Hábitos do NOTHING', message: habitsCsv(habits, checks) }); } catch {} };

  return (
    <Screen title="Definições">
      <SectionTitle>Corpo e água</SectionTitle>
      <Field label="Peso (kg)" value={weight} onChangeText={saveWeight} keyboardType="decimal-pad" placeholder="Opcional, para calcular a meta de água" maxLength={5} error={weightError}
        helper={settings.weightKg ? `Meta calculada: ${fmtMl(waterGoalFromWeight(settings.weightKg))} por dia (35 ml por quilo).` : 'Fica só neste telefone.'} />
      <T muted size={14}>Meta de água</T>
      <Chips>
        <Chip label="Calcular" active={settings.waterGoal === null} onPress={() => patch({ waterGoal: null })} />
        <Chip label="Escolher" active={settings.waterGoal !== null} onPress={() => patch({ waterGoal: waterGoalOf(settings) })} />
      </Chips>
      {settings.waterGoal !== null && (
        <View style={{ alignItems: 'center' }}>
          <Stepper value={settings.waterGoal} onChange={(waterGoal) => patch({ waterGoal })} step={250} min={500} max={6000} format={fmtMl} label="Meta de água" />
        </View>
      )}

      <SectionTitle>Passos</SectionTitle>
      <View style={{ alignItems: 'center' }}>
        <Stepper value={settings.stepGoal} onChange={(stepGoal) => patch({ stepGoal })} step={500} min={1000} max={40000} format={fmtInt} label="Meta de passos" />
      </View>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title="Relógio e Health Connect" subtitle="Passos, sono e coração do relógio, lidos no telefone" onPress={() => go('health', 'relogio')} />
      </Card>

      <SectionTitle>Diário</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title="Pedir o bloqueio do telefone" subtitle={lockable ? 'PIN, padrão, palavra-passe ou impressão digital, como no ecrã de bloqueio' : 'Indisponível: o telefone não tem bloqueio configurado'}
          right={<Chip label={settings.journalLock && lockable ? 'Ligado' : 'Desligado'} active={settings.journalLock && lockable} onPress={() => toggleLock(!(settings.journalLock && lockable))} />} />
      </Card>
      {!!lockMsg && <T size={14}>{lockMsg}</T>}
      <T size={12} muted>O bloqueio impede abrir o diário nesta app sem confirmar. As entradas ficam guardadas no telefone sem cifra própria.</T>

      <SectionTitle>Dados</SectionTitle>
      <Button kind="ghost" label="Exportar hábitos em CSV" onPress={exportCsv} disabled={!habits.length} />
      <T size={12} muted style={{ color: theme.muted }}>Todos os dados da app Bem-estar ficam neste telefone. Os lembretes ficam no calendário do telefone.</T>
    </Screen>
  );
}
