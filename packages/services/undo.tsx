import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { T, tap } from '@nothing/ui/componentes';
import { tServicos } from './i18n';

/** Aviso curto depois de apagar alguma coisa, com botão para desfazer durante alguns segundos. */
export function useUndo(ms = 5000) {
  const { theme } = useTheme();
  const [u, setU] = useState<{ label: string; restore: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = useCallback((label: string, restore: () => void) => {
    clearTimeout(timer.current);
    setU({ label, restore });
    timer.current = setTimeout(() => setU(null), ms);
  }, [ms]);

  const bar = u ? (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 20, paddingRight: 8, minHeight: 52, borderRadius: 20, backgroundColor: theme.invert }}>
      <T size={14} style={{ flex: 1, color: theme.onInvert }}>{u.label}</T>
      <Pressable
        onPress={() => { tap('select'); clearTimeout(timer.current); u.restore(); setU(null); }}
        accessibilityRole="button" accessibilityLabel={tServicos('desfazer.desfazer')} hitSlop={8}
        style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
        <T size={15} weight="700" style={{ color: theme.accent }}>{tServicos('desfazer.desfazer')}</T>
      </Pressable>
    </View>
  ) : null;

  return { show, bar };
}
