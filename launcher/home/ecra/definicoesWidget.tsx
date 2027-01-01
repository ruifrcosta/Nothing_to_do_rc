import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Chip, Chips, Dot, Field, Row, Sheet, T, tap } from '@nothing/ui/kit';
import { getWidgetDef, listWidgetDefs, presetsFor, type Placed, type WidgetOpts, type WidgetSetting } from '../widgetRegistry';
import { describeBox, moveBy, resizeBy, resolve, spanOf } from './grelha';
import { DEFAULT_STACK, STACK_TYPE } from './pilha';
import { tLauncher } from '../../i18n';

/*
 * Definições de um widget: tamanho, posição com botões (caminho acessível, sem arrastar), fundo, texto,
 * transparência, as definições próprias do tipo e, nas pilhas, que widgets entram e qual fica fixado.
 */

function Arrow({ label, dir, onPress }: { label: string; dir: 'up' | 'down' | 'left' | 'right'; onPress: () => void }) {
  const { theme } = useTheme();
  const rot = dir === 'up' ? '-90deg' : dir === 'down' ? '90deg' : dir === 'left' ? '180deg' : '0deg';
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ transform: [{ rotate: rot }], flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 12, height: 2, backgroundColor: theme.ink }} />
        <View style={{ width: 0, height: 0, borderTopWidth: 5, borderBottomWidth: 5, borderLeftWidth: 7, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: theme.ink }} />
      </View>
    </Pressable>
  );
}

function OwnSetting({ s, value, onChange }: { s: WidgetSetting; value: unknown; onChange: (v: unknown) => void }) {
  const [text, setText] = useState(typeof value === 'string' ? value : '');
  if (s.kind === 'escolha') return <Chips>{s.options.map((o) => <Chip key={o.value} label={o.label} active={value === o.value} onPress={() => onChange(o.value)} />)}</Chips>;
  if (s.kind === 'interruptor') return <Chips><Chip label={tLauncher('ecra_widget.ligado')} active={value === true} onPress={() => onChange(true)} /><Chip label={tLauncher('ecra_widget.desligado')} active={value !== true} onPress={() => onChange(false)} /></Chips>;
  const isDate = s.kind === 'data';
  const valid = !isDate || /^\d{4}-\d{2}-\d{2}$/.test(text.trim());
  return (
    <Field value={text} onChangeText={setText} placeholder={s.kind === 'texto' ? s.placeholder : tLauncher('ecra_widget.aaaa_mm_dd')} maxLength={s.kind === 'texto' ? s.max ?? 60 : 10}
      keyboardType={isDate ? 'numbers-and-punctuation' : 'default'} error={text && !valid ? tLauncher('ecra_widget.escreva_data_como_2027') : undefined}
      onEndEditing={() => { if (valid) onChange(text.trim() || undefined); }} onSubmitEditing={() => { if (valid) onChange(text.trim() || undefined); }} accessibilityLabel={s.label} />
  );
}

