import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { getModule } from '@nothing/core/registry';
import { T } from '@nothing/ui/componentes';
import type { Tone } from '@nothing/services/dados/insights';
import type { ForecastPoint } from '@nothing/services/dados/models';
import { tLauncher } from '../i18n';

/*
 * Peças visuais do ecrã Dados: gráfico de barras pequeno (com a previsão e o seu intervalo a seguir),
 * ponto de tom e nomes das apps. Sem animações: respeita o movimento reduzido por construção.
 */

/** Gráfico de barras pequeno. Dias sem dados ficam vazios; a previsão aparece mais clara, com o intervalo por trás. */
export function Sparkline({ values, forecast, height = 44, label, highlight }: {
  values: (number | null)[]; forecast?: ForecastPoint[]; height?: number; label: string; highlight?: number[];
}) {
  const { theme } = useTheme();
  const fc = forecast ?? [];
  const all = [...values.filter((v): v is number => v != null), ...fc.map((p) => p.hi)];
  const min = Math.min(0, ...all), max = Math.max(...all, min + 1e-9);
  const h = (v: number) => Math.max(2, ((v - min) / (max - min)) * height);
  const hi = new Set(highlight ?? []);
  return (
    <View accessible accessibilityLabel={label} style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
      {values.map((v, i) => (
        <View key={`v${i}`} style={{ flex: 1, height: v == null ? 2 : h(v), borderRadius: 2, backgroundColor: v == null ? theme.line : hi.has(i) ? theme.accent : theme.ink, opacity: v == null ? 0.5 : 1 }} />
      ))}
      {fc.map((p, i) => (
        <View key={`f${i}`} style={{ flex: 1, height, justifyContent: 'flex-end' }}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: h(p.lo), height: Math.max(2, h(p.hi) - h(p.lo)), borderRadius: 2, backgroundColor: theme.accent, opacity: 0.18 }} />
          <View style={{ height: h(p.y), borderRadius: 2, backgroundColor: theme.accent, opacity: 0.55 }} />
        </View>
      ))}
    </View>
  );
}

export function ToneDot({ tone }: { tone: Tone }) {
  const { theme } = useTheme();
  const color = tone === 'bom' ? theme.success : tone === 'mau' ? theme.accent : theme.muted;
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, marginTop: 8 }} />;
}

const SYSTEM_NAMES: Record<string, string> = {
  global: 'Sistema (erros globais)', promessa: 'Tarefas em segundo plano', inicio: 'Ecrã inicial do NOTHING', nativo: 'Código nativo', http: 'Rede', sistema: 'Sistema',
};
/** Nome de uma app do NOTHING ou de uma parte do sistema. */
export function moduleName(id: string): string {
  return SYSTEM_NAMES[id] ?? getModule(id)?.title ?? id;
}
/** "musica:index" passa a "Música, ecrã principal". */
export function screenName(key: string): string {
  const [m, s] = key.split(':');
  return `${moduleName(m)}, ${!s || s === 'index' ? tLauncher('dados_ui.ecra_principal') : s === 'home' ? tLauncher('dados_ui.inicio') : tLauncher('dados_ui.ecra', { s })}`;
}

/** Bloco de "dados insuficientes": diz o que falta, sem inventar. */
export function NotEnough({ have, need, what }: { have: number; need: number; what: string }) {
  return <T size={13} muted>{tLauncher('dados_ui.dados_insuficientes_dias_aparece', { what, have, need })}</T>;
}
