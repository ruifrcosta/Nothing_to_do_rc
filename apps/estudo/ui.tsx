import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { hasModule } from '@nothing/core/registry';
import { stopGenerating } from '@nothing/core/llm';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, T, tap } from '@nothing/ui/kit';
import { Group, Line } from '@nothing/services/productivity/shared';
import type { QuizItem } from '@nothing/services/ai';
import { SOURCE_LABEL, formatAuthors, paperMeta, type Paper } from './logic';

/* ---------- etiquetas ---------- */

export function Badge({ label, strong }: { label: string; strong?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: strong ? theme.accent : 'transparent', borderWidth: strong ? 0 : 1, borderColor: theme.line }}>
      <T size={12} weight="600" style={strong ? { color: '#FFFFFF' } : undefined}>{label}</T>
    </View>
  );
}

export function PaperBadges({ p }: { p: Paper }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {p.oa && <Badge label="Acesso aberto" strong />}
      {p.sources.map((s) => <Badge key={s} label={SOURCE_LABEL[s]} />)}
    </View>
  );
}

/** Lista de artigos em linhas finas, como as outras apps do NOTHING. */
export function PaperList({ papers, onOpen, note }: { papers: Paper[]; onOpen: (p: Paper) => void; note?: (p: Paper) => string | undefined }) {
  const { theme } = useTheme();
  return (
    <Group>
      {papers.map((p, i) => {
        const extra = note?.(p);
        return (
          <Line
            key={`${p.key}|${i}`}
            last={i === papers.length - 1}
            title={p.title}
            subtitle={[formatAuthors(p.authors, 2), paperMeta(p), extra ? `Nota: ${extra}` : ''].filter(Boolean).join('. ')}
            onPress={() => onOpen(p)}
            right={p.oa ? <View accessibilityLabel="Acesso aberto" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} /> : undefined}
          />
        );
      })}
    </Group>
  );
}

/* ---------- modelo local ---------- */

/** Aviso claro quando o modelo FDAIE não está descarregado, com ligação ao gestor de modelos. */
export function ModelNotice({ what }: { what: string }) {
  const { go } = useNav();
  const hasManager = hasModule('assistant');
  return (
    <Card>
      <T weight="700">{what} precisa do modelo FDAIE</T>
      <T size={14} muted style={{ marginTop: 4 }}>
        {hasManager
          ? 'Descarregue o modelo em Definições, Modelos. Corre no próprio telefone: o que estuda não sai do aparelho.'
          : 'O modelo FDAIE corre no telefone e é gerido no NOTHING, em Definições, Modelos. Esta versão autónoma do Estudo funciona sem ele, com pesquisa, biblioteca e cartões.'}
      </T>
      {hasModule('assistant') && <Button kind="ghost" label="Abrir Modelos" onPress={() => go('assistant', 'models')} style={{ marginTop: 12, alignSelf: 'flex-start' }} />}
    </Card>
  );
}

export type AiStatus = 'idle' | 'working' | 'done' | 'empty';

/**
 * Uma tarefa do modelo local com texto a aparecer à medida que é gerado.
 * busy partilhado: o modelo faz uma coisa de cada vez, por isso os outros botões ficam desligados.
 */
export function useAiTask(busy: { current: boolean }, onBusy: (v: boolean) => void) {
  const [status, setStatus] = useState<AiStatus>('idle');
  const [text, setText] = useState('');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = useCallback(async (fn: (onText: (s: string) => void) => Promise<string | null>) => {
    if (busy.current) return null;
    busy.current = true;
    onBusy(true);
    setStatus('working');
    setText('');
    try {
      const out = await fn((s) => { if (alive.current) setText(s); });
      if (alive.current) { setText(out ?? ''); setStatus(out ? 'done' : 'empty'); }
      return out;
    } catch {
      if (alive.current) setStatus('empty');
      return null;
    } finally {
      busy.current = false;
      onBusy(false);
    }
  }, [busy, onBusy]);
  const reset = useCallback(() => { setStatus('idle'); setText(''); }, []);
  return { status, text, run, reset };
}

/** Saída de uma tarefa do modelo: texto em curso, botão para parar e aviso quando não há resposta. */
export function AiOutput({ status, text, label, emptyText = 'O modelo não respondeu. Tente de novo.' }: { status: AiStatus; text: string; label?: string; emptyText?: string }) {
  const { theme } = useTheme();
  if (status === 'idle') return null;
  return (
    <View style={{ gap: 8, paddingTop: 4 }}>
      {!!label && <T size={12} muted weight="600">{label}</T>}
      {status === 'empty' ? <T size={14} muted>{emptyText}</T> : (
        <T size={15} selectable style={{ lineHeight: 24 }}>{text || 'A pensar...'}</T>
      )}
      {status === 'working' && (
        <Pressable onPress={() => { tap('select'); stopGenerating(); }} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', paddingVertical: 6 }}>
          <T size={13} weight="600" style={{ color: theme.accent }}>Parar</T>
        </Pressable>
      )}
    </View>
  );
}

/* ---------- teste ---------- */

/** Perguntas de escolha múltipla: tocar numa opção mostra se está certa e porquê. */
export function QuizView({ items, onMakeCards }: { items: QuizItem[]; onMakeCards?: () => void }) {
  const { theme } = useTheme();
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const done = Object.keys(answers).length;
  const right = items.reduce((n, q, i) => n + (answers[i] === q.certa ? 1 : 0), 0);
  return (
    <View style={{ gap: 16 }}>
      {items.map((q, i) => {
        const a = answers[i];
        return (
          <View key={i} style={{ gap: 8 }}>
            <T weight="700">{`${i + 1}. ${q.pergunta}`}</T>
            {q.opcoes.map((o, j) => {
              const chosen = a === j;
              const correct = a !== undefined && j === q.certa;
              return (
                <Pressable key={j} disabled={a !== undefined} onPress={() => { tap(j === q.certa ? 'success' : 'warn'); setAnswers((s) => ({ ...s, [i]: j })); }}
                  accessibilityRole="button" accessibilityState={{ selected: chosen, disabled: a !== undefined }}
                  style={{ padding: 12, borderRadius: 14, borderWidth: correct || chosen ? 1.5 : 1, borderColor: correct ? theme.accent : chosen ? theme.ink : theme.line, backgroundColor: theme.card }}>
                  <T size={15}>{o}</T>
                </Pressable>
              );
            })}
            {a !== undefined && (
              <T size={14} muted>{a === q.certa ? 'Certo. ' : `A resposta certa é: ${q.opcoes[q.certa]}. `}{q.porque}</T>
            )}
          </View>
        );
      })}
      {done === items.length && items.length > 0 && (
        <View style={{ gap: 10 }}>
          <Dot size={20}>{`${right} de ${items.length} certas`}</Dot>
          {onMakeCards && <Button kind="ghost" label="Criar cartões com estas perguntas" onPress={onMakeCards} />}
        </View>
      )}
    </View>
  );
}
