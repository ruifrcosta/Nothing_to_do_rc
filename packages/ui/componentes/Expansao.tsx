import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Opaco, useTheme } from '@nothing/core/theme';
import { DUR, EASE_OUT, SPRING, animateValue, isReduced, motionQuality } from '../motion';
import { OPACIDADE_CONTEUDO, SEM_ORIGEM, transformDaOrigem, type Retangulo, type TransformOrigem } from '../origem';
import { Gutter, setUiBusy } from './contexto';
import { elevacao, linha, MARGEM } from './tokens';

import { tUi } from '../i18n';
let seq = 0;

export type ExpansaoProps = {
  visible: boolean;
  onClose: () => void;
  /** Rectângulo do que se tocou (ícone da pasta), em coordenadas da janela. Sem ele, cresce do centro. */
  origem?: Retangulo | null;
  children: React.ReactNode;
  maxWidth?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

/**
 * Painel que cresce a partir do que se tocou e volta para lá ao fechar, como as pastas do iPhone: abre com uma mola
 * sem ressalto, fecha em 200 ms com saída suave, e pode ser interrompido a meio (tocar fora enquanto abre fecha a
 * partir de onde está). O conteúdo só aparece depois de o painel passar o tamanho do ícone. Sempre opaco (Opaco):
 * nunca se vê a imagem de fundo por trás. Com menos movimento, só esbate.
 */
export function Expansao({ visible, onClose, origem, children, maxWidth = 400, style, accessibilityLabel }: ExpansaoProps) {
  const { theme } = useTheme();
  const [mounted, setMounted] = useState(visible);
  const [t, setT] = useState<TransformOrigem | null>(null);
  const p = useRef(new Animated.Value(0)).current;
  const last = useRef<React.ReactNode>(children);
  if (visible) last.current = children;
  const origemRef = useRef(origem);
  if (visible) origemRef.current = origem;
  const busyKey = useRef(`expansao:${++seq}`).current;
  useEffect(() => { setUiBusy(busyKey, mounted); return () => setUiBusy(busyKey, false); }, [busyKey, mounted]);

  useEffect(() => {
    if (visible) { setMounted(true); if (t) animateValue(p, 1, { spring: SPRING.ui }); return; }
    if (!mounted) return;
    p.stopAnimation();
    if (isReduced() || motionQuality() === 'desligada') {
      Animated.timing(p, { toValue: 0, duration: motionQuality() === 'desligada' ? 0 : 120, easing: EASE_OUT, useNativeDriver: true }).start(() => { setMounted(false); setT(null); });
      return;
    }
    Animated.timing(p, { toValue: 0, duration: DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start(({ finished }) => { if (finished) { setMounted(false); setT(null); } });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // O destino só se conhece depois do primeiro desenho: mede, calcula o caminho desde a origem e só então anima.
  const onLayout = (e: LayoutChangeEvent) => {
    if (t || !visible) return;
    const l = e.nativeEvent.layout;
    const next = isReduced() ? { translateX: 0, translateY: 0, scale: 1 } : origemRef.current ? transformDaOrigem(origemRef.current, l) : SEM_ORIGEM;
    setT(next);
    p.setValue(0);
    animateValue(p, 1, { spring: SPRING.ui });
  };

  if (!mounted) return null;
  const tr = t ?? { translateX: 0, translateY: 0, scale: 1 };
  const panel = {
    opacity: t ? p.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }) : 0,
    transform: [
      { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [tr.translateX, 0] }) },
      { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [tr.translateY, 0] }) },
      { scale: p.interpolate({ inputRange: [0, 1], outputRange: [tr.scale, 1] }) },
    ],
  };
  const conteudo = { opacity: isReduced() ? 1 : p.interpolate({ inputRange: [...OPACIDADE_CONTEUDO.inputRange], outputRange: [...OPACIDADE_CONTEUDO.outputRange], extrapolate: 'clamp' }) };
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)', opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={tUi('expansao.fechar')} />
      </Animated.View>
      <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: MARGEM.folha }}>
        <Animated.View onLayout={onLayout} accessibilityViewIsModal accessibilityLabel={accessibilityLabel}
          style={[{ width: '100%', maxWidth, maxHeight: '80%', borderRadius: theme.r.xl, backgroundColor: theme.solid, borderWidth: linha(theme), borderColor: theme.line, overflow: 'hidden' }, elevacao(theme, 3), panel]}>
          <Animated.View style={[{ padding: MARGEM.folha, gap: 12 }, conteudo, style]}>
            <Opaco><Gutter.Provider value={MARGEM.folha}>{last.current}</Gutter.Provider></Opaco>
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}
