import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { T } from './Texto';

/** Balão de conversa, igual no FDAIE e no Chat. */
export function Bubble({ mine, text, meta }: { mine: boolean; text: string; meta?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', backgroundColor: mine ? theme.invert : theme.card, borderRadius: theme.rad(20), borderBottomRightRadius: theme.rad(mine ? 6 : 20), borderBottomLeftRadius: theme.rad(mine ? 20 : 6), paddingVertical: 8, paddingHorizontal: 16, borderWidth: mine ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <T style={{ color: mine ? theme.onInvert : theme.ink }} selectable>{text}</T>
      {!!meta && <T size={11} style={{ color: mine ? theme.onInvert : theme.muted, opacity: 0.7, marginTop: 2, textAlign: 'right' }}>{meta}</T>}
    </View>
  );
}
