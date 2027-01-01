/* i18n engine: language choice, fallback, interpolation, plurals and Intl formatting (packages/core/i18n). */
import {
  applyDeviceLanguage, applyLanguagePref, defineMessages, extraKeys, format, getLanguage, getLocaleTag, interpolate,
  languageOfTag, missingKeys, normalizePref, placeholders, pluralCategory, resolveLanguage, subscribeLanguage, translate,
} from '@nothing/core/i18n/engine';
import { capitalMonths, formatAgo, formatCurrency, formatDate, formatList, formatLongDay, formatNumber, formatPercent, formatTime } from '@nothing/core/i18n/format';
import { LANGUAGE_KEY, setLanguagePref, startI18n } from '@nothing/core/i18n/locale';
import AsyncStorage from '@react-native-async-storage/async-storage';

afterEach(() => { applyLanguagePref('pt'); applyDeviceLanguage('pt'); });

describe('language choice', () => {
  test('phone tags map to a language, anything but English to Portuguese', () => {
    expect(languageOfTag('en_GB')).toBe('en');
    expect(languageOfTag('en-US')).toBe('en');
    expect(languageOfTag('EN')).toBe('en');
    expect(languageOfTag('pt_AO')).toBe('pt');
    expect(languageOfTag('fr-FR')).toBe('pt');
    expect(languageOfTag(null)).toBe('pt');
    expect(languageOfTag('eng')).toBe('pt');
  });
  test('system follows the phone; an explicit choice wins', () => {
    expect(resolveLanguage('system', 'en')).toBe('en');
    expect(resolveLanguage('pt', 'en')).toBe('pt');
    expect(resolveLanguage('en', 'pt')).toBe('en');
  });
  test('stored values are checked; Portuguese is the default', () => {
    expect(normalizePref('en')).toBe('en');
    expect(normalizePref('system')).toBe('system');
    expect(normalizePref('fr')).toBe('pt');
    expect(normalizePref(null)).toBe('pt');
  });
  test('a change notifies listeners at once (no restart)', () => {
    const seen: string[] = [];
    const off = subscribeLanguage(() => seen.push(getLanguage()));
    applyLanguagePref('en');
    applyLanguagePref('system');
    applyDeviceLanguage('en');
    off();
    applyLanguagePref('pt');
    expect(seen).toEqual(['en', 'pt', 'en']);
  });
  test('locale tags for Intl', () => {
    expect(getLocaleTag('pt')).toBe('pt-AO');
    expect(getLocaleTag('en')).toBe('en-GB');
  });
  test('the choice is stored and read back', async () => {
    await setLanguagePref('en');
    expect(getLanguage()).toBe('en');
    expect(JSON.parse((await AsyncStorage.getItem('nothing:' + LANGUAGE_KEY)) as string)).toBe('en');
    applyLanguagePref('pt');
    await startI18n();
    expect(getLanguage()).toBe('en');
  });
});

describe('messages', () => {
  const t = defineMessages('teste', {
    'a.ola': 'Olá, {nome}',
    'a.ficheiros': { zero: 'Nenhum ficheiro', one: '{count} ficheiro', other: '{count} ficheiros' },
    'a.apps': { one: '{count} app', other: '{count} apps' },
    'a.so_pt': 'Só em português',
  }, {
    'a.ola': 'Hello, {nome}',
    'a.ficheiros': { zero: 'No files', one: '{count} file', other: '{count} files' },
    'a.apps': { one: '{count} app', other: '{count} apps' },
  });

  test('interpolation keeps unknown names visible', () => {
    expect(interpolate('Passo {n} de {total}', { n: 2, total: 9 })).toBe('Passo 2 de 9');
    expect(interpolate('Olá, {nome}', {})).toBe('Olá, {nome}');
    expect(interpolate('Sem variáveis')).toBe('Sem variáveis');
  });
  test('current language and fallback to pt', () => {
    expect(t('a.ola', { nome: 'Rui' })).toBe('Olá, Rui');
    applyLanguagePref('en');
    expect(t('a.ola', { nome: 'Rui' })).toBe('Hello, Rui');
    expect(t('a.so_pt')).toBe('Só em português');
    expect(t.in('pt', 'a.ola', { nome: 'Ana' })).toBe('Olá, Ana');
  });
  test('unknown namespace or key returns the key', () => {
    expect(translate('nada', 'x.y')).toBe('x.y');
    expect(translate('teste', 'x.y')).toBe('x.y');
  });
  test('plurals: European Portuguese counts 0 as plural', () => {
    expect(pluralCategory(0, 'pt')).toBe('other');
    expect(pluralCategory(1, 'pt')).toBe('one');
    expect(pluralCategory(2, 'pt')).toBe('other');
    expect(t('a.apps', { count: 0 })).toBe('0 apps');
    expect(t('a.apps', { count: 1 })).toBe('1 app');
    expect(t('a.ficheiros', { count: 0 })).toBe('Nenhum ficheiro');
    expect(t('a.ficheiros', { count: 3 })).toBe('3 ficheiros');
    applyLanguagePref('en');
    expect(t('a.ficheiros', { count: 1 })).toBe('1 file');
    expect(t('a.ficheiros', { count: 0 })).toBe('No files');
  });
  test('plural without a category falls back to other; without PluralRules to one and other', () => {
    expect(format({ one: 'um', other: 'vários' }, { count: 1000000 }, 'pt')).toBe('vários');
    const PR = Intl.PluralRules;
    (Intl as { PluralRules?: unknown }).PluralRules = undefined;
    try {
      jest.isolateModules(() => {
        const e = require('@nothing/core/i18n/engine');
        expect(e.pluralCategory(1, 'pt')).toBe('one');
        expect(e.pluralCategory(0, 'pt')).toBe('other');
      });
    } finally { (Intl as { PluralRules?: unknown }).PluralRules = PR; }
  });
  test('missing and extra keys are reported', () => {
    expect(missingKeys('teste')).toEqual(['a.so_pt']);
    expect(extraKeys('teste')).toEqual([]);
    expect(placeholders({ one: '{count} x', other: '{count} y {z}' })).toEqual(['count', 'z']);
  });
});

