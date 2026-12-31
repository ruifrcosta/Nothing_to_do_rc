import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { listTools } from '@nothing/services/agente/tools';
import { loadToolWeights } from '@nothing/services/agente/feedback';
import { Dot, T, tap } from '@nothing/ui/componentes';
import { appActions, type ToolAction } from '../agentico/pesquisa';
import { openAgentPanel } from '../agentico/store';

/**
 * Acções do agente para uma app, no toque sem largar (ícones, widgets e Recentes): o que a app registou para o
 * FDAIE. Tocar abre o painel do agente, que corre o passo com as regras de segurança; as que precisam de dados
 * abrem a barra com uma frase de exemplo.
 */
export function AgentActions({ apps, onClose, max = 4 }: { apps: string[]; onClose: () => void; max?: number }) {
  const { theme } = useTheme();
  const [weights, setWeights] = useState<Record<string, number>>({});
  useEffect(() => { loadToolWeights().then(setWeights).catch(() => {}); }, []);
  const list = appActions(apps, listTools(), weights, max);
  if (!list.length) return null;
  const run = (a: ToolAction) => {
    onClose();
    if (a.direct) openAgentPanel({ kind: 'passo', tool: a.tool, args: a.args, label: a.title });
    else openAgentPanel({ kind: 'escrever', text: a.example ?? '' });
  };
  return (
    <View style={{ gap: 8, marginBottom: 8 }}>
      <Dot size={13} color={theme.muted} style={{ letterSpacing: 2 }}>FDAIE</Dot>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {list.map((a) => (
          <Pressable key={a.id} onPress={() => { tap('light'); run(a); }} accessibilityRole="button" accessibilityLabel={`${a.title}. ${a.subtitle}`}
            style={({ pressed }) => ({ minHeight: 44, maxWidth: '100%', paddingHorizontal: 16, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: a.risk === 'external' ? 'transparent' : a.direct ? theme.accent : theme.muted, borderWidth: a.risk === 'external' ? 1.2 : 0, borderColor: theme.accent }} />
            <T size={13} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>{a.title}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
