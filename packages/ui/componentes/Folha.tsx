import React, { useRef } from 'react';
import { Animated, Modal, PanResponder, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Opaco, useTheme } from '@nothing/core/theme';
import { DUR, EASE_OUT, SPRING, isReduced, rubberband } from '../motion';
import { deveFechar } from '../origem';
import { Gutter, setUiBusy } from './contexto';
import { tap } from './toque';
import { linha, MARGEM } from './tokens';
import { Dot, T } from './Texto';

import { tUi } from '../i18n';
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
 * Folha inferior partilhada: o fundo escurece, a folha sobe com uma mola sem ressalto a partir da sua própria altura
 * (medida, para uma folha alta não aparecer já a meio) e sai pelo mesmo caminho em 200 ms, com saída suave.
 * Arrasta-se para baixo para fechar: segue o dedo, um gesto rápido chega, e o fecho continua à velocidade do dedo.
 * Para cima, resiste. Voltar do Android e tocar fora fecham. Interrompível: reabrir a meio do fecho volta a subir.
 * Sempre opaca (Opaco). Com menos movimento, aparece e desaparece sem deslizar.
 */
export function Sheet({ visible, onClose, children, style, maxWidth = 560, title, subtitle }: FolhaProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = React.useState(visible);
  const last = useRef<React.ReactNode>(children);
  const lastHead = useRef({ title, subtitle });
  if (visible) { last.current = children; lastHead.current = { title, subtitle }; }
  // Altura real da folha: até ser medida, usa uma estimativa e mantém a folha fora do ecrã.
  const altura = useRef(640);
  const medida = useRef(false);
  const y = useRef(new Animated.Value(2000)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;
  const busyKey = useRef(`folha:${++sheetSeq}`).current;
  React.useEffect(() => { setUiBusy(busyKey, mounted); return () => setUiBusy(busyKey, false); }, [busyKey, mounted]);
  const entrar = () => {
    if (isReduced()) { y.setValue(0); Animated.timing(fade, { toValue: 1, duration: 120, easing: EASE_OUT, useNativeDriver: true }).start(); return; }
    Animated.parallel([
      Animated.spring(y, { toValue: 0, ...SPRING.sheet, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: DUR.small, easing: EASE_OUT, useNativeDriver: true }),
    ]).start();
  };
  const sair = (vy = 0) => {
    const h = altura.current + 24;
    // Depois de um gesto rápido, o fecho dura o que falta percorrer à velocidade do dedo (entre 120 e 200 ms).
    const d = isReduced() ? 0 : vy > 0 ? Math.max(120, Math.min(DUR.exit, Math.round(h / Math.max(0.5, vy)))) : DUR.exit;
    Animated.parallel([
      Animated.timing(y, { toValue: h, duration: d, easing: EASE_OUT, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: isReduced() ? 120 : d, easing: EASE_OUT, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) { setMounted(false); medida.current = false; } });
  };
  const velocidade = useRef(0);
  React.useEffect(() => {
    if (visible) {
      setMounted(true);
      // Reaberta a meio do fecho: volta a subir de onde está. Primeira vez: espera pela medida (onLayout).
      if (medida.current) entrar();
    } else if (mounted) { sair(velocidade.current); velocidade.current = 0; }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLayout = (e: { nativeEvent: { layout: { height: number } } }) => {
    altura.current = e.nativeEvent.layout.height;
    if (medida.current || !visible) return;
    medida.current = true;
    y.setValue(isReduced() ? 0 : altura.current + 24);
    entrar();
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
    onPanResponderGrant: () => { y.stopAnimation(); },
    onPanResponderMove: (_, g) => y.setValue(g.dy >= 0 ? g.dy : rubberband(g.dy, 400)),
    onPanResponderRelease: (_, g) => {
      if (deveFechar(g.dy, g.vy, altura.current)) { tap('select'); velocidade.current = g.vy; close.current(); }
      else Animated.spring(y, { toValue: 0, velocity: g.vy, ...SPRING.flick, useNativeDriver: true }).start();
    },
  })).current;
  if (!mounted) return null;
  const head = lastHead.current;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)', opacity: fade }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={tUi('folha.fechar')} />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignSelf: 'center', width: '100%', maxWidth, maxHeight: '88%', transform: [{ translateY: y }] }} onLayout={onLayout}>
        <Opaco>
        <View style={[{ backgroundColor: theme.solid, borderTopLeftRadius: theme.r.xl, borderTopRightRadius: theme.r.xl, paddingHorizontal: MARGEM.folha, paddingBottom: MARGEM.folha + insets.bottom, gap: 12, borderTopWidth: linha(theme), borderColor: theme.line }, style]}>
          <View {...pan.panHandlers} style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 8, marginHorizontal: -MARGEM.folha }} accessibilityLabel={tUi('folha.arrastar_fechar')}>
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
        </Opaco>
      </Animated.View>
    </Modal>
  );
}
