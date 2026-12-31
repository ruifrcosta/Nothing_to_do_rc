// O registo de erros carrega primeiro, para apanhar também falhas ao carregar os módulos.
import { recordError } from '@nothing/core/errors';
// Diagnóstico: fila local de erros e desempenho; só envia com autorização (Definições > Sobre > Registo de erros).
import { startTelemetry } from '@nothing/core/telemetry';
import { markStartup, screenRendered } from '@nothing/core/perf';
import React, { Suspense, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ponto } from '@nothing/native';
import { Animated, AppState, Keyboard, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { DUR, EASE_OUT, isReduced, motionQuality, takeLaunchOrigin } from '@nothing/ui/motion';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '@nothing/core/theme';
import { HOME_KEY, MAX_ALIVE, NO_KEEP_ALIVE, NavProvider, ScreenScope, activeKey, aliveApps, depthOf, stackOf, useNav, useNavState, useRootApp, type Motion, type Route } from '@nothing/core/nav';
import { keepTask, taskApp } from '@nothing/core/tasks';
import { syncTaskIcons } from '@nothing/services/appsReais';
import { AppSkeleton } from '@nothing/ui/skeleton';
import { PlayerProvider, usePlayerOwner, usePlayerState } from '@nothing/core/player';
import { ExternalAppProvider } from '@nothing/services/ExternalAppSheet';
// Launcher ou app autónoma: o metro.config.js troca ./launcher/shell por ./solo/shell quando NOTHING_APP está definido.
import { AgentHost, ApiBridge, CentralEdge, CentralHost, DiagLayer, FundoNoInicio, fundoDesenhadoPeloNothing, MiniPlayer, ProfileVeil, Recents, resolveScreen, setLockDark, watchSystem } from './launcher/shell';
import { FloatingVideo } from '@nothing/services/media/float';
import { Intro } from '@nothing/ui/intro';
import { useWall } from '@nothing/core/wallpaper';
import { BlurTargetView } from 'expo-blur';
import { Button, CamadaUi, Dot, T, blurTarget } from '@nothing/ui/componentes';
import { getModule } from '@nothing/core/registry';
import { startAutoSync } from '@nothing/services/sync';
import { LockGate, LockLayer } from '@nothing/services/lock';
import { SOLO } from '@nothing/core/solo';
import { FICHEIROS_LETRA_PROPRIA } from '@nothing/core/temas/letraPropriaFicheiros';
// Configuração inicial (launcher e apps autónomas): abre sozinha na primeira vez e a pedido dos botões Configurar.
import { SetupHost } from '@nothing/services/setup/ui';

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
  const { back, depth, reset, route, closeApp } = useNav();
  const insets = useSafeAreaInsets();
  // Na raiz de uma app, sair fecha a app (para não voltar ao erro); mais fundo, volta ao ecrã anterior.
  const closesApp = route.moduleId !== null && depth <= 2;
  const leave = () => {
    if (closesApp && route.moduleId) closeApp(route.moduleId);
    else if (depth > 1) back();
    else { reset(); onRetry(); }
  };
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
        <Button kind="ghost" label={closesApp ? (SOLO ? 'Voltar ao início' : 'Fechar a app') : depth > 1 ? 'Voltar' : 'Voltar ao início'} onPress={leave} />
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

type Enter = { ctx: string; motion: Motion; tick: number };
type InnerDir = 'push' | 'back' | 'none';

/**
 * Activação de uma app (abrir, retomar, trocar, voltar ao início) sem desmontar o que está dentro:
 * a camada anima por cima e o estado da app fica intacto.
 */
function useEnterAnim(active: boolean, enter: Enter | null) {
  const { width, height } = useWindowDimensions();
  const v = useRef(new Animated.Value(1)).current;
  const [anim, setAnim] = useState<{ kind: Motion; from: { x: number; y: number } | null; quality: string } | null>(null);
  const last = useRef(-1);
  useLayoutEffect(() => {
    if (!active || !enter || enter.tick === last.current) return;
    last.current = enter.tick;
    const quality = motionQuality();
    const animated = ['open', 'resume', 'switch', 'home', 'back'].includes(enter.motion) && quality !== 'desligada' && enter.tick > 0;
    if (!animated) { v.setValue(1); setAnim(null); return; }
    const from = (enter.motion === 'open' || enter.motion === 'resume') && quality === 'completa' ? takeLaunchOrigin() : null;
    setAnim({ kind: enter.motion, from, quality });
    v.setValue(0);
    const a = Animated.timing(v, { toValue: 1, duration: quality === 'reduzida' ? 130 : from ? 280 : DUR.enter, easing: EASE_OUT, useNativeDriver: true });
    a.start();
  }, [active, enter, v]);
  return useMemo(() => {
    if (!anim) return null;
    if (anim.quality === 'reduzida') return { opacity: v };
    const k = anim.kind;
    if (anim.from) {
      const s0 = 0.4;
      return {
        opacity: v.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [(anim.from.x - width / 2) * (1 - s0), 0] }) },
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [(anim.from.y - height / 2) * (1 - s0), 0] }) },
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [s0, 1] }) },
        ],
      };
    }
    if (k === 'back') return { opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] };
    // Início: o ecrã inicial aproxima-se ligeiramente, como quando uma app se recolhe.
    if (k === 'home') return { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) }] };
    return { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] };
  }, [anim, v, width, height]);
}

