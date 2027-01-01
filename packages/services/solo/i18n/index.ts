/* Translator of the solo namespace (docs/I18N.md). Catalogues in pt.ts and en.ts. */
import { defineMessages } from '@nothing/core/i18n/engine';
import { useT } from '@nothing/core/i18n/react';
import { pt } from './pt';
import { en } from './en';

export const tSolo = defineMessages('solo', pt, en);
/** tSolo inside a component that must follow a language change without being remounted. */
export const useTSolo = () => useT(tSolo);
