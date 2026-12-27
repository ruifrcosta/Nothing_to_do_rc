// Conversas: estado partilhado entre ecrãs, textos de datas e peças visuais.
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { T, tap } from '@nothing/ui/kit';
import { ChatError } from '@nothing/services/neon';
import type { Session } from './backend';

// ---------------------------------------------------------------------------
// Estado partilhado entre ecrãs: sessão e se a app está à frente.
// ---------------------------------------------------------------------------

let session: Session | null = null;
export const getSession = () => session;
const listeners = new Set<() => void>();
export function setSession(s: Session | null) { session = s; listeners.forEach((l) => l()); }
export function useSessionValue() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return session;
}

let appActive = AppState.currentState !== 'background';
AppState.addEventListener('change', (s) => { appActive = s === 'active'; });
export const isActive = () => appActive;

export const msgOf = (e: unknown, fallback: string) => (e instanceof ChatError ? e.message : fallback);
export const isOffline = (e: unknown) => e instanceof ChatError && e.kind === 'offline';
export const isAuth = (e: unknown) => e instanceof ChatError && e.kind === 'auth';

export function daysAgo(d: Date) {
  const now = new Date();
  return Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
}
export function hora(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}
export function quando(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const days = daysAgo(d);
  if (days <= 0) return hora(iso);
  if (days === 1) return 'Ontem';
  if (days < 7) return d.toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '');
  return d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' });
}
export function dia(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const days = daysAgo(d);
  if (days <= 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  return d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

// ---------------------------------------------------------------------------
// Peças visuais
// ---------------------------------------------------------------------------

const TONES = [0.12, 0.2, 0.28, 0.36, 0.44, 0.52];

export function Avatar({ name, colour = 0, size = 44, group = false }: { name: string; colour?: number | null; size?: number; group?: boolean }) {
  const { theme } = useTheme();
  const c = Math.max(0, Math.min(7, colour ?? 0));
  const initials = (name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  const bg = c === 0 ? theme.accent : c === 1 ? theme.invert : theme.ink;
  const fg = c === 0 ? '#FFFFFF' : c === 1 ? theme.onInvert : theme.ink;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: bg, opacity: c >= 2 ? TONES[c - 2] : 1 }]} />
      {!!initials && <T size={Math.round(size * 0.36)} weight="700" style={{ color: fg }}>{initials}</T>}
      {group && <View style={{ position: 'absolute', right: 2, bottom: 2, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: theme.bg, borderWidth: 2, borderColor: theme.ink }} />}
    </View>
  );
}

export function ColourPicker({ value, onChange }: { value: number; onChange: (c: number) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel="Cor das iniciais">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
        <Pressable key={c} onPress={() => { tap('select'); onChange(c); }} accessibilityRole="radio" accessibilityState={{ selected: value === c }} accessibilityLabel={`Cor ${c + 1}`} hitSlop={4}
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: value === c ? 2 : 0, borderColor: theme.accent }}>
          <Avatar name="" colour={c} size={34} />
        </Pressable>
      ))}
    </View>
  );
}

export function Plus({ color }: { color: string }) {
  return (
    <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 16, height: 1.5, backgroundColor: color }} />
      <View style={{ position: 'absolute', width: 1.5, height: 16, backgroundColor: color }} />
    </View>
  );
}
export function Dots({ color }: { color: string }) {
  return <View style={{ flexDirection: 'row', gap: 3 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />)}</View>;
}
export function Arrow({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 1.5, height: 14, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 2, width: 9, height: 9, borderLeftWidth: 1.5, borderTopWidth: 1.5, borderColor: color, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

export function OfflineNote({ show }: { show: boolean }) {
  const { theme } = useTheme();
  if (!show) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLiveRegion="polite">
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
      <T size={13} muted style={{ flex: 1 }}>Sem ligação. Está a ver o que ficou guardado neste telefone.</T>
    </View>
  );
}

