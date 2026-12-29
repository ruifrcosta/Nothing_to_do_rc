import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ThemePreview, themeControl, useTheme } from '@nothing/core/theme';
import { temaPorId } from '@nothing/core/temas/catalogo';
import { getPrefs, setPrefs, usePrefs, type HomeStyle, type LauncherPrefs } from '@nothing/core/launcher';
import { Button, Chip, Chips, Dot, Sheet, T, tap } from '@nothing/ui/kit';
import { setPageGrid, setPages, usePageGrids, WidgetView } from '../widgets';
import { applySetup, captureSetup, createProfile, type Setup } from '../profiles';
import { getWidgetDef } from '../widgetRegistry';
import { resolve, GRIDS, gridOf, type GridId } from './grelha';
import {
  BAR_POSITIONS, CLOCK_POSITIONS, DENSITIES, DOCK_POSITIONS, GRUPOS, GRUPO_DA_DISPOSICAO, ICON_SIZES, LAYOUTS, PRESETS, positionsOf, presetPages, presetSetup, presetsPorGrupo, type Preset,
} from './disposicoes';
import { ListaPreview, nomesParaPreview } from './listaUi';
import { Etiqueta } from '@nothing/ui/assinatura';
import { PreviewScope } from './base';

/*
 * Galeria do ecrã inicial: predefinições (disposição, posições, widgets e tema juntos) com pré-visualização ao
 * vivo no tema de cada uma, as disposições, e as posições do relógio, da barra FDAIE e da barra de apps.
 * Aplicar guarda o estado anterior para Desfazer; "Guardar como ambiente" fica nos Ambientes.
 */

type Tab = 'predefinicoes' | 'disposicao' | 'posicoes';

