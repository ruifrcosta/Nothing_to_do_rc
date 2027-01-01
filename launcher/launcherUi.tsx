import React, { memo, useContext, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ACCENTS, useTheme, type Theme } from '@nothing/core/theme';
import type { Retangulo } from '@nothing/ui/origem';
import { inkOn, withAlpha } from '@nothing/core/temas/cor';
import { useWall } from '@nothing/core/wallpaper';

/** Cor do pormenor de destaque de um ícone desenhado sobre um mosaico na cor de destaque. */
const markOn = (ink: string) => inkOn(ink);
import { useNav } from '@nothing/core/nav';
import { canPinShortcuts } from '@nothing/core/appShortcuts';
import { pinToPhone } from './recents';
import { getModule, type ModuleDefinition } from '@nothing/core/registry';
import {
  addToFolder, appKey, dupKey, duplicateEntry, moduleKey, openAppInfo, openInstalled, removeDuplicate, removeFromFolder,
  renameDuplicate, sameItem, toggleDock, toggleHidden, uninstall, useDock, useDrawer, useInstalledApps, usePrefs,
  ICON_SCALE, LABEL_PX, prefsNow, type DockItem, type Duplicate, type FolderColor,
} from '@nothing/core/launcher';
import type { InstalledApp } from '@nothing/native';
import { Button, Dot, Field, Glass, Row, Sheet, T, tap } from '@nothing/ui/componentes';
import { HairIcon, hasHairline, MODULE_ICONS } from '@nothing/ui/icons';
import { DUR, EASE_OUT, isReduced, setLaunchOrigin } from '@nothing/ui/motion';
import { IconPlayContext, appFromIconUri, iconPlate, useAppIconLook, useIconShape, type AppRef } from '@nothing/ui/themedIcons';
import { AgentActions } from './home/agentActions';
import { tLauncher } from './i18n';

export { AgentActions };

/** Colunas da grelha de apps: 4 num telefone, até 8 num tablet. */
export function useGridColumns() {
  const { width } = useWindowDimensions();
  const prefs = usePrefs();
  const usable = Math.min(width, 1100) - 2 * (prefs.margin ?? 20);
  const auto = Math.max(4, Math.min(8, Math.floor(usable / (width >= 600 ? 112 : 84))));
  const cols = prefs.columns ? (width >= 600 ? prefs.columns + 2 : prefs.columns) : auto;
  const cell = usable / cols;
  const scale = ICON_SCALE[prefs.iconSize] ?? 0.62;
  return { cols, cell, icon: Math.min(84, Math.round(cell * scale)), labels: prefs.labels, labelSize: LABEL_PX[prefs.labelSize] ?? 12 };
}

/** Uma fonte de imagem por ícone: evita criar objectos novos e voltar a descodificar ao rolar a gaveta. */
const srcCache = new Map<string, { uri: string }>();
export function iconSource(uri: string) {
  let s = srcCache.get(uri);
  if (!s) {
    s = { uri };
    if (srcCache.size > 600) srcCache.clear();
    srcCache.set(uri, s);
  }
  return s;
}

/** Cores das pastas: neutra, escura, a cor de destaque do tema e as cores de destaque do NOTHING. */
export const FOLDER_COLORS: { id: FolderColor; label: string }[] = [
  { id: 'neutra', get label() { return tLauncher('ui.neutra'); } }, { id: 'escura', get label() { return tLauncher('ui.escura'); } }, { id: 'destaque', get label() { return tLauncher('ui.destaque'); } },
  { id: 'laranja', get label() { return tLauncher('ui.laranja'); } }, { id: 'verde', get label() { return tLauncher('ui.verde'); } }, { id: 'azul', get label() { return tLauncher('ui.azul'); } },
  { id: 'violeta', get label() { return tLauncher('ui.violeta'); } }, { id: 'amarelo', get label() { return tLauncher('ui.amarelo'); } }, { id: 'rosa', get label() { return tLauncher('ui.rosa'); } }, { id: 'ciano', get label() { return tLauncher('ui.ciano'); } },
];
export function folderTint(c: FolderColor, theme: Theme): { bg: string; ink: string; border: boolean } {
  if (c === 'neutra') return { bg: theme.card, ink: theme.ink, border: true };
  if (c === 'escura') return { bg: theme.invert, ink: theme.onInvert, border: false };
  if (c === 'destaque') return { bg: theme.accent, ink: theme.accentInk, border: false };
  const bg = (ACCENTS as Record<string, string>)[c] ?? theme.accent;
  return { bg, ink: inkOn(bg), border: false };
}

