/* Translator of the ui namespace (docs/I18N.md). Catalogues in pt.ts and en.ts. */
import { defineMessages } from '@nothing/core/i18n/engine';
import { useT } from '@nothing/core/i18n/react';
import { pt } from './pt';
import { en } from './en';

export const tUi = defineMessages('ui', pt, en);
/** tUi inside a component that must follow a language change without being remounted. */
export const useTUi = () => useT(tUi);
