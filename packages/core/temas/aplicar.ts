import * as kb from '@nothing/native/keyboard';
import { load } from '../storage';
import type { Modo, Tema } from './modelo';
import { coresTeclado, juntarCoresTeclado } from './teclado';
import { paletaDe } from './tokens';

/**
 * Envia as cores do tema ao teclado do NOTHING, pela ponte que já existe (setKeyboardTheme). Só muda as cores
 * quando o tema do teclado é "Seguir o NOTHING"; um tema de teclado escolhido à mão fica como está.
 * As restantes definições (altura, vibração, sugestões) vêm das guardadas em "keyboard:prefs".
 */
export async function sincronizarTeclado(t: Tema, modo: Modo): Promise<boolean> {
  const native = kb.Keyboard;
  if (!native || typeof kb.keyboardPayload !== 'function') return false;
  try {
    const saved = await load<Partial<kb.KeyboardPrefs>>('keyboard:prefs', kb.DEFAULT_KEYBOARD);
    const prefs = kb.normalizeKeyboardPrefs(saved);
    const payload = juntarCoresTeclado(kb.keyboardPayload(prefs, paletaDe(t, modo).accent), coresTeclado(t, modo));
    return !!native.setKeyboardTheme(JSON.stringify(payload));
  } catch {
    return false;
  }
}