type IconProps = {
  label: string;
  size: number;
  width: number;
  image?: string | null;
  glyph?: string;
  accent?: boolean;
  showLabel?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onPressOut?: () => void;
  /** Alvo de largada durante o arrasto (por exemplo, para criar uma pasta). */
  hover?: boolean;
  /** Ícone levantado pelo dedo: fica esbatido enquanto a cópia segue o dedo. */
  lifted?: boolean;
  /** Seleccionado no modo de selecção da gaveta. */
  selected?: boolean;
  /** Marca de atalho duplicado. */
  badge?: boolean;
  moduleId?: string;
  /** App instalada: dá o ícone temático. Sem ela, a app é lida do nome do ficheiro do ícone original. */
  app?: AppRef | null;
  /** Tamanho do nome por baixo do ícone; por omissão segue Definições, Ecrã inicial. */
  labelSize?: number;
};

/**
 * Interior do ícone de uma app instalada: desenho de traço fino, silhueta pintada com a cor do tema,
 * desenho do pacote de ícones ou o ícone original, conforme Definições, Ecrã inicial, Ícones das apps.
 */
const AppGlyph = memo(function AppGlyph({ size, image, app, label, accent, glyph }: { size: number; image?: string | null; app: AppRef | null; label: string; accent?: boolean; glyph?: string }) {
  const { theme } = useTheme();
  const play = useContext(IconPlayContext);
  const look = useAppIconLook(app, label, image ?? '');
  const ink = accent ? theme.accentInk : theme.ink;
  if (look.kind === 'hair') return <HairIcon id={look.id} size={size * 0.56} color={ink} accent={accent ? markOn(theme.accentInk) : theme.accent} play={play} />;
  if (look.kind === 'image') {
    return look.tint
      ? <Image source={iconSource(look.uri)} style={{ width: size * 0.8, height: size * 0.8, tintColor: ink }} resizeMode="contain" fadeDuration={0} />
      : <Image source={iconSource(look.uri)} style={{ width: size * 0.8, height: size * 0.8 }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />;
  }
  // À espera do ícone gerado: um ponto discreto, para não piscar o ícone a cores antes do temático.
  if (look.kind === 'pending') return <View style={{ width: Math.max(4, size * 0.08), height: Math.max(4, size * 0.08), borderRadius: size, backgroundColor: theme.line }} />;
  if (image) return <Image source={iconSource(image)} style={{ width: size * 0.74, height: size * 0.74 }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />;
  return <Dot size={Math.round(size * 0.44)} color={ink}>{glyph ?? label.slice(0, 1)}</Dot>;
});

/** Desenho do ícone sem o toque: usado na grelha, nas pastas e na cópia que segue o dedo. */
export const IconFace = memo(function IconFace({ size, image, glyph, label, accent, moduleId, badge, app }: { size: number; image?: string | null; glyph?: string; label: string; accent?: boolean; moduleId?: string; badge?: boolean; app?: AppRef | null }) {
  const { theme } = useTheme();
  const play = useContext(IconPlayContext);
  const own = moduleId ? MODULE_ICONS[moduleId] : undefined;
  const ref = moduleId ? null : app ? app : appFromIconUri(image);
  // Forma da placa (Definições, Ícones das apps): círculo, quadrado suave, arredondado ou sem forma.
  const plate = iconPlate(useIconShape(), size);
  const onPlate = accent && !plate.bare;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ width: size, height: size, borderRadius: plate.radius, backgroundColor: plate.bare ? 'transparent' : accent ? theme.accent : theme.card, borderWidth: onPlate || plate.bare ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {moduleId && hasHairline(moduleId) ? <HairIcon id={moduleId} size={size * 0.56 * plate.glyphScale} color={onPlate ? theme.accentInk : theme.ink} accent={onPlate ? markOn(theme.accentInk) : theme.accent} play={play} /> : own ? (
          <View style={{ width: size * 0.5, height: size * 0.5 }}>
            <Image source={own.base} style={{ position: 'absolute', width: '100%', height: '100%', tintColor: accent ? theme.accentInk : theme.ink }} />
            <Image source={own.accent} style={{ position: 'absolute', width: '100%', height: '100%', tintColor: accent ? markOn(theme.accentInk) : theme.accent }} />
          </View>
        ) : (
          <AppGlyph size={size * plate.glyphScale} image={image} app={ref} label={label} accent={onPlate} glyph={glyph} />
        )}
      </View>
      {badge && (
        <View style={{ position: 'absolute', right: -1, bottom: -1, width: Math.max(14, size * 0.28), height: Math.max(14, size * 0.28), borderRadius: size, backgroundColor: theme.invert, borderWidth: 2, borderColor: theme.solid, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.accent }} />
        </View>
      )}
    </View>
  );
});

/** Marca redonda do modo de selecção, no canto do ícone. */
function SelectMark({ on, size }: { on: boolean; size: number }) {
  const { theme } = useTheme();
  const d = Math.max(18, size * 0.32);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 2, right: 2, width: d, height: d, borderRadius: d / 2, borderWidth: 2, borderColor: on ? theme.accent : theme.line, backgroundColor: on ? theme.accent : theme.solid, alignItems: 'center', justifyContent: 'center' }}>
      {on && <View style={{ width: d * 0.32, height: d * 0.32, borderRadius: d, backgroundColor: theme.accentInk }} />}
    </View>
  );
}

