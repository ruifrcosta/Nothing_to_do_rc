import React from 'react';
import { Animated, I18nManager, Image, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { runBackInterceptors, useNav } from '@nothing/core/nav';
import { getModule } from '@nothing/core/registry';
import { SOLO, soloRoot } from '@nothing/core/solo';
import { usePlayer } from '@nothing/core/player';
import { useFadeIn } from '../motion';
import { MODULE_ICONS, HairIcon, hasHairline } from '../icons';
import { Gutter } from './contexto';
import { tap } from './toque';
import { MARGEM } from './tokens';
import { Dot, T, titleSize } from './Texto';
import { IconButton } from './BotaoIcone';

import { tUi } from '../i18n';
/** Espaço que o leitor flutuante ocupa no fundo do ecrã, para não tapar botões nem listas. */
export function usePlayerInset() {
  const p = usePlayer();
  return p.track ? 76 : 0;
}

/** Ícone da app no traço do tema (fino, cheio ou em pontos), pintado com as cores do tema. */
export function AppMark({ id, size = 28 }: { id?: string | null; size?: number }) {
  const { theme } = useTheme();
  const icon = id ? MODULE_ICONS[id] : undefined;
  const traco = theme.stroke >= 2 ? 2.2 : theme.stroke < 1 ? 1 : undefined;
  if (id && hasHairline(id) && !(theme.icons === 'pontos' && icon)) {
    if (theme.icons === 'cheio') {
      return (
        <View style={{ width: size, height: size, borderRadius: theme.rad(size / 2), backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}>
          <HairIcon id={id} size={size * 0.68} color={theme.onInvert} accent={theme.accent} stroke={traco} />
        </View>
      );
    }
    return <HairIcon id={id} size={size} color={theme.ink} accent={theme.accent} stroke={traco} />;
  }
  if (!icon) return null;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={icon.base} style={{ position: 'absolute', width: size, height: size, tintColor: theme.ink }} />
      <Image source={icon.accent} style={{ position: 'absolute', width: size, height: size, tintColor: theme.accent }} />
    </View>
  );
}

/** Três linhas com um ponto cada (comandos de ajuste): símbolo das Definições. */
function SettingsGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 16, gap: 4 }}>
      {[10, 4, 8].map((x, i) => (
        <View key={i} style={{ height: 1.5, borderRadius: 1, backgroundColor: color, justifyContent: 'center' }}>
          <View style={{ position: 'absolute', left: x - 2, width: 5, height: 5, borderRadius: 2.5, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

/** Seta para a esquerda, no traço do cabeçalho. Espelha nas línguas da direita para a esquerda. */
export function BackGlyph({ color }: { color: string }) {
  return <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: color, transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }, { rotate: '45deg' }], marginStart: 4 }} />;
}

/** true no ecrã principal de uma app autónoma (a primeira app do pacote, na raiz da pilha). */
export function useSoloHome() {
  const { depth, route } = useNav();
  return !!SOLO && route.moduleId !== null && route.screen === 'index' && route.moduleId === soloRoot() && depth <= 2;
}

/**
 * Botão das Definições de uma app autónoma, que não tem as Definições do launcher. Só aparece no ecrã principal
 * da app autónoma; no launcher não desenha nada. Os ecrãs com cabeçalho próprio põem-no no cabeçalho.
 */
export function SoloSettingsButton() {
  const { theme } = useTheme();
  const { go } = useNav();
  if (!useSoloHome()) return null;
  return <IconButton label={tUi('ecra.definicoes_app')} haptic="select" onPress={() => go(null, 'settings')}><SettingsGlyph color={theme.ink} /></IconButton>;
}

/** Botão voltar redondo do cabeçalho (ou as Definições, no ecrã principal de uma app autónoma). */
function BackSlot() {
  const { theme } = useTheme();
  const { depth, back } = useNav();
  const soloHome = useSoloHome();
  if (soloHome) return <SoloSettingsButton />;
  if (depth <= 1) return <View style={{ width: 44 }} />;
  return <IconButton label={tUi('ecra.voltar')} haptic="select" onPress={() => { if (!runBackInterceptors()) back(); }}><BackGlyph color={theme.ink} /></IconButton>;
}

const HEADER = { flexDirection: 'row', alignItems: 'center', paddingHorizontal: MARGEM.topo, height: 60, gap: 8 } as const;

/**
 * Barra de cima para ecrãs com rolagem própria (Notas, Tarefas): voltar à esquerda e acções à direita, igual à do
 * Screen, para que todas as apps abram com o mesmo cabeçalho.
 */
export function ScreenBar({ right, title }: { right?: React.ReactNode; title?: string }) {
  return (
    <View style={HEADER}>
      <BackSlot />
      {title ? <Dot size="titulo" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{title}</Dot> : <View style={{ flex: 1 }} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 44, justifyContent: 'flex-end', gap: 8 }}>{right}</View>
    </View>
  );
}

