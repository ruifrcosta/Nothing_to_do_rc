import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Field } from './Campo';
import { tap } from './toque';

import { tUi } from '../i18n';
export type PesquisaProps = {
  value: string;
  onChangeText: (v: string) => void;
  /** Pesquisa ao confirmar no teclado (e com texto vazio ao limpar). Sem onSubmit, filtra enquanto se escreve. */
  onSubmit?: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
};

/** Lupa em traço fino, à esquerda da caixa. */
function Lupa({ color }: { color: string }) {
  return (
    <View style={{ width: 16, height: 16 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={{ position: 'absolute', left: 0, top: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 1.6, borderColor: color }} />
      <View style={{ position: 'absolute', left: 10, top: 11, width: 6, height: 1.6, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

/** Caixa de pesquisa com lupa e botão para limpar. Mesmo aspecto em todas as apps e no launcher. */
export function SearchField({ value, onChangeText, onSubmit, placeholder = tUi('pesquisa.pesquisar'), autoFocus }: PesquisaProps) {
  const { theme } = useTheme();
  return (
    <View style={{ justifyContent: 'center' }}>
      <Field value={value} onChangeText={onChangeText} placeholder={placeholder} returnKeyType="search" autoFocus={autoFocus} autoCorrect={false}
        onSubmitEditing={() => onSubmit?.(value.trim())} style={{ paddingLeft: 44, paddingRight: 48 }} accessibilityLabel={placeholder} accessibilityRole="search" clearable={false} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 16 }}><Lupa color={theme.muted} /></View>
      {!!value && (
        <Pressable onPress={() => { tap('select'); onChangeText(''); onSubmit?.(''); }} accessibilityRole="button" accessibilityLabel={tUi('pesquisa.limpar_pesquisa')} hitSlop={10}
          style={{ position: 'absolute', right: 12, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.line }}>
          <View style={{ width: 12, height: 2, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }], position: 'absolute' }} />
          <View style={{ width: 12, height: 2, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }], position: 'absolute' }} />
        </Pressable>
      )}
    </View>
  );
}
