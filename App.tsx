// O registo de erros carrega primeiro, para apanhar também falhas ao carregar os módulos.
import { recordError } from './src/core/errors';
import './src/modules';
import React, { useEffect, useRef, useState } from 'react';
import { Ponto } from './modules/ponto';
import { Animated, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { DUR, EASE_OUT, motionQuality, takeLaunchOrigin } from './src/ui/motion';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/core/theme';
import { NavProvider, useNav } from './src/core/nav';
import { PlayerProvider } from './src/core/player';
import { ExternalAppProvider } from './src/ui/ExternalAppSheet';
import { MiniPlayer, resolveScreen } from './src/screens';
import { FloatingVideo } from './src/modules/streaming/float';
import { Intro } from './src/ui/intro';
import { setLockDark, watchSystem } from './src/core/system';
import { useWall } from './src/core/wallpaper';
import { BlurTargetView } from 'expo-blur';
import { Button, Dot, T, blurTarget } from './src/ui/kit';
import { getModule } from './src/core/registry';
import { ApiBridge } from './src/modules/assistant';
import { startAutoSync } from './src/core/sync';
import { ProfileVeil } from './src/home/profiles';
import { LockGate, LockLayer } from './src/core/lock';

/**
 * Transição entre ecrãs: ao avançar, o novo ecrã entra 24 px da direita; ao voltar, da esquerda;
 * ao abrir uma app a partir do início, cresce a partir do ícone tocado (ou de 0,96 sem ícone).
 * Segue a qualidade das animações: Completa como descrito, Reduzida só um fade curto, Desligada sem movimento.
 */
function Transition({ children, dir }: { children: React.ReactNode; dir: 'push' | 'back' | 'open' | 'none' }) {
  const { width, height } = useWindowDimensions();
  const [quality] = useState(motionQuality);
  const still = dir === 'none' || quality === 'desligada';
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  // A origem do toque lê-se uma só vez, ao montar.
  const [from] = useState(() => (dir === 'open' && quality === 'completa' ? takeLaunchOrigin() : null));
  useEffect(() => {
    if (still) return;
    const duration = quality === 'reduzida' ? 130 : from ? 280 : DUR.enter;
    const a = Animated.timing(v, { toValue: 1, duration, easing: EASE_OUT, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, still, quality, from]);
  if (quality === 'reduzida') return <Animated.View style={{ flex: 1, opacity: v }}>{children}</Animated.View>;
  let transform;
  if (dir === 'open' && from) {
    const s0 = 0.4;
    transform = [
      { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [(from.x - width / 2) * (1 - s0), 0] }) },
      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [(from.y - height / 2) * (1 - s0), 0] }) },
      { scale: v.interpolate({ inputRange: [0, 1], outputRange: [s0, 1] }) },
    ];
  } else if (dir === 'open') transform = [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }];
  else transform = [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [dir === 'back' ? -24 : 24, 0] }) }];
  const opacity = from ? v.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }) : v;
  return <Animated.View style={{ flex: 1, opacity, transform, overflow: from ? 'hidden' : undefined }}>{children}</Animated.View>;
}

/** Ecrã mostrado quando uma app falha: diz o que aconteceu e deixa voltar ou tentar de novo. */
function ScreenFallback({ message, title, onRetry }: { message: string; title?: string; onRetry: () => void }) {
  const { theme } = useTheme();
  const { back, depth, reset } = useNav();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, gap: 16 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === 2 ? theme.accent : theme.line }} />)}
      </View>
      <Dot size={32} accessibilityRole="header">Esta app teve um erro</Dot>
      <T muted>{title ? `${title} deixou de responder.` : 'Este ecrã deixou de responder.'} O erro ficou registado nas Definições, na secção de erros. Pode voltar ou tentar de novo.</T>
      <View style={{ borderTopWidth: 1, borderColor: theme.line, paddingTop: 12 }}>
        <T size={13} muted selectable numberOfLines={4}>{message}</T>
      </View>
      <View style={{ gap: 10, marginTop: 8 }}>
        <Button kind="accent" label="Tentar de novo" onPress={onRetry} />
        <Button kind="ghost" label={depth > 1 ? 'Voltar' : 'Voltar ao início'} onPress={() => { if (depth > 1) back(); else { reset(); onRetry(); } }} />
      </View>
    </ScrollView>
  );
}

type BoundaryProps = { moduleId: string; children: React.ReactNode; fallback?: (error: Error, retry: () => void) => React.ReactNode };
type BoundaryState = { error: Error | null; attempt: number };

