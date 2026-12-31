// Família: avisos locais (SOS, chegadas e saídas, pedidos, mudanças de partilha das crianças).
// Canal próprio no Android; o SOS usa importância máxima. O texto não leva posições nem nomes de lugares exactos
// além do nome que a família deu ao lugar.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { hasModule } from '@nothing/core/registry';

const CANAL = 'familia';
const CANAL_SOS = 'familia-sos';
let pronto = false;

async function preparar() {
  if (pronto) return;
  pronto = true;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CANAL, { name: 'Família', importance: Notifications.AndroidImportance.DEFAULT, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE }).catch(() => {});
    await Notifications.setNotificationChannelAsync(CANAL_SOS, { name: 'Família: SOS', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 400, 200, 400], lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC }).catch(() => {});
  }
  // Na app autónoma não há Conversas nem Jejum: a Família define o tratador para os avisos aparecerem com a app à
  // frente. No launcher, o tratador partilhado é o das Conversas (ver docs/FAMILIA.md, linhas partilhadas).
  if (!hasModule('chat') && !hasModule('fasting')) {
    Notifications.setNotificationHandler({
      handleNotification: async (n) => {
        const app = (n?.request?.content?.data as Record<string, unknown> | undefined)?.app;
        const show = app === 'family';
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
      },
    });
  }
}

/** Pede a autorização dos avisos (Android 13 ou superior). */
export async function pedirAvisos(): Promise<boolean> {
  try {
    const p = await Notifications.getPermissionsAsync();
    if (p.granted) return true;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch { return false; }
}

export async function avisar(titulo: string, texto: string, abrir: { screen: string; params?: Record<string, unknown> }, urgente = false): Promise<void> {
  try {
    const p = await Notifications.getPermissionsAsync();
    if (!p.granted) return;
    await preparar();
    await Notifications.scheduleNotificationAsync({
      content: { title: titulo, body: texto, data: { app: 'family', module: 'family', screen: abrir.screen, ...(abrir.params ?? {}) }, ...(urgente ? { priority: Notifications.AndroidNotificationPriority.MAX } : {}) },
      trigger: Platform.OS === 'android' ? ({ channelId: urgente ? CANAL_SOS : CANAL } as Notifications.NotificationTriggerInput) : null,
    });
  } catch {}
}
