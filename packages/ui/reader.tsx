import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type TextStyle } from 'react-native';
import { palettes, ThemeOverride, useTheme, type Theme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { Button, Chip, Dot, Glass, IconButton, Screen, T, tap } from './kit';
import { DUR, EASE_OUT, isReduced } from './motion';

import { tUi } from './i18n';
/*
 * Leitor partilhado pelas apps de texto longo (Leitura, Bíblia, Notícias).
 * Coluna de leitura com largura máxima, temas próprios do leitor (não mudam a app),
 * tamanho, tipo de letra e espaçamento guardados em 'reader:prefs'.
 */

export type ReaderTheme = 'claro' | 'sepia' | 'escuro';
export type ReaderFont = 'sans' | 'serif';
export type ReaderSpacing = 'compacto' | 'normal' | 'amplo';
export type ReaderPrefs = { size: number; theme: ReaderTheme; font: ReaderFont; spacing: ReaderSpacing };

const SIZES = [15, 16, 17, 18, 19, 20, 22, 24, 26];
const DEFAULT: ReaderPrefs = { size: 18, theme: 'claro', font: 'sans', spacing: 'normal' };
const LINE: Record<ReaderSpacing, number> = { compacto: 1.5, normal: 1.65, amplo: 1.85 };
const THEMES: { id: ReaderTheme; label: string }[] = [{ id: 'claro', get label() { return tUi('reader.claro'); } }, { id: 'sepia', get label() { return tUi('reader.sepia'); } }, { id: 'escuro', get label() { return tUi('reader.escuro'); } }];
const FONTS: { id: ReaderFont; label: string }[] = [{ id: 'sans', get label() { return tUi('reader.sem_serifa'); } }, { id: 'serif', get label() { return tUi('reader.serifa'); } }];
const SPACINGS: { id: ReaderSpacing; label: string }[] = [{ id: 'compacto', get label() { return tUi('reader.compacto'); } }, { id: 'normal', get label() { return tUi('reader.normal'); } }, { id: 'amplo', get label() { return tUi('reader.amplo'); } }];

const SERIF = Platform.select({ android: 'serif', ios: 'Georgia', default: 'serif' });

function sanitize(p: Partial<ReaderPrefs> | null | undefined): ReaderPrefs {
  const v = { ...DEFAULT, ...(p ?? {}) };
  return {
    size: SIZES.includes(Number(v.size)) ? Number(v.size) : DEFAULT.size,
    theme: THEMES.some((t) => t.id === v.theme) ? v.theme : DEFAULT.theme,
    font: v.font === 'serif' ? 'serif' : 'sans',
    spacing: v.spacing in LINE ? v.spacing : DEFAULT.spacing,
  };
}

// Estado partilhado: todos os leitores abertos vêem a mesma escolha.
let current: ReaderPrefs = DEFAULT;
let loaded = false;
const listeners = new Set<(p: ReaderPrefs) => void>();
const ready = load<Partial<ReaderPrefs> | null>('reader:prefs', null).then((p) => {
  current = sanitize(p);
  loaded = true;
  listeners.forEach((l) => l(current));
});

/** Preferências do leitor (tamanho, tema, tipo de letra, espaçamento), guardadas no telefone. */
export function useReaderPrefs() {
  const [prefs, setPrefs] = useState<ReaderPrefs>(current);
  useEffect(() => {
    listeners.add(setPrefs);
    if (loaded) setPrefs(current);
    else ready.then(() => setPrefs(current));
    return () => { listeners.delete(setPrefs); };
  }, []);
  const update = useCallback((patch: Partial<ReaderPrefs>) => {
    current = sanitize({ ...current, ...patch });
    save('reader:prefs', current);
    listeners.forEach((l) => l(current));
  }, []);
  const step = useCallback((d: number) => {
    const i = SIZES.indexOf(current.size);
    update({ size: SIZES[Math.min(SIZES.length - 1, Math.max(0, i + d))] });
  }, [update]);
  return { prefs, update, step, canSmaller: prefs.size > SIZES[0], canBigger: prefs.size < SIZES[SIZES.length - 1] };
}

/** Cores do leitor: só fundo e texto mudam; o destaque continua o da app. */
function readerPatch(t: ReaderTheme): Partial<Theme> {
  if (t === 'sepia') return { bg: '#F4ECD8', card: '#FBF5E6', ink: '#3B2F1E', muted: '#7A6A52', line: '#E0D4B8', invert: '#3B2F1E', onInvert: '#F4ECD8', mode: 'light' };
  const p = t === 'escuro' ? palettes.dark : palettes.light;
  return { bg: p.bg, card: p.card, ink: p.ink, muted: p.muted, line: p.line, invert: p.invert, onInvert: p.onInvert, mode: t === 'escuro' ? 'dark' : 'light' };
}

/** Estilo de texto do corpo, para quem desenha parágrafos próprios (por exemplo, versículos). */
export function useReaderTextStyle(): TextStyle {
  const { prefs } = useReaderPrefs();
  const { theme } = useTheme();
  return { color: theme.ink, fontSize: prefs.size, lineHeight: Math.round(prefs.size * LINE[prefs.spacing]), fontFamily: prefs.font === 'serif' ? SERIF : undefined };
}

type Props = {
  title: string;
  subtitle?: string;
  paragraphs: string[];
  onPrev?: () => void;
  onNext?: () => void;
  prevLabel?: string;
  nextLabel?: string;
  /** Progresso no conjunto (0 a 1). Sem ele, a barra segue o deslocamento na página. */
  progress?: number;
  /** Texto curto de posição, por exemplo "Página 3 de 120". */
  position?: string;
  footer?: React.ReactNode;
  /** Título pequeno na barra superior. Por omissão fica vazio, para não repetir o título. */
  barTitle?: string;
  /** Desenho próprio de um parágrafo (por exemplo, número do versículo dentro do texto). */
  renderParagraph?: (text: string, index: number, style: TextStyle) => React.ReactNode;
  /** Parágrafo a destacar e mostrar ao abrir. */
  highlight?: number;
  /** Conteúdo antes do título (por exemplo, uma imagem). */
  header?: React.ReactNode;
};

export function ReaderView(props: Props) {
  const { prefs } = useReaderPrefs();
  const patch = useMemo(() => readerPatch(prefs.theme), [prefs.theme]);
  return <ThemeOverride patch={patch}><ReaderInner {...props} /></ThemeOverride>;
}

function ReaderInner({ title, subtitle, paragraphs, onPrev, onNext, prevLabel = tUi('reader.anterior'), nextLabel = tUi('reader.seguinte'), progress, position, footer, barTitle = '', renderParagraph, highlight, header }: Props) {
  const { theme } = useTheme();
  const { prefs, update, step, canSmaller, canBigger } = useReaderPrefs();
  const scrollRef = useRef<any>(null);
  const [scrollFrac, setScrollFrac] = useState(0);
  const [controls, setControls] = useState(false);
  const shown = useRef(new Animated.Value(0)).current;
  const highlightY = useRef<number | null>(null);
  const jumped = useRef(false);

  const textStyle: TextStyle = { color: theme.ink, fontSize: prefs.size, lineHeight: Math.round(prefs.size * LINE[prefs.spacing]), fontFamily: prefs.font === 'serif' ? SERIF : undefined };
  const gap = Math.round(textStyle.lineHeight! * 0.8);

  // Página nova: volta ao topo. Compara o conteúdo, não a identidade do array, que muda a cada desenho.
  const pageKey = `${title}|${paragraphs.length}|${paragraphs[0]?.slice(0, 60) ?? ''}|${paragraphs[paragraphs.length - 1]?.slice(0, 60) ?? ''}`;
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setScrollFrac(0);
    jumped.current = false;
    highlightY.current = null;
  }, [pageKey]);

  useEffect(() => {
    if (isReduced()) { shown.setValue(controls ? 1 : 0); return; }
    Animated.timing(shown, { toValue: controls ? 1 : 0, duration: controls ? DUR.enter : DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [controls, shown]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const max = contentSize.height - layoutMeasurement.height;
    setScrollFrac(max > 0 ? Math.min(1, Math.max(0, contentOffset.y / max)) : 1);
  };

  const toggle = () => { tap('select'); setControls((c) => !c); };
  const bar = Math.min(1, Math.max(0, progress ?? scrollFrac));
  const pct = `${Math.round(bar * 100)}%`;

  return (
    <Screen title={barTitle} scroll={false}
      right={<IconButton label={controls ? tUi('reader.esconder_opcoes_leitura') : tUi('reader.mostrar_opcoes_leitura')} active={controls} onPress={() => setControls((c) => !c)}>
        <Text style={{ color: controls ? '#FFFFFF' : theme.ink, fontSize: 15, fontWeight: '700' }}>Aa</Text>
      </IconButton>}>
      <View style={{ flex: 1 }}>
        <View style={{ height: 2, backgroundColor: theme.line }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(bar * 100) }} accessibilityLabel={position ?? tUi('reader.progresso', { pct })}>
          <View style={{ height: 2, width: `${bar * 100}%`, backgroundColor: theme.accent }} />
        </View>
        <ScrollView ref={scrollRef} onScroll={onScroll} scrollEventThrottle={64} contentContainerStyle={{ paddingBottom: 160 }}>
          <Pressable onPress={toggle} accessibilityHint={tUi('reader.toque_mostrar_ou_esconder')} style={{ width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 20 }}>
            {header}
            <Dot size={30} style={{ letterSpacing: 0 }} accessibilityRole="header">{title}</Dot>
            {!!subtitle && <T muted size={14} style={{ marginTop: 8 }}>{subtitle}</T>}
            <View style={{ height: 24 }} />
            {paragraphs.map((p, i) => (
              <View key={i} style={{ marginBottom: gap, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 8, backgroundColor: i === highlight ? theme.line : 'transparent' }}
                onLayout={i === highlight ? (e) => {
                  highlightY.current = e.nativeEvent.layout.y;
                  if (!jumped.current) { jumped.current = true; setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, (highlightY.current ?? 0) - 40), animated: !isReduced() }), 60); }
                } : undefined}>
                {renderParagraph ? renderParagraph(p, i, textStyle) : <Text style={textStyle} selectable>{p}</Text>}
              </View>
            ))}
            {(onPrev || onNext || position) && (
              <View style={{ marginTop: 16, paddingTop: 20, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, gap: 12 }}>
                {!!position && <T size={13} muted style={{ textAlign: 'center' }}>{position}</T>}
                {(onPrev || onNext) && (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button kind="ghost" label={prevLabel} disabled={!onPrev} onPress={onPrev} style={{ flex: 1 }} />
                    <Button label={nextLabel} disabled={!onNext} onPress={onNext} style={{ flex: 1 }} />
                  </View>
                )}
              </View>
            )}
            {footer && <View style={{ marginTop: 16 }}>{footer}</View>}
          </Pressable>
        </ScrollView>

        <Animated.View pointerEvents={controls ? 'auto' : 'none'} accessibilityElementsHidden={!controls} importantForAccessibility={controls ? 'auto' : 'no-hide-descendants'}
          style={{ position: 'absolute', left: 12, right: 12, bottom: 12, alignItems: 'center', opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>
          <Glass strong style={{ width: '100%', maxWidth: 560, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ padding: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <IconButton label={tUi('reader.diminuir_letra')} onPress={() => canSmaller && step(-1)}>
                  <Text style={{ color: canSmaller ? theme.ink : theme.muted, fontSize: 14, fontWeight: '700' }}>A-</Text>
                </IconButton>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <T size={13} muted>{position ?? pct}</T>
                  <T size={13} muted>{tUi('reader.letra', { size: prefs.size })}</T>
                </View>
                <IconButton label={tUi('reader.aumentar_letra')} onPress={() => canBigger && step(1)}>
                  <Text style={{ color: canBigger ? theme.ink : theme.muted, fontSize: 18, fontWeight: '700' }}>A+</Text>
                </IconButton>
              </View>
              <OptionRow label={tUi('reader.tema')} options={THEMES} value={prefs.theme} onPick={(v) => update({ theme: v })} />
              <OptionRow label={tUi('reader.letra_2')} options={FONTS} value={prefs.font} onPick={(v) => update({ font: v })} />
              <OptionRow label={tUi('reader.linhas')} options={SPACINGS} value={prefs.spacing} onPick={(v) => update({ spacing: v })} />
            </View>
          </Glass>
        </Animated.View>
      </View>
    </Screen>
  );
}

function OptionRow<V extends string>({ label, options, value, onPick }: { label: string; options: { id: V; label: string }[]; value: V; onPick: (v: V) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T size={13} muted style={{ width: 52 }}>{label}</T>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => <Chip key={o.id} label={o.label} active={o.id === value} onPress={() => onPick(o.id)} />)}
      </View>
    </View>
  );
}
