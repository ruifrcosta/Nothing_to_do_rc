import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { Ponto, type ControlState, type SysNotification } from '../modules/ponto';
import { useTheme } from './core/theme';
import { useInstalledApps } from './core/launcher';
import { Button, Card, Chip, Chips, Dot, Screen, SectionTitle, T } from './ui/kit';
import { AppIcon } from './ui/launcher';

/** Actualiza enquanto o ecrã está visível e quando a app volta ao primeiro plano. */
export function usePoll<T>(read: () => T, ms = 2500): [T, () => void] {
  const [v, setV] = useState<T>(read);
  const refresh = useCallback(() => setV(read()), [read]);
  useEffect(() => {
    const t = setInterval(refresh, ms);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => { clearInterval(t); sub.remove(); };
  }, [refresh, ms]);
  return [v, refresh];
}

const readNotifications = () => { try { return Ponto?.notifications() ?? null; } catch { return null; } };
const readControl = () => { try { return Ponto?.controlState() ?? null; } catch { return null; } };
const readMedia = () => { try { return Ponto?.media() ?? null; } catch { return null; } };

export function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `há ${h} h` : new Date(t).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });
}

/** Pede o acesso às notificações, que o Android só dá nas definições. */
export function NotificationAccessCard({ why }: { why: string }) {
  return (
    <Card>
      <Dot size={20}>Acesso às notificações</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>{why} O Android pede que active o NOTHING em Acesso às notificações. Pode retirar o acesso quando quiser.</T>
      <Button kind="accent" label="Abrir definição" onPress={() => Ponto?.openMediaAccess()} style={{ marginTop: 12 }} />
    </Card>
  );
}

export function NotificationList({ items, refresh, empty }: { items: SysNotification[]; refresh: () => void; empty: string }) {
  const { theme } = useTheme();
  const { apps } = useInstalledApps();
  if (!items.length) return <T muted>{empty}</T>;
  return (
    <View style={{ gap: 10 }}>
      {items.map((n) => {
        const icon = apps.find((a) => a.package === n.package)?.icon;
        return (
          <Card key={n.key} onPress={() => { Ponto?.openNotification(n.key); refresh(); }} accessibilityLabel={`${n.app}: ${n.title}`}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <AppIcon label={n.app} image={icon} size={36} width={40} showLabel={false} onPress={() => { Ponto?.openNotification(n.key); refresh(); }} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <T size={12} muted numberOfLines={1} style={{ flex: 1, letterSpacing: 1 }}>{n.app.toUpperCase()}</T>
                  <T size={12} muted>{ago(n.time)}</T>
                </View>
                {!!n.title && <T size={15} weight="600" numberOfLines={1}>{n.title}</T>}
                {!!n.text && <T size={14} muted numberOfLines={2}>{n.text}</T>}
              </View>
              {n.clearable && (
                <Pressable onPress={() => { Ponto?.dismissNotification(n.key); refresh(); }} accessibilityRole="button" accessibilityLabel="Limpar notificação" hitSlop={10} style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 10, height: 2, backgroundColor: theme.muted, borderRadius: 1 }} />
                </Pressable>
              )}
            </View>
          </Card>
        );
      })}
    </View>
  );
}

function Notifications() {
  const [items, refresh] = usePoll(readNotifications);
  if (items === null) return <NotificationAccessCard why="A central mostra as notificações de todas as apps num só sítio." />;
  return (
    <>
      {items.some((n) => n.clearable) && <Button kind="ghost" label="Limpar tudo" onPress={() => { Ponto?.dismissAllNotifications(); refresh(); }} />}
      <NotificationList items={items} refresh={refresh} empty="Sem notificações." />
    </>
  );
}

/** Mosaico redondo da central de controlo. */
function Tile({ label, on, onPress, sub }: { label: string; on?: boolean; onPress: () => void; sub?: string }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={sub ? `${label}, ${sub}` : label}
      style={({ pressed }) => ({ width: '31%', minWidth: 96, flexGrow: 1, aspectRatio: 1.25, borderRadius: 26, padding: 14, justifyContent: 'space-between', backgroundColor: on ? theme.invert : theme.card, borderWidth: on ? 0 : 1, borderColor: theme.line, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? theme.accent : theme.line }} />
      <View>
        <T size={14} weight="600" style={{ color: on ? theme.onInvert : theme.ink }} numberOfLines={1}>{label}</T>
        {!!sub && <T size={12} style={{ color: on ? theme.onInvert : theme.muted, opacity: on ? 0.7 : 1 }} numberOfLines={1}>{sub}</T>}
      </View>
    </Pressable>
  );
}

