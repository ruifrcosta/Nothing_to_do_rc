import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { T } from './Texto';
import { TresBarras, espacoEtiqueta, usaMarca } from '../marca';

/**
 * Título de secção: a assinatura do tema (as três barras nos temas FDAIE, Cursor, ponto ou nada) e o nome em etiqueta (mono maiúscula ou a letra
 * do texto). Acção opcional à direita (Ver tudo, Editar). Lido como cabeçalho pelo TalkBack.
 */
export function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, minHeight: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }} accessibilityRole="header" accessible accessibilityLabel={children}>
        {usaMarca(theme) && theme.signature !== 'nenhuma'
          ? <TresBarras altura={10} />
          : theme.signature === 'cursor'
          ? <View style={{ width: 3, height: 11, borderRadius: 1.5, backgroundColor: theme.accent }} />
          : theme.signature === 'nenhuma' ? null : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
        {theme.label
          ? <Text style={{ fontFamily: theme.label, fontSize: 11.5, letterSpacing: usaMarca(theme) ? espacoEtiqueta(theme, 11.5) : 1.4, textTransform: 'uppercase', color: theme.muted }}>{children}</Text>
          : <T size="legenda" muted weight="700" style={{ textTransform: 'uppercase', letterSpacing: 1.4 }}>{children}</T>}
      </View>
      {action}
    </View>
  );
}
