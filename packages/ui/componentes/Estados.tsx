import React, { useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import type { Source } from '@nothing/core/useResource';
import { isReduced } from '../motion';
import { Button } from './Botao';
import { Card } from './Cartao';
import { T } from './Texto';

import { tUi } from '../i18n';
/*
 * Estados de um ecrã que carrega dados: a carregar (Loading), vazio (EmptyState), erro (ErrorState) e
 * a mostrar dados guardados (SourceNote). Todos dizem o que se passa e o que fazer, numa frase curta.
 */

/** Lista vazia: diz o que falta e como começar. */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: { label: string; onPress: () => void } }) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === 1 ? theme.accent : theme.line }} />)}
      </View>
      <T weight="700" style={{ textAlign: 'center' }}>{title}</T>
      {!!hint && <T size="apoio" muted style={{ textAlign: 'center', maxWidth: 320 }}>{hint}</T>}
      {action && <Button kind="ghost" label={action.label} onPress={action.onPress} style={{ marginTop: 8 }} />}
    </View>
  );
}

/** A carregar: três pontos que acendem em sequência, como no resto do FDAIE. */
export function Loading({ label = tUi('estados.a_carregar') }: { label?: string }) {
  const { theme } = useTheme();
  const vals = useRef([0, 1, 2].map(() => new Animated.Value(0.25))).current;
  React.useEffect(() => {
    if (isReduced()) { vals.forEach((v, i) => v.setValue(i === 1 ? 1 : 0.5)); return; }
    const loop = Animated.loop(Animated.stagger(160, vals.map((v) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 260, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.25, duration: 260, useNativeDriver: true }),
    ]))));
    loop.start();
    return () => loop.stop();
  }, [vals]);
  return (
    <View style={{ paddingVertical: 32, alignItems: 'center', gap: 12 }} accessibilityLiveRegion="polite" accessibilityLabel={label}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {vals.map((v, i) => <Animated.View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i === 1 ? theme.accent : theme.ink, opacity: v }} />)}
      </View>
      <T muted size="apoio">{label}</T>
    </View>
  );
}

/**
 * Falha ao carregar: título curto em letra normal (frases em pontos lêem-se mal) e a mensagem da fonte por baixo.
 * Antes o título fixo "Sem ligação à fonte" repetia a mensagem, que muitas vezes começa da mesma forma.
 */
export function ErrorState({ message, onRetry, children, title = tUi('estados.nao_possivel_carregar') }: { message: string; onRetry?: () => void; children?: React.ReactNode; title?: string }) {
  return (
    <Card>
      <T size="destaque" weight="700" accessibilityRole="header">{title}</T>
      <T muted size="apoio" style={{ marginTop: 4 }}>{message}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        {onRetry && <Button label={tUi('estados.tentar_novo')} onPress={onRetry} />}
        {children}
      </View>
    </Card>
  );
}

const SOURCE_LABEL: Record<Source, string> = { live: '', cache: 'A mostrar a última versão guardada', offline: 'A mostrar conteúdo guardado no telefone' };

export function SourceNote({ source, error, onRetry }: { source: Source | null; error?: string | null; onRetry?: () => void }) {
  const { theme } = useTheme();
  if (!source || source === 'live') return null;
  return (
    <Pressable onPress={onRetry} disabled={!onRetry} accessibilityRole={onRetry ? 'button' : undefined} accessibilityHint={onRetry ? tUi('estados.tenta_carregar_novo') : undefined} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: theme.sp(12), borderRadius: theme.rad(16), borderWidth: Math.max(1, theme.stroke), borderColor: theme.line }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
      <T size="nota" style={{ flex: 1 }}>{SOURCE_LABEL[source]}{error ? `. ${error}` : ''}</T>
      {onRetry && <T size="nota" weight="600">{tUi('estados.repetir')}</T>}
    </Pressable>
  );
}