/** A app abre logo com o esqueleto do primeiro ecrã; o ecrã verdadeiro monta depois da animação de abertura. */
function useFirstFrame(instant: boolean) {
  const [ready, setReady] = useState(instant);
  useEffect(() => {
    if (ready) return;
    // Espera o primeiro fotograma e a maior parte da animação de abertura (corre no fio nativo).
    let t: ReturnType<typeof setTimeout> | null = null;
    const raf = requestAnimationFrame(() => { t = setTimeout(() => setReady(true), 220); });
    return () => { cancelAnimationFrame(raf); if (t) clearTimeout(t); };
  }, [ready]);
  return ready;
}

/** Marca o momento em que o ecrã aparece (diagnóstico de ecrãs lentos); não desenha nada. */
function ScreenMark({ moduleId, screen }: { moduleId: string | null; screen: string }) {
  useEffect(() => { screenRendered(moduleId, screen); }, [moduleId, screen]);
  return null;
}

/**
 * Uma pilha montada: o ecrã de cima de uma app (ou do ecrã inicial). Escondida, continua montada com o seu
 * estado; à frente, anima ao entrar.
 */
const Layer = memo(function Layer({ ctx, route, depth, active, enter, inner }: { ctx: string; route: Route; depth: number; active: boolean; enter: Enter | null; inner: InnerDir }) {
  const ready = useFirstFrame(ctx === HOME_KEY || isReduced());
  const anim = useEnterAnim(active, enter);
  const scope = useMemo(() => ({ ctx, route, depth, active }), [ctx, route, depth, active]);
  const Screen = resolveScreen(route.moduleId, route.screen);
  const moduleTitle = route.moduleId ? getModule(route.moduleId)?.title : undefined;
  const skeleton = <AppSkeleton moduleId={route.moduleId} />;
  return (
    <Animated.View pointerEvents={active ? 'auto' : 'none'} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, { display: active ? 'flex' : 'none' }, anim]}>
      <ScreenScope value={scope}>
        <Transition key={`${route.moduleId}:${route.screen}:${route.key ?? 0}`} dir={inner}>
          <Boundary moduleId={route.moduleId ?? `inicio:${route.screen}`} fallback={screenFallback(moduleTitle)}>
            <LockGate>
              {ready ? <Suspense fallback={skeleton}><Screen params={route.params as any} /><ScreenMark moduleId={route.moduleId} screen={route.screen} /></Suspense> : skeleton}
            </LockGate>
          </Boundary>
        </Transition>
      </ScreenScope>
    </Animated.View>
  );
});

