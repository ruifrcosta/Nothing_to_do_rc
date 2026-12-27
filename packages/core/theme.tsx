import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { load, save } from './storage';

// Paleta própria: monocromático com um único acento vermelho.
const base = { accent: '#E5322D', radius: 22, dot: 'DotoRedondo' };

export const palettes = {
  light: { ...base, bg: '#EEEEEB', card: '#FFFFFF', ink: '#111111', soft: '#2E2E2E', muted: '#6F6F6C', line: '#D6D6D2', invert: '#111111', onInvert: '#EEEEEB' },
  dark: { ...base, bg: '#0A0A0A', card: '#161616', ink: '#F2F2EF', soft: '#CFCFCB', muted: '#8A8A8A', line: '#2E2E2E', invert: '#F2F2EF', onInvert: '#0A0A0A' },
};

export type Theme = (typeof palettes)['light'] & { mode: 'light' | 'dark' };
export type ThemePref = 'system' | 'light' | 'dark';
export const ACCENTS = { vermelho: '#E5322D', laranja: '#EE6A1F', verde: '#1E9A5A', azul: '#2F6BEA', violeta: '#7A4FE0', amarelo: '#D9A21B', rosa: '#E0457B', ciano: '#1BA3B8', areia: '#B08D57', grafite: '#9CA3AF', coral: '#F2664B', turquesa: '#14A89A', terracota: '#C1623F', indigo: '#4C55C9', lima: '#8DBF2E', menta: '#3CC8A0' } as const;

/** Permite aos temas prontos mudar o modo e a cor de destaque fora dos componentes. */
export const themeControl: { setPref?: (p: ThemePref) => void; setAccent?: (a: AccentName) => void } = {};
export type AccentName = keyof typeof ACCENTS;

const Ctx = createContext<{ theme: Theme; pref: ThemePref; setPref: (p: ThemePref) => void; accent: AccentName; setAccent: (a: AccentName) => void }>({
  theme: { ...palettes.light, mode: 'light' },
  pref: 'system',
  setPref: () => {},
  accent: 'vermelho',
  setAccent: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');

  const [accent, setAccentState] = useState<AccentName>('vermelho');

  useEffect(() => {
    load<ThemePref>('theme', 'system').then(setPrefState);
    load<AccentName>('accent', 'vermelho').then((a) => setAccentState(a in ACCENTS ? a : 'vermelho'));
  }, []);

  const setAccent = (a: AccentName) => {
    setAccentState(a);
    save('accent', a);
  };

  const setPref = (p: ThemePref) => {
    setPrefState(p);
    save('theme', p);
  };

  themeControl.setPref = setPref;
  themeControl.setAccent = setAccent;
  const mode = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  const value = useMemo(() => ({ theme: { ...palettes[mode], accent: ACCENTS[accent], mode }, pref, setPref, accent, setAccent }), [mode, pref, accent]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

/** Substitui as cores do tema numa parte da interface, por exemplo os widgets sobre a imagem de fundo. */
export function ThemeOverride({ patch, children }: { patch: Partial<Theme> | null; children: React.ReactNode }) {
  const parent = useContext(Ctx);
  const value = useMemo(() => (patch ? { ...parent, theme: { ...parent.theme, ...patch } } : parent), [parent, patch]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