/**
 * Escala de toque no fio nativo: 0,94 em 160 ms ao pressionar, volta ao largar. Sem trabalho por fotograma no JavaScript.
 * Com menos movimento pedido, não anima.
 */
export function usePressScale(to = 0.94) {
  const v = useRef<Animated.Value | null>(null);
  if (!v.current) v.current = new Animated.Value(1);
  const anim = v.current;
  const go = (val: number, d: number) => {
    if (isReduced()) { anim.setValue(1); return; }
    Animated.timing(anim, { toValue: val, duration: d, easing: EASE_OUT, useNativeDriver: true }).start();
  };
  return { scale: anim, pressIn: () => go(to, DUR.press), pressOut: () => go(1, DUR.small) };
}

/** Ícone redondo: as apps instaladas mostram o seu ícone; os módulos do NOTHING mostram o seu desenho em linha. */
export const AppIcon = memo(function AppIcon({ label, size, width, image, glyph, accent, showLabel = true, onPress, onLongPress, onPressOut, moduleId, hover, lifted, selected, badge, app, labelSize }: IconProps) {
  const { theme } = useTheme();
  const press = usePressScale();
  const lp = labelSize ?? LABEL_PX[prefsNow().labelSize] ?? 12;
  // O anel de largada segue a forma do ícone.
  const ring = iconPlate(useIconShape(), size);
  const ringR = (ring.bare ? size * 0.36 : ring.radius) + 5;
  return (
    <Pressable
      onPress={(e) => { setLaunchOrigin(e.nativeEvent.pageX, e.nativeEvent.pageY); onPress(); }}
      onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined}
      onPressIn={press.pressIn}
      onPressOut={() => { press.pressOut(); onPressOut?.(); }}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected !== undefined ? { selected } : undefined}
      accessibilityHint={onLongPress ? tLauncher('ui.toque_sem_largar_mais') : undefined}
      style={{ width, alignItems: 'center', paddingVertical: 8, opacity: lifted ? 0.3 : 1, transform: [{ scale: hover ? 1.12 : 1 }] }}
    >
      <Animated.View style={{ borderRadius: ringR, padding: 4, borderWidth: 2, borderColor: hover ? theme.accent : 'transparent', margin: -4, transform: [{ scale: press.scale }] }}>
        <IconFace size={size} image={image} glyph={glyph} label={label} accent={accent} moduleId={moduleId} badge={badge} app={app} />
      </Animated.View>
      {selected !== undefined && <SelectMark on={selected} size={size} />}
      {showLabel && <T size={lp} numberOfLines={1} style={{ marginTop: 8, maxWidth: width - 6, textAlign: 'center', flexShrink: 0 }}>{label}</T>}
    </Pressable>
  );
});

