import React, { useRef } from 'react';
import { Alert, Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Sheet, T, tap } from '@nothing/ui/kit';
import { DUR, EASE_OUT, SPRING, isReduced } from '@nothing/ui/motion';
import { initials, personName, shortDate, type Item } from './store';
import type { MailPerson } from '@nothing/native/mail';

/** Iniciais do remetente num círculo; não lida fica a cheio. */
export function Avatar({ person, size = 40, strong }: { person: MailPerson | null | undefined; size?: number; strong?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: strong ? theme.invert : theme.card, borderWidth: strong ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <T size={Math.round(size * 0.34)} weight="700" style={{ color: strong ? theme.onInvert : theme.ink, letterSpacing: 0.5 }}>{initials(person)}</T>
    </View>
  );
}

const LIMIT = 96;

/**
 * Linha de mensagem: deslizar para a direita arquiva, para a esquerda apaga.
 * Toque longo abre as outras acções. O gesto só começa quando o movimento é claramente horizontal,
 * para não lutar com o deslocamento vertical da lista.
 */
export function MailRow({ item, account, onOpen, onArchive, onDelete, onMore, deleteLabel = 'Apagar' }: {
  item: Item; account?: string; onOpen: () => void; onArchive?: () => void; onDelete?: () => void; onMore?: () => void; deleteLabel?: string;
}) {
  const { theme } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const dir = useRef<0 | 1 | -1>(0);
  const fire = useRef<{ a?: () => void; d?: () => void }>({});
  fire.current = { a: onArchive, d: onDelete };
  const [side, setSide] = React.useState<0 | 1 | -1>(0);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      const allowed = (g.dx > 0 && fire.current.a) || (g.dx < 0 && fire.current.d);
      const v = allowed ? g.dx : g.dx * 0.15;
      x.setValue(v);
      const s = v > 8 ? 1 : v < -8 ? -1 : 0;
      if (s !== dir.current) { dir.current = s; setSide(s); }
    },
    onPanResponderRelease: (_, g) => {
      const go = g.dx > LIMIT || (g.dx > 40 && g.vx > 0.6) ? 1 : g.dx < -LIMIT || (g.dx < -40 && g.vx < -0.6) ? -1 : 0;
      const action = go === 1 ? fire.current.a : go === -1 ? fire.current.d : undefined;
      if (action) {
        tap('success');
        Animated.timing(x, { toValue: go * 500, duration: isReduced() ? 0 : DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start(() => {
          action();
          x.setValue(0);
          dir.current = 0;
          setSide(0);
        });
      } else {
        Animated.spring(x, { toValue: 0, ...SPRING.flick, useNativeDriver: true }).start();
        dir.current = 0;
        setSide(0);
      }
    },
    onPanResponderTerminate: () => {
      Animated.spring(x, { toValue: 0, ...SPRING.ui, useNativeDriver: true }).start();
      dir.current = 0;
      setSide(0);
    },
  })).current;

  const unread = !item.seen;
  const actions = [
    ...(onArchive ? [{ name: 'archive', label: 'Arquivar' }] : []),
    ...(onDelete ? [{ name: 'delete', label: deleteLabel }] : []),
    ...(onMore ? [{ name: 'more', label: 'Mais acções' }] : []),
  ];

  return (
    <View style={{ overflow: 'hidden', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: side === 1 ? 'flex-start' : 'flex-end', paddingHorizontal: 20, backgroundColor: side === -1 ? theme.accent : theme.invert }]}>
        {side !== 0 && <T size={14} weight="700" style={{ color: side === -1 ? '#FFFFFF' : theme.onInvert }}>{side === 1 ? 'Arquivar' : deleteLabel}</T>}
      </View>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }], backgroundColor: theme.bg }}>
        <Pressable onPress={() => { tap(); onOpen(); }} onLongPress={onMore ? () => { tap('warn'); onMore(); } : undefined}
          accessibilityRole="button"
          accessibilityLabel={`${unread ? 'Não lida. ' : ''}${personName(item.from)}. ${item.subject || 'Sem assunto'}. ${shortDate(item.date)}`}
          accessibilityActions={actions}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'archive') onArchive?.();
            else if (e.nativeEvent.actionName === 'delete') onDelete?.();
            else if (e.nativeEvent.actionName === 'more') onMore?.();
          }}
          style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'flex-start', opacity: pressed ? 0.7 : 1 })}>
          <Avatar person={item.from} strong={unread} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T size={15} weight={unread ? '700' : '500'} numberOfLines={1} style={{ flex: 1 }}>{personName(item.from)}</T>
              {item.flagged && <View style={{ width: 7, height: 7, borderRadius: 4, borderWidth: 1.5, borderColor: theme.accent }} accessibilityLabel="Sinalizada" />}
              <T size={12} muted>{shortDate(item.date)}</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T size={14} weight={unread ? '600' : '400'} numberOfLines={1} style={{ flex: 1, color: unread ? theme.ink : theme.muted }}>{item.subject || 'Sem assunto'}</T>
              {item.hasAttachments && <T size={12} muted>Anexo</T>}
              {unread && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />}
            </View>
            {!!account && <T size={12} muted numberOfLines={1}>{account}</T>}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** Pergunta antes de apagar de vez (só no lixo). */
export function confirmForever(onYes: () => void) {
  Alert.alert('Apagar de vez', 'A mensagem já está no lixo. Apagar de vez do servidor? Esta acção não se pode desfazer.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: onYes },
  ]);
}

/** Símbolo "+" desenhado com linhas finas, para o botão de escrever. */
export function PlusGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 16, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ position: 'absolute', width: 2, height: 16, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

/** Folha com as acções de uma mensagem (o Android só mostra três botões num alerta). */
export function ActionsSheet({ title, options, onPick, onClose }: { title: string | null; options: { kind: string; label: string; destructive?: boolean }[]; onPick: (kind: string) => void; onClose: () => void }) {
  const { theme } = useTheme();
  return (
    <Sheet visible={title !== null} onClose={onClose}>
      <T size={13} muted numberOfLines={2}>{title ?? ''}</T>
      <View>
        {options.map((o) => (
          <Pressable key={o.kind} onPress={() => { tap('select'); onClose(); onPick(o.kind); }} accessibilityRole="button"
            style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
            <T size={16} weight="600" style={{ color: o.destructive ? theme.accent : theme.ink }}>{o.label}</T>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}
