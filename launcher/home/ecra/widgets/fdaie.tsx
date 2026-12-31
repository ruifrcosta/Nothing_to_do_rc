import React, { memo, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Dot, T, tap } from '@nothing/ui/componentes';
import { useGlyph, useNextActions, useRunAction } from '../../accoes';
import { GlyphRing } from '../../glifo';
import { emptySignals } from '../../../agentico/contexto';
import { openAgentPanel, recordActionFb } from '../../../agentico/store';
import { getWidgetDef, registerWidget, type WProps } from '../../widgetRegistry';
import { usePress } from '../base';
import { useInsightsList, useSignals, useTimer } from '../dados';
import { timerRunning } from '@nothing/services/relogio/logic';
import { evaluate, fmtCalc, press as calcPress, type CalcKey } from '../calculo';
import { ctxFromSignals, DEFAULT_STACK, rankStack, stepIndex, STACK_TYPE } from '../pilha';
import { Invite, Label, Tap } from '../primitivos';

/*
 * FDAIE e ferramentas: acções seguintes, o agente (anel de luz que diz o que se passa), leituras dos dados,
 * calculadora rápida e a pilha inteligente. As acções correm no painel do agente, com as regras de segurança:
 * leitura corre, mudanças com Desfazer, nada externo a partir de um widget.
 */

const FdaieSugestoes = memo(function FdaieSugestoes({ w, h, theme }: WProps) {
  const sig = useSignals() ?? emptySignals(Date.now());
  const actions = useNextActions(sig, w >= 4 && h >= 2 ? 5 : h >= 2 ? 4 : 3);
  const run = useRunAction();
  const press = usePress();
  if (!actions.length) return <Invite title="Sem sugestões agora" hint="O FDAIE sugere acções pela hora e pelo que está a acontecer." icon="estrela" compact={w < 2} onPress={() => openAgentPanel({ kind: 'escrever' })} />;
  const vertical = h >= 2;
  return (
    <View style={{ flex: 1, padding: 12, gap: 8, justifyContent: 'center' }}>
      {vertical && <Label accent>Para agora</Label>}
      <View style={{ flexDirection: vertical ? 'column' : 'row', gap: 8, flexWrap: vertical ? 'nowrap' : 'wrap' }}>
        {actions.map((a, i) => (
          <Pressable key={a.id} onPress={() => run(a)} onLongPress={press.onLongPress ? press.onLongPress : () => { tap('warn'); recordActionFb(a.id, 'dispensa').catch(() => {}); }} delayLongPress={press.delayLongPress ?? 450}
            accessibilityRole="button" accessibilityLabel={a.label} accessibilityHint={a.reason}
            style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: i === 0 ? theme.invert : 'transparent', borderWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1, flexShrink: 1 })}>
            <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: a.risk === 'write' ? theme.accent : i === 0 ? theme.onInvert : theme.ink }} />
            <T size={13} weight="600" numberOfLines={1} style={{ color: i === 0 ? theme.onInvert : theme.ink, flexShrink: 1 }}>{a.label}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
});

