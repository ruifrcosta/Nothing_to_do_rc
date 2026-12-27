import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { NotifItem } from './logic';

/*
 * Avisos locais da app Jejum (expo-notifications). São preparados no próprio telefone quando um jejum começa:
 * não há servidor nem token. Canal Android "Jejum" com importância normal. A autorização só é pedida
 * depois de a app explicar para que serve (ver index.tsx), nunca ao abrir.
 */

export const CHANNEL = 'jejum';
export type Permission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

let channelReady = false;
let handlerSet = false;

const supported = () => Platform.OS === 'android' || Platform.OS === 'ios';

/** Canal Android "Jejum". Tem de existir antes de pedir a autorização no Android 13 ou superior. */
export async function ensureChannel() {
  if (Platform.OS !== 'android' || channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Jejum',
    importance: Notifications.AndroidImportance.DEFAULT,
    description: 'Avisos das fases e da meta do jejum em curso.',
    showBadge: false,
  });
  channelReady = true;
}

/** Com a app aberta, mostra os avisos do Jejum; os avisos de outras apps mantêm o comportamento normal. */
function ensureHandler() {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const mine = (n?.request?.content?.data as Record<string, unknown> | undefined)?.app === 'fasting';
      return { shouldShowBanner: mine, shouldShowList: mine, shouldPlaySound: false, shouldSetBadge: false };
    },
  });
}

const toPermission = (r: { granted?: boolean; status?: string } | null | undefined): Permission =>
  r?.granted ? 'granted' : r?.status === 'denied' ? 'denied' : 'undetermined';

/** Estado da autorização, sem perguntar nada. */
export async function permission(): Promise<Permission> {
  if (!supported()) return 'unavailable';
  try { return toPermission(await Notifications.getPermissionsAsync()); } catch { return 'unavailable'; }
}

/** Pede a autorização (mostra o diálogo do sistema se ainda puder). */
export async function askPermission(): Promise<Permission> {
  if (!supported()) return 'unavailable';
  try {
    await ensureChannel();
    const now = await Notifications.getPermissionsAsync();
    if (now.granted) return 'granted';
    if (now.status === 'denied' && now.canAskAgain === false) return 'denied';
    return toPermission(await Notifications.requestPermissionsAsync());
  } catch { return 'unavailable'; }
}

/**
 * Agenda os avisos dados. Não pede autorização: sem ela, não agenda nada e devolve uma lista vazia.
 * Devolve os identificadores, para cancelar quando o jejum acaba ou a hora de início muda.
 */
export async function scheduleAll(items: NotifItem[]): Promise<string[]> {
  if (!items.length || (await permission()) !== 'granted') return [];
  const ids: string[] = [];
  try {
    await ensureChannel();
    ensureHandler();
    for (const n of items) {
      const id = await Notifications.scheduleNotificationAsync({
        content: { title: n.title, body: n.body, data: { app: 'fasting', kind: n.kind, key: n.key }, sound: false },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, channelId: CHANNEL },
      });
      ids.push(id);
    }
  } catch {
    // Um aviso recusado não impede os outros: devolve os que ficaram agendados.
  }
  return ids;
}

/** Cancela avisos já agendados (ignora os que já foram entregues ou não existem). */
export async function cancelAll(ids: string[] | null | undefined) {
  if (!supported()) return;
  for (const id of ids ?? []) {
    try { await Notifications.cancelScheduledNotificationAsync(id); } catch {}
  }
}
