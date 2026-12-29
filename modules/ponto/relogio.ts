import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Relógio do NOTHING (RelogioModule.kt, pasta relogio/): alarmes marcados no AlarmManager do Android,
 * toque pelo serviço do próprio NOTHING, temporizador com notificação contínua. Só existe na app Android
 * instalada com o módulo registado; noutros casos NothingRelogio é null e a app avisa.
 */

export type NativeAlarm = {
  id: string; hour: number; minute: number; days: number; label: string; enabled: boolean;
  sound: string; vibrate: boolean; gradual: boolean; snoozeMin: number; snoozedUntil: number; skipAt: number;
  createdAt: number; next: number | null;
};
export type NativeTimer = { totalMs: number; endAt: number; pausedLeft: number; label: string; running: boolean; paused: boolean; left: number };
export type ClockStatus = { sdk: number; exact: boolean; fullScreen: boolean; notifications: boolean };

type RelogioNative = {
  version(): number;
  list(): NativeAlarm[];
  save(json: string): NativeAlarm[];
  remove(id: string): NativeAlarm[];
  setEnabled(id: string, on: boolean): NativeAlarm[];
  skipNext(id: string, skip: boolean): NativeAlarm[];
  reschedule(): { id: string; at: number } | null;
  nextAlarm(): { id: string; at: number; label: string } | null;
  ringing(): { kind: string; id: string; label: string; startedAt: number } | null;
  status(): ClockStatus;
  openExactSettings(): boolean;
  openFullScreenSettings(): boolean;
  ringtones(): Promise<{ title: string; uri: string }[]>;
  previewSound(uri: string): boolean;
  stopPreview(): boolean;
  timer(): NativeTimer;
  startTimer(seconds: number, label: string): NativeTimer;
  pauseTimer(): NativeTimer;
  resumeTimer(): NativeTimer;
  addTimer(seconds: number): NativeTimer;
  cancelTimer(): NativeTimer;
};

export const NothingRelogio: RelogioNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<RelogioNative>('NothingRelogio') : null;