/** Esquema de uma disposição em miniatura, nas cores do tema que está à volta. */
function Schematic({ style, width, pages }: { style: HomeStyle; width: number; pages?: Preset['pages'] }) {
  const { theme } = useTheme();
  const H = width * 1.9, k = width / 100;
  const box = (x: number, y: number, w: number, h: number, accent = false, key?: string) => (
    <View key={key ?? `${x}-${y}-${w}-${h}`} style={{ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, borderRadius: Math.min(w, h) * k * 0.22, backgroundColor: accent ? theme.accent : theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
  );
  const dots = (y: number, n: number) => Array.from({ length: n }).map((_, i) => <View key={`d${y}-${i}`} style={{ position: 'absolute', left: (12 + i * 20) * k, top: y * k, width: 12 * k, height: 12 * k, borderRadius: 6 * k, backgroundColor: theme.ink, opacity: 0.8 }} />);
  const page = (pages?.[0] ?? []).map(([type, w, h], i) => ({ id: String(i), type, size: 's' as const, w, h }));
  const grid = () => resolve(page, 4).map((b) => box(8 + b.x * 21.5, 30 + b.y * 21.5, b.w * 21.5 - 3, b.h * 21.5 - 3, b.item.type === 'pilha', b.item.id));
  let body: React.ReactNode;
  switch (style) {
    case 'editorial': body = <>{box(8, 10, 84, 14)}{box(8, 30, 84, 40, true)}{[0, 1, 2, 3, 4, 5].map((i) => box(8 + (i % 2) * 44, 80 + Math.floor(i / 2) * 12, 40, 8, false, `e${i}`))}</>; break;
    case 'colunas': body = <>{box(8, 10, 40, 40)}{box(52, 10, 40, 24)}{box(8, 54, 40, 24)}{box(52, 38, 40, 40, true)}{box(8, 82, 40, 40)}{box(52, 82, 40, 24)}</>; break;
    case 'foco': body = <>{box(8, 12, 84, 84, true)}{dots(104, 4)}{box(8, 124, 84, 12)}</>; break;
    case 'matriz': body = <>{Array.from({ length: 24 }).map((_, i) => <View key={`m${i}`} style={{ position: 'absolute', left: (14 + (i % 12) * 6) * k, top: (18 + Math.floor(i / 12) * 8) * k, width: 3.5 * k, height: 3.5 * k, borderRadius: 2 * k, backgroundColor: i % 5 ? theme.ink : theme.accent }} />)}{[0, 1, 2].map((i) => <View key={`r${i}`} style={{ position: 'absolute', left: (10 + i * 28) * k, top: 48 * k, width: 24 * k, height: 24 * k, borderRadius: 12 * k, borderWidth: 2 * k, borderColor: i === 1 ? theme.accent : theme.line, borderStyle: 'dotted' }} />)}{dots(90, 4)}{dots(110, 4)}</>; break;
    case 'periferico': body = <>{box(20, 30, 60, 14)}{box(8, 90, 40, 40)}{box(52, 90, 40, 40, true)}{dots(138, 4)}{box(8, 156, 84, 12)}</>; break;
    case 'laterais': body = <>{box(-30, 20, 34, 80)}{box(96, 20, 34, 80)}{box(20, 50, 60, 20)}{box(8, 150, 84, 12, true)}</>; break;
    case 'linha': body = <><View style={{ position: 'absolute', left: 22 * k, top: 30 * k, width: 1.5, height: 130 * k, backgroundColor: theme.line }} />{[0, 1, 2, 3, 4, 5].map((i) => <React.Fragment key={`l${i}`}><View style={{ position: 'absolute', left: 19 * k, top: (34 + i * 22) * k, width: 7 * k, height: 7 * k, borderRadius: 4 * k, backgroundColor: i === 2 ? theme.accent : theme.ink }} />{box(32, 32 + i * 22, i === 2 ? 30 : 58, 8)}</React.Fragment>)}</>; break;
    case 'mosaico': body = <>{box(8, 10, 84, 40)}{box(8, 54, 40, 40, true)}{box(52, 54, 40, 40)}{box(8, 98, 40, 18)}{box(52, 98, 40, 18)}{box(8, 120, 84, 18)}</>; break;
    case 'grelha': case 'inteligente': case 'paginas': body = <>{box(8, 10, 50, 16)}{dots(40, 4)}{dots(62, 4)}{dots(84, 4)}{box(8, 108, 84, 30)}</>; break;
    case 'lista': body = <>{box(8, 12, 46, 16)}{[0, 1, 2, 3, 4, 5].map((i) => <View key={`li${i}`} style={{ position: 'absolute', left: 8 * k, top: (44 + i * 17) * k, width: (66 - (i % 3) * 12) * k, height: 9 * k, borderRadius: 3 * k, backgroundColor: theme.ink, opacity: 0.85 }} />)}<View style={{ position: 'absolute', left: 8 * k, top: 150 * k, width: 2.5 * k, height: 10 * k, borderRadius: 2 * k, backgroundColor: theme.accent }} />{Array.from({ length: 14 }).map((_, i) => <View key={`ab${i}`} style={{ position: 'absolute', right: 5 * k, top: (40 + i * 9) * k, width: 3 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: i === 5 ? theme.accent : theme.muted }} />)}</>; break;
    case 'minimal': body = <>{box(8, 16, 60, 22)}{[0, 1, 2, 3, 4].map((i) => box(8, 52 + i * 14, 50 - i * 4, 8, false, `n${i}`))}</>; break;
    case 'painel': body = <>{box(8, 10, 50, 16)}{box(8, 34, 84, 30)}{box(8, 70, 84, 30)}{box(8, 106, 84, 30)}</>; break;
    default: body = page.length ? grid() : <>{box(8, 10, 84, 40)}{box(8, 54, 40, 40)}{box(52, 54, 40, 40)}</>;
  }
  return (
    <View style={{ width, height: H, borderRadius: 14 * k, backgroundColor: theme.bg === 'transparent' ? theme.card : theme.bg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      {body}
      <View style={{ position: 'absolute', left: 30 * k, right: 30 * k, bottom: 6 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: theme.line }} />
    </View>
  );
}

/** Uma predefinição no seu próprio tema. */
function InTheme({ preset, children }: { preset: Preset; children: React.ReactNode }) {
  const { theme } = useTheme();
  const t = preset.theme ? temaPorId(preset.theme.estilo) : undefined;
  if (!t) return <>{children}</>;
  const mode = t.modo === 'claro' ? 'light' : t.modo === 'escuro' ? 'dark' : theme.mode;
  return <ThemePreview tema={t} mode={mode as any}>{children}</ThemePreview>;
}

/** Pré-visualização ao vivo: os widgets reais da predefinição, com os seus dados, no tema dela. */
function LivePreview({ preset, width }: { preset: Preset; width: number }) {
  const { theme } = useTheme();
  // A Lista não usa a grelha de widgets: mostra-se com os nomes reais das apps.
  if (preset.style === 'lista') return <ListaPreview items={nomesParaPreview(['assistant', 'chat', 'calendar', 'music', 'notes', 'tasks', 'browser'])} width={width} />;
  const pages = useMemo(() => presetPages(preset, 'vista'), [preset]);
  const gap = 8;
  const cell = (width - 24 - gap * 3) / 4;
  const boxes = useMemo(() => resolve(pages[0] ?? [], 4), [pages]);
  const rows = boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0);
  return (
    <View style={{ padding: 12, borderRadius: 26, backgroundColor: theme.bg === 'transparent' ? theme.card : theme.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Dot size={14}>{preset.name}</Dot><T size={11} muted>{LAYOUTS.find((l) => l.id === preset.style)?.label ?? preset.style}</T></View>
      <View style={{ height: rows * cell + Math.max(0, rows - 1) * gap }}>
        {boxes.filter((b) => getWidgetDef(b.item.type)).map((b) => (
          <View key={b.item.id} style={{ position: 'absolute', left: b.x * (cell + gap), top: b.y * (cell + gap) }}>
            <WidgetView type={b.item.type} w={b.w} h={b.h} width={b.w * cell + (b.w - 1) * gap} height={b.h * cell + (b.h - 1) * gap} opts={b.item.opts} preview radius={18} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function HomeGallery({ open, onClose, page = 0, initial = 'predefinicoes' }: { open: boolean; onClose: () => void; page?: number; initial?: Tab }) {
  const { theme } = useTheme();
  const prefs = usePrefs();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>(initial);
  const [sel, setSel] = useState<string>(PRESETS[0].id);
  const [undo, setUndo] = useState<Setup | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const grids = usePageGrids();
  if (!open) return null;
  const preset = PRESETS.find((p) => p.id === sel) ?? PRESETS[0];
  const pos = positionsOf(prefs);
  const thumb = Math.min(110, (Math.min(width, 680) - 64) / 3);
  const apply = async (p: Preset) => {
    tap('success');
    const before = await captureSetup();
    const s = presetSetup(p, await getPrefs(), Date.now().toString(36));
    if (s.theme && themeControl.setStyle) themeControl.setStyle(s.theme.estilo);
    if (s.theme?.destaque && themeControl.setAccentHex) themeControl.setAccentHex(s.theme.destaque);
    await setPrefs(s.prefs);
    setPages(s.pages, { record: true });
    setUndo(before);
    setNote(`Predefinição ${p.name} aplicada.`);
  };
  const patch = (pp: Partial<LauncherPrefs>) => { tap('select'); setPrefs(pp); };
  // Mudar de disposição num toque, com Desfazer (guarda o ecrã inteiro antes).
  const applyLayout = async (style: HomeStyle) => {
    tap('select');
    const before = await captureSetup();
    await setPrefs({ style });
    setUndo(before);
    setNote(`Disposição ${LAYOUTS.find((l) => l.id === style)?.label ?? style} aplicada.`);
  };
  return (
    <Sheet visible onClose={onClose} style={{ paddingHorizontal: 20 }} maxWidth={680}>
      <Dot size={22}>Ecrã inicial</Dot>
      <Chips>
        <Chip label="Predefinições" active={tab === 'predefinicoes'} onPress={() => setTab('predefinicoes')} />
        <Chip label="Disposição" active={tab === 'disposicao'} onPress={() => setTab('disposicao')} />
        <Chip label="Posições e grelha" active={tab === 'posicoes'} onPress={() => setTab('posicoes')} />
      </Chips>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        {tab === 'predefinicoes' && (
          <>
            <T size={13} muted>Cada predefinição junta uma disposição, as posições, os widgets e um tema. Pode desfazer.</T>
            {presetsPorGrupo().map(({ grupo, presets }) => (
              <View key={grupo.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                  <Etiqueta size={11} color={theme.ink}>{grupo.nome}</Etiqueta>
                  <T size={12} muted numberOfLines={1} style={{ flexShrink: 1 }}>{grupo.nota}</T>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
                  {presets.map((p) => (
                    <Pressable key={p.id} onPress={() => { tap('light'); setSel(p.id); }} accessibilityRole="button" accessibilityState={{ selected: p.id === sel }} accessibilityLabel={`${p.name}. ${p.desc}`} style={{ gap: 6, alignItems: 'center' }}>
                      <View style={{ padding: 3, borderRadius: 18, borderWidth: 2, borderColor: p.id === sel ? theme.accent : 'transparent' }}>
                        <InTheme preset={p}><Schematic style={p.style} width={thumb} pages={p.pages} /></InTheme>
                      </View>
                      <T size={12} weight={p.id === sel ? '700' : '500'} numberOfLines={1} style={{ maxWidth: thumb }}>{p.name}</T>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ))}
            <T size={14}>{preset.desc}</T>
            <InTheme preset={preset}><PreviewScope><LivePreview preset={preset} width={Math.min(width, 680) - 40} /></PreviewScope></InTheme>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="accent" label="Aplicar" onPress={() => apply(preset)} style={{ flex: 1 }} />
              <Button kind="ghost" label="Guardar como ambiente" onPress={async () => { await apply(preset); await createProfile(preset.name); setNote(`Guardado nos Ambientes como ${preset.name}.`); }} style={{ flex: 1 }} />
            </View>
            {undo && <Button kind="ghost" label="Desfazer a predefinição" onPress={async () => { tap('light'); await applySetup(undo); setUndo(null); setNote('Voltou ao ecrã anterior.'); }} />}
            {note && <T size={12} muted accessibilityLiveRegion="polite">{note}</T>}
          </>
        )}
        {tab === 'disposicao' && GRUPOS.map((g) => {
          const ls = LAYOUTS.filter((l) => GRUPO_DA_DISPOSICAO[l.id] === g.id);
          if (!ls.length) return null;
          return (
            <View key={g.id} style={{ gap: 8 }}>
              <Etiqueta size={11} color={theme.ink}>{g.nome}</Etiqueta>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {ls.map((l) => (
                  <Pressable key={l.id} onPress={() => applyLayout(l.id)} accessibilityRole="button" accessibilityState={{ selected: prefs.style === l.id }} accessibilityLabel={`${l.label}. ${l.desc} ${l.umaMao}`}
                    style={({ pressed }) => ({ width: thumb, gap: 6, opacity: pressed ? 0.7 : 1 })}>
                    <View style={{ padding: 3, borderRadius: 18, borderWidth: 2, borderColor: prefs.style === l.id ? theme.accent : 'transparent' }}><Schematic style={l.id} width={thumb - 10} /></View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <T size={12} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{l.label}</T>
                      {l.novo && <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: theme.accent }} />}
                    </View>
                    <T size={11} muted numberOfLines={3}>{l.desc}</T>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}
        {tab === 'disposicao' && undo && <Button kind="ghost" label="Desfazer" onPress={async () => { tap('light'); await applySetup(undo); setUndo(null); setNote('Voltou ao ecrã anterior.'); }} />}
        {tab === 'disposicao' && note && <T size={12} muted accessibilityLiveRegion="polite">{note}</T>}
        {tab === 'posicoes' && (
          <>
            <T size={14} muted>Relógio</T>
            <Chips>{CLOCK_POSITIONS.map((c) => <Chip key={c.id} label={c.label} active={pos.clock === c.id} onPress={() => patch({ clockPos: c.id })} />)}</Chips>
            <T size={14} muted>Barra FDAIE</T>
            <Chips>{BAR_POSITIONS.map((c) => <Chip key={c.id} label={c.label} active={pos.bar === c.id} onPress={() => patch({ barPos: c.id })} />)}</Chips>
            <T size={14} muted>Barra de apps</T>
            <Chips>{DOCK_POSITIONS.map((c) => <Chip key={c.id} label={c.label} active={pos.dock === c.id} onPress={() => patch({ dockPos: c.id })} />)}</Chips>
            {pos.dock === 'escondida' && <T size={12} muted>Deslize para cima em qualquer ponto, ou toque na pega em baixo, para abrir as apps.</T>}
            <T size={14} muted>Nomes dos ícones</T>
            <Chips><Chip label="Mostrar" active={prefs.labels} onPress={() => patch({ labels: true })} /><Chip label="Esconder" active={!prefs.labels} onPress={() => patch({ labels: false })} /></Chips>
            <T size={14} muted>Tamanho dos ícones</T>
            <Chips>{ICON_SIZES.map((c) => <Chip key={c.id} label={c.label} active={prefs.iconSize === c.id} onPress={() => patch({ iconSize: c.id })} />)}</Chips>
            <T size={14} muted>Densidade das apps</T>
            <Chips>{DENSITIES.map((c) => <Chip key={c.id} label={c.label} active={prefs.columns === c.id} onPress={() => patch({ columns: c.id })} />)}</Chips>
            <T size={14} muted>Grelha dos widgets, em todas as páginas</T>
            <Chips>{GRIDS.map((g) => <Chip key={g.id} label={g.label} active={gridOf(prefs.homeCols, prefs.homeRows) === g.id} onPress={() => patch({ homeCols: g.cols, homeRows: g.rows })} />)}</Chips>
            <T size={12} muted>{GRIDS.find((g) => g.id === gridOf(prefs.homeCols, prefs.homeRows))?.hint}</T>
            <T size={14} muted>{`Grelha só desta página (${page + 1})`}</T>
            <Chips>
              <Chip label="Como as outras" active={!grids[page]} onPress={() => { tap('select'); setPageGrid(page, null); }} />
              {GRIDS.map((g) => <Chip key={g.id} label={g.label} active={grids[page] === g.id} onPress={() => { tap('select'); setPageGrid(page, g.id as GridId); }} />)}
            </Chips>
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}
