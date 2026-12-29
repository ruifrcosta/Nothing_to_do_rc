import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** Estado do teclado devolvido pelo Android (KeyboardModule.kt, getKeyboardState). */
export type KeyboardState = {
  enabled: boolean;
  selected: boolean;
  learnedWords: number;
  clips: number;
  oneHanded: OneHanded;
  materialYou: boolean;
  /** Pares de palavras aprendidos (palavra seguinte). Versões antigas do Android não o mandam. */
  learnedPairs?: number;
  /** O índice da escrita por deslize já está pronto no teclado. */
  glideReady?: boolean;
};

/** Funções nativas do teclado do NOTHING (KeyboardModule.kt). Só existem na app Android instalada. */
export type KeyboardNative = {
  setKeyboardTheme(json: string): boolean;
  openKeyboardSettings(): boolean;
  isKeyboardEnabled(): boolean;
  isKeyboardSelected(): boolean;
  showKeyboardPicker(): boolean;
  getKeyboardState?(): KeyboardState;
  clearLearnedWords?(): boolean;
  clearClipboardHistory?(): boolean;
  setOneHanded?(mode: OneHanded): boolean;
};

export const Keyboard: KeyboardNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<KeyboardNative>('PontoKeyboard') : null;

export type KeyShape = 'arredondado' | 'quadrado' | 'pilula' | 'contorno';
export type KeyHeight = 'minimo' | 'compacto' | 'normal' | 'alto' | 'maximo';
export type HapticStrength = 'leve' | 'media' | 'forte';
export type SoundVolume = 'baixo' | 'medio' | 'alto';
export type KeyboardLayout = 'pt' | 'en';
export type OneHanded = 'off' | 'left' | 'right';

/** Cores e forma das teclas. O destaque (tecla Enter) segue a cor de destaque do NOTHING quando accent fica vazio. */
export type KeyboardTheme = {
  id: string; name: string; note: string;
  bg: string; key: string; keyText: string; special: string; specialText: string;
  accent?: string; accentText?: string; border?: string;
  shape: KeyShape; font: 'sistema' | 'ponto';
};

/** Temas que não são cores fixas: seguir o NOTHING (escuro ou claro) e as cores do sistema (Android 12 ou superior). */
export const THEME_NOTHING = 'nothing';
export const THEME_SYSTEM = 'sistema';

export const KEYBOARD_THEMES: KeyboardTheme[] = [
  { id: 'noite', name: 'Noite', note: 'Escuro, teclas suaves.', bg: '#0A0A0A', key: '#1E1E1E', keyText: '#F2F2EF', special: '#2C2C2C', specialText: '#F2F2EF', shape: 'arredondado', font: 'sistema' },
  { id: 'papel', name: 'Papel', note: 'Claro, como o resto do NOTHING.', bg: '#E4E4E0', key: '#FFFFFF', keyText: '#111111', special: '#CFCFCA', specialText: '#111111', shape: 'arredondado', font: 'sistema' },
  { id: 'ponto', name: 'Ponto', note: 'Preto puro e teclas em cápsula.', bg: '#000000', key: '#141414', keyText: '#F2F2EF', special: '#222222', specialText: '#F2F2EF', shape: 'pilula', font: 'ponto' },
  { id: 'contorno', name: 'Contorno', note: 'Só a linha fina de cada tecla.', bg: '#0A0A0A', key: '#0A0A0A', keyText: '#F2F2EF', special: '#2E2E2E', specialText: '#F2F2EF', border: '#3A3A3A', shape: 'contorno', font: 'sistema' },
  { id: 'contorno-claro', name: 'Contorno claro', note: 'Linha fina sobre fundo claro.', bg: '#EEEEEB', key: '#EEEEEB', keyText: '#111111', special: '#D6D6D2', specialText: '#111111', border: '#BDBDB8', shape: 'contorno', font: 'sistema' },
  { id: 'grafite', name: 'Grafite', note: 'Cinzento escuro e teclas quadradas.', bg: '#1A1B1E', key: '#2A2C30', keyText: '#E6E7E9', special: '#3A3D42', specialText: '#E6E7E9', shape: 'quadrado', font: 'sistema' },
  { id: 'areia', name: 'Areia', note: 'Tons quentes e claros.', bg: '#EFE6D6', key: '#FBF6EC', keyText: '#3B2F1E', special: '#DCCCB0', specialText: '#3B2F1E', shape: 'arredondado', font: 'sistema' },
  { id: 'oceano', name: 'Oceano', note: 'Azul profundo.', bg: '#06101F', key: '#10223D', keyText: '#E8F0FF', special: '#1A3358', specialText: '#E8F0FF', shape: 'pilula', font: 'sistema' },
];

export type KeyboardPrefs = {
  /** 'nothing', 'sistema' ou o id de um tema de KEYBOARD_THEMES. */
  theme: string;
  height: KeyHeight;
  haptic: boolean;
  sound: boolean;
  preview: boolean;
  numberRow: boolean;
  layout: KeyboardLayout;
  suggestions: boolean;
  autoCorrect: boolean;
  autoCaps: boolean;
  doubleSpace: boolean;
  learn: boolean;
  clipboard: boolean;
  spaceCursor: boolean;
  deleteSwipe: boolean;
  /** Escrita por deslize: passar o dedo pelas letras sem levantar. */
  glide: boolean;
  /** Rasto do dedo ao deslizar. */
  glideTrail: boolean;
  /** Aprender a palavra que costuma vir a seguir (pares de palavras). */
  learnPairs: boolean;
  /** Sem espaço antes de , . ! ? ; : e com espaço depois. */
  smartPunct: boolean;
  /** Fechar aspas e parênteses sozinho. */
  autoPairs: boolean;
  /** Barra de ferramentas por cima das sugestões. */
  toolbar: boolean;
  /** Emojis sugeridos para algumas palavras. */
  emojiSuggest: boolean;
  /** Letra matricial no espaço e na faixa de sugestões. */
  dotMatrix: boolean;
  hapticStrength: HapticStrength;
  soundVolume: SoundVolume;
};

