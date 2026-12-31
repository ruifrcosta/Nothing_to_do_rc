import React from 'react';
import { Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Gutter, InCard } from './contexto';
import { tap } from './toque';
import { linha } from './tokens';
import { T } from './Texto';

export type SeparadoresProps<K extends string> = {
  /** [chave, nome, contagem opcional]. */
  tabs: [K, string, number?][];
  value: K;
  onChange: (k: K) => void;
  style?: StyleProp<ViewStyle>;
  /** Rola na horizontal quando há muitos separadores (Música, Anime). */
  scroll?: boolean;
};

/**
 * Separadores em texto com o traço de destaque debaixo do activo: secções do mesmo ecrã (Tarefas: Hoje,
 * Próximas, Feitas). O separador activo lê-se como seleccionado; tocar no activo não faz nada.
 */
export function Tabs<K extends string>({ tabs, value, onChange, style, scroll }: SeparadoresProps<K>) {
  const { theme } = useTheme();
  const inCard = React.useContext(InCard);
  const gutter = React.useContext(Gutter);
  const g = scroll && !inCard ? gutter : 0;
  const items = tabs.map(([k, label, count]) => {
    const on = k === value;
    return (
      <Pressable key={k} onPress={() => { if (!on) { tap('select'); onChange(k); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={count ? `${label}, ${count}` : label}
        style={{ minHeight: 48, justifyContent: 'center', paddingTop: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={16} weight={on ? '700' : '500'} muted={!on}>{label}</T>
          {!!count && <T size="nota" muted>{String(count)}</T>}
        </View>
        <View style={{ height: 2, marginTop: 8, borderRadius: 1, backgroundColor: on ? theme.accent : 'transparent' }} />
      </Pressable>
    );
  });
  const base: ViewStyle = { flexDirection: 'row', gap: 24, borderBottomWidth: linha(theme, 1), borderColor: theme.line };
  // A rolar, sangra até à beira do ecrã (como os Chips): o último separador vê-se a entrar, em vez de cortado na margem.
  if (scroll) return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[g ? { marginHorizontal: -g } : null, style]} contentContainerStyle={[base, { borderBottomWidth: 0, paddingHorizontal: g }]} accessibilityRole="tablist">{items}</ScrollView>;
  return <View style={[base, style]} accessibilityRole="tablist">{items}</View>;
}
