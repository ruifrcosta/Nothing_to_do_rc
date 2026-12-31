import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { load } from '@nothing/core/storage';

/*
 * Vibração curta ao tocar, como nos sistemas Android recentes. Pode ser desligada nas Definições.
 * light: tocar num botão; select: escolher (chips, separadores, interruptores); success: acção concluída;
 * warn: acção destrutiva ou toque longo.
 */
let hapticsOn = true;
load<boolean>('haptics', true).then((v) => { hapticsOn = v; });
export function setHaptics(v: boolean) { hapticsOn = v; }
export type Vibracao = 'light' | 'select' | 'success' | 'warn';
export function tap(kind: Vibracao = 'light') {
  if (!hapticsOn || Platform.OS === 'web') return;
  try {
    if (kind === 'select') Haptics.selectionAsync();
    else if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (kind === 'warn') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {}
}
/** Envolve uma acção com a vibração. */
export const withTap = (f?: () => void, kind: Vibracao = 'light') => (f ? () => { tap(kind); f(); } : undefined);
