/**
 * Teclado do NOTHING: definições enviadas ao Android (com o módulo nativo simulado) e verificações estáticas
 * do código nativo: lista de palavras com licença, sem rede nem registo do que se escreve, texto sem travessões.
 * A lógica de escrita (disposições, toque, sugestões, correcção) é verificada na JVM: scripts/kotlin/check-keyboard.sh.
 */
import fs from 'fs';
import path from 'path';

const mockNative = {
  setKeyboardTheme: jest.fn((_json: string) => true),
  openKeyboardSettings: jest.fn(() => true),
  isKeyboardEnabled: jest.fn(() => true),
  isKeyboardSelected: jest.fn(() => false),
  showKeyboardPicker: jest.fn(() => true),
  getKeyboardState: jest.fn(() => ({ enabled: true, selected: true, learnedWords: 12, clips: 0, oneHanded: 'right', materialYou: true })),
  clearLearnedWords: jest.fn(() => true),
};
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockNative }));

// Lido depois de mockNative existir: o módulo pede o módulo nativo logo ao carregar.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const kb = require('../modules/ponto/keyboard') as typeof import('../modules/ponto/keyboard');
const { DEFAULT_KEYBOARD, KEYBOARD_THEMES, THEME_SYSTEM, applyKeyboard, keyboardPayload, keyboardState, normalizeKeyboardPrefs } = kb;

const root = path.join(__dirname, '..');
const kotlinDir = path.join(root, 'modules/ponto/android/src/main/java/expo/modules/ponto');
const keyboardSources = [
  ...fs.readdirSync(path.join(kotlinDir, 'keyboard')).map((f) => path.join(kotlinDir, 'keyboard', f)),
  path.join(kotlinDir, 'KeyboardService.kt'),
  path.join(kotlinDir, 'KeyboardModule.kt'),
];

describe('definições do teclado', () => {
  test('definições antigas ganham os campos novos', () => {
    const p = normalizeKeyboardPrefs({ theme: 'noite', height: 'alto', haptic: false, numberRow: true } as never);
    expect(p).toMatchObject({ theme: 'noite', height: 'alto', haptic: false, numberRow: true, suggestions: true, autoCorrect: true, clipboard: false, layout: 'pt' });
  });

  test('valores desconhecidos voltam ao padrão', () => {
    const p = normalizeKeyboardPrefs({ theme: 'nao-existe', layout: 'xx', height: 'gigante' } as never);
    expect(p.theme).toBe(DEFAULT_KEYBOARD.theme);
    expect(p.layout).toBe('pt');
    expect(p.height).toBe('normal');
  });

  test('por defeito segue o NOTHING com a cor de destaque', () => {
    const j = keyboardPayload(DEFAULT_KEYBOARD, '#E5322D');
    expect(j.themeMode).toBe('nothing');
    expect(j.accent).toBe('#E5322D');
    expect(j.bg).toBeUndefined();
    expect(j.clipboard).toBe(false);
  });

  test('tema de cores envia as cores e cores do sistema envia só o modo', () => {
    const t = KEYBOARD_THEMES.find((x) => x.id === 'contorno')!;
    const j = keyboardPayload({ ...DEFAULT_KEYBOARD, theme: t.id }, '#123456');
    expect(j).toMatchObject({ themeMode: 'tema', bg: t.bg, key: t.key, border: t.border, shape: 'contorno' });
    expect(keyboardPayload({ ...DEFAULT_KEYBOARD, theme: THEME_SYSTEM }, '#123456').themeMode).toBe('sistema');
  });

  test('applyKeyboard escreve JSON válido no módulo nativo', () => {
    expect(applyKeyboard({ ...DEFAULT_KEYBOARD, autoCorrect: false }, '#E5322D')).toBe(true);
    const sent = JSON.parse(mockNative.setKeyboardTheme.mock.calls[0][0]);
    expect(sent.autoCorrect).toBe(false);
    expect(sent.layout).toBe('pt');
  });

  test('definições novas: deslize, pontuação, barra, força da vibração e volume', () => {
    const j = keyboardPayload(DEFAULT_KEYBOARD, '#E5322D');
    expect(j).toMatchObject({ glide: true, glideTrail: true, learnPairs: true, smartPunct: true, autoPairs: false, toolbar: true, emojiSuggest: true, dotMatrix: true, hapticStrength: 'media', soundVolume: 'medio' });
    const p = normalizeKeyboardPrefs({ height: 'maximo', hapticStrength: 'brutal', soundVolume: 'alto' } as never);
    expect(p).toMatchObject({ height: 'maximo', hapticStrength: 'media', soundVolume: 'alto', glide: true });
    expect(normalizeKeyboardPrefs({ height: 'minimo' } as never).height).toBe('minimo');
  });

  test('estado do teclado vem do Android', () => {
    expect(keyboardState()).toMatchObject({ enabled: true, selected: true, learnedWords: 12, oneHanded: 'right' });
  });
});

describe('teclado nativo', () => {
  test('lista de palavras com créditos e licença, abaixo de 1 MB', () => {
    const file = path.join(root, 'modules/ponto/android/src/main/assets/teclado/pt.txt');
    const text = fs.readFileSync(file, 'utf8');
    expect(fs.statSync(file).size).toBeLessThan(1024 * 1024);
    expect(text.startsWith('# Lista de palavras do teclado do NOTHING')).toBe(true);
    expect(text).toContain('CC BY-SA 4.0');
    expect(text).toContain('hermitdave/FrequencyWords');
    const words = text.split('\n').filter((l) => l && !l.startsWith('#') && !l.startsWith('='));
    expect(words.length).toBeGreaterThan(40000);
    expect(words).toContain('acção');
    expect(words).not.toContain('nao');
  });

  test('o teclado não usa a rede nem regista texto', () => {
    for (const f of keyboardSources) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src).not.toMatch(/java\.net|HttpURLConnection|okhttp|android\.util\.Log|Log\.[dviwe]\(|println\(/i);
    }
  });

  test('palavras-passe e pedidos de não aprender são respeitados no código', () => {
    const editor = fs.readFileSync(path.join(kotlinDir, 'keyboard/Editor.kt'), 'utf8');
    for (const k of ['TEXT_VARIATION_PASSWORD', 'TEXT_VARIATION_VISIBLE_PASSWORD', 'TEXT_VARIATION_WEB_PASSWORD', 'NUMBER_VARIATION_PASSWORD', 'FLAG_NO_PERSONALIZED_LEARNING']) {
      expect(editor).toContain(k);
    }
    const service = fs.readFileSync(path.join(kotlinDir, 'KeyboardService.kt'), 'utf8');
    expect(service).toContain('profile.password');
    expect(service).toContain('IS_SENSITIVE');
  });

  test('texto sem travessões nem ponto médio', () => {
    const files = [...keyboardSources, path.join(root, 'modules/ponto/keyboard.ts'), path.join(root, 'launcher/apps/ponto/keyboardSettings.tsx'), path.join(root, 'docs/TECLADO.md')];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src).not.toMatch(/[\u2014\u00B7]/);
    }
  });
});
