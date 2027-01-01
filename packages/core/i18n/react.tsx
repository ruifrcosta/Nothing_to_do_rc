/*
 * React side of the i18n: hooks that re-render when the language changes, and the remount used by the root so
 * text read with the plain t() (lists built while drawing, labels in helpers) also changes without a restart.
 */
import React, { useSyncExternalStore } from 'react';
import { getLanguage, getLanguagePref, subscribeLanguage, type Language, type LanguagePref, type Translator } from './engine';

/** Current language; the component draws again when it changes. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
}

/** What the person chose (pt, en or system), for the language pickers. */
export function useLanguagePref(): LanguagePref {
  return useSyncExternalStore(subscribeLanguage, getLanguagePref, getLanguagePref);
}

/**
 * A namespace's translator inside a component: same function, but the component follows language changes.
 *   const t = useT(tSetup);
 */
export function useT<K extends string>(t: Translator<K>): Translator<K> {
  useLanguage();
  return t;
}

/**
 * Draws its children again from scratch when the language changes. The root wraps the screens with it, so
 * memoised screens and text built outside hooks follow the change. Navigation, theme and the player live above
 * it and keep their state.
 */
export function LanguageRemount({ children }: { children: React.ReactNode }) {
  const lang = useLanguage();
  return <React.Fragment key={lang}>{children}</React.Fragment>;
}
