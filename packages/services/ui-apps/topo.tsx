// Acções do cabeçalho das apps NOTHING: botão redondo com contorno fino, igual ao botão Voltar do Screen.
// Uma só forma para todas as apps (Notas, Tarefas, Calorias, Loja, Treino, Motivação...), em vez de texto solto,
// pílulas e símbolos sem caixa misturados. O nome para leitores de ecrã é obrigatório.
import React from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { tap } from '@nothing/ui/kit';
import { Glyph, type GlyphName } from '../productivity/taskUi';

/** Símbolos que só o cabeçalho usa, no mesmo traço fino dos símbolos das Notas e Tarefas. */
export type SimboloTopo = GlyphName | 'ajustes' | 'apagar' | 'olhar';

function Extra({ name, size, color }: { name: 'ajustes' | 'apagar' | 'olhar'; size: number; color: string }) {
  const k = size / 20;
  const w = 1.6;
  const line = (st: ViewStyle, key?: string | number) => <View key={key} style={[{ position: 'absolute', backgroundColor: color, borderRadius: w }, st]} />;
  const box = (st: ViewStyle) => <View style={[{ position: 'absolute', borderColor: color, borderWidth: w }, st]} />;
  let body: React.ReactNode = null;
  if (name === 'ajustes') {
    // Três linhas com um ponto cada (comandos de ajuste), como o símbolo das Definições.
    body = [[5, 12], [10, 6], [15, 10]].map(([y, x]) => (
      <React.Fragment key={y}>
        {line({ left: 3 * k, right: 3 * k, top: y * k - w / 2, height: w })}
        <View style={{ position: 'absolute', left: x * k - 2.5 * k, top: y * k - 2.5 * k, width: 5 * k, height: 5 * k, borderRadius: 2.5 * k, backgroundColor: color }} />
      </React.Fragment>
    ));
  } else if (name === 'apagar') {
    body = (
      <>
        {line({ left: 3 * k, right: 3 * k, top: 5 * k, height: w })}
        {line({ left: 8 * k, width: 4 * k, top: 2.5 * k, height: w })}
        {box({ left: 5 * k, top: 6 * k, width: 10 * k, height: 11.5 * k, borderRadius: 2 * k, borderTopWidth: 0 })}
      </>
    );
  } else {
    body = (
      <>
        {box({ left: 2.5 * k, top: 5.5 * k, width: 15 * k, height: 9 * k, borderRadius: 7.5 * k })}
        <View style={{ position: 'absolute', left: 8 * k, top: 8 * k, width: 4 * k, height: 4 * k, borderRadius: 2 * k, backgroundColor: color }} />
      </>
    );
  }
  return <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{body}</View>;
}

export function Simbolo({ name, size = 20, color }: { name: SimboloTopo; size?: number; color?: string }) {
  const { theme } = useTheme();
  const c = color ?? theme.ink;
  if (name === 'ajustes' || name === 'apagar' || name === 'olhar') return <Extra name={name} size={size} color={c} />;
  return <Glyph name={name} size={size} color={c} />;
}

/**
 * Botão redondo de 44 com contorno fino, para o lado direito do cabeçalho. Activo: a cor de destaque no símbolo.
 * Vibração curta ao tocar, como o botão Voltar.
 */
export function AccaoTopo({ icon, label, onPress, active, disabled }: { icon: SimboloTopo; label: string; onPress: () => void; active?: boolean; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} disabled={disabled} hitSlop={8}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
        backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line,
        opacity: disabled ? 0.35 : 1, transform: [{ scale: pressed && !disabled ? 0.92 : 1 }],
      })}>
      <Simbolo name={icon} size={20} color={active ? theme.accent : theme.ink} />
    </Pressable>
  );
}

/** Várias acções lado a lado no cabeçalho, com o mesmo intervalo em todas as apps. */
export function AccoesTopo({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{children}</View>;
}
