// Conversas: avisos locais sem serviços Google (sem push).
//
// O NOTHING é o ecrã inicial, por isso a app está quase sempre à frente. Enquanto está, este vigia consulta a
// caixa de entrada (ou recebe o sinal do Realtime) e mostra um aviso local quando chegam mensagens a uma conversa
// que não está aberta. O aviso nunca tem o texto da mensagem; com o telefone bloqueado ou numa conversa do Cofre,
// nem o nome. Em segundo plano (outra app à frente), o Android pára o JavaScript: para receber nesse caso é
// preciso um serviço em primeiro plano (opção "Receber em segundo plano", ver docs/CONVERSAS.md).
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { inbox, watch, POLL_INBOX_MS, type InboxItem } from './backend';
import { effectivePrefs, isMuted, notificationFor } from './definicoes';
import { getSettings, loadChatPrefs, loadSettings } from './loja';

const CHANNEL = 'conversas';
let started = '';
let stop: (() => void) | null = null;
let last = new Map<string, number>();
let openConversation: string | null = null;
let channelReady = false;

/** O ecrã da conversa avisa qual está aberta (essa não gera avisos). */
export function setOpenConversation(id: string | null) { openConversation = id; }

async function ensureChannel() {
  if (Platform.OS !== 'android' || channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Conversas',
    importance: Notifications.AndroidImportance.HIGH,
    description: 'Mensagens novas. O texto das mensagens nunca aparece no aviso.',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    showBadge: true,
  });
  channelReady = true;
  // Mostra os avisos das Conversas, do Jejum e da Família com a app à frente (o NOTHING é o ecrã inicial).
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const app = (n?.request?.content?.data as Record<string, unknown> | undefined)?.app;
      const show = app === 'chat' || app === 'fasting' || app === 'family';
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: app === 'chat', shouldSetBadge: false };
    },
  });
}

async function check(uid: string, rows: InboxItem[]) {
  const settings = getSettings();
  if (!settings.notificacoes.activas) { last = new Map(rows.map((r) => [r.conversation_id, r.unread])); return; }
  const prefs = await loadChatPrefs(uid);
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  for (const r of rows) {
    const before = last.get(r.conversation_id);
    last.set(r.conversation_id, r.unread);
    if (before === undefined || r.unread <= before || r.blocked || r.conversation_id === openConversation) continue;
    const p = effectivePrefs(prefs[r.conversation_id]);
    const n = notificationFor({ settings, title: r.is_group ? r.title || 'Grupo' : r.other_name || 'Conversas', count: r.unread, vault: p.cofre, muted: isMuted(p), locked: false });
    if (!n || !perm?.granted) continue;
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      identifier: `chat-${r.conversation_id}`,
      content: { title: n.title, body: n.body, data: { app: 'chat', module: 'chat', screen: 'conversation', id: r.conversation_id }, ...(Platform.OS === 'android' ? { vibrate: settings.notificacoes.vibrar ? [0, 120] : [] } : {}) },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } as Notifications.NotificationTriggerInput : null,
    }).catch(() => {});
  }
}

/** Liga o vigia (uma vez por conta). Seguro de chamar várias vezes. */
export async function startNotifications(uid: string) {
  if (!uid || started === uid) return;
  started = uid;
  stop?.();
  await loadSettings();
  try { last = new Map((await inbox()).map((r) => [r.conversation_id, r.unread])); } catch { last = new Map(); }
  stop = watch(POLL_INBOX_MS, async () => { try { await check(uid, await inbox()); } catch {} }, () => AppState.currentState === 'active');
}

export function stopNotifications() { stop?.(); stop = null; started = ''; last = new Map(); }

/** Pede autorização para os avisos (Android 13 ou superior), depois de a pessoa ligar a opção. */
export async function askNotificationPermission(): Promise<boolean> {
  try {
    await ensureChannel();
    const now = await Notifications.getPermissionsAsync();
    if (now.granted) return true;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch { return false; }
}
