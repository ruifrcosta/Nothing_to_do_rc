// Aviso do fim do descanso com a app em segundo plano (expo-notifications, canal "Treino"). Com a app aberta o aviso
// é a vibração e o anel no ecrã; o sistema só mostra o aviso quando o ecrã está noutra app ou apagado.
// A autorização só é pedida depois de explicar para que serve, nunca ao abrir.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { tTreino } from './i18n';

const CHANNEL = 'treino';
let channelReady = false;
let pendingId: string | null = null;
const supported = () => Platform.OS === 'android' || Platform.OS === 'ios';

async function ensureChannel() {
  if (Platform.OS !== 'android' || channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Treino', importance: Notifications.AndroidImportance.HIGH, description: 'Fim do descanso entre séries.',
    vibrationPattern: [0, 300, 150, 300], showBadge: false,
  });
  channelReady = true;
}

export type Permission = 'granted' | 'denied' | 'undetermined' | 'unavailable';
export async function permission(): Promise<Permission> {
  if (!supported()) return 'unavailable';
  try { const r = await Notifications.getPermissionsAsync(); return r.granted ? 'granted' : r.status === 'denied' ? 'denied' : 'undetermined'; } catch { return 'unavailable'; }
}
export async function askPermission(): Promise<Permission> {
  if (!supported()) return 'unavailable';
  try {
    await ensureChannel();
    const r = await Notifications.requestPermissionsAsync();
    return r.granted ? 'granted' : r.status === 'denied' ? 'denied' : 'undetermined';
  } catch { return 'unavailable'; }
}

/** Agenda o aviso para o fim do descanso (cancela o anterior). Sem autorização, não faz nada. */
export async function scheduleRestEnd(at: number, next: string) {
  await cancelRestEnd();
  if ((await permission()) !== 'granted') return;
  try {
    await ensureChannel();
    pendingId = await Notifications.scheduleNotificationAsync({
      content: { get title() { return tTreino('avisos.descanso_terminado'); }, body: next ? `A seguir: ${next}` : 'Pronto para a série seguinte.', data: { app: 'workout', kind: 'descanso' }, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  } catch { pendingId = null; }
}
export async function cancelRestEnd() {
  const id = pendingId;
  pendingId = null;
  if (!id) return;
  try { await Notifications.cancelScheduledNotificationAsync(id); } catch {}
}