export type FolderPreviewItem = { key: string; image?: string | null; glyph?: string; label: string; moduleId?: string; app?: AppRef | null };

/** Miniatura dentro da pasta, com o mesmo estilo de ícone da grelha. */
const MiniGlyph = memo(function MiniGlyph({ it, mini }: { it: FolderPreviewItem; mini: number }) {
  const { theme } = useTheme();
  if (it.moduleId && hasHairline(it.moduleId)) return <HairIcon id={it.moduleId} size={mini * 0.62} color={theme.ink} accent={theme.accent} autoPlay={false} />;
  if (it.moduleId && MODULE_ICONS[it.moduleId]) return <Image source={MODULE_ICONS[it.moduleId].base} style={{ width: mini * 0.6, height: mini * 0.6, tintColor: theme.ink }} />;
  return <AppGlyph size={mini} image={it.image} app={it.app ?? appFromIconUri(it.image)} label={it.label} glyph={it.glyph} />;
});

/** Ícone de pasta: círculo na cor da pasta com até quatro apps em miniatura. */
export const FolderFace = memo(function FolderFace({ size, color, items }: { size: number; color: FolderColor; items: FolderPreviewItem[] }) {
  const { theme } = useTheme();
  const tint = folderTint(color, theme);
  const mini = Math.round(size * 0.3);
  // A pasta segue a forma dos ícones; sem forma, fica com o quadrado suave para continuar a parecer uma pasta.
  const shape = useIconShape();
  const plate = iconPlate(shape === 'nenhuma' ? 'squircle' : shape, size);
  const miniPlate = iconPlate(shape === 'nenhuma' ? 'squircle' : shape, mini);
  return (
    <View style={{ width: size, height: size, borderRadius: plate.radius, backgroundColor: tint.bg, borderWidth: tint.border ? StyleSheet.hairlineWidth : 0, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: mini * 2 + 4, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {items.slice(0, 4).map((it) => (
          <View key={it.key} style={{ width: mini, height: mini, borderRadius: miniPlate.radius, backgroundColor: theme.solid, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <MiniGlyph it={it} mini={mini} />
          </View>
        ))}
        {items.length < 4 && Array.from({ length: 4 - items.length }).map((_, i) => (
          <View key={`v${i}`} style={{ width: mini, height: mini, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: tint.ink, opacity: 0.35 }} />
          </View>
        ))}
      </View>
    </View>
  );
});

export const FolderIcon = memo(function FolderIcon({ label, size, width, color, items, showLabel = true, onPress, onLongPress, onPressOut, hover, lifted }: {
  label: string; size: number; width: number; color: FolderColor; items: FolderPreviewItem[]; showLabel?: boolean;
  /** Recebe o rectângulo do ícone no ecrã, para a pasta abrir a crescer a partir dele. */
  onPress: (origem?: Retangulo) => void; onLongPress?: () => void; onPressOut?: () => void; hover?: boolean; lifted?: boolean;
}) {
  const { theme } = useTheme();
  const press = usePressScale();
  const shape = useIconShape();
  const ringR = iconPlate(shape === 'nenhuma' ? 'squircle' : shape, size).radius + 5;
  const face = useRef<React.ComponentRef<typeof View>>(null);
  const abrir = () => {
    const el = face.current;
    if (!el?.measureInWindow) { onPress(); return; }
    let feito = false;
    // Sem resposta em 80 ms (vista a sair do ecrã), abre na mesma, do centro.
    const t = setTimeout(() => { if (!feito) { feito = true; onPress(); } }, 80);
    el.measureInWindow((x, y, w, h) => { if (feito) return; feito = true; clearTimeout(t); onPress({ x, y, width: w, height: h }); });
  };
  return (
    <Pressable onPress={abrir} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} onPressIn={press.pressIn} onPressOut={() => { press.pressOut(); onPressOut?.(); }} delayLongPress={350}
      accessibilityRole="button" accessibilityLabel={tLauncher('ui.pasta_apps', { label, itemsLength: items.length })}
      style={{ width, alignItems: 'center', paddingVertical: 8, opacity: lifted ? 0.3 : 1, transform: [{ scale: hover ? 1.12 : 1 }] }}>
      <Animated.View style={{ borderRadius: ringR, padding: 4, borderWidth: 2, borderColor: hover ? theme.accent : 'transparent', margin: -4, transform: [{ scale: press.scale }] }}>
        <View ref={face} collapsable={false}><FolderFace size={size} color={color} items={items} /></View>
      </Animated.View>
      {showLabel && <T size={LABEL_PX[prefsNow().labelSize] ?? 12} numberOfLines={1} style={{ marginTop: 8, maxWidth: width - 6, textAlign: 'center', flexShrink: 0 }}>{label}</T>}
    </Pressable>
  );
});

export function ModuleIcon({ m, size, width, onLongPress }: { m: ModuleDefinition; size: number; width: number; onLongPress?: () => void }) {
  const { go } = useNav();
  return <AppIcon label={m.title} glyph={m.glyph} moduleId={m.id} size={size} width={width} onPress={() => go(m.id)} onLongPress={onLongPress} />;
}

/**
 * Alvo do menu de toque sem largar. Um atalho duplicado leva dup; uma entrada aberta dentro de uma pasta leva folderId.
 */
export type MenuTarget =
  | { kind: 'app'; app: InstalledApp; dup?: Duplicate; folderId?: string }
  | { kind: 'module'; m: ModuleDefinition; dup?: Duplicate; folderId?: string };

/** Chave da entrada na gaveta (a:, m: ou d:). */
export const targetKey = (t: MenuTarget) => (t.dup ? dupKey(t.dup.id) : t.kind === 'app' ? appKey(t.app) : moduleKey(t.m.id));
/** Chave usada na lista de apps escondidas: o pacote nas apps instaladas, por compatibilidade. */
export const hiddenKey = (t: MenuTarget) => (t.dup ? dupKey(t.dup.id) : t.kind === 'app' ? t.app.package : moduleKey(t.m.id));

/**
 * Menu de toque sem largar: abrir, barra inferior, pastas, duplicar, esconder, informações e desinstalar.
 * onSelectForFolder (só na gaveta) passa ao modo de selecção para escolher as outras apps da pasta nova.
 */
export function AppMenu({ target, onClose, onSelectForFolder, extra }: { target: MenuTarget | null; onClose: () => void; onSelectForFolder?: (key: string) => void; extra?: React.ReactNode }) {
  if (!target) return null;
  return <AppMenuInner key={targetKey(target)} target={target} onClose={onClose} onSelectForFolder={onSelectForFolder} extra={extra} />;
}

/** extra: linhas próprias de quem abre o menu (a gaveta por categorias junta Mover para categoria), depois de Abrir. */
function AppMenuInner({ target, onClose, onSelectForFolder, extra }: { target: MenuTarget; onClose: () => void; onSelectForFolder?: (key: string) => void; extra?: React.ReactNode }) {
  const { go } = useNav();
  const { theme } = useTheme();
  const dock = useDock();
  const prefs = usePrefs();
  const drawerData = useDrawer();
  const [view, setView] = useState<'main' | 'pasta' | 'duplicar' | 'nome'>('main');
  const [text, setText] = useState('');
  const baseTitle = target.kind === 'app' ? target.app.label : target.m.title;
  const title = target.dup?.label ?? baseTitle;
  const item: DockItem = target.kind === 'app' ? { kind: 'app', package: target.app.package, activity: target.app.activity } : { kind: 'module', id: target.m.id };
  const pinned = dock.some((d) => sameItem(d, item));
  const key = targetKey(target);
  const hKey = hiddenKey(target);
  const hidden = prefs.hidden.includes(hKey);
  const baseKey = target.kind === 'app' ? appKey(target.app) : moduleKey(target.m.id);
  const inFolder = target.folderId ? drawerData.folders.find((f) => f.id === target.folderId) : undefined;
  const act = (fn: () => unknown) => () => { onClose(); fn(); };
  const open = () => (target.kind === 'app' ? openInstalled(target.app) : go(target.m.id));
  const show = (v: typeof view, initial = '') => { setText(initial); setView(v); };
  const others = drawerData.folders.filter((f) => f.id !== target.folderId);

  return (
    <Sheet visible onClose={onClose} style={{ paddingHorizontal: 24, gap: 4 }} maxWidth={560}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <IconFace size={40} image={target.kind === 'app' ? target.app.icon : null} app={target.kind === 'app' ? target.app : null} glyph={target.kind === 'module' ? target.m.glyph : undefined} moduleId={target.kind === 'module' ? target.m.id : undefined} label={title} badge={!!target.dup} />
        <View style={{ flex: 1 }}>
          <Dot size={22} numberOfLines={1}>{title}</Dot>
          {(!!target.dup || !!inFolder) && <T size={13} muted numberOfLines={1}>{[target.dup ? tLauncher('ui.atalho', { baseTitle }) : '', inFolder ? tLauncher('ui.pasta', { inFolderName: inFolder.name }) : ''].filter(Boolean).join('. ')}</T>}
        </View>
      </View>

      {view === 'main' && target.kind === 'module' && <AgentActions apps={[target.m.id]} onClose={onClose} />}

      {view === 'main' && (
        <View>
          <Row title={tLauncher('ui.abrir')} onPress={act(open)} />
          {extra}
          <Row title={pinned ? tLauncher('ui.retirar_barra_inferior') : tLauncher('ui.fixar_barra_inferior')} onPress={act(() => toggleDock(item))} />
          <Row title={tLauncher('ui.juntar_numa_pasta')} subtitle={others.length ? tLauncher('ui.pastas_gaveta_ou_nova', { othersLength: others.length }) : tLauncher('ui.escolha_apps_pasta_nova')} onPress={() => show('pasta')} />
          {inFolder && <Row title={tLauncher('ui.retirar_pasta')} destructive subtitle={tLauncher('ui.volta_gaveta_fora', { inFolderName: inFolder.name })} onPress={act(() => removeFromFolder(inFolder.id, key))} />}
          <Row title={tLauncher('ui.duplicar')} subtitle={tLauncher('ui.cria_segundo_atalho_outro')} onPress={() => show('duplicar', `${baseTitle} 2`)} />
          {target.dup && <Row title={tLauncher('ui.mudar_nome')} onPress={() => show('nome', title)} />}
          <Row title={hidden ? tLauncher('ui.mostrar_gaveta') : tLauncher('ui.esconder')} subtitle={hidden ? undefined : tLauncher('ui.sai_gaveta_ecra_inicial')} onPress={act(() => toggleHidden(hKey))} />
          {target.dup && <Row title={tLauncher('ui.apagar_este_atalho')} destructive subtitle={tLauncher('ui.app_continua_instalada')} onPress={act(() => removeDuplicate(target.dup!.id))} />}
          {target.kind === 'module' && canPinShortcuts() && <Row title={tLauncher('ui.ecra_telefone')} subtitle={tLauncher('ui.icone_proprio_ecra_inicial')} onPress={act(() => pinToPhone(target.m.id, theme.accent))} />}
          {target.kind === 'app' && <Row title={tLauncher('ui.informacoes_app')} onPress={act(() => openAppInfo(target.app.package))} />}
          {target.kind === 'app' && !target.dup && <Row title={tLauncher('ui.desinstalar')} subtitle={tLauncher('ui.android_pede_confirmacao')} onPress={act(() => uninstall(target.app.package))} />}
        </View>
      )}

      {view === 'pasta' && (
        <View style={{ gap: 8 }}>
          {others.map((f) => (
            <Row key={f.id} title={tLauncher('ui.juntar', { fName: f.name })} subtitle={`${f.items.length} apps`} onPress={act(() => addToFolder(f.id, key))} />
          ))}
          {onSelectForFolder
            ? <Row title={tLauncher('ui.pasta_nova')} subtitle={tLauncher('ui.escolha_gaveta_outras_apps')} onPress={act(() => onSelectForFolder(key))} />
            : <T size={14} muted>{tLauncher('ui.pasta_nova_abra_gaveta')}</T>}
          <View style={{ marginTop: 8 }}><Button kind="ghost" label={tLauncher('ui.voltar')} onPress={() => setView('main')} /></View>
        </View>
      )}

      {view === 'duplicar' && (
        <View style={{ gap: 12 }}>
          <T size={14} muted>{tLauncher('ui.atalho_abre_mesma_app')}</T>
          <Field value={text} onChangeText={setText} placeholder={tLauncher('ui.nome_atalho')} accessibilityLabel={tLauncher('ui.nome_atalho')} maxLength={30} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button kind="ghost" label={tLauncher('ui.voltar')} onPress={() => setView('main')} /></View>
            <View style={{ flex: 1 }}><Button kind="accent" label={tLauncher('ui.criar_atalho')} onPress={act(() => duplicateEntry(baseKey, text || `${baseTitle} 2`))} /></View>
          </View>
        </View>
      )}

      {view === 'nome' && target.dup && (
        <View style={{ gap: 12 }}>
          <Field value={text} onChangeText={setText} placeholder={tLauncher('ui.nome_atalho')} accessibilityLabel={tLauncher('ui.novo_nome_atalho')} maxLength={30} autoFocus />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button kind="ghost" label={tLauncher('ui.voltar')} onPress={() => setView('main')} /></View>
            <View style={{ flex: 1 }}><Button kind="accent" label={tLauncher('ui.guardar')} onPress={act(() => renameDuplicate(target.dup!.id, text))} /></View>
          </View>
        </View>
      )}
    </Sheet>
  );
}

/** Barra inferior fixa com as apps favoritas e o acesso a todas as apps. */
export function Dock({ onOpenDrawer }: { onOpenDrawer?: () => void }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const insets = useSafeAreaInsets();
  const dock = useDock();
  const { apps } = useInstalledApps();
  const prefs = usePrefs();
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const size = 52;
  const openRef = useRef(onOpenDrawer);
  openRef.current = onOpenDrawer;
  const openDrawer = () => (openRef.current ? openRef.current() : go(null, 'apps'));
  // Sem gaveta animada (fora do ecrã inicial), deslizar para cima abre a gaveta como ecrã.
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !openRef.current && g.dy < -12 && Math.abs(g.dx) < Math.abs(g.dy),
    onPanResponderRelease: (_, g) => { if (g.dy < -40) go(null, 'apps'); },
  })).current;

  const items = dock.map((d) => {
    if (d.kind === 'module') {
      const m = getModule(d.id);
      return m && !prefs.hidden.includes(moduleKey(m.id)) ? { key: `m:${m.id}`, label: m.title, glyph: m.glyph, image: null, open: () => go(m.id), menu: { kind: 'module', m } as MenuTarget } : null;
    }
    const a = apps.find((x) => x.package === d.package && (!d.activity || x.activity === d.activity)) ?? apps.find((x) => x.package === d.package);
    return a && !prefs.hidden.includes(a.package) ? { key: `a:${a.package}:${a.activity}`, label: a.label, glyph: undefined, image: a.icon, app: a as AppRef, open: () => openInstalled(a), menu: { kind: 'app', app: a } as MenuTarget } : null;
  }).filter(Boolean).slice(0, Math.max(1, prefs.dockCount ?? 5)) as { key: string; label: string; glyph?: string; image: string | null; app?: AppRef; open: () => void; menu: MenuTarget }[];

  const bg = prefs.dockBg ?? 'nenhum';
  const wall = useWall();
  const row = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, maxWidth: 560, paddingHorizontal: bg === 'nenhum' ? 0 : 8 }}>
      {items.map((it) => (
        <AppIcon key={it.key} label={it.label} glyph={it.glyph} moduleId={it.key.startsWith('m:') ? it.key.slice(2) : undefined} image={it.image} app={it.app} size={size} width={size + 12} showLabel={false} onPress={it.open} onLongPress={() => setMenu(it.menu)} />
      ))}
      <Pressable onPress={() => { tap('light'); openDrawer(); }} accessibilityRole="button" accessibilityLabel={tLauncher('ui.todas_apps')} style={({ pressed }) => ({ width: size + 12, alignItems: 'center', paddingVertical: 8, opacity: pressed ? 0.6 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}>
          {theme.signature === 'cursor' ? (
            // Identidade FDAIE: três linhas de texto e o Cursor no fim da última (a lista de todas as apps).
            <View style={{ width: 22, gap: 4 }}>
              <View style={{ width: 22, height: 2.4, borderRadius: 1.2, backgroundColor: theme.onInvert }} />
              <View style={{ width: 16, height: 2.4, borderRadius: 1.2, backgroundColor: theme.onInvert }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 10, height: 2.4, borderRadius: 1.2, backgroundColor: theme.onInvert }} />
                <View style={{ width: 2.6, height: 9, borderRadius: 1.3, backgroundColor: theme.accent, marginTop: -8 }} />
              </View>
            </View>
          ) : (
            <View style={{ width: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {Array.from({ length: 9 }).map((_, i) => <View key={i} style={{ width: 4.6, height: 4.6, borderRadius: 2.3, backgroundColor: i === 4 ? theme.accent : theme.onInvert }} />)}
            </View>
          )}
        </View>
      </Pressable>
    </View>
  );

  // Sem fundo próprio nem imagem de fundo, o conteúdo que rola passava por baixo dos ícones e os nomes
  // misturavam-se. Uma passagem suave para a cor do fundo separa a barra sem caixa nem linha.
  const scrim = bg === 'nenhum' && !(wall.enabled && wall.source);
  return (
    <View {...pan.panHandlers} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 10, alignItems: 'center' }}>
      {scrim && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: -28 }]}>
          {SCRIM_STEPS.map((a, i) => <View key={i} style={{ flex: i === SCRIM_STEPS.length - 1 ? 6 : 1, backgroundColor: withAlpha(theme.solid, a) }} />)}
        </View>
      )}
      <Pressable onPress={() => { tap('light'); openDrawer(); }} accessibilityRole="button" accessibilityLabel={tLauncher('ui.abrir_gaveta_apps')} hitSlop={{ top: 14, bottom: 6, left: 48, right: 48 }} style={{ paddingVertical: 4, marginBottom: 4 }}>
        <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.line }} />
      </Pressable>
      {bg === 'vidro' ? <Glass strong style={{ borderRadius: 40 }}>{row}</Glass>
        : bg === 'cartao' ? <View style={{ borderRadius: 40, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>{row}</View>
        : row}
      <AppMenu target={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

/** Opacidade de cada faixa da passagem por trás da barra inferior, de cima para baixo. */
const SCRIM_STEPS = [0, 0.12, 0.3, 0.5, 0.7, 0.86, 0.95];

export const DOCK_SPACE = 112;