export function WidgetSettings({ item, cols, layout, onClose, onSize, onOpts, onLayout, onRemove }: {
  item: Placed | null; cols: number; layout: Placed[]; onClose: () => void; onSize: (w: number, h: number) => void; onOpts: (o: WidgetOpts) => void;
  onLayout: (next: Placed[]) => void; onRemove: () => void;
}) {
  const { theme } = useTheme();
  const box = useMemo(() => (item ? resolve(layout, cols).find((b) => b.item.id === item.id) ?? null : null), [item, layout, cols]);
  if (!item) return null;
  const def = getWidgetDef(item.type);
  const label = def?.label ?? tLauncher('ecra_widget.widget_indisponivel');
  const [w, h] = spanOf(item, cols);
  const opts = item.opts ?? {};
  const bg = opts.bg ?? def?.bg ?? 'cartao';
  const isStack = item.type === STACK_TYPE;
  const stack = Array.isArray(opts.stack) && opts.stack.length ? opts.stack : DEFAULT_STACK;
  const candidates = listWidgetDefs().filter((d) => !d.hidden && d.type !== STACK_TYPE).sort((a, b) => a.label.localeCompare(b.label, 'pt'));
  const moveTo = (dx: number, dy: number) => onLayout(moveBy(layout, item.id, dx, dy, cols));
  const grow = (dw: number, dh: number) => onLayout(resizeBy(layout, item.id, dw, dh, cols));
  return (
    <Sheet visible onClose={onClose} style={{ paddingHorizontal: 24 }} maxWidth={620}>
      <Dot size={22}>{label}</Dot>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 12 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {def?.description && <T size={13} muted>{def.description}</T>}
        <T size={14} muted>{tLauncher('ecra_widget.tamanho_colunas_linhas')}</T>
        <Chips>{presetsFor(item.type, cols).map(([pw, ph]) => <Chip key={`${pw}x${ph}`} label={`${pw} x ${ph}`} active={pw === w && ph === h} onPress={() => onSize(pw, ph)} />)}</Chips>

        <T size={14} muted>{tLauncher('ecra_widget.posicao')}</T>
        {box && <T size={12} muted accessibilityLiveRegion="polite">{describeBox(box, cols)}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Arrow label={tLauncher('ecra_widget.mover_cima')} dir="up" onPress={() => moveTo(0, -1)} />
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Arrow label={tLauncher('ecra_widget.mover_esquerda')} dir="left" onPress={() => moveTo(-1, 0)} />
              <View style={{ width: 48 }} />
              <Arrow label={tLauncher('ecra_widget.mover_direita')} dir="right" onPress={() => moveTo(1, 0)} />
            </View>
            <Arrow label={tLauncher('ecra_widget.mover_baixo')} dir="down" onPress={() => moveTo(0, 1)} />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Button kind="ghost" label={tLauncher('ecra_widget.mais_largo')} onPress={() => grow(1, 0)} />
            <Button kind="ghost" label={tLauncher('ecra_widget.mais_estreito')} onPress={() => grow(-1, 0)} />
            <Button kind="ghost" label={tLauncher('ecra_widget.mais_alto')} onPress={() => grow(0, 1)} />
            <Button kind="ghost" label={tLauncher('ecra_widget.mais_baixo')} onPress={() => grow(0, -1)} />
          </View>
        </View>

        {isStack && (
          <>
            <T size={14} muted>{tLauncher('ecra_widget.widgets_pilha')}</T>
            <T size={12} muted>{tLauncher('ecra_widget.pilha_mostra_interessa_agora')}</T>
            {stack.map((t, i) => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <T size={14} style={{ flex: 1 }} numberOfLines={1}>{getWidgetDef(t)?.label ?? t}</T>
                <Chip label={tLauncher('ecra_widget.subir')} onPress={() => { if (i > 0) { const n = [...stack]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onOpts({ stack: n }); } }} />
                <Chip label={tLauncher('ecra_widget.tirar')} onPress={() => { const n = stack.filter((x) => x !== t); onOpts({ stack: n.length ? n : undefined, pin: opts.pin === t ? null : opts.pin }); }} />
              </View>
            ))}
            <T size={14} muted>{tLauncher('ecra_widget.juntar_pilha')}</T>
            <Chips>{candidates.filter((d) => !stack.includes(d.type)).slice(0, 40).map((d) => <Chip key={d.type} label={d.label} onPress={() => onOpts({ stack: [...stack, d.type].slice(0, 10) })} />)}</Chips>
            <T size={14} muted>{tLauncher('ecra_widget.fixar')}</T>
            <Chips>
              <Chip label={tLauncher('ecra_widget.rodar_sozinha')} active={!opts.pin} onPress={() => onOpts({ pin: null })} />
              {stack.map((t) => <Chip key={t} label={getWidgetDef(t)?.label ?? t} active={opts.pin === t} onPress={() => onOpts({ pin: t })} />)}
            </Chips>
          </>
        )}

        {def?.settings?.map((s) => (
          <View key={s.key} style={{ gap: 6 }}>
            <T size={14} muted>{s.label}</T>
            <OwnSetting s={s} value={opts[s.key]} onChange={(v) => onOpts({ [s.key]: v })} />
            {s.hint && <T size={12} muted>{s.hint}</T>}
          </View>
        ))}

        <T size={14} muted>{tLauncher('ecra_widget.fundo')}</T>
        <Chips>
          {([['cartao', tLauncher('ecra_widget.cartao')], ['transparente', tLauncher('ecra_widget.transparente')], ['invertido', tLauncher('ecra_widget.invertido')]] as const).map(([id, l]) => <Chip key={id} label={l} active={bg === id} onPress={() => onOpts({ bg: id })} />)}
        </Chips>
        {bg !== 'invertido' && (
          <>
            <T size={14} muted>{tLauncher('ecra_widget.cor_texto')}</T>
            <Chips>
              {([[undefined, tLauncher('ecra_widget.como_outros')], ['auto', tLauncher('ecra_widget.automatica')], ['claro', tLauncher('ecra_widget.clara')], ['escuro', tLauncher('ecra_widget.escura')]] as const).map(([id, l]) => <Chip key={l} label={l} active={opts.ink === id} onPress={() => onOpts({ ink: id })} />)}
            </Chips>
            <T size={12} muted>{tLauncher('ecra_widget.automatica_escolhe_texto_claro')}</T>
          </>
        )}
        {bg === 'cartao' && (
          <>
            <T size={14} muted>{tLauncher('ecra_widget.transparencia_fundo')}</T>
            <Chips>
              <Chip label={tLauncher('ecra_widget.como_outros')} active={opts.transparency === undefined} onPress={() => onOpts({ transparency: undefined })} />
              <Chip label={tLauncher('ecra_widget.automatica')} active={opts.transparency === null} onPress={() => onOpts({ transparency: null })} />
              {[0, 20, 40, 60, 80, 100].map((v) => <Chip key={v} label={`${v}%`} active={opts.transparency === v} onPress={() => onOpts({ transparency: v })} />)}
            </Chips>
          </>
        )}
        {def?.options?.includes('seconds') && (
          <>
            <T size={14} muted>{tLauncher('ecra_widget.ponteiro_segundos')}</T>
            <Chips>
              <Chip label={tLauncher('ecra_widget.ligado')} active={opts.seconds !== false} onPress={() => onOpts({ seconds: true })} />
              <Chip label={tLauncher('ecra_widget.desligado_gasta_menos_bateria')} active={opts.seconds === false} onPress={() => onOpts({ seconds: false })} />
            </Chips>
          </>
        )}
        {def?.options?.includes('date') && (
          <>
            <T size={14} muted>{tLauncher('ecra_widget.data_baixo_hora')}</T>
            <Chips>
              <Chip label={tLauncher('ecra_widget.automatica')} active={opts.showDate === undefined} onPress={() => onOpts({ showDate: undefined })} />
              <Chip label={tLauncher('ecra_widget.mostrar')} active={opts.showDate === true} onPress={() => onOpts({ showDate: true })} />
              <Chip label={tLauncher('ecra_widget.esconder')} active={opts.showDate === false} onPress={() => onOpts({ showDate: false })} />
            </Chips>
          </>
        )}
        <Row title={tLauncher('ecra_widget.remover_widget')} onPress={onRemove} right={<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />} />
      </ScrollView>
    </Sheet>
  );
}