/**
 * Fronteira de erro: um erro de JavaScript dentro de uma app mostra o ecrã de erro em vez de fechar o NOTHING.
 * Cada erro fica no registo ('errors:log'). Sem fallback, o conteúdo simplesmente desaparece (peças auxiliares).
 */
class Boundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null, attempt: 0 };
  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    recordError(error, { module: this.props.moduleId, stack: info?.componentStack ?? undefined, fatal: false });
  }
  retry = () => this.setState((s) => ({ error: null, attempt: s.attempt + 1 }));
  render() {
    if (this.state.error) return this.props.fallback ? this.props.fallback(this.state.error, this.retry) : null;
    return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
  }
}

const screenFallback = (title?: string) => (error: Error, retry: () => void) => (
  <ScreenFallback message={error.message || 'Erro sem mensagem.'} title={title} onRetry={retry} />
);

function Shell() {
  const { theme } = useTheme();
  const { route, depth } = useNav();
  const prev = useRef({ depth, home: route.moduleId === null && route.screen === 'home' });
  const wasHome = prev.current.home;
  const dir: 'push' | 'back' | 'open' | 'none' = depth > prev.current.depth ? (wasHome ? 'open' : 'push') : depth < prev.current.depth ? 'back' : 'none';
  useEffect(() => { prev.current = { depth, home: route.moduleId === null && route.screen === 'home' }; });
  // Telefones na vertical; tablets rodam com o aparelho.
  useEffect(() => { try { Ponto?.fitOrientation(); } catch {} }, []);
  // Sincronização com o Neon: só corre se a pessoa a tiver ligado nas Definições.
  useEffect(() => { try { startAutoSync(); } catch {} }, []);
  // O bloqueio segue o tema do NOTHING; a verificação de actualizações corre ao abrir e ao voltar.
  useEffect(() => { try { setLockDark(theme.mode === 'dark'); watchSystem(); } catch (e) { recordError(e, { module: 'inicio' }); } }, [theme.mode]);
  const wall = useWall();
  const Screen = resolveScreen(route.moduleId, route.screen);
  const moduleTitle = route.moduleId ? getModule(route.moduleId)?.title : undefined;
  // No ecrã inicial com imagem de fundo, a janela fica transparente e vê-se o fundo do Android.
  const showWall = wall.enabled && Platform.OS === 'android' && route.moduleId === null && route.screen === 'home';
  const key = `${route.moduleId}:${route.screen}:${route.key ?? 0}`;
  return (
    <View style={{ flex: 1, backgroundColor: showWall ? 'transparent' : theme.bg, ...(Platform.OS === 'web' ? { height: '100%' as any } : {}) }}>
      <StatusBar style={showWall ? (wall.analysis && wall.analysis.luminance > 0.6 ? 'dark' : 'light') : theme.mode === 'dark' ? 'light' : 'dark'} />
      <BlurTargetView ref={blurTarget as any} style={{ flex: 1, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
        <Transition key={key} dir={dir}>
          <Boundary moduleId={route.moduleId ?? `inicio:${route.screen}`} fallback={screenFallback(moduleTitle)}>
            <LockGate><Screen params={route.params as any} /></LockGate>
          </Boundary>
        </Transition>
      </BlurTargetView>
      <Boundary moduleId="leitor"><MiniPlayer /></Boundary>
      <Boundary moduleId="video"><FloatingVideo /></Boundary>
      <Boundary moduleId="assistant"><ApiBridge /></Boundary>
      <Boundary moduleId="intro"><Intro /></Boundary>
      <Boundary moduleId="ambientes"><ProfileVeil /></Boundary>
      <Boundary moduleId="seguranca"><LockLayer /></Boundary>
    </View>
  );
}

/** Último recurso: se a própria moldura falhar, mostra um ecrã simples com Tentar de novo. */
function RootFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#0A0A0A', justifyContent: 'center', padding: 24, gap: 16 }}>
      <T size={24} weight="700" style={{ color: '#FFFFFF' }}>Esta app teve um erro</T>
      <T size={15} style={{ color: '#9A9A9A' }}>O erro ficou registado. Toque em Tentar de novo para voltar ao NOTHING.</T>
      <Button kind="accent" label="Tentar de novo" onPress={onRetry} />
    </View>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({ DotoRedondo: require('./assets/fonts/DotoRedondo-Bold.ttf') });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: '#0A0A0A' }} />;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Boundary moduleId="nothing" fallback={(_e, retry) => <RootFallback onRetry={retry} />}>
          <PlayerProvider>
            <NavProvider>
              <ExternalAppProvider>
                <Shell />
              </ExternalAppProvider>
            </NavProvider>
          </PlayerProvider>
        </Boundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
