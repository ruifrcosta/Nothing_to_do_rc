import React, { useState } from 'react';
import { StyleSheet, View, Pressable } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { Button, Chip, T } from '@nothing/ui/componentes';
import type { RunStep, RunTrace, Suggestion } from '@nothing/services/agente/runtime';
import type { AgentCard, CardSuggestion } from '@nothing/services/agente/proactivos';
import { tLauncher } from '../../i18n';
import { formatTime } from '@nothing/core/i18n';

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
          <T size={12} muted>{running ? tLauncher('assistente_chat.agente_trabalhar') : tLauncher('assistente_chat.agente')}</T>
          <T weight="700" numberOfLines={3}>{trace.goal}</T>
        </View>
        {running && <Button kind="ghost" label={tLauncher('assistente_chat.parar')} onPress={onStop} />}
      </View>
      {trace.steps.length === 0 && running && trace.thinking == null && <T size={13} muted>{tLauncher('assistente_chat.planear_passos')}</T>}
      {trace.steps.map((s) => (
        <View key={s.n} accessible accessibilityLabel={tLauncher('assistente_chat.passo', { n: s.n, sLabel: s.label, v: WORD[s.status] })}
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
              <Chip label={tLauncher('assistente_chat.desfazer')} onPress={() => onUndo(trace.id, s.n)} />
            </View>
          )}
        </View>
      ))}
      {running && trace.thinking != null && (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
          <T size={14} muted style={{ flex: 1 }} numberOfLines={2}>{trace.thinking ? tLauncher('assistente_chat.pensar', { thinking: trace.thinking }) : tLauncher('assistente_chat.pensar_proximo_passo')}</T>
        </View>
      )}
      {!running && trace.suggestions.length > 0 && (
        <View style={{ gap: 8, paddingTop: 8 }}>
          <T size={12} muted>{tLauncher('assistente_chat.sugestoes_so_correm_tocar')}</T>
          {trace.suggestions.map((s, i) => <Button key={`${s.tool}-${i}`} kind="ghost" label={tLauncher('assistente_chat.fazer', { sLabel: s.label })} onPress={() => onSuggest(s)} />)}
        </View>
      )}
      {trace.steps.length > 0 && (
        <Pressable onPress={() => setLog((v) => !v)} accessibilityRole="button" hitSlop={8} style={{ paddingTop: 8, minHeight: 32, justifyContent: 'center' }}>
          <T size={12} muted>{log ? tLauncher('assistente_chat.esconder_registo') : tLauncher('assistente_chat.ver_registo')}</T>
        </Pressable>
      )}
      {log && (
        <View style={{ gap: 4 }}>
          <T size={12} muted>{tLauncher('assistente_chat.planeado_demorou_s', { v: trace.mode === 'modelo' ? tLauncher('assistente_chat.modelo_telefone', { v: trace.modelCalls ?? 0, v2: trace.modelCalls === 1 ? 'chamada' : 'chamadas' }) : tLauncher('assistente_chat.regras_sem_modelo'), v2: trace.endedAt ? ((trace.endedAt - trace.startedAt) / 1000).toFixed(1).replace('.', ',') : '?', v3: trace.tainted ? tLauncher('assistente_chat.leu_conteudo_fora_tratado', { sources: trace.sources.join(', ') }) : '' })}</T>
          {trace.steps.map((s) => (
            <T key={`l${s.n}`} size={12} muted selectable>{`${s.n}. ${s.tool ?? 'modelo'}${s.args && Object.keys(s.args).length ? ` ${JSON.stringify(s.args)}` : ''}${s.thought ? tLauncher('assistente_chat.porque', { thought: s.thought }) : ''}${s.risk ? tLauncher('assistente_chat.risco', { v: s.risk === 'read' ? 'leitura' : s.risk === 'write' ? tLauncher('assistente_chat.muda_dados') : 'externo' }) : ''}. ${WORD[s.status]}.`}</T>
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
      <T size={12} muted>{`${card.title}, ${formatTime(new Date(card.at))}`}</T>
      <T style={{ lineHeight: 22 }} selectable>{card.text}</T>
      {card.outside && <T size={12} muted>{tLauncher('assistente_chat.texto_fontes_externas_mostrado')}</T>}
      {card.suggestions.map((s, i) => <Button key={`${s.tool}-${i}`} kind="ghost" label={s.label} onPress={() => onSuggest(s)} />)}
    </View>
  );
}

function OpenChip({ open }: { open: NonNullable<RunStep['open']> }) {
  const { go } = useNav();
  return (
    <View style={{ marginLeft: 20, flexDirection: 'row' }}>
      <Chip label={tLauncher('assistente_chat.abrir')} onPress={() => { try { go(open.module, open.screen ?? 'index', open.params ?? {}); } catch {} }} />
    </View>
  );
}
