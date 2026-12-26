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

const Ctx = createContext<{ theme: Theme; pref: ThemePref; setPref: (p: ThemePref) => void }>({
  theme: { ...palettes.light, mode: 'light' },
  pref: 'system',
  setPref: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');

  useEffect(() => {
    load<ThemePref>('theme', 'system').then(setPrefState);
  }, []);

  const setPref = (p: ThemePref) => {
    setPrefState(p);
    save('theme', p);
  };

  const mode = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  const value = useMemo(() => ({ theme: { ...palettes[mode], mode }, pref, setPref }), [mode, pref]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