export const DEFAULT_KEYBOARD: KeyboardPrefs = {
  theme: THEME_NOTHING, height: 'normal', haptic: true, sound: false, preview: true, numberRow: false, layout: 'pt',
  suggestions: true, autoCorrect: true, autoCaps: true, doubleSpace: true, learn: true, clipboard: false,
  spaceCursor: true, deleteSwipe: true,
  glide: true, glideTrail: true, learnPairs: true, smartPunct: true, autoPairs: false, toolbar: true,
  emojiSuggest: true, dotMatrix: true, hapticStrength: 'media', soundVolume: 'medio',
};

export const KEY_HEIGHTS: KeyHeight[] = ['minimo', 'compacto', 'normal', 'alto', 'maximo'];
const HAPTICS: HapticStrength[] = ['leve', 'media', 'forte'];
const VOLUMES: SoundVolume[] = ['baixo', 'medio', 'alto'];

/** Junta definições guardadas (de versões antigas, sem os campos novos) com os valores por defeito. */
export function normalizeKeyboardPrefs(p: Partial<KeyboardPrefs> | null | undefined): KeyboardPrefs {
  const out: KeyboardPrefs = { ...DEFAULT_KEYBOARD, ...(p ?? {}) };
  if (out.layout !== 'pt' && out.layout !== 'en') out.layout = 'pt';
  if (!KEY_HEIGHTS.includes(out.height)) out.height = 'normal';
  if (!HAPTICS.includes(out.hapticStrength)) out.hapticStrength = 'media';
  if (!VOLUMES.includes(out.soundVolume)) out.soundVolume = 'medio';
  const known = out.theme === THEME_NOTHING || out.theme === THEME_SYSTEM || KEYBOARD_THEMES.some((t) => t.id === out.theme);
  if (!known) out.theme = THEME_NOTHING;
  return out;
}

/** JSON lido pelo teclado (KbSettings e Palette em modules/ponto/android/.../keyboard/KeyboardPrefs.kt). */
export function keyboardPayload(prefs: KeyboardPrefs, accent: string): Record<string, string | boolean> {
  const p = normalizeKeyboardPrefs(prefs);
  const t = KEYBOARD_THEMES.find((x) => x.id === p.theme);
  const base: Record<string, string | boolean> = {
    themeMode: t ? 'tema' : p.theme === THEME_SYSTEM ? 'sistema' : 'nothing',
    accent: t?.accent ?? accent, accentText: t?.accentText ?? '#FFFFFF',
    shape: t?.shape ?? 'arredondado', font: t?.font ?? 'sistema',
    height: p.height, haptic: p.haptic, sound: p.sound, preview: p.preview, numberRow: p.numberRow, layout: p.layout,
    suggestions: p.suggestions, autoCorrect: p.autoCorrect, autoCaps: p.autoCaps, doubleSpace: p.doubleSpace,
    learn: p.learn, clipboard: p.clipboard, spaceCursor: p.spaceCursor, deleteSwipe: p.deleteSwipe,
    glide: p.glide, glideTrail: p.glideTrail, learnPairs: p.learnPairs, smartPunct: p.smartPunct, autoPairs: p.autoPairs,
    toolbar: p.toolbar, emojiSuggest: p.emojiSuggest, dotMatrix: p.dotMatrix, hapticStrength: p.hapticStrength, soundVolume: p.soundVolume,
  };
  if (t) Object.assign(base, { bg: t.bg, key: t.key, keyText: t.keyText, special: t.special, specialText: t.specialText, border: t.border ?? '' });
  return base;
}

/** Envia as definições para o teclado. Volta a ser chamada quando a cor de destaque do NOTHING muda. */
export function applyKeyboard(prefs: KeyboardPrefs, accent: string): boolean {
  if (!Keyboard) return false;
  try {
    return Keyboard.setKeyboardTheme(JSON.stringify(keyboardPayload(prefs, accent)));
  } catch {
    return false;
  }
}

/** Compatibilidade: aplica um tema de cores com as restantes definições. */
export function applyKeyboardTheme(t: KeyboardTheme, prefs: KeyboardPrefs, accent: string): boolean {
  return applyKeyboard({ ...normalizeKeyboardPrefs(prefs), theme: t.id }, accent);
}

export function keyboardState(): KeyboardState {
  const fallback: KeyboardState = { enabled: false, selected: false, learnedWords: 0, clips: 0, oneHanded: 'off', materialYou: false };
  if (!Keyboard) return fallback;
  try {
    if (Keyboard.getKeyboardState) return { ...fallback, ...Keyboard.getKeyboardState() };
    return { ...fallback, enabled: !!Keyboard.isKeyboardEnabled(), selected: !!Keyboard.isKeyboardSelected() };
  } catch {
    return fallback;
  }
}