const Agente = memo(function Agente({ w, h, width, height }: WProps) {
  const sig = useSignals() ?? emptySignals(Date.now());
  const glyph = useGlyph(sig);
  const { go } = useNav();
  const press = usePress();
  const d = Math.min(height - (h >= 2 ? 40 : 16), w >= 2 && h < 2 ? height - 16 : width - 24);
  return (
    <Pressable onPress={() => { tap('light'); openAgentPanel({ kind: 'escrever' }); }} onLongPress={press.onLongPress ?? (() => go('agentes'))} delayLongPress={press.delayLongPress ?? 450}
      accessibilityRole="button" accessibilityLabel={`${glyph.label}. Abrir a barra FDAIE`} style={{ flex: 1, padding: 12, flexDirection: w >= 2 && h < 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <GlyphRing state={glyph} size={Math.max(24, d)} />
      {(w >= 2) && (
        <View style={{ flexShrink: 1, alignItems: h >= 2 ? 'center' : 'flex-start' }}>
          <Dot size={16}>FDAIE</Dot>
          <T size={12} muted numberOfLines={2} style={{ textAlign: h >= 2 ? 'center' : 'left' }}>{glyph.kind === 'agente' ? 'A trabalhar no seu pedido' : glyph.label}</T>
        </View>
      )}
    </Pressable>
  );
});

const Leituras = memo(function Leituras({ w, h, theme }: WProps) {
  const ins = useInsightsList();
  const { go } = useNav();
  if (ins.value === undefined) return <View style={{ flex: 1 }} />;
  if (!ins.value.length) return <Invite title="Leituras dos seus dados" hint="Com alguns dias de registos, o NOTHING encontra padrões." icon="estrela" compact={w < 2} onPress={() => go('dados')} />;
  const list = ins.value.slice(0, Math.max(1, h * 2 - 1));
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Pressable onPress={() => go('dados')} accessibilityRole="button" accessibilityLabel="Abrir os Dados"><Label accent>Leituras</Label></Pressable>
      {list.map((it, i) => (
        <Pressable key={it.id} onPress={() => go('dados', 'metrica', { id: it.metricIds[0], outra: it.metricIds[1] ?? null })} accessibilityRole="button" accessibilityLabel={it.title || it.text}
          style={{ flexDirection: 'row', gap: 8, paddingTop: i ? 6 : 0, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 8, backgroundColor: it.tone === 'bom' ? theme.accent : it.tone === 'mau' ? theme.ink : theme.line }} />
          <T size={13} numberOfLines={w >= 4 ? 2 : 3} style={{ flex: 1 }}>{it.title || it.text}</T>
        </Pressable>
      ))}
    </View>
  );
});

const KEYS: CalcKey[][] = [['C', '÷', '×', '⌫'], ['7', '8', '9', '−'], ['4', '5', '6', '+'], ['1', '2', '3', '%'], ['0', ',', '=', '=']];
const Calculadora = memo(function Calculadora({ w, h, width, height, theme }: WProps) {
  const [expr, setExpr] = useState('');
  const press = usePress();
  const result = useMemo(() => evaluate(expr), [expr]);
  const rows = h >= 3 ? KEYS : KEYS.slice(1);
  const kh = Math.max(28, Math.min(48, (height - (h >= 2 ? 70 : 50)) / rows.length - 4));
  return (
    <View style={{ flex: 1, padding: 12, gap: 4 }}>
      <View accessible accessibilityLabel={expr ? `Conta ${expr}${result !== null ? `, igual a ${fmtCalc(result)}` : ''}` : 'Calculadora'} style={{ alignItems: 'flex-end', minHeight: 40, justifyContent: 'flex-end' }}>
        <T size={12} muted numberOfLines={1}>{expr || ' '}</T>
        <Dot size={Math.min(26, height * 0.12)} numberOfLines={1} adjustsFontSizeToFit>{result !== null ? fmtCalc(result) : expr ? '...' : '0'}</Dot>
      </View>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row', gap: 4 }}>
          {row.filter((k, i) => !(k === '=' && row[i - 1] === '=')).map((k) => {
            const op = ['÷', '×', '−', '+', '%', '='].includes(k);
            const wide = k === '=' && row.filter((x) => x === '=').length > 1;
            return (
              <Pressable key={k} onPress={() => { tap('select'); setExpr((e) => calcPress(e, k)); }} onLongPress={k === '⌫' ? () => setExpr('') : press.onLongPress} delayLongPress={press.delayLongPress}
                accessibilityRole="button" accessibilityLabel={k === '⌫' ? 'Apagar' : k === 'C' ? 'Limpar' : k === '÷' ? 'Dividir' : k === '×' ? 'Multiplicar' : k === '−' ? 'Menos' : k === '+' ? 'Mais' : k === '=' ? 'Igual' : k === ',' ? 'Vírgula' : k}
                style={({ pressed }) => ({ flex: wide ? 2.08 : 1, height: kh, borderRadius: kh / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: k === '=' ? theme.accent : op ? theme.invert : 'transparent', borderWidth: op || k === '=' ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                <T size={15} weight="600" style={{ color: k === '=' ? theme.accentInk : op ? theme.onInvert : theme.ink }}>{k}</T>
              </Pressable>
            );
          })}
        </View>
      ))}
      {w < 2 && <T size={10} muted>Alargue para mais teclas</T>}
    </View>
  );
});

/**
 * Pilha inteligente: mostra o widget que mais interessa agora. Deslizar para os lados muda; os pontos dizem
 * onde está. Fixar um widget (Definições do widget) pára a rotação.
 */
const Pilha = memo(function Pilha(p: WProps) {
  const { theme } = useTheme();
  const sig = useSignals();
  const tm = useTimer();
  const running = !!tm.value && timerRunning(tm.value);
  const children = Array.isArray(p.opts.stack) && p.opts.stack.length ? p.opts.stack : DEFAULT_STACK;
  const ctx = useMemo(() => ctxFromSignals(sig ?? emptySignals(Date.now()), running), [sig, running]);
  const order = useMemo(() => rankStack(children.filter((t) => !!getWidgetDef(t)), ctx, p.opts.pin ?? null), [children.join(','), ctx, p.opts.pin]); // eslint-disable-line react-hooks/exhaustive-deps
  const [manual, setManual] = useState<{ type: string; at: number } | null>(null);
  // Uma escolha à mão vale 30 minutos; depois a pilha volta a escolher sozinha.
  const current = manual && Date.now() - manual.at < 30 * 60000 && order.includes(manual.type) ? manual.type : order[0];
  const idx = Math.max(0, order.indexOf(current));
  const live = useRef({ idx, order });
  live.current = { idx, order };
  const go = (dir: 1 | -1) => {
    const { idx: i, order: o } = live.current;
    if (o.length < 2) return;
    tap('select');
    setManual({ type: o[stepIndex(i, o.length, dir)], at: Date.now() });
  };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8,
    onPanResponderRelease: (_, g) => { if (Math.abs(g.dx) > 40) go(g.dx < 0 ? 1 : -1); },
    onPanResponderTerminationRequest: () => false,
  })).current;
  const def = current ? getWidgetDef(current) : undefined;
  if (!def) return <Invite title="Pilha vazia" hint="Escolha os widgets da pilha nas definições do widget." icon="mais" compact={p.w < 2} />;
  const W = def.render;
  return (
    <View style={{ flex: 1 }} {...pan.panHandlers} accessibilityHint="Deslize para os lados para mudar de widget" accessibilityActions={[{ name: 'increment', label: 'Widget seguinte' }, { name: 'decrement', label: 'Widget anterior' }]}
      onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
      <W {...p} key={current} />
      {order.length > 1 && (
        <View pointerEvents="box-none" style={{ position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center', gap: 4 }}>
          {order.map((t, i) => (
            <Pressable key={t} onPress={() => { tap('select'); setManual({ type: t, at: Date.now() }); }} hitSlop={{ left: 10, right: 6, top: 2, bottom: 2 }} accessibilityRole="button" accessibilityLabel={`Mostrar ${getWidgetDef(t)?.label ?? t}`}>
              <View style={{ width: 4, height: i === idx ? 12 : 4, borderRadius: 2, backgroundColor: i === idx ? theme.accent : theme.line }} />
            </Pressable>
          ))}
        </View>
      )}
      {!!p.opts.pin && <View pointerEvents="none" style={{ position: 'absolute', left: 10, top: 8, width: 6, height: 6, borderRadius: 3, borderWidth: 1, borderColor: theme.accent }} />}
    </View>
  );
});

