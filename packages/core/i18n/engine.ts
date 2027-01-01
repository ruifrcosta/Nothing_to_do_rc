/*
 * i18n engine: message catalogues by namespace, the current language, interpolation and plurals.
 * Pure logic with no React and no native modules, tested in __tests__/i18n.test.ts. Rules for adding text in
 * docs/I18N.md.
 *
 * Portuguese (pt, Angola, spelling before the 1990 agreement) is the source language: every key exists in pt.
 * English (en, British) may miss a key while a translation is pending; t() then falls back to pt and the
 * catalogue test lists the key.
 */

export type Language = 'pt' | 'en';
/** What the person chose: a language, or follow the phone. */
export type LanguagePref = Language | 'system';
export const LANGUAGES: readonly Language[] = ['pt', 'en'];
export const DEFAULT_LANGUAGE: Language = 'pt';

/** Plural forms, picked with Intl.PluralRules (CLDR categories). zero is used for 0 when present. */
export type Plural = { zero?: string; one: string; two?: string; few?: string; many?: string; other: string };
export type Message = string | Plural;
export type Catalogue = Record<string, Message>;
export type Vars = Record<string, string | number | boolean | null | undefined>;

/** Locale tags handed to Intl. pt follows Angola; en is British English. */
export const LOCALE_TAG: Record<Language, string> = { pt: 'pt-AO', en: 'en-GB' };
/**
 * Plural rules: Angolan Portuguese follows the European rule (0 is plural, "0 ficheiros"); CLDR files pt-AO
 * under the Brazilian rule, where 0 and 1,5 are singular, so pt-PT is used for plurals only.
 */
const PLURAL_TAG: Record<Language, string> = { pt: 'pt-PT', en: 'en-GB' };

// ---- current language

let pref: LanguagePref = DEFAULT_LANGUAGE;
let device: Language = DEFAULT_LANGUAGE;
let current: Language = DEFAULT_LANGUAGE;
const listeners = new Set<() => void>();

/** Language of a locale tag from the phone or the browser (pt_AO, en-US, fr): English for en, Portuguese otherwise. */
export function languageOfTag(tag: string | null | undefined): Language {
  const t = (tag ?? '').toLowerCase().replace('_', '-');
  return t === 'en' || t.startsWith('en-') ? 'en' : 'pt';
}

export function resolveLanguage(p: LanguagePref, deviceLanguage: Language): Language {
  return p === 'system' ? deviceLanguage : p;
}

export function normalizePref(raw: unknown): LanguagePref {
  return raw === 'pt' || raw === 'en' || raw === 'system' ? raw : DEFAULT_LANGUAGE;
}

function notify(): void {
  listeners.forEach((f) => { try { f(); } catch {} });
}

export function getLanguage(): Language { return current; }
export function getLanguagePref(): LanguagePref { return pref; }
export function getDeviceLanguage(): Language { return device; }
export function getLocaleTag(lang: Language = current): string { return LOCALE_TAG[lang]; }

/** Sets the choice in memory and notifies the screens (storing it is in locale.ts). */
export function applyLanguagePref(p: LanguagePref): void {
  pref = normalizePref(p);
  current = resolveLanguage(pref, device);
  notify();
}

/** The phone's language changed (read again when the app comes back to the front). */
export function applyDeviceLanguage(lang: Language): void {
  if (lang === device) return;
  device = lang;
  const next = resolveLanguage(pref, device);
  const changed = next !== current;
  current = next;
  if (changed || pref === 'system') notify();
}

