/*
 * The language the person chose, kept with the existing storage (packages/core/storage.ts, key i18n:lingua), and
 * the phone's language, read from the native side. The launcher and each standalone app keep their own choice.
 * The choice is also handed to the Android side (Ponto.setAppLanguage) so notifications, the keyboard and the
 * services written in Kotlin use the same language (docs/I18N.md, Android).
 */
import { AppState, I18nManager, NativeModules, Platform } from 'react-native';
import { Ponto } from '@nothing/native';
import { load, save } from '../storage';
import { applyDeviceLanguage, applyLanguagePref, getLanguage, languageOfTag, normalizePref, type LanguagePref } from './engine';

export const LANGUAGE_KEY = 'i18n:lingua';

/** Locale tag of the phone (en_GB, pt_AO) or of the browser in the web preview. */
export function deviceLocaleTag(): string | null {
  try {
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      return nav?.languages?.[0] ?? nav?.language ?? null;
    }
    const c = (I18nManager as unknown as { getConstants?: () => { localeIdentifier?: string } }).getConstants?.();
    if (c?.localeIdentifier) return c.localeIdentifier;
    const legacy = (NativeModules as { I18nManager?: { localeIdentifier?: string } }).I18nManager?.localeIdentifier;
    if (legacy) return legacy;
    if (Platform.OS === 'ios') {
      const s = (NativeModules as { SettingsManager?: { settings?: { AppleLocale?: string; AppleLanguages?: string[] } } }).SettingsManager?.settings;
      return s?.AppleLocale ?? s?.AppleLanguages?.[0] ?? null;
    }
    return Intl.DateTimeFormat().resolvedOptions().locale ?? null;
  } catch {
    return null;
  }
}

function pushToNative(): void {
  try { Ponto?.setAppLanguage?.(getLanguage()); } catch {}
}

let started: Promise<void> | null = null;

/** Reads the stored choice and the phone's language once per process; called by the root of the app. */
export function startI18n(): Promise<void> {
  if (started) return started;
  applyDeviceLanguage(languageOfTag(deviceLocaleTag()));
  started = load<unknown>(LANGUAGE_KEY, null).then((raw) => {
    if (raw !== null) applyLanguagePref(normalizePref(raw));
    pushToNative();
  }).catch(() => {});
  // The phone's language can change while the app is in the background.
  try {
    AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      applyDeviceLanguage(languageOfTag(deviceLocaleTag()));
      pushToNative();
    });
  } catch {}
  return started;
}

/** Stores and applies the choice; the screens change at once, without a restart. */
export async function setLanguagePref(p: LanguagePref): Promise<void> {
  applyLanguagePref(p);
  pushToNative();
  await save(LANGUAGE_KEY, normalizePref(p));
}