export function registerFdaie() {
  registerWidget({ type: 'fdaie-sugestoes', label: 'Acções seguintes', family: 'fdaie', sizes: ['4x1', '2x2', '4x2'], defaultSize: '4x1', render: FdaieSugestoes, description: 'O que o FDAIE sugere para agora; toque para correr.', keywords: ['sugestões', 'agente'], apps: ['assistant'] });
  registerWidget({ type: 'agente', label: 'Agente FDAIE', family: 'fdaie', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1', render: Agente, description: 'Anel de luz: a trabalhar, a carregar, jejum, música.', keywords: ['assistente', 'glifo'], apps: ['assistant'] });
  registerWidget({ type: 'leituras', label: 'Leituras dos dados', family: 'fdaie', sizes: ['2x2', '4x2', '4x3'], defaultSize: '4x2', render: Leituras, heavy: true, description: 'Padrões e tendências encontrados nos seus registos.', keywords: ['dados', 'tendências', 'insights'], apps: ['dados'] });
  registerWidget({ type: 'calculadora', label: 'Calculadora', family: 'ferramentas', sizes: ['2x2', '4x2', '4x3', '4x4'], defaultSize: '4x3', render: Calculadora, description: 'Contas rápidas sem sair do início.', keywords: ['contas', 'somar'] });
  registerWidget({
    type: STACK_TYPE, label: 'Pilha inteligente', family: 'fdaie', sizes: ['2x2', '4x2', '4x3', '4x4'], defaultSize: '4x2', render: Pilha,
    description: 'Vários widgets num só lugar; mostra o que interessa agora.', keywords: ['pilha', 'rotação', 'contexto'],
  });
}
