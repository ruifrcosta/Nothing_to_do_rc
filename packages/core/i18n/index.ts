/*
 * Languages of the NOTHING: Portuguese (Angola, default) and English, with "follow the phone's language".
 * Engine in engine.ts, dates and numbers in format.ts, stored choice and phone language in locale.ts, hooks in
 * react.tsx, shared words (namespace comum) in comum.ts. Each layer keeps its own catalogue next to its code
 * (packages/ui/i18n, packages/services/setup/i18n, launcher/i18n, apps/<id>/i18n), so a standalone app only
 * carries its own text. Rules in docs/I18N.md.
 */
export * from './engine';
export * from './format';
export { LANGUAGE_KEY, deviceLocaleTag, setLanguagePref, startI18n } from './locale';
export { LanguageRemount, useLanguage, useLanguagePref, useT } from './react';
export { tComum } from './comum';
