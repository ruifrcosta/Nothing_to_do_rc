import React, { useRef } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputInstance, type TextStyle, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { tap } from './toque';
import { T } from './Texto';

import { tUi } from '../i18n';
export type FieldProps = React.ComponentProps<typeof TextInput> & {
  /** Etiqueta por cima da caixa; também é o nome lido pelos leitores de ecrã. */
  label?: string;
  /** Ajuda por baixo da caixa (desaparece quando há erro). */
  helper?: string;
  /** Erro por baixo da caixa, com a linha na cor de perigo do tema. */
  error?: string | null;
  /** Botão para limpar. Por omissão aparece em caixas de uma linha com texto e onChangeText. */
  clearable?: boolean;
  /** Mostra o número de caracteres (e o limite, se houver maxLength). */
  counter?: boolean;
  /** Altura máxima de uma caixa de várias linhas que cresce com o texto. */
  maxHeight?: number;
  /** Estilo do bloco inteiro (etiqueta, caixa e ajuda). */
  containerStyle?: StyleProp<ViewStyle>;
};

// Propriedades de posição que pertencem ao bloco e não ao texto, para manter os usos antigos (flex: 1, marginTop).
const OUTER_KEYS = ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'width', 'maxWidth', 'minWidth', 'position', 'top', 'left', 'right', 'bottom', 'zIndex'] as const;

/**
 * Caixa de texto do FDAIE: etiqueta em cima, ajuda ou erro em baixo, linha fina na cor de destaque
 * quando está activa, botão para limpar, mostrar ou ocultar a palavra-passe, várias linhas que crescem
 * com o texto e contador de caracteres. Altura mínima de 50 e nomes para leitores de ecrã.
 */
export function Field({ label, helper, error, clearable, counter, maxHeight = 200, containerStyle, ...p }: FieldProps) {
  const { theme } = useTheme();
  const [focused, setFocused] = React.useState(false);
  const [reveal, setReveal] = React.useState(false);
  const [contentH, setContentH] = React.useState(0);
  const [inner, setInner] = React.useState(String(p.defaultValue ?? ''));
  const input = useRef<TextInputInstance | null>(null);
  const extRef = (p as { ref?: React.Ref<TextInputInstance> }).ref;
  const setRef = React.useCallback((r: TextInputInstance | null) => {
    input.current = r;
    if (typeof extRef === 'function') extRef(r);
    else if (extRef && typeof extRef === 'object') (extRef as React.MutableRefObject<TextInputInstance | null>).current = r;
  }, [extRef]);
  const flat = (StyleSheet.flatten(p.style) ?? {}) as TextStyle;
  const outer: Record<string, unknown> = {};
  const rest: Record<string, unknown> = { ...flat };
  for (const k of OUTER_KEYS) if (k in rest) { outer[k] = rest[k]; delete rest[k]; }
  const value = p.value ?? inner;
  const secret = !!p.secureTextEntry;
  const multi = !!p.multiline;
  const editable = p.editable !== false;
  const showClear = (clearable ?? (!multi && !secret && !!p.onChangeText)) && editable && value.length > 0;
  const minH = typeof rest.minHeight === 'number' ? rest.minHeight : multi ? 96 : 52;
  const height = multi && contentH ? Math.min(maxHeight, Math.max(minH, contentH + 24)) : undefined;
  const lineColor = error ? theme.danger : focused ? theme.accent : theme.line;
  const padRight = (showClear ? 40 : 0) + (secret ? 76 : 0);
  const name = p.accessibilityLabel ?? label ?? p.placeholder;
  const below = error || helper;
  const clear = () => {
    tap('select');
    if (p.value === undefined) { input.current?.clear(); setInner(''); }
    p.onChangeText?.('');
    input.current?.focus();
  };
  return (
    <View style={[outer as ViewStyle, containerStyle]}>
      {!!label && <T size="nota" weight="600" muted style={{ marginBottom: 8, marginStart: 4 }}>{label}</T>}
      <View style={{ justifyContent: multi ? 'flex-start' : 'center' }}>
        <TextInput
          placeholderTextColor={theme.muted}
          selectionColor={theme.accent}
          cursorColor={theme.accent}
          {...p}
          ref={setRef}
          accessibilityLabel={name}
          accessibilityHint={p.accessibilityHint ?? (error || helper || undefined)}
          secureTextEntry={secret && !reveal}
          onChangeText={(t) => { if (p.value === undefined) setInner(t); p.onChangeText?.(t); }}
          onFocus={(e) => { setFocused(true); p.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); p.onBlur?.(e); }}
          onContentSizeChange={(e) => { if (multi) setContentH(e.nativeEvent.contentSize.height); p.onContentSizeChange?.(e); }}
          style={[
            { minHeight: theme.touch(52), borderRadius: theme.r.m, paddingHorizontal: 16, fontSize: 16, fontFamily: theme.font, color: theme.ink, backgroundColor: theme.card, borderWidth: focused || error ? Math.max(1, theme.stroke) : Math.max(StyleSheet.hairlineWidth, theme.stroke), borderColor: lineColor, opacity: editable ? 1 : 0.6 },
            multi && { paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' as const },
            // Na web o navegador desenhava um rectângulo preto por cima da linha de foco da própria caixa.
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as unknown as TextStyle),
            rest as TextStyle,
            padRight > 0 && { paddingRight: Math.max(Number(rest.paddingRight ?? 16), padRight + 8) },
            height !== undefined && { height },
          ]}
        />
        {(showClear || secret) && (
          <View style={{ position: 'absolute', right: 8, top: multi ? 8 : undefined, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {showClear && (
              <Pressable onPress={clear} accessibilityRole="button" accessibilityLabel={label ? tUi('campo.limpar', { label: label.toLowerCase() }) : tUi('campo.limpar_texto')} hitSlop={10}
                style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.line }}>
                <View style={{ width: 11, height: 1.5, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }], position: 'absolute' }} />
                <View style={{ width: 11, height: 1.5, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }], position: 'absolute' }} />
              </Pressable>
            )}
            {secret && (
              <Pressable onPress={() => { tap('select'); setReveal((v) => !v); }} accessibilityRole="button" accessibilityLabel={reveal ? tUi('campo.ocultar_palavra_passe') : tUi('campo.mostrar_palavra_passe')} hitSlop={8}
                style={{ minHeight: 36, minWidth: 68, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center' }}>
                <T size="nota" weight="600" tone="accent">{reveal ? tUi('campo.ocultar') : tUi('campo.mostrar')}</T>
              </Pressable>
            )}
          </View>
        )}
      </View>
      {(!!below || counter) && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 8, marginHorizontal: 4 }}>
          {!!error && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.danger, marginTop: 6 }} />}
          <T size="nota" muted={!error} style={[{ flex: 1 }, error ? { color: theme.ink } : null]} accessibilityLiveRegion={error ? 'polite' : 'none'}>{error || helper || ''}</T>
          {counter && <T size="legenda" muted style={p.maxLength && value.length >= p.maxLength ? { color: theme.accent } : undefined}>{p.maxLength ? `${value.length}/${p.maxLength}` : String(value.length)}</T>}
        </View>
      )}
    </View>
  );
}
