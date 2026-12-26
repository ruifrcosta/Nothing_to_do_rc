import React, { useRef, useState } from 'react';
import { Image, Modal, PanResponder, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../core/theme';
import { useNav } from '../core/nav';
import { getModule, type ModuleDefinition } from '../core/registry';
import {
  openAppInfo, openInstalled, sameItem, toggleDock, toggleHidden, uninstall, useDock, useInstalledApps, usePrefs, type DockItem,
} from '../core/launcher';
import type { InstalledApp } from '../../modules/ponto';
import { Button, Dot, T } from './kit';
import { MODULE_ICONS } from './icons';

/** Colunas da grelha de apps: 4 num telefone, até 8 num tablet. */
export function useGridColumns() {
  const { width } = useWindowDimensions();
  const prefs = usePrefs();
  const usable = Math.min(width, 1100) - 40;
  const auto = Math.max(4, Math.min(8, Math.floor(usable / (width >= 600 ? 112 : 84))));
  const cols = prefs.columns ? (width >= 600 ? prefs.columns + 2 : prefs.columns) : auto;
  const cell = usable / cols;
  const scale = prefs.iconSize === 'pequeno' ? 0.5 : prefs.iconSize === 'grande' ? 0.74 : 0.62;
  return { cols, cell, icon: Math.min(76, Math.round(cell * scale)), labels: prefs.labels };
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
};

/** Ícone redondo: as apps instaladas mostram o seu ícone; os módulos do NOTHING mostram a letra em pontos. */
export function AppIcon({ label, size, width, image, glyph, accent, showLabel = true, onPress, onLongPress, moduleId }: IconProps & { moduleId?: string }) {
  const { theme } = useTheme();
  const own = moduleId ? MODULE_ICONS[moduleId] : undefined;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={onLongPress ? 'Toque sem largar para mais opções' : undefined}
      style={({ pressed }) => ({ width, alignItems: 'center', paddingVertical: 8, opacity: pressed ? 0.6 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}
    >
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: accent ? theme.accent : theme.card, borderWidth: accent ? 0 : 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {own ? (
          <View style={{ width: size * 0.5, height: size * 0.5 }}>
            <Image source={own.base} style={{ position: 'absolute', width: '100%', height: '100%', tintColor: accent ? '#FFFFFF' : theme.ink }} />
            <Image source={own.accent} style={{ position: 'absolute', width: '100%', height: '100%', tintColor: accent ? '#111111' : theme.accent }} />
          </View>
        ) : image ? (
          <Image source={{ uri: image }} style={{ width: size * 0.74, height: size * 0.74 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        ) : (
          <Dot size={Math.round(size * 0.44)} color={accent ? '#FFFFFF' : theme.ink}>{glyph ?? label.slice(0, 1)}</Dot>
        )}
      </View>
      {showLabel && <T size={12} numberOfLines={1} style={{ marginTop: 6, maxWidth: width - 6, textAlign: 'center' }}>{label}</T>}
    </Pressable>
  );
}

export function ModuleIcon({ m, size, width, onLongPress }: { m: ModuleDefinition; size: number; width: number; onLongPress?: () => void }) {
  const { go } = useNav();
  return <AppIcon label={m.title} glyph={m.glyph} moduleId={m.id} size={size} width={width} onPress={() => go(m.id)} onLongPress={onLongPress} />;
}

export type MenuTarget = { kind: 'app'; app: InstalledApp } | { kind: 'module'; m: ModuleDefinition };

/** Menu de toque sem largar: abrir, fixar na barra, informações e desinstalar. */
export function AppMenu({ target, onClose }: { target: MenuTarget | null; onClose: () => void }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const dock = useDock();
  if (!target) return null;
  const item: DockItem = target.kind === 'app' ? { kind: 'app', package: target.app.package, activity: target.app.activity } : { kind: 'module', id: target.m.id };
  const pinned = dock.some((d) => sameItem(d, item));
  const title = target.kind === 'app' ? target.app.label : target.m.title;
  const act = (fn: () => unknown) => () => { onClose(); fn(); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} accessibilityLabel="Fechar" />
      <View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 36, gap: 10, maxWidth: 560, alignSelf: 'center', width: '100%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />
          <Dot size={22} numberOfLines={1} style={{ flex: 1 }}>{title}</Dot>
        </View>
        <Button label="Abrir" onPress={act(() => (target.kind === 'app' ? openInstalled(target.app) : go(target.m.id)))} />
        <Button kind="ghost" label={pinned ? 'Retirar da barra inferior' : 'Fixar na barra inferior'} onPress={act(() => toggleDock(item))} />
        {target.kind === 'app' && <Button kind="ghost" label="Ocultar da gaveta" onPress={act(() => toggleHidden(target.app.package))} />}
        {target.kind === 'app' && <Button kind="ghost" label="Informações da app" onPress={act(() => openAppInfo(target.app.package))} />}
        {target.kind === 'app' && <Button kind="ghost" label="Desinstalar" onPress={act(() => uninstall(target.app.package))} />}
      </View>
    </Modal>
  );
}

/** Barra inferior fixa com as apps favoritas e o acesso a todas as apps. Deslizar para cima também abre a gaveta. */
export function Dock() {
  const { theme } = useTheme();
  const { go } = useNav();
  const insets = useSafeAreaInsets();
  const dock = useDock();
  const { apps } = useInstalledApps();
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const size = 52;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy < -12 && Math.abs(g.dx) < Math.abs(g.dy),
    onPanResponderRelease: (_, g) => { if (g.dy < -40) go(null, 'apps'); },
  })).current;

  const items = dock.map((d) => {
    if (d.kind === 'module') {
      const m = getModule(d.id);
      return m ? { key: `m:${m.id}`, label: m.title, glyph: m.glyph, image: null, open: () => go(m.id), menu: { kind: 'module', m } as MenuTarget } : null;
    }
    const a = apps.find((x) => x.package === d.package && (!d.activity || x.activity === d.activity)) ?? apps.find((x) => x.package === d.package);
    return a ? { key: `a:${a.package}:${a.activity}`, label: a.label, glyph: undefined, image: a.icon, open: () => openInstalled(a), menu: { kind: 'app', app: a } as MenuTarget } : null;
  }).filter(Boolean) as { key: string; label: string; glyph?: string; image: string | null; open: () => void; menu: MenuTarget }[];

  return (
    <View {...pan.panHandlers} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 10, alignItems: 'center' }}>
      <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.line, marginBottom: 8 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, maxWidth: 560 }}>
        {items.map((it) => (
          <AppIcon key={it.key} label={it.label} glyph={it.glyph} moduleId={it.key.startsWith('m:') ? it.key.slice(2) : undefined} image={it.image} size={size} width={size + 12} showLabel={false} onPress={it.open} onLongPress={() => setMenu(it.menu)} />
        ))}
        <Pressable onPress={() => go(null, 'apps')} accessibilityRole="button" accessibilityLabel="Todas as apps" style={({ pressed }) => ({ width: size + 12, alignItems: 'center', paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {Array.from({ length: 9 }).map((_, i) => <View key={i} style={{ width: 4.6, height: 4.6, borderRadius: 2.3, backgroundColor: i === 4 ? theme.accent : theme.onInvert }} />)}
            </View>
          </View>
        </Pressable>
      </View>
      <AppMenu target={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

export const DOCK_SPACE = 112;
