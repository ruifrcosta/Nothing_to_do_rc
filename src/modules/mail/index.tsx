import React, { useMemo } from 'react';
import { Alert, Platform } from 'react-native';
import { Ponto, type SysNotification } from '../../../modules/ponto';
import { registerModule } from '../../core/registry';
import { useNav, useRouteState } from '../../core/nav';
import { Button, Card, Chip, Chips, EmptyState, T, Screen, SectionTitle } from '../../ui/kit';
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

/** Agrupa as mensagens por app, pela ordem da mais recente. */
function porApp(items: SysNotification[]) {
  const groups = new Map<string, { app: string; items: SysNotification[] }>();
  [...items].sort((a, b) => b.time - a.time).forEach((n) => {
    const g = groups.get(n.package) ?? { app: n.app || n.package, items: [] };
    g.items.push(n);
    groups.set(n.package, g);
  });
  return [...groups.entries()].map(([pkg, g]) => ({ pkg, ...g }));
}

function Correio() {
  const [items, refresh] = usePoll(readMail);
  const [app, setApp] = useRouteState<string | null>('app', null);
  const groups = useMemo(() => (items ? porApp(items) : []), [items]);
  if (Platform.OS !== 'android' || !Ponto) return <Screen title="Correio"><T muted>O correio funciona na app Android.</T></Screen>;

  const shown = app && groups.some((g) => g.pkg === app) ? groups.filter((g) => g.pkg === app) : groups;
  const clearable = shown.flatMap((g) => g.items).filter((n) => n.clearable);
  const limparTudo = () => Alert.alert('Limpar mensagens', `Retirar ${clearable.length === 1 ? 'a notificação' : `as ${clearable.length} notificações`} de email da barra? As mensagens continuam na app de email.`, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Limpar', style: 'destructive', onPress: () => {
        // Limpa só as notificações de email; o "limpar tudo" da central apagaria as de todas as apps.
        clearable.forEach((n) => { try { Ponto?.dismissNotification(n.key); } catch {} });
        refresh();
      },
    },
  ]);
  const abrirEmail = () => { try { Ponto?.openEmail(); } catch { Alert.alert('Não foi possível abrir', 'Não encontrei uma app de email neste aparelho.'); } };

  return (
    <Screen title="Correio" onRefresh={refresh}>
      {items === null ? (
        <>
          <EmptyState title="Sem acesso às notificações" hint="Para ver o correio aqui, toque em Abrir definição, procure NOTHING na lista de Acesso às notificações e active-o. Depois volte a esta app." />
          <NotificationAccessCard why="O Correio mostra as mensagens que chegam às apps de email do aparelho, como o Gmail e o Outlook." />
        </>
      ) : items.length === 0 ? (
        <EmptyState title="Sem mensagens novas" hint="Quando chegar um email ao Gmail, ao Outlook ou a outra app de email, aparece aqui." />
      ) : (
        <>
          {groups.length > 1 && (
            <Chips>
              <Chip label="Todas" active={!app} onPress={() => setApp(null)} />
              {groups.map((g) => <Chip key={g.pkg} label={`${g.app}, ${g.items.length}`} active={app === g.pkg} onPress={() => setApp(g.pkg)} />)}
            </Chips>
          )}
          {clearable.length > 0 && <Button kind="ghost" label="Limpar tudo" onPress={limparTudo} />}
          {shown.map((g) => (
            <React.Fragment key={g.pkg}>
              <SectionTitle>{`${g.app}, ${g.items.length} por ler`}</SectionTitle>
              <NotificationList items={g.items} refresh={refresh} empty="Sem mensagens novas nesta app." />
            </React.Fragment>
          ))}
        </>
      )}
      <Button kind="ghost" label="Abrir a app de email" onPress={abrirEmail} />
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
