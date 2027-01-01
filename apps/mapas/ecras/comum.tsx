/* Peças pequenas dos Mapas sobre o mapa: símbolos de traço fino, pastilhas de vidro, botões redondos e o limite. */
import React from 'react';
import { I18nManager, Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { ESPACO, Glass, T, tap } from '@nothing/ui/componentes';
import { tMapas } from '../i18n';

export function Lupa({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 18 }} importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', left: 1, top: 1, width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: color }} />
      <View style={{ position: 'absolute', left: 12, top: 12, width: 6, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

export function Alvo({ color }: { color: string }) {
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: color }} />
      <View style={{ position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 0, width: 1.5, height: 4, backgroundColor: color }} />
      <View style={{ position: 'absolute', bottom: 0, width: 1.5, height: 4, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: 0, width: 4, height: 1.5, backgroundColor: color }} />
      <View style={{ position: 'absolute', right: 0, width: 4, height: 1.5, backgroundColor: color }} />
    </View>
  );
}

export function Cruz({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', width: size, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', width: size, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '-45deg' }] }} />
    </View>
  );
}

/** Camadas: três lâminas sobrepostas. */
export function CamadasGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      {[0, 4, 8].map((t) => (
        <View key={t} style={{ position: 'absolute', top: 2 + t, width: 12, height: 12, borderWidth: 1.5, borderColor: color, borderRadius: 2, transform: [{ scaleY: 0.5 }, { rotate: '45deg' }] }} />
      ))}
    </View>
  );
}

/** Aviso na estrada: triângulo de traço. */
export function AvisoGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      <View style={{ width: 0, height: 0, borderLeftWidth: 9, borderRightWidth: 9, borderBottomWidth: 16, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
      <View style={{ position: 'absolute', top: 7, width: 1.5, height: 5, backgroundColor: color === 'transparent' ? color : undefined }} />
    </View>
  );
}

/** Seta de manobra: direcção a partir do modificador do motor de rotas. */
export function SetaManobra({ modificador, tipo, color, size = 40 }: { modificador: string; tipo: string; color: string; size?: number }) {
  const rot = tipo === 'arrive' ? 0 : /uturn/.test(modificador) ? 180 : /sharp left/.test(modificador) ? -135 : /slight left/.test(modificador) ? -30 : /left/.test(modificador) ? -90
    : /sharp right/.test(modificador) ? 135 : /slight right/.test(modificador) ? 30 : /right/.test(modificador) ? 90 : 0;
  const r = I18nManager.isRTL ? -rot : rot;
  const w = size * 0.1;
  if (tipo === 'arrive') {
    return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants"><View style={{ width: size * 0.5, height: size * 0.5, borderRadius: size, borderWidth: w, borderColor: color }} /></View>;
  }
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${r}deg` }] }} importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', bottom: size * 0.1, width: w, height: size * 0.62, backgroundColor: color, borderRadius: w }} />
      <View style={{ position: 'absolute', top: size * 0.14, width: size * 0.36, height: size * 0.36, borderTopWidth: w, borderLeftWidth: w, borderColor: color, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

/** Pastilha de vidro sobre o mapa, ou invertida quando activa. */
export function MapChip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityState={{ selected: !!active }} hitSlop={6}
      style={({ pressed }) => ({ borderRadius: 999, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {active ? (
        <View style={{ minHeight: 36, paddingHorizontal: ESPACO.l, justifyContent: 'center', backgroundColor: theme.invert, borderRadius: 999 }}>
          <T size="apoio" style={{ color: theme.onInvert }}>{label}</T>
        </View>
      ) : (
        <Glass style={{ minHeight: 36, paddingHorizontal: ESPACO.l, justifyContent: 'center', borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <T size="apoio">{label}</T>
        </Glass>
      )}
    </Pressable>
  );
}

/** Botão redondo de vidro sobre o mapa (48 de alvo). */
export function BotaoMapa({ label, onPress, children, active }: { label: string; onPress: () => void; children: React.ReactNode; active?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} hitSlop={4}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, overflow: 'hidden', transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <Glass strong style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: active ? theme.accent : theme.line }}>
        {children}
      </Glass>
    </Pressable>
  );
}

/** Etiqueta pequena de vidro (escala, pormenor, atribuição). */
export function Etiqueta({ texto, forte }: { texto: string; forte?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ borderRadius: 8, overflow: 'hidden', alignSelf: 'flex-start', maxWidth: '100%' }}>
      <Glass style={{ paddingHorizontal: ESPACO.s, paddingVertical: ESPACO.xxs, borderWidth: forte ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
        <T size="legenda" muted={!forte} numberOfLines={2}>{texto}</T>
      </Glass>
    </View>
  );
}

/** Sinal de limite de velocidade: círculo com o número, a cor de perigo no aro quando passa. */
export function SinalLimite({ kmh, excede }: { kmh: number; excede?: boolean }) {
  const { theme } = useTheme();
  return (
    <View accessibilityRole="text" accessibilityLabel={tMapas('comum.limite_quilometros_hora', { kmh, v: excede ? tMapas('comum.acima_limite') : '' })}
      style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: theme.card, borderWidth: 5, borderColor: excede ? theme.danger : theme.ink, alignItems: 'center', justifyContent: 'center' }}>
      <T weight="800" size="destaque">{String(kmh)}</T>
    </View>
  );
}
