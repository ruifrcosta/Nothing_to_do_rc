import React, { useEffect, useRef } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Opaco, useTheme } from '@nothing/core/theme';
import { T, tap } from '../kit';
import { DUR, EASE_OUT, SPRING, isReduced } from '../motion';

import { tUi } from '../i18n';
/*
 * Peças do Personalizar (launcher/personalizar): separadores, amostras com anel de escolha, escolhas em pílula,
 * interruptor, amostras de cor, folha com dois pontos de paragem e aviso com acção. Movimento: 150 a 250 ms com
 * saída suave, molas nos gestos, nada com movimento reduzido; vibração curta em cada escolha e paragem.
 */

/* ---------------------------------------------------------------- separadores */

export function Separadores<K extends string>({ valor, opcoes, onMudar }: { valor: K; opcoes: [K, string][]; onMudar: (k: K) => void }) {
  const { theme } = useTheme();
  const ref = useRef<any>(null);
  const pos = useRef<Record<string, { x: number; w: number }>>({});
  const x = useRef(new Animated.Value(0)).current;
  const w = useRef(new Animated.Value(0)).current;
  const mover = (k: string, animar: boolean) => {
    const p = pos.current[k];
    if (!p) return;
    if (!animar || isReduced()) { x.setValue(p.x); w.setValue(p.w); return; }
    Animated.parallel([
      Animated.timing(x, { toValue: p.x, duration: DUR.small, easing: EASE_OUT, useNativeDriver: false }),
      Animated.timing(w, { toValue: p.w, duration: DUR.small, easing: EASE_OUT, useNativeDriver: false }),
    ]).start();
    ref.current?.scrollTo({ x: Math.max(0, p.x - 60), animated: !isReduced() });
  };
  useEffect(() => { mover(valor, true); }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }} accessibilityRole="tablist" keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row' }}>
        {opcoes.map(([k, label]) => {
          const on = k === valor;
          return (
            <Pressable key={k} onPress={() => { if (!on) { tap('select'); onMudar(k); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}
              onLayout={(e: LayoutChangeEvent) => { pos.current[k] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width }; if (on) mover(k, false); }}
              style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
              <T size={14} weight={on ? '700' : '500'} style={{ color: on ? theme.ink : theme.muted }}>{label}</T>
            </Pressable>
          );
        })}
        <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: 4, height: 2, borderRadius: 1, backgroundColor: theme.accent, left: x, width: w }} />
      </View>
    </ScrollView>
  );
}

/* ---------------------------------------------------------------- amostra */

/** Peça escolhível com anel por fora (o conteúdo não encolhe) e nome por baixo. */
export const Amostra = React.memo(function Amostra({ escolhida, onPress, nome, nota, children, largura, raio = 18, desactivada, onLongPress }: {
  escolhida: boolean; onPress: () => void; nome?: string; nota?: string; children: React.ReactNode; largura: number; raio?: number; desactivada?: boolean; onLongPress?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { if (desactivada) return; tap('select'); onPress(); }} onLongPress={onLongPress} disabled={desactivada}
      accessibilityRole="radio" accessibilityState={{ selected: escolhida, disabled: !!desactivada }} accessibilityLabel={[nome, nota].filter(Boolean).join('. ')}
      style={({ pressed }) => ({ width: largura, gap: 8, alignItems: 'center', opacity: desactivada ? 0.4 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View>
        {children}
        {escolhida && <View pointerEvents="none" style={{ position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, borderRadius: raio + 4, borderWidth: 2, borderColor: theme.accent }} />}
      </View>
      {!!nome && <T size={12} weight={escolhida ? '700' : '500'} numberOfLines={1} style={{ maxWidth: largura, textAlign: 'center' }}>{nome}</T>}
    </Pressable>
  );
});

/** Fila horizontal de amostras que rola até à beira do ecrã. */
export function FilaAmostras({ children, gap = 14 }: { children: React.ReactNode; gap?: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap, paddingHorizontal: 20, paddingVertical: 8 }} style={{ marginHorizontal: -20 }}>
      {children}
    </ScrollView>
  );
}

/* ---------------------------------------------------------------- escolhas */

