import React, { useEffect, useRef } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { getModule } from '@nothing/core/registry';
import { useBackIntercept, useNav, useNavState, type Route } from '@nothing/core/nav';
import { canPinShortcuts, pinAppShortcut } from '@nothing/core/appShortcuts';
import { AppMark, Button, Dot, DotArt, EmptyState, T, tap, alerta } from '@nothing/ui/componentes';
import { DUR, EASE_OUT, SPRING, isReduced, rubberband } from '@nothing/ui/motion';
import { AgentActions } from './home/agentActions';
import { tLauncher } from './i18n';

/**
 * Recentes das apps do NOTHING: cada app aberta fica com o ecrã onde estava. Tocar num cartão volta à app,
 * deslizar o cartão para cima fecha-a. Abre a partir da gaveta ou com toque sem largar no nome NOTHING do início.
 */
export function Recents() {
  const { recents } = useNav();
  if (!recents) return null;
  return <RecentsView />;
}

/** Pede ao ecrã inicial do telefone que mostre a app do NOTHING como ícone próprio. */
export function pinToPhone(moduleId: string, accent: string) {
  const m = getModule(moduleId);
  if (!m) return;
  if (!canPinShortcuts() || !pinAppShortcut(moduleId, accent)) {
    alerta(tLauncher('recentes.nao_foi_possivel'), tLauncher('recentes.ecra_inicial_deste_telefone', { mTitle: m.title }));
  }
}

function RecentsView() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { hideRecents, switchTo, closeApp, closeAllApps } = useNav();
  const nav = useNavState();
  const fade = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;
  useEffect(() => {
    if (isReduced()) return;
    Animated.timing(fade, { toValue: 1, duration: DUR.enter, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [fade]);
  useBackIntercept(() => { hideRecents(); return true; });

  const items = nav.order.filter((id) => !!nav.apps[id] && !!getModule(id));
  const cardW = Math.min(width * 0.72, 340);
  const cardH = Math.min(height * 0.5, 480);
  const pin = canPinShortcuts();

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: theme.solid }]} onPress={hideRecents} accessibilityLabel={tLauncher('recentes.fechar_recentes')} />
      <View pointerEvents="box-none" style={{ flex: 1, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Dot size={34} accessibilityRole="header">{tLauncher('recentes.recentes')}</Dot>
            <T size={14} muted>{items.length ? tLauncher('recentes.apps_nothing_abertas_como') : tLauncher('recentes.nenhuma_app_nothing_aberta')}</T>
          </View>
          {items.length > 1 && (
            <Pressable onPress={() => { tap('warn'); closeAllApps(); }} accessibilityRole="button" hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T size={14} weight="600" style={{ color: theme.accent }}>{tLauncher('recentes.fechar_todas')}</T>
            </Pressable>
          )}
        </View>

        {items.length === 0 ? (
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20 }}>
            <EmptyState title={tLauncher('recentes.sem_apps_abertas')} hint={tLauncher('recentes.apps_nothing_abrir_ficam')} action={{ get label() { return tLauncher('recentes.voltar'); }, onPress: hideRecents }} />
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardW + 16} decelerationRate="fast"
            style={{ flexGrow: 0, marginTop: 24 }} contentContainerStyle={{ paddingHorizontal: Math.max(20, (width - cardW) / 2), gap: 16, alignItems: 'center', height: cardH + 150 }}>
            {items.map((id) => (
              <RecentCard key={id} id={id} stack={nav.apps[id]} current={nav.active === id} w={cardW} h={cardH}
                onOpen={() => { tap('select'); switchTo(id); }}
                onClose={() => closeApp(id)}
                onPin={pin ? () => pinToPhone(id, theme.accent) : undefined}
                onAgent={hideRecents} />
            ))}
          </ScrollView>
        )}

        <View style={{ flex: 1 }} pointerEvents="none" />
        {items.length > 0 && <T size={13} muted style={{ textAlign: 'center', paddingHorizontal: 32 }}>{tLauncher('recentes.toque_num_cartao_voltar')}</T>}
      </View>
    </Animated.View>
  );
}

function RecentCard({ id, stack, current, w, h, onOpen, onClose, onPin, onAgent }: { id: string; stack: Route[]; current: boolean; w: number; h: number; onOpen: () => void; onClose: () => void; onPin?: () => void; onAgent: () => void }) {
  const { theme } = useTheme();
  const m = getModule(id);
  const y = useRef(new Animated.Value(0)).current;
  const live = useRef({ onClose, h });
  live.current = { onClose, h };
  const dismiss = () => {
    tap('warn');
    if (isReduced()) { live.current.onClose(); return; }
    Animated.timing(y, { toValue: -live.current.h * 1.4, duration: DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start(() => live.current.onClose());
  };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
    onPanResponderMove: (_, g) => y.setValue(g.dy < 0 ? g.dy : rubberband(g.dy, 200)),
    onPanResponderRelease: (_, g) => {
      if (g.dy < -live.current.h * 0.28 || g.vy < -0.6) dismiss();
      else Animated.spring(y, { toValue: 0, velocity: g.vy, ...SPRING.flick, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => { Animated.spring(y, { toValue: 0, ...SPRING.ui, useNativeDriver: true }).start(); },
  })).current;
  if (!m) return null;
  const opacity = y.interpolate({ inputRange: [-h, 0], outputRange: [0, 1], extrapolate: 'clamp' });
  const deeper = stack.length > 1 ? tLauncher('recentes.ecras_abertos', { stackLength: stack.length }) : tLauncher('recentes.ecra_principal');
  return (
    <Animated.View {...pan.panHandlers} style={{ width: w, gap: 12, opacity, transform: [{ translateY: y }] }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={tLauncher('recentes.toque_voltar_app', { mTitle: m.title, deeper })}
        accessibilityActions={[{ name: 'activate' }, { name: 'close', get label() { return tLauncher('recentes.fechar_app'); } }]}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'close') onClose(); else onOpen(); }}
        style={({ pressed }) => ({ height: h, borderRadius: 28, borderWidth: StyleSheet.hairlineWidth, borderColor: current ? theme.accent : theme.line, backgroundColor: theme.card, padding: 20, gap: 16, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <AppMark id={id} size={28} />
          <Dot size={22} numberOfLines={1} style={{ flex: 1 }}>{m.title}</Dot>
          {current && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} accessibilityLabel={tLauncher('recentes.aberta_agora')} />}
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <DotArt seed={id} size={Math.min(w * 0.42, 140)} dots={7} />
          {!!m.tagline && <T size={14} muted numberOfLines={2} style={{ textAlign: 'center' }}>{m.tagline}</T>}
        </View>
        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, paddingTop: 12 }}>
          <T size={13} muted>{deeper}</T>
        </View>
      </Pressable>
      <AgentActions apps={[id]} onClose={onAgent} max={2} />
      {onPin && <Button kind="ghost" label={tLauncher('recentes.ecra_telefone')} onPress={onPin} />}
    </Animated.View>
  );
}
