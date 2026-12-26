import React from 'react';
import { Platform } from 'react-native';
import { Ponto } from '../../../modules/ponto';
import { registerModule } from '../../core/registry';
import { useNav } from '../../core/nav';
import { Button, Card, T, Screen, SectionTitle } from '../../ui/kit';
import { NotificationAccessCard, NotificationList, usePoll } from '../../central';

// Apps de email conhecidas; qualquer notificação marcada como email também entra.
const EMAIL_APPS = new Set([
  'com.google.android.gm', 'com.microsoft.office.outlook', 'com.samsung.android.email.provider', 'com.huawei.email',
  'com.android.email', 'com.yahoo.mobile.client.android.mail', 'ch.protonmail.android', 'me.bluemail.mail',
  'com.readdle.spark', 'com.fsck.k9', 'de.tutao.tutanota', 'com.google.android.apps.inbox',
]);

const readMail = () => {
  try {
    const all = Ponto?.notifications();
    return all ? all.filter((n) => EMAIL_APPS.has(n.package) || n.category === 'email') : null;
  } catch {
    return null;
  }
};

function Correio() {
  const [items, refresh] = usePoll(readMail);
  if (Platform.OS !== 'android' || !Ponto) return <Screen title="Correio"><T muted>O correio funciona na app Android.</T></Screen>;
  return (
    <Screen title="Correio">
      {items === null ? (
        <NotificationAccessCard why="O Correio mostra as mensagens que chegam às apps de email do aparelho, como o Gmail e o Outlook." />
      ) : (
        <>
          <SectionTitle>{items.length ? `Por ler, ${items.length}` : 'Por ler'}</SectionTitle>
          <NotificationList items={items} refresh={refresh} empty="Sem mensagens novas nas apps de email." />
        </>
      )}
      <Button kind="ghost" label="Abrir a app de email" onPress={() => Ponto?.openEmail()} />
      <T size={12} muted>O NOTHING mostra o remetente e o início das mensagens novas, tal como a notificação. Para ler a mensagem completa ou responder, toque nela e abre a app de email. As mensagens não saem do telefone.</T>
    </Screen>
  );
}

function CorreioCard() {
  const { go } = useNav();
  const [items] = usePoll(readMail, 5000);
  if (Platform.OS !== 'android' || !Ponto) return null;
  return (
    <Card onPress={() => go('mail')} accessibilityLabel="Abrir o correio">
      <T size={12} muted style={{ letterSpacing: 1 }}>CORREIO</T>
      <T size={16} weight="600" style={{ marginTop: 4 }}>{items === null ? 'Ligar ao correio' : items.length ? `${items.length} por ler` : 'Sem mensagens novas'}</T>
      {!!items?.[0] && <T size={14} muted numberOfLines={1}>{`${items[0].title}: ${items[0].text}`}</T>}
    </Card>
  );
}

registerModule({
  id: 'mail',
  title: 'Correio',
  glyph: '@',
  tagline: 'Mensagens novas das apps de email',
  order: 14,
  screens: { index: Correio },
  HomeCard: CorreioCard,
  sources: [{ name: 'Notificações das apps de email', url: 'https://developer.android.com/reference/android/service/notification/NotificationListenerService', licence: 'Dados locais, não saem do telefone' }],
});
