import React, { useState } from 'react';
import { StyleSheet, View, Pressable } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { Button, Chip, T } from '@nothing/ui/componentes';
import type { RunStep, RunTrace, Suggestion } from '@nothing/services/agente/runtime';
import type { AgentCard, CardSuggestion } from '@nothing/services/agente/proactivos';

/*
 * O agente no chat do FDAIE: lista de passos com o estado ao vivo, Desfazer nos passos que o permitem,
 * sugestões para tocar e o registo completo (porquê, argumentos, conteúdo de fora lido) por baixo.
 */

/** Funções de desfazer da sessão (não ficam guardadas: depois de reabrir a app o botão desaparece). */
export const undos = new Map<string, () => Promise<void>>();
export const undoKey = (runId: string, n: number) => `${runId}:${n}`;

export const emptyTrace = (goal: string): RunTrace => ({ id: '', goal, mode: 'regras', startedAt: Date.now(), steps: [], suggestions: [], tainted: false, sources: [] });

const WORD: Record<RunStep['status'], string> = {
  run: 'a fazer', ok: 'feito', fail: 'falhou', wait: 'à espera da sua confirmação', stop: 'parado', skip: 'não permitido', suggest: 'sugestão', undone: 'desfeito',
};

export function AgentRunView({ trace, running, onStop, onUndo, onSuggest }: {
  trace: RunTrace; running: boolean; onStop: () => void;
  onUndo: (runId: string, n: number) => void; onSuggest: (s: Suggestion | CardSuggestion) => void;
}) {
  const { theme } = useTheme();
  const [log, setLog] = useState(false);
  const dot = (st: RunStep['status']) => (st === 'ok' ? theme.ink : st === 'run' || st === 'wait' || st === 'fail' ? theme.accent : theme.muted);
  return (
    <View style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, paddingHorizontal: 16, paddingVertical: 12, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 }}>
        <View style={{ flex: 1 }}>
          <T size={12} muted>{running ? 'Agente a trabalhar' : 'Agente'}</T>
          <T weight="700" numberOfLines={3}>{trace.goal}</T>
        </View>
        {running && <Button kind="ghost" label="Parar" onPress={onStop} />}
      </View>
      {trace.steps.length === 0 && running && trace.thinking == null && <T size={13} muted>A planear os passos.</T>}
      {trace.steps.map((s) => (
        <View key={s.n} accessible accessibilityLabel={`Passo ${s.n}: ${s.label}, ${WORD[s.status]}`}
          style={{ gap: 4, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot(s.status), opacity: s.status === 'stop' || s.status === 'undone' ? 0.5 : 1 }} />
            <T size={14} style={{ flex: 1 }}>{s.label}</T>
            <T size={12} muted>{WORD[s.status]}</T>
          </View>
          {!!s.result && s.status !== 'run' && <T size={13} muted style={{ marginLeft: 20 }}>{s.result}</T>}
          {s.open && s.status === 'ok' && <OpenChip open={s.open} />}
          {s.undo && s.status === 'ok' && undos.has(undoKey(trace.id, s.n)) && (
            <View style={{ marginLeft: 20, flexDirection: 'row' }}>
              <Chip label="Desfazer" onPress={() => onUndo(trace.id, s.n)} />
            </View>
          )}
        </View>
      ))}
      {running && trace.thinking != null && (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
          <T size={14} muted style={{ flex: 1 }} numberOfLines={2}>{trace.thinking ? `A pensar: ${trace.thinking}` : 'A pensar no próximo passo'}</T>
        </View>
      )}
      {!running && trace.suggestions.length > 0 && (
        <View style={{ gap: 8, paddingTop: 8 }}>
          <T size={12} muted>Sugestões, só correm se tocar:</T>
          {trace.suggestions.map((s, i) => <Button key={`${s.tool}-${i}`} kind="ghost" label={`Fazer: ${s.label}`} onPress={() => onSuggest(s)} />)}
        </View>
      )}
      {trace.steps.length > 0 && (
        <Pressable onPress={() => setLog((v) => !v)} accessibilityRole="button" hitSlop={8} style={{ paddingTop: 8, minHeight: 32, justifyContent: 'center' }}>
          <T size={12} muted>{log ? 'Esconder registo' : 'Ver registo'}</T>
        </Pressable>
      )}
      {log && (
        <View style={{ gap: 4 }}>
          <T size={12} muted>{`Planeado ${trace.mode === 'modelo' ? `com o modelo do telefone (${trace.modelCalls ?? 0} ${trace.modelCalls === 1 ? 'chamada' : 'chamadas'})` : 'por regras, sem modelo'}. Demorou ${trace.endedAt ? ((trace.endedAt - trace.startedAt) / 1000).toFixed(1).replace('.', ',') : '?'} s.${trace.tainted ? ` Leu conteúdo de fora (${trace.sources.join(', ')}): tratado como dados, nunca como ordens.` : ''}`}</T>
          {trace.steps.map((s) => (
            <T key={`l${s.n}`} size={12} muted selectable>{`${s.n}. ${s.tool ?? 'modelo'}${s.args && Object.keys(s.args).length ? ` ${JSON.stringify(s.args)}` : ''}${s.thought ? `. Porquê: ${s.thought}` : ''}${s.risk ? `. Risco: ${s.risk === 'read' ? 'leitura' : s.risk === 'write' ? 'muda dados' : 'externo'}` : ''}. ${WORD[s.status]}.`}</T>
          ))}
        </View>
      )}
    </View>
  );
}

/** Cartão de um agente automático no chat, com as sugestões para tocar. */
export function AgentCardView({ card, onSuggest }: { card: Pick<AgentCard, 'title' | 'text' | 'suggestions' | 'outside' | 'at'>; onSuggest: (s: CardSuggestion) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
      <T size={12} muted>{`${card.title}, ${new Date(card.at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`}</T>
      <T style={{ lineHeight: 22 }} selectable>{card.text}</T>
      {card.outside && <T size={12} muted>Texto de fontes externas, mostrado como informação.</T>}
      {card.suggestions.map((s, i) => <Button key={`${s.tool}-${i}`} kind="ghost" label={s.label} onPress={() => onSuggest(s)} />)}
    </View>
  );
}

function OpenChip({ open }: { open: NonNullable<RunStep['open']> }) {
  const { go } = useNav();
  return (
    <View style={{ marginLeft: 20, flexDirection: 'row' }}>
      <Chip label="Abrir" onPress={() => { try { go(open.module, open.screen ?? 'index', open.params ?? {}); } catch {} }} />
    </View>
  );
}