/** Nível em pontos: tocar num ponto escolhe o valor. */
function DotLevel({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const { theme } = useTheme();
  const n = 16;
  const lit = Math.round((value / Math.max(max, 1)) * n);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={14} weight="600">{label}</T>
        <T size={13} muted>{`${Math.round((value / Math.max(max, 1)) * 100)}%`}</T>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onChange(Math.max(0, Math.min(max, value + (e.nativeEvent.actionName === 'increment' ? max / n : -max / n))))}>
        {Array.from({ length: n }).map((_, i) => (
          <Pressable key={i} onPress={() => onChange(Math.round(((i + 1) / n) * max))} hitSlop={6} style={{ padding: 3 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: i < lit ? (i === lit - 1 ? theme.accent : theme.ink) : theme.line }} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Controls() {
  const [s, refresh] = usePoll(readControl, 1500);
  const [media, refreshMedia] = usePoll(readMedia, 1500);
  if (!s) return <T muted>A central de controlo funciona na app Android.</T>;
  const act = (fn: () => unknown) => () => { fn(); setTimeout(refresh, 300); };
  const ringNext = s.ringer === 'normal' ? 'vibrate' : s.ringer === 'vibrate' ? 'silent' : 'normal';
  const ringLabel = { normal: 'Som', vibrate: 'Vibrar', silent: 'Silêncio' }[s.ringer];
  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Dot size={40}>{`${s.battery}%`}</Dot>
          <T size={13} muted>{s.charging ? 'A carregar' : 'Bateria'}</T>
        </View>
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Tile label="Wi-Fi" sub="Painel do Android" onPress={() => Ponto?.openPanel('wifi')} />
        <Tile label="Dados" sub="Internet" onPress={() => Ponto?.openPanel('internet')} />
        <Tile label="Bluetooth" sub="Definições" onPress={() => Ponto?.openPanel('bluetooth')} />
        <Tile label="Lanterna" on={s.torch} sub={s.torch ? 'Ligada' : 'Desligada'} onPress={act(() => Ponto?.setTorch(!s.torch))} />
        <Tile label="Não incomodar" on={s.dnd} sub={s.dndAccess ? (s.dnd ? 'Ligado' : 'Desligado') : 'Dar acesso'} onPress={act(() => (s.dndAccess ? Ponto?.setDnd(!s.dnd) : Ponto?.openDndAccess()))} />
        <Tile label={ringLabel} on={s.ringer !== 'normal'} sub="Tocar para mudar" onPress={act(() => Ponto?.setRinger(ringNext))} />
        <Tile label="Localização" onPress={() => Ponto?.openPanel('location')} />
        <Tile label="Modo de avião" onPress={() => Ponto?.openPanel('airplane')} />
        <Tile label="Poupar bateria" onPress={() => Ponto?.openPanel('battery')} />
      </View>
      <Card>
        <View style={{ gap: 18 }}>
          <DotLevel label="Volume" value={s.volume} max={s.volumeMax} onChange={(v) => { Ponto?.setVolume(Math.round(v)); refresh(); }} />
          {s.canWriteSettings ? (
            <DotLevel label="Brilho" value={Math.max(s.brightness, 0)} max={255} onChange={(v) => { Ponto?.setBrightness(Math.round(v)); refresh(); }} />
          ) : (
            <Pressable onPress={() => Ponto?.openWriteSettings()} accessibilityRole="button">
              <T size={14} weight="600">Brilho</T>
              <T size={13} muted>Para mudar o brilho aqui, autorize o NOTHING a modificar as definições do sistema.</T>
            </Pressable>
          )}
        </View>
      </Card>
      {media?.active && (
        <Card>
          <T size={12} muted style={{ letterSpacing: 1 }}>A TOCAR</T>
          <T size={16} weight="600" numberOfLines={1} style={{ marginTop: 4 }}>{media.title || 'Sem título'}</T>
          {!!media.artist && <T size={14} muted numberOfLines={1}>{media.artist}</T>}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button kind="ghost" label="Anterior" onPress={() => { Ponto?.mediaAction('previous'); refreshMedia(); }} style={{ flex: 1 }} />
            <Button kind="accent" label={media.playing ? 'Pausa' : 'Tocar'} onPress={() => { Ponto?.mediaAction('toggle'); setTimeout(refreshMedia, 300); }} style={{ flex: 1 }} />
            <Button kind="ghost" label="Seguinte" onPress={() => { Ponto?.mediaAction('next'); refreshMedia(); }} style={{ flex: 1 }} />
          </View>
        </Card>
      )}
      {!s.notificationAccess && <NotificationAccessCard why="Com acesso, a central mostra a música de qualquer app e as suas notificações." />}
      <T size={12} muted>Wi-Fi, dados e Bluetooth abrem o painel do próprio Android: o sistema não deixa outras apps ligá-los ou desligá-los.</T>
    </>
  );
}

export function CentralScreen({ params }: { params: Record<string, any> }) {
  const [tab, setTab] = useState<'notificacoes' | 'controlo'>(params.tab === 'controlo' ? 'controlo' : 'notificacoes');
  return (
    <Screen title="Central">
      <Chips>
        <Chip label="Notificações" active={tab === 'notificacoes'} onPress={() => setTab('notificacoes')} />
        <Chip label="Controlo" active={tab === 'controlo'} onPress={() => setTab('controlo')} />
      </Chips>
      <SectionTitle>{tab === 'notificacoes' ? 'Notificações' : 'Controlo'}</SectionTitle>
      {tab === 'notificacoes' ? <Notifications /> : <Controls />}
    </Screen>
  );
}
