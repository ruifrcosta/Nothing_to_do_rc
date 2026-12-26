import './src/modules';
import React, { useEffect, useRef } from 'react';
import { Ponto } from './modules/ponto';
import { Animated, Platform, View } from 'react-native';
import { DUR, EASE_OUT, isReduced } from './src/ui/motion';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/core/theme';
import { NavProvider, useNav } from './src/core/nav';
import { PlayerProvider } from './src/core/player';
import { ExternalAppProvider } from './src/ui/ExternalAppSheet';
import { MiniPlayer, resolveScreen } from './src/screens';
import { Intro } from './src/ui/intro';
import { setLockDark, watchSystem } from './src/core/system';
import { useWall } from './src/core/wallpaper';
import { BlurTargetView } from 'expo-blur';
import { blurTarget } from './src/ui/kit';
import { ApiBridge } from './src/modules/assistant';

/**
 * Transição entre ecrãs: ao avançar, o novo ecrã entra 24 px da direita; ao voltar, da esquerda;
 * ao abrir uma app a partir do início, cresce de 0,96. 220 ms com ease-out forte. Sem movimento se for pedido menos.
 */
function Transition({ children, dir }: { children: React.ReactNode; dir: 'push' | 'back' | 'open' | 'none' }) {
  const v = useRef(new Animated.Value(dir === 'none' || isReduced() ? 1 : 0)).current;
  useEffect(() => {
    if (dir === 'none' || isReduced()) return;
    Animated.timing(v, { toValue: 1, duration: DUR.enter, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [v, dir]);
  const transform = dir === 'open'
    ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }]
    : [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [dir === 'back' ? -24 : 24, 0] }) }];
  return <Animated.View style={{ flex: 1, opacity: v, transform }}>{children}</Animated.View>;
}

function Shell() {
  const { theme } = useTheme();
  const { route, depth } = useNav();
  const prev = useRef({ depth, home: route.moduleId === null && route.screen === 'home' });
  const wasHome = prev.current.home;
  const dir: 'push' | 'back' | 'open' | 'none' = depth > prev.current.depth ? (wasHome ? 'open' : 'push') : depth < prev.current.depth ? 'back' : 'none';
  useEffect(() => { prev.current = { depth, home: route.moduleId === null && route.screen === 'home' }; });
  // Telefones na vertical; tablets rodam com o aparelho.
  useEffect(() => { try { Ponto?.fitOrientation(); } catch {} }, []);
  // O bloqueio segue o tema do NOTHING; a verificação de actualizações corre ao abrir e ao voltar.
  useEffect(() => { setLockDark(theme.mode === 'dark'); watchSystem(); }, [theme.mode]);
  const wall = useWall();
  const Screen = resolveScreen(route.moduleId, route.screen);
  // No ecrã inicial com imagem de fundo, a janela fica transparente e vê-se o fundo do Android.
  const showWall = wall.enabled && Platform.OS === 'android' && route.moduleId === null && route.screen === 'home';
  return (
    <View style={{ flex: 1, backgroundColor: showWall ? 'transparent' : theme.bg, ...(Platform.OS === 'web' ? { height: '100%' as any } : {}) }}>
      <StatusBar style={showWall ? (wall.analysis && wall.analysis.luminance > 0.6 ? 'dark' : 'light') : theme.mode === 'dark' ? 'light' : 'dark'} />
      <BlurTargetView ref={blurTarget as any} style={{ flex: 1, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
        <Transition key={`${route.moduleId}:${route.screen}:${route.key ?? 0}`} dir={dir}>
          <Screen params={route.params as any} />
        </Transition>
      </BlurTargetView>
      <MiniPlayer />
      <ApiBridge />
      <Intro />
    </View>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({ DotoRedondo: require('./assets/fonts/DotoRedondo-Bold.ttf') });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: '#0A0A0A' }} />;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <PlayerProvider>
          <NavProvider>
            <ExternalAppProvider>
              <Shell />
            </ExternalAppProvider>
          </NavProvider>
        </PlayerProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
