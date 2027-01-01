import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Chip, Chips, Dot, Field, Row, Sheet, T, tap } from '@nothing/ui/kit';
import { FAMILIES, parseSize, searchWidgets, type Family, type WidgetDef } from '../widgetRegistry';
import { addWidget, resetLayout, useGridGeometry, useRegistryVersion, WidgetView } from '../widgets';
import { STACK_TYPE } from './pilha';
import { PreviewScope } from './base';
import { tLauncher } from '../../i18n';

/*
 * Folha de adicionar widgets: pesquisa, famílias, e cada widget com pré-visualizações ao vivo em cada tamanho,
 * com os dados reais. Tocar num tamanho junta o widget ao primeiro espaço livre da página.
 */

const PREVIEW_CELL = 60;
const GAP = 8;

function SizePreview({ def, size, onPick }: { def: WidgetDef; size: string; onPick: () => void }) {
  const { theme } = useTheme();
  const [w, h] = parseSize(size);
  const width = w * PREVIEW_CELL + (w - 1) * GAP;
  const height = h * PREVIEW_CELL + (h - 1) * GAP;
  return (
    <Pressable onPress={onPick} accessibilityRole="button" accessibilityLabel={tLauncher('ecra_adicionar.juntar', { defLabel: def.label, w, h })} style={({ pressed }) => ({ alignItems: 'center', gap: 6, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View style={{ borderRadius: 22, padding: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        <PreviewScope><WidgetView type={def.type} w={w} h={h} width={width} height={height} preview radius={18} /></PreviewScope>
      </View>
      <T size={11} weight="600" muted>{`${w} x ${h}`}</T>
    </Pressable>
  );
}

export function WidgetPicker({ open, onClose, page = 0 }: { open: boolean; onClose: () => void; page?: number }) {
  const { theme } = useTheme();
  const [q, setQ] = useState('');
  const [family, setFamily] = useState<Family | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const v = useRegistryVersion();
  const { cols } = useGridGeometry(page);
  const all = useMemo(() => searchWidgets('', null), [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => searchWidgets(q, family), [q, family, v]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => { const c: Record<string, number> = {}; all.forEach((d) => { c[d.family] = (c[d.family] ?? 0) + 1; }); return c; }, [all]);
  if (!open) return null;
  const pick = (d: WidgetDef, size: string) => {
    const [w, h] = parseSize(size);
    tap('success');
    addWidget(d.type, page, [Math.min(w, cols), h], d.type === STACK_TYPE ? { stack: undefined } : undefined, cols).catch(() => {});
    onClose();
  };
  return (
    <Sheet visible onClose={onClose} style={{ paddingHorizontal: 20 }} maxWidth={680}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Dot size={22}>{tLauncher('ecra_adicionar.widgets')}</Dot>
        <T size={12} muted>{`${all.length} widgets`}</T>
      </View>
      <Field placeholder={tLauncher('ecra_adicionar.procurar_widgets')} value={q} onChangeText={setQ} clearable accessibilityLabel={tLauncher('ecra_adicionar.procurar_widgets')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }} style={{ flexGrow: 0 }}>
        <Chip label={tLauncher('ecra_adicionar.todos')} active={!family} onPress={() => setFamily(null)} />
        {FAMILIES.filter((f) => counts[f.id]).map((f) => <Chip key={f.id} label={`${f.label} ${counts[f.id]}`} active={family === f.id} onPress={() => setFamily(family === f.id ? null : f.id)} />)}
      </ScrollView>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 16 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {!list.length && <T muted size={13} style={{ paddingVertical: 16 }}>{tLauncher('ecra_adicionar.nenhum_widget_esse_nome')}</T>}
        {list.map((d) => {
          const open = expanded === d.type;
          const sizes = d.sizes.filter((s) => parseSize(s)[0] <= cols);
          return (
            <View key={d.type} style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <Pressable onPress={() => { tap('light'); setExpanded(open ? null : d.type); }} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${d.label}. ${d.description ?? ''}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56, opacity: pressed ? 0.7 : 1 })}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: d.type === STACK_TYPE ? theme.accent : theme.line }} />
                <View style={{ flex: 1 }}>
                  <T size={15} weight="600">{d.label}</T>
                  {!!d.description && <T size={12} muted numberOfLines={open ? 3 : 1}>{d.description}</T>}
                </View>
                <T size={11} muted>{sizes.length === 1 ? sizes[0].replace('x', ' x ') : `${sizes.length} tamanhos`}</T>
              </Pressable>
              {open && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingBottom: 14, alignItems: 'flex-end' }}>
                  {sizes.map((s) => <SizePreview key={s} def={d} size={s} onPick={() => pick(d, s)} />)}
                </ScrollView>
              )}
            </View>
          );
        })}
        <Row title={tLauncher('ecra_adicionar.repor_disposicao_original')} subtitle={tLauncher('ecra_adicionar.volta_aos_widgets_origem')} onPress={() => { resetLayout(); onClose(); }} />
      </ScrollView>
    </Sheet>
  );
}