/**
 * Troca de tema numa só transição: quando a cor de fundo muda, uma película com a cor antiga cobre o ecrã já
 * pintado com o tema novo e esbate em 200 ms. Nunca há dois fundos montados ao mesmo tempo (o ecrã novo pinta
 * logo a cor nova) e uma troca a meio recomeça a partir da cor que estava. Sem movimento, a troca é imediata.
 */
function ThemeFade({ color, skip }: { color: string; skip: boolean }) {
  const prev = useRef(color);
  const v = useRef(new Animated.Value(0)).current;
  const [from, setFrom] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (prev.current === color) return;
    const old = prev.current;
    prev.current = color;
    if (skip || isReduced() || motionQuality() === 'desligada' || old === 'transparent' || color === 'transparent') { setFrom(null); return; }
    setFrom(old);
    v.setValue(1);
    // Uma animação nova no mesmo valor substitui a anterior; não há limpeza que a deixe parada a meio.
    Animated.timing(v, { toValue: 0, duration: 200, easing: EASE_OUT, useNativeDriver: true }).start(({ finished }) => { if (finished) setFrom(null); });
  }, [color, skip, v]);
  if (!from || skip) return null;
  return <Animated.View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: from, opacity: v }]} />;
}

/** Serviços de fundo que arrancam uma só vez por processo, seja qual for a superfície que abre primeiro. */
let backgroundStarted = false;