/** Escolhas em pílula (como um selector segmentado), com quebra de linha quando não cabem. */
export function Escolhas<V extends string | number | boolean | null>({ valor, opcoes, onMudar, rotulo }: { valor: V; opcoes: [V, string][]; onMudar: (v: V) => void; rotulo?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {!!rotulo && <T size={13} weight="600" muted>{rotulo}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={rotulo}>
        {opcoes.map(([v, label]) => {
          const on = v === valor;
          return (
            <Pressable key={String(v)} onPress={() => { if (!on) { tap('select'); onMudar(v); } }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label}
              style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', backgroundColor: on ? theme.invert : 'transparent', borderWidth: on ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              <T size={13} weight={on ? '700' : '500'} style={{ color: on ? theme.onInvert : theme.ink }}>{label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- interruptor */

export function Interruptor({ titulo, nota, valor, onMudar }: { titulo: string; nota?: string; valor: boolean; onMudar: (v: boolean) => void }) {
  const { theme } = useTheme();
  const a = useRef(new Animated.Value(valor ? 1 : 0)).current;
  useEffect(() => {
    if (isReduced()) a.setValue(valor ? 1 : 0);
    else Animated.spring(a, { toValue: valor ? 1 : 0, ...SPRING.ui, useNativeDriver: false }).start();
  }, [valor, a]);
  return (
    <Pressable onPress={() => { tap('select'); onMudar(!valor); }} accessibilityRole="switch" accessibilityState={{ checked: valor }} accessibilityLabel={titulo} accessibilityHint={nota}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
      <View style={{ flex: 1 }}>
        <T size={15} weight="600">{titulo}</T>
        {!!nota && <T size={12} muted>{nota}</T>}
      </View>
      <Animated.View style={{ width: 46, height: 28, borderRadius: 14, padding: 4, backgroundColor: a.interpolate({ inputRange: [0, 1], outputRange: [theme.line, theme.accent] }) }}>
        <Animated.View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }] }} />
      </Animated.View>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- cor */

export const AmostraCor = React.memo(function AmostraCor({ cor, escolhida, onPress, nome, tamanho = 40 }: { cor: string; escolhida: boolean; onPress: () => void; nome: string; tamanho?: number }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="radio" accessibilityState={{ selected: escolhida }} accessibilityLabel={nome} hitSlop={4}
      style={({ pressed }) => ({ width: tamanho + 8, height: tamanho + 8, borderRadius: (tamanho + 8) / 2, borderWidth: 2, borderColor: escolhida ? theme.ink : 'transparent', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <View style={{ width: tamanho, height: tamanho, borderRadius: tamanho / 2, backgroundColor: cor, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
    </Pressable>
  );
});

/* ---------------------------------------------------------------- secção */

export function Seccao({ titulo, nota, children, accao }: { titulo: string; nota?: string; children?: React.ReactNode; accao?: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <Text accessibilityRole="header" style={{ fontFamily: theme.label, fontSize: 11, letterSpacing: 1.3, color: theme.muted, textTransform: 'uppercase' }}>{titulo}</Text>
        {accao}
      </View>
      {!!nota && <T size={13} muted>{nota}</T>}
      {children}
    </View>
  );
}

/* ---------------------------------------------------------------- folha com dois pontos de paragem */

/**
 * Folha de baixo do Personalizar: fica baixa (a pré-visualização inteira à vista) ou alta (mais opções). Arrastar a
 * pega muda de paragem com uma mola; tocar na pega alterna. A altura total é `alta`; `baixa` é a parte visível.
 */
export function FolhaPersonalizar({ baixa, alta, aberta, onAberta, topo, children, style }: {
  baixa: number; alta: number; aberta: boolean; onAberta: (v: boolean) => void; topo?: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const fechado = alta - baixa;
  const y = useRef(new Animated.Value(aberta ? 0 : fechado)).current;
  const base = useRef(aberta ? 0 : fechado);
  const estado = useRef({ aberta, fechado, onAberta });
  estado.current = { aberta, fechado, onAberta };
  useEffect(() => {
    const alvo = aberta ? 0 : fechado;
    base.current = alvo;
    if (isReduced()) y.setValue(alvo);
    else Animated.spring(y, { toValue: alvo, ...SPRING.sheet, useNativeDriver: true }).start();
  }, [aberta, fechado, y]);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_e, g) => { y.setValue(Math.max(-12, Math.min(estado.current.fechado + 12, base.current + g.dy))); },
    onPanResponderRelease: (_e, g) => {
      const { fechado: f, aberta: a, onAberta: set } = estado.current;
      const fim = base.current + g.dy + g.vy * 120;
      const abrir = fim < f / 2;
      if (abrir !== a) { tap('select'); set(abrir); }
      else Animated.spring(y, { toValue: a ? 0 : f, ...SPRING.sheet, velocity: g.vy, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => { const { fechado: f, aberta: a } = estado.current; Animated.spring(y, { toValue: a ? 0 : f, ...SPRING.sheet, useNativeDriver: true }).start(); },
  })).current;
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: alta, transform: [{ translateY: y }], backgroundColor: theme.solid, borderTopLeftRadius: theme.rad(28), borderTopRightRadius: theme.rad(28), borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: -4 }, elevation: 16 }, style]}>
      <View {...pan.panHandlers}>
        <Pressable onPress={() => { tap('select'); onAberta(!aberta); }} accessibilityRole="button" accessibilityLabel={aberta ? tUi('personalizar.baixar_folha') : tUi('personalizar.subir_folha')} style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 8 }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: theme.line }} />
        </Pressable>
        {topo}
      </View>
      <View style={{ flex: 1 }}><Opaco>{children}</Opaco></View>
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- aviso */

/** Aviso curto por cima da folha, com uma acção (por exemplo, Desfazer). Some sozinho. */
export function Aviso({ texto, accao, onAccao, onFim, ms = 6000, fundo = 0 }: { texto: string | null; accao?: string; onAccao?: () => void; onFim: () => void; ms?: number; fundo?: number }) {
  const { theme } = useTheme();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!texto) return;
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: isReduced() ? 0 : DUR.enter, easing: EASE_OUT, useNativeDriver: true }).start();
    const t = setTimeout(onFim, ms);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!texto) return null;
  return (
    <Animated.View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: fundo + 12, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, minHeight: 52, borderRadius: theme.rad(18), backgroundColor: theme.invert }}>
        <T size={14} style={{ flex: 1, color: theme.onInvert }}>{texto}</T>
        {accao && onAccao && (
          <Pressable onPress={() => { tap('light'); onAccao(); }} accessibilityRole="button" accessibilityLabel={accao} style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
            <T size={14} weight="700" style={{ color: theme.accent === theme.invert ? theme.onInvert : theme.accent }}>{accao}</T>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- passagem suave entre separadores */

/** Conteúdo que entra com um esbatimento curto quando a chave muda (sem montar duas vezes). */
export function Passagem({ chave, children, style }: { chave: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(1)).current;
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    if (isReduced()) return;
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 180, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [chave, a]);
  return <Animated.View style={[{ flex: 1, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }, style]}>{children}</Animated.View>;
}