describe('formatting', () => {
  const d = new Date(2027, 0, 1, 13, 5);
  test('dates: months with a capital in Portuguese (spelling before 1990)', () => {
    expect(formatDate(d, { day: 'numeric', month: 'long', year: 'numeric' }, 'pt')).toBe('1 de Janeiro de 2027');
    expect(formatDate(d, { day: 'numeric', month: 'long', year: 'numeric' }, 'en')).toBe('1 January 2027');
    expect(formatLongDay(d, 'pt')).toBe('Sexta-feira, 1 de Janeiro');
    expect(formatLongDay(d, 'en')).toBe('Friday 1 January');
    expect(capitalMonths('3 de março e 4 de mar.')).toBe('3 de Março e 4 de Mar.');
    expect(capitalMonths('marçano')).toBe('marçano');
  });
  test('times on the 24-hour clock', () => {
    expect(formatTime(d, 'pt')).toBe('13:05');
    expect(formatTime(d, 'en')).toBe('13:05');
  });
  test('numbers and kwanzas', () => {
    expect(formatNumber(1234567.5, { maximumFractionDigits: 1 }, 'pt')).toBe('1234567,5'.replace('1234567', '1\u00a0234\u00a0567'));
    expect(formatNumber(1234.5, { maximumFractionDigits: 1 }, 'en')).toBe('1,234.5');
    expect(formatCurrency(1234.5, 'AOA', 2, 'pt')).toBe('1\u00a0234,50\u00a0Kz');
    expect(formatCurrency(1234.5, 'AOA', 2, 'en')).toBe('Kz\u00a01,234.50');
    expect(formatCurrency(1500, 'AOA', 0, 'en')).toBe('Kz\u00a01,500');
    expect(formatPercent(0.42, 0, 'en')).toBe('42%');
    expect(formatNumber(NaN)).toBe('');
  });
  test('lists and time ago', () => {
    expect(formatList(['a', 'b', 'c'], 'pt')).toBe('a, b e c');
    expect(formatList(['a', 'b'], 'en')).toBe('a and b');
    expect(formatList(['a'], 'en')).toBe('a');
    const now = Date.UTC(2027, 0, 1, 12);
    expect(formatAgo(now - 30_000, now, 'pt')).toBe('agora');
    expect(formatAgo(now - 5 * 60_000, now, 'en')).toBe('5 min ago');
    expect(formatAgo(now - 3 * 3_600_000, now, 'pt')).toBe('há 3 h');
  });
  test('without Intl the shapes stay readable', () => {
    const DTF = Intl.DateTimeFormat;
    const NF = Intl.NumberFormat;
    (Intl as { DateTimeFormat?: unknown }).DateTimeFormat = function () { throw new Error('no Intl'); };
    (Intl as { NumberFormat?: unknown }).NumberFormat = function () { throw new Error('no Intl'); };
    try {
      jest.isolateModules(() => {
        const f = require('@nothing/core/i18n/format');
        expect(f.formatDate(d, { day: 'numeric', month: 'long' }, 'pt')).toBe('1 de Janeiro');
        expect(f.formatDate(d, { day: 'numeric', month: 'long' }, 'en')).toBe('1 January');
        expect(f.formatCurrency(1234.5, 'AOA', 2, 'pt')).toBe('1\u00a0234,50\u00a0Kz');
        expect(f.formatCurrency(1234.5, 'AOA', 2, 'en')).toBe('Kz\u00a01,234.50');
        expect(f.formatTime(d, 'en')).toBe('13:05');
      });
    } finally {
      (Intl as { DateTimeFormat?: unknown }).DateTimeFormat = DTF;
      (Intl as { NumberFormat?: unknown }).NumberFormat = NF;
    }
  });
});

describe('module registry', () => {
  test('title and tagline follow the language and can be replaced later', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { registerModule, getModule } = require('@nothing/core/registry') as typeof import('@nothing/core/registry');
    registerModule({ id: 'i18n-test', title: 'Saúde', tagline: 'Resumo', en: { title: 'Health', tagline: 'Summary' }, screens: {} } as never);
    const m = getModule('i18n-test')!;
    expect([m.title, m.tagline]).toEqual(['Saúde', 'Resumo']);
    applyLanguagePref('en');
    expect([m.title, m.tagline]).toEqual(['Health', 'Summary']);
    m.tagline = 'Saúde Hoje';
    m.en = { ...m.en, tagline: 'Health Today' };
    expect(m.tagline).toBe('Health Today');
    applyLanguagePref('pt');
    expect(m.tagline).toBe('Saúde Hoje');
  });
});
