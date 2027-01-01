import React, { useRef } from 'react';
import { Animated, Modal, PanResponder, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { DUR, EASE_OUT, SPRING, isReduced, rubberband } from '../motion';
import { Gutter, setUiBusy } from './contexto';
import { tap } from './toque';
import { linha, MARGEM } from './tokens';
import { Dot, T } from './Texto';

let sheetSeq = 0;

export type FolhaProps = {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Título da folha (na letra dos títulos). Mesmo tamanho e espaço em todas as folhas. */
  title?: string;
  /** Linha de apoio por baixo do título. */
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
  maxWidth?: number;
};

/**
 * Folha inferior partilhada: o fundo escurece em 200 ms, a folha sobe com uma mola sem ressalto
 * a partir de baixo (o mesmo caminho por onde sai), e pode ser arrastada para baixo para fechar.
 * Um gesto rápido chega para fechar, sem ter de passar de um limite. Para cima, resiste.
 * Voltar do Android e tocar fora fecham. Com menos movimento, aparece e desaparece sem deslizar.
 */
export function Sheet({ visible, onClose, children, style, maxWidth = 560, title, subtitle }: FolhaProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = React.useState(visible);
  const last = useRef<React.ReactNode>(children);
  const lastHead = useRef({ title, subtitle });
  if (visible) { last.current = children; lastHead.current = { title, subtitle }; }
  const y = useRef(new Animated.Value(600)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;
  const busyKey = useRef(`folha:${++sheetSeq}`).current;
  React.useEffect(() => { setUiBusy(busyKey, mounted); return () => setUiBusy(busyKey, false); }, [busyKey, mounted]);
  React.useEffect(() => {
    if (visible) {
      setMounted(true);
      if (isReduced()) { y.setValue(0); fade.setValue(1); return; }
      y.setValue(420);
      Animated.parallel([
        Animated.spring(y, { toValue: 0, ...SPRING.sheet, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: DUR.exit, easing: EASE_OUT, useNativeDriver: true }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(y, { toValue: 520, duration: isReduced() ? 0 : DUR.exit, easing: EASE_OUT, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: isReduced() ? 0 : DUR.exit, easing: EASE_OUT, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
    onPanResponderMove: (_, g) => y.setValue(g.dy >= 0 ? g.dy : rubberband(g.dy, 400)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 120 || g.vy > 0.5) { tap('select'); close.current(); }
      else Animated.spring(y, { toValue: 0, velocity: g.vy, ...SPRING.flick, useNativeDriver: true }).start();
    },
  })).current;
  if (!mounted) return null;
  const head = lastHead.current;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)', opacity: fade }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignSelf: 'center', width: '100%', maxWidth, maxHeight: '88%', transform: [{ translateY: y }] }}>
        <View style={[{ backgroundColor: theme.solid, borderTopLeftRadius: theme.r.xl, borderTopRightRadius: theme.r.xl, paddingHorizontal: MARGEM.folha, paddingBottom: MARGEM.folha + insets.bottom, gap: 12, borderTopWidth: linha(theme), borderColor: theme.line }, style]}>
          <View {...pan.panHandlers} style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 8, marginHorizontal: -MARGEM.folha }} accessibilityLabel="Arrastar para fechar">
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.line }} />
          </View>
          {!!head.title && (
            <View style={{ gap: 4, marginBottom: 4 }}>
              <Dot size="titulo" accessibilityRole="header">{head.title}</Dot>
              {!!head.subtitle && <T size="apoio" muted>{head.subtitle}</T>}
            </View>
          )}
          <Gutter.Provider value={MARGEM.folha}>{last.current}</Gutter.Provider>
        </View>
      </Animated.View>
    </Modal>
  );
}
