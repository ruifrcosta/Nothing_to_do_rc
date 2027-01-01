import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Chip, Chips, Sheet, T, tap, SwitchRow, Switch } from '@nothing/ui/componentes';
import { Stepper } from '../wellbeing/charts';
import { fmtWhen, stageMarks, validStart } from './logic';
import { tSaude } from '../i18n';

/*
 * Componentes próprios do Jejum: anel com as fases, interruptor com explicação, barra de progresso
 * e folha para mudar a hora de início.
 */

/**
 * Anel de pontos até à meta, com um ponto maior em cada mudança de fase e o ponto da hora actual marcado
 * (sem animação em repetição: o relógio já diz que o jejum está a correr).
 */
export function StageRing({ value, targetH, size = 260, dots = 60, children, label }: {
  value: number; targetH: number; size?: number; dots?: number; children?: React.ReactNode; label: string;
}) {
  const { theme } = useTheme();
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const lit = Math.round(v * dots);
  const dot = Math.max(4, Math.round(size / 30));
  const big = dot * 2;
  const r = size / 2 - big / 2 - 2;
  const marks = useMemo(() => stageMarks(targetH), [targetH]);
  const live = v > 0 && v < 1;

  const at = (f: number, d: number) => {
    const a = f * Math.PI * 2 - Math.PI / 2;
    return { left: size / 2 + r * Math.cos(a) - d / 2, top: size / 2 + r * Math.sin(a) - d / 2 };
  };
  // Os pontos só mudam quando acende mais um (cerca de um por quarto de hora num jejum de 16 h), não a cada segundo.
  const ring = useMemo(() => Array.from({ length: dots }, (_, i) => (
    <View key={i} style={{ position: 'absolute', width: dot, height: dot, borderRadius: dot / 2, ...at(i / dots, dot), backgroundColor: i < lit ? theme.accent : theme.line }} />
    // eslint-disable-next-line react-hooks/exhaustive-deps
  )), [dots, dot, size, r, lit, theme.accent, theme.line]);
  const passedCount = marks.filter((m) => v >= m.f).length;
  const markEls = useMemo(() => marks.map((m) => {
    const passed = v >= m.f;
    return (
      <View key={m.id} style={{ position: 'absolute', width: big, height: big, borderRadius: big / 2, ...at(m.f, big),
        backgroundColor: passed ? theme.accent : theme.bg, borderWidth: 2, borderColor: passed ? theme.accent : theme.muted }} />
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [targetH, passedCount, big, size, r, theme.accent, theme.bg, theme.muted]);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityRole="progressbar" accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      {ring}
      {markEls}
      {live && (
        <View style={{ position: 'absolute', width: big + 4, height: big + 4, borderRadius: (big + 4) / 2, ...at(v, big + 4),
          backgroundColor: theme.accent, borderWidth: 3, borderColor: theme.card }} />
      )}
      <View style={{ alignItems: 'center', paddingHorizontal: big * 2 }}>{children}</View>
    </View>
  );
}

/** Barra fina de progresso (0 a 1). */
export function Meter({ value, label }: { value: number; label: string }) {
  const { theme } = useTheme();
  const f = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: theme.line, overflow: 'hidden' }} accessible accessibilityRole="progressbar" accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(f * 100) }}>
      <View style={{ width: `${Math.round(f * 100)}%`, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
    </View>
  );
}

/** Interruptor com título e explicação. */
export function PrefSwitch({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <SwitchRow title={label} subtitle={hint} value={value} onValueChange={onChange} disabled={disabled} />;
}

/**
 * Folha para escolher a hora de início (do jejum em curso ou de um jejum que começou mais cedo):
 * hoje ou ontem, hora e minutos. Não deixa escolher o futuro nem mais de 48 horas antes.
 */
export function StartTimeSheet({ visible, initial, title, onClose, onPick }: { visible: boolean; initial: number; title: string; onClose: () => void; onPick: (ms: number) => void }) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const [dayBack, setDayBack] = useState(0);
  const [hour, setHour] = useState(0);
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const d = new Date(initial), t = new Date();
    const back = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
    setDayBack(Math.max(0, Math.min(1, back)));
    setHour(d.getHours());
    setMinute(Math.floor(d.getMinutes() / 5) * 5);
  }, [visible, initial]);
  const now = Date.now();
  const t = new Date(now);
  const value = new Date(t.getFullYear(), t.getMonth(), t.getDate() - dayBack, hour, minute).getTime();
  const error = validStart(value, now);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={18} weight="600">{title}</T>
      <Chips>
        <Chip label={tSaude('fasting_ui.hoje')} active={dayBack === 0} onPress={() => setDayBack(0)} />
        <Chip label={tSaude('fasting_ui.ontem')} active={dayBack === 1} onPress={() => setDayBack(1)} />
      </Chips>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16, flexWrap: 'wrap', paddingVertical: 8 }}>
        <Stepper value={hour} onChange={setHour} min={0} max={23} format={(v) => `${pad(v)} h`} label={tSaude('fasting_ui.hora')} />
        <Stepper value={minute} onChange={setMinute} step={5} min={0} max={55} format={(v) => `${pad(v)} min`} label={tSaude('fasting_ui.minutos')} />
      </View>
      <T size={14} muted>{error ?? tSaude('fasting_ui.inicio', { v: fmtWhen(value, now) })}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label={tSaude('fasting_ui.cancelar')} onPress={onClose} style={{ flex: 1 }} />
        <Button kind="accent" label={tSaude('fasting_ui.guardar')} disabled={!!error} onPress={() => { onPick(value); tap('success'); onClose(); }} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}