export function subscribeLanguage(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// ---- plurals and interpolation

const pluralCache = new Map<Language, Intl.PluralRules | null>();

/** CLDR plural category. Hermes builds without Intl.PluralRules fall back to the rules of pt-PT and en. */
export function pluralCategory(n: number, lang: Language = current): Intl.LDMLPluralRule {
  let pr = pluralCache.get(lang);
  if (pr === undefined) {
    try { pr = typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function' ? new Intl.PluralRules(PLURAL_TAG[lang]) : null; } catch { pr = null; }
    pluralCache.set(lang, pr);
  }
  if (pr) { try { return pr.select(n); } catch {} }
  return Math.abs(n) === 1 ? 'one' : 'other';
}

function pickPlural(m: Plural, count: number, lang: Language): string {
  if (count === 0 && m.zero != null) return m.zero;
  const cat = pluralCategory(count, lang);
  return (m as Record<string, string | undefined>)[cat] ?? m.other;
}

/** Replaces {name} with vars.name. Unknown names stay visible, so a missing variable is easy to spot. */
export function interpolate(text: string, vars?: Vars): string {
  if (!vars || text.indexOf('{') < 0) return text;
  return text.replace(/\{(\w+)\}/g, (all, name: string) => {
    const v = vars[name];
    return v === undefined || v === null ? all : String(v);
  });
}

/** Text of a message for a language: plural by vars.count, then interpolation. */
export function format(m: Message, vars: Vars | undefined, lang: Language): string {
  if (typeof m === 'string') return interpolate(m, vars);
  const count = typeof vars?.count === 'number' ? vars.count : Number(vars?.count ?? 0);
  return interpolate(pickPlural(m, Number.isFinite(count) ? count : 0, lang), vars);
}

// ---- catalogues

export type NamespaceMessages = { pt: Catalogue; en: Partial<Catalogue> };
const registry = new Map<string, NamespaceMessages>();

/** Every namespace loaded in this bundle (the catalogue test reads them). */
export function namespaces(): ReadonlyMap<string, NamespaceMessages> { return registry; }

/** Text for a key, in the current language, with pt as the fallback and the key itself as the last resort. */
export function translate(ns: string, key: string, vars?: Vars, lang: Language = current): string {
  const cat = registry.get(ns);
  if (!cat) return key;
  const m = (lang === 'en' ? cat.en[key] : undefined) ?? cat.pt[key];
  return m === undefined ? key : format(m, vars, lang);
}

/** Keys of a namespace that have no English text yet. */
export function missingKeys(ns: string): string[] {
  const cat = registry.get(ns);
  if (!cat) return [];
  return Object.keys(cat.pt).filter((k) => cat.en[k] === undefined);
}

/** Keys in en that pt does not have (left behind after a rename). */
export function extraKeys(ns: string): string[] {
  const cat = registry.get(ns);
  if (!cat) return [];
  return Object.keys(cat.en).filter((k) => cat.pt[k] === undefined);
}

/** Placeholders a message uses, in all its forms. */
export function placeholders(m: Message | undefined): string[] {
  if (m === undefined) return [];
  const texts = typeof m === 'string' ? [m] : Object.values(m).filter((x): x is string => typeof x === 'string');
  const out = new Set<string>();
  for (const t of texts) for (const x of t.matchAll(/\{(\w+)\}/g)) out.add(x[1]);
  return [...out].sort();
}

export type Translator<K extends string> = {
  (key: K, vars?: Vars): string;
  /** The same key in a given language (the agent's prompt, a text the person reads in both). */
  in: (lang: Language, key: K, vars?: Vars) => string;
  readonly namespace: string;
};

/**
 * Registers a namespace and returns its translator. Keys are typed from the Portuguese catalogue, so a key that
 * does not exist is a compile error; en may miss keys (they fall back to pt) but may not add unknown ones.
 *
 *   const t = defineMessages('setup', pt, en);
 *   t('wizard.step', { n: 2, total: 9 })
 */
export function defineMessages<const P extends Catalogue>(ns: string, pt: P, en: Partial<Record<keyof P & string, Message>>): Translator<keyof P & string> {
  registry.set(ns, { pt, en: en as Partial<Catalogue> });
  const fn = ((key: string, vars?: Vars) => translate(ns, key, vars)) as Translator<keyof P & string>;
  (fn as { in: Translator<string>['in'] }).in = (lang, key, vars) => translate(ns, key, vars, lang);
  Object.defineProperty(fn, 'namespace', { value: ns });
  return fn;
}