/** Título grande da app (ícone e nome) com a linha de apoio por baixo, igual ao do Screen. */
export function BigTitle({ title, subtitle, moduleId }: { title: string; subtitle?: string; moduleId?: string | null }) {
  const { route } = useNav();
  const { width } = useWindowDimensions();
  const id = moduleId ?? route.moduleId;
  return (
    <View style={{ gap: 8, paddingTop: 4, paddingBottom: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppMark id={id} size={30} />
        <Dot size={titleSize(title, width - 82)} numberOfLines={2} style={{ flex: 1 }} accessibilityRole="header">{title}</Dot>
      </View>
      {!!subtitle && <T muted size="apoio">{subtitle}</T>}
    </View>
  );
}

export type EcraProps = {
  /** Título: grande com o ícone no ecrã principal da app, centrado e pequeno nos outros. */
  title?: string;
  children: React.ReactNode;
  /** Acções do cabeçalho, à direita (IconButton ou AccaoTopo). No máximo duas. */
  right?: React.ReactNode;
  /** Rola o conteúdo (omissão). Sem rolagem, os filhos ocupam o ecrã e tratam do teclado. */
  scroll?: boolean;
  /** Margem lateral de 20 (omissão). */
  padded?: boolean;
  subtitle?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  scrollRef?: React.Ref<any>;
};

/**
 * Ecrã das apps do FDAIE: barra com voltar e acções, título grande com o ícone da app no ecrã principal
 * (como nas apps de sistema do Android) e conteúdo com margens e espaçamento iguais em todo o lado.
 */
export function Screen({ title, children, right, scroll = true, padded = true, subtitle, onRefresh, refreshing = false, scrollRef }: EcraProps) {
  const { theme } = useTheme();
  const { route } = useNav();
  const insets = useSafeAreaInsets();
  const fade = useFadeIn();
  const inset = usePlayerInset();
  const { width: winW } = useWindowDimensions();
  const isAppHome = route.moduleId !== null && route.screen === 'index';
  const big = title !== undefined && scroll && isAppHome;
  const pad = padded ? MARGEM.ecra : 0;
  const bar = title !== undefined && (
    <View style={HEADER}>
      <BackSlot />
      {big ? <View style={{ flex: 1 }} /> : <Dot size="titulo" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{title}</Dot>}
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
  const apoio = subtitle ?? getModule(route.moduleId ?? '')?.tagline;
  const head = big && (
    <Animated.View style={[fade, { paddingHorizontal: pad, paddingTop: 4, paddingBottom: 8, gap: 8 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppMark id={route.moduleId} size={30} />
        <Dot size={titleSize(title ?? '', winW - pad * 2 - 42)} numberOfLines={2} style={{ flex: 1 }} accessibilityRole="header">{title}</Dot>
      </View>
      {!!apoio && <T muted size="apoio">{apoio}</T>}
    </Animated.View>
  );
  const body = <Gutter.Provider value={pad}><View style={{ paddingHorizontal: pad, paddingBottom: 48 + insets.bottom + inset, gap: theme.sp(16) }}>{children}</View></Gutter.Provider>;
  return (
    <View style={{ flex: 1, backgroundColor: theme.solid, paddingTop: insets.top }}>
      {bar}
      {scroll ? (
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 4 }}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={() => { tap('select'); onRefresh(); }} tintColor={theme.accent} colors={[theme.accent]} progressBackgroundColor={theme.card} /> : undefined}>
          {head}{body}
        </ScrollView>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1, paddingBottom: inset }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>{children}</KeyboardAvoidingView>
      )}
    </View>
  );
}