function Shell() {
  const { theme } = useTheme();
  const { route } = useNav();
  const nav = useNavState();
  // App numa tarefa própria do Android (docs/APPS-REAIS.md): como uma app autónoma, sem ecrã inicial nem camadas do
  // launcher, mas com todos os módulos e serviços do launcher no mesmo JavaScript.
  const rootApp = useRootApp();
  const bare = !!SOLO || rootApp !== null;
  const front = activeKey(nav);
  // A camada que acabou de vir para a frente anima; dentro da mesma app, o ecrã novo anima ao empilhar ou voltar.
  const activation = useRef<Enter>({ ctx: HOME_KEY, motion: 'none', tick: 0 });
  const sameCtx = activation.current.ctx === front;
  if (!sameCtx) activation.current = { ctx: front, motion: nav.motion, tick: nav.tick };
  const inner: InnerDir = sameCtx && nav.motion === 'push' ? 'push' : sameCtx && nav.motion === 'back' ? 'back' : 'none';
  // Ao trocar de app, o teclado da app que fica para trás fecha-se.
  useEffect(() => { Keyboard.dismiss(); }, [front]);
  // Telefones na vertical; tablets rodam com o aparelho.
  useEffect(() => { try { Ponto?.fitOrientation(); } catch {} }, []);
  // Sincronização com o Neon (só corre se a pessoa a tiver ligado nas Definições) e diagnóstico (recolha local desde
  // o arranque; o envio depende da resposta à pergunta dos relatórios). Uma vez por processo.
  useEffect(() => {
    if (backgroundStarted) return;
    backgroundStarted = true;
    try { startAutoSync(); } catch {}
    try { startTelemetry(); markStartup(); } catch {}
  }, []);
  // O bloqueio segue o tema do NOTHING; a verificação de actualizações corre ao abrir e ao voltar.
  // Numa app autónoma não há bloqueio nem actualizações próprias: o launcher e a NOTHING Store tratam delas.
  useEffect(() => { if (bare) return; try { setLockDark(theme.mode === 'dark'); watchSystem(); } catch (e) { recordError(e, { module: 'inicio' }); } }, [theme.mode, bare]);
  // Ícones das apps na gaveta do telefone: segue as Definições e esconde os das apps com versão autónoma instalada.
  // Corre no launcher, ao abrir e ao voltar à frente (por exemplo, depois de instalar uma app autónoma).
  useEffect(() => {
    if (bare) return;
    const run = () => { syncTaskIcons().catch(() => {}); };
    const t = setTimeout(run, 3000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') run(); });
    return () => { clearTimeout(t); sub.remove(); };
  }, [bare]);
  const wall = useWall();
  const onHome = route.moduleId === null && route.screen === 'home';
  // Um só fundo de cada vez no ecrã inicial (docs/UX-REVISAO.md, 31 de dezembro):
  // - fundo desenhado pelo NOTHING (modo local): a moldura pinta a cor do tema e a imagem por cima, numa camada
  //   fixa por baixo das apps. A janela não fica transparente, para o fundo antigo do Android não aparecer por
  //   trás enquanto a imagem nova carrega ou esbate;
  // - fundo do Android: a janela fica transparente e vê-se o fundo do sistema.
  const ownWall = !bare && onHome && fundoDesenhadoPeloNothing(wall);
  const showWall = !bare && onHome && wall.enabled && Platform.OS === 'android' && !ownWall;
  const wallLight = !!(wall.analysis && wall.analysis.luminance > 0.6);
  // Só ficam montadas as apps abertas nesta sessão: as repostas do arranque anterior montam quando se volta a elas.
  const visited = useRef(new Set<string>());
  if (nav.active) visited.current.add(nav.active);
  const seen = { ...nav, order: nav.order.filter((id) => visited.current.has(id)) };
  // A app autónoma e a tarefa própria não têm ecrã inicial: só as camadas das suas apps.
  const ctxs = [...(bare ? [] : [HOME_KEY]), ...aliveApps(seen, MAX_ALIVE, NO_KEEP_ALIVE)];
  return (
    <View style={{ flex: 1, backgroundColor: showWall ? 'transparent' : theme.bg, ...(Platform.OS === 'web' ? { height: '100%' as any } : {}) }}>
      <StatusBar style={showWall || ownWall ? (wallLight ? 'dark' : 'light') : theme.mode === 'dark' ? 'light' : 'dark'} />
      {ownWall && <View pointerEvents="none" style={StyleSheet.absoluteFill}><Boundary moduleId="fundos"><FundoNoInicio /></Boundary></View>}
      <BlurTargetView ref={blurTarget as any} style={{ flex: 1, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
        {ctxs.map((ctx) => {
          const stack = stackOf(nav, ctx);
          const top = stack[stack.length - 1];
          if (!top) return null;
          const active = ctx === front;
          return (
            <Layer key={ctx} ctx={ctx} route={top} depth={depthOf(nav, ctx)} active={active}
              enter={active && activation.current.ctx === ctx ? activation.current : null} inner={active ? inner : 'none'} />
          );
        })}
      </BlurTargetView>
      <ThemeFade color={theme.bg} skip={showWall || ownWall} />
      <Boundary moduleId="leitor"><MiniPlayer /></Boundary>
      <Boundary moduleId="video"><FloatingVideo /></Boundary>
      {!bare && (
        <>
          <Boundary moduleId="assistant"><ApiBridge /></Boundary>
          {!onHome && <Boundary moduleId="central"><CentralEdge /></Boundary>}
          <Boundary moduleId="central"><CentralHost /></Boundary>
          <Boundary moduleId="recentes"><Recents /></Boundary>
          <Boundary moduleId="ambientes"><ProfileVeil /></Boundary>
          <Boundary moduleId="agentes"><AgentHost /></Boundary>
        </>
      )}
      {/* Por cima das apps e por baixo da abertura animada: o assistente aparece quando a abertura acaba. */}
      {rootApp === null && <Boundary moduleId="configuracao"><SetupHost /></Boundary>}
      {!bare && <Boundary moduleId="intro"><Intro /></Boundary>}
      <Boundary moduleId="camada-ui"><CamadaUi /></Boundary>
      <Boundary moduleId="diagnostico"><DiagLayer /></Boundary>
      <Boundary moduleId="seguranca"><LockLayer /></Boundary>
    </View>
  );
}

/** Último recurso: se a própria moldura falhar, mostra um ecrã simples com Tentar de novo. */
function RootFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#0A0A0A', justifyContent: 'center', padding: 24, gap: 16 }}>
      <T size={24} weight="700" style={{ color: '#FFFFFF' }}>Esta app teve um erro</T>
      <T size={15} style={{ color: '#9A9A9A' }}>O erro ficou registado. Toque em Tentar de novo para voltar à app.</T>
      <Button kind="accent" label="Tentar de novo" onPress={onRetry} />
    </View>
  );
}

// Pré-visualização web: as caixas de texto já mostram o foco com a sua própria linha; o contorno preto do
// navegador desenhava um rectângulo por cima delas (barra FDAIE, pesquisa).
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const css = document.createElement('style');
  css.textContent = 'input:focus, textarea:focus { outline: none; }';
  document.head.appendChild(css);
}

