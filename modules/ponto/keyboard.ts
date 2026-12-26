import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** Funções nativas do teclado do NOTHING (KeyboardModule.kt). Só existem na app Android instalada. */
export type KeyboardNative = {
  setKeyboardTheme(json: string): boolean;
  openKeyboardSettings(): boolean;
  isKeyboardEnabled(): boolean;
  isKeyboardSelected(): boolean;
  showKeyboardPicker(): boolean;
};

export const Keyboard: KeyboardNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<KeyboardNative>('PontoKeyboard') : null;

export type KeyShape = 'arredondado' | 'quadrado' | 'pilula' | 'contorno';
export type KeyHeight = 'compacto' | 'normal' | 'alto';

/** Cores e forma das teclas. O destaque (tecla Enter) segue a cor de destaque do NOTHING quando accent fica vazio. */
export type KeyboardTheme = {
  id: string; name: string; note: string;
  bg: string; key: string; keyText: string; special: string; specialText: string;
  accent?: string; accentText?: string; border?: string;
  shape: KeyShape; font: 'sistema' | 'ponto';
};

export const KEYBOARD_THEMES: KeyboardTheme[] = [
  { id: 'noite', name: 'Noite', note: 'Escuro, teclas suaves.', bg: '#0A0A0A', key: '#1E1E1E', keyText: '#F2F2EF', special: '#2C2C2C', specialText: '#F2F2EF', shape: 'arredondado', font: 'sistema' },
  { id: 'papel', name: 'Papel', note: 'Claro, como o resto do NOTHING.', bg: '#E4E4E0', key: '#FFFFFF', keyText: '#111111', special: '#CFCFCA', specialText: '#111111', shape: 'arredondado', font: 'sistema' },
  { id: 'ponto', name: 'Ponto', note: 'Preto puro e letras em pontos.', bg: '#000000', key: '#141414', keyText: '#F2F2EF', special: '#222222', specialText: '#F2F2EF', shape: 'pilula', font: 'ponto' },
  { id: 'contorno', name: 'Contorno', note: 'Só a linha fina de cada tecla.', bg: '#0A0A0A', key: '#0A0A0A', keyText: '#F2F2EF', special: '#2E2E2E', specialText: '#F2F2EF', border: '#3A3A3A', shape: 'contorno', font: 'sistema' },
  { id: 'contorno-claro', name: 'Contorno claro', note: 'Linha fina sobre fundo claro.', bg: '#EEEEEB', key: '#EEEEEB', keyText: '#111111', special: '#D6D6D2', specialText: '#111111', border: '#BDBDB8', shape: 'contorno', font: 'sistema' },
  { id: 'grafite', name: 'Grafite', note: 'Cinzento escuro e teclas quadradas.', bg: '#1A1B1E', key: '#2A2C30', keyText: '#E6E7E9', special: '#3A3D42', specialText: '#E6E7E9', shape: 'quadrado', font: 'sistema' },
  { id: 'areia', name: 'Areia', note: 'Tons quentes e claros.', bg: '#EFE6D6', key: '#FBF6EC', keyText: '#3B2F1E', special: '#DCCCB0', specialText: '#3B2F1E', shape: 'arredondado', font: 'sistema' },
  { id: 'oceano', name: 'Oceano', note: 'Azul profundo.', bg: '#06101F', key: '#10223D', keyText: '#E8F0FF', special: '#1A3358', specialText: '#E8F0FF', shape: 'pilula', font: 'sistema' },
];

export type KeyboardPrefs = { theme: string; height: KeyHeight; haptic: boolean; numberRow: boolean };
export const DEFAULT_KEYBOARD: KeyboardPrefs = { theme: 'noite', height: 'normal', haptic: true, numberRow: false };

/** Envia o tema para o teclado. A cor de destaque do NOTHING pinta a tecla Enter. */
export function applyKeyboardTheme(t: KeyboardTheme, prefs: KeyboardPrefs, accent: string): boolean {
  if (!Keyboard) return false;
  try {
    return Keyboard.setKeyboardTheme(JSON.stringify({
      bg: t.bg, key: t.key, keyText: t.keyText, special: t.special, specialText: t.specialText,
      accent: t.accent ?? accent, accentText: t.accentText ?? '#FFFFFF', border: t.border ?? '',
      shape: t.shape, font: t.font, height: prefs.height, haptic: prefs.haptic, numberRow: prefs.numberRow,
    }));
  } catch {
    return false;
  }
}