/** Letras dos temas (SIL Open Font License 1.1, ficheiros e licenças em assets/fonts). Os nomes são os de
 * FONTES em packages/core/temas/tokens.ts. */
const FONTS = {
  DotoRedondo: require('./assets/fonts/DotoRedondo-Bold.ttf'),
  SpaceGrotesk: require('./assets/fonts/SpaceGrotesk-Regular.ttf'),
  'SpaceGrotesk-Bold': require('./assets/fonts/SpaceGrotesk-Bold.ttf'),
  Outfit: require('./assets/fonts/Outfit-Regular.ttf'),
  'Outfit-Bold': require('./assets/fonts/Outfit-Bold.ttf'),
  IBMPlexSans: require('./assets/fonts/IBMPlexSans-Regular.ttf'),
  'IBMPlexSans-Bold': require('./assets/fonts/IBMPlexSans-Bold.ttf'),
  JetBrainsMono: require('./assets/fonts/JetBrainsMono-Regular.ttf'),
  'JetBrainsMono-Bold': require('./assets/fonts/JetBrainsMono-Bold.ttf'),
  // Letra própria do FDAIE (Propria-Regular, Propria-Bold, Propria-Display, Propria-Mono), escrita por
  // scripts/letra-propria.mjs. Vazia enquanto não houver ficheiros: docs/PERSONALIZAR.md, secção Letra própria.
  ...FICHEIROS_LETRA_PROPRIA,
};

/** Numa tarefa própria dona do áudio: enquanto toca, o Android não a fecha por haver apps a mais abertas. */
function TaskKeeper({ app }: { app: string }) {
  const owner = usePlayerOwner();
  const { playing } = usePlayerState();
  const keep = owner && playing;
  useEffect(() => { keepTask(app, keep); }, [app, keep]);
  useEffect(() => () => { keepTask(app, false); }, [app]);
  return null;
}

/** Moldura comum ao launcher e às tarefas próprias das apps. */
function Root({ task }: { task?: { app: string; link?: string | null } }) {
  const [fontsLoaded, fontsError] = useFonts(FONTS);
  // Se uma letra falhar, a app abre na mesma com a letra do sistema.
  if (!fontsLoaded && !fontsError) return <View style={{ flex: 1, backgroundColor: '#0A0A0A' }} />;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Boundary moduleId={task ? `tarefa:${task.app}` : 'nothing'} fallback={(_e, retry) => <RootFallback onRetry={retry} />}>
          <PlayerProvider>
            <NavProvider task={task}>
              <ExternalAppProvider>
                <Shell />
              </ExternalAppProvider>
            </NavProvider>
            {task && <TaskKeeper app={task.app} />}
          </PlayerProvider>
        </Boundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default function App() {
  return <Root />;
}

/**
 * Superfície de uma app do NOTHING na sua tarefa própria do Android (AppTaskActivity, docs/APPS-REAIS.md),
 * registada em index.ts como NothingApp. Recebe do Android o nome da app e a ligação com que foi aberta.
 */
export function TaskApp({ app, link }: { app?: string; link?: string }) {
  if (typeof app !== 'string' || !taskApp(app)) return <RootFallback onRetry={() => {}} />;
  return <Root task={{ app, link: typeof link === 'string' ? link : null }} />;
}
