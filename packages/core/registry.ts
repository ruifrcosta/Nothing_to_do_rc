import type React from 'react';
import { getLanguage } from './i18n/engine';

export type SearchResult = {
  id: string;
  moduleId: string;
  title: string;
  subtitle?: string;
  /** Ecrã e parâmetros a abrir quando o resultado é tocado. */
  screen: string;
  params?: Record<string, unknown>;
};

export type ScreenProps = { params: Record<string, any> };

export type ModuleDefinition = {
  id: string;
  title: string;
  /** Uma letra ou símbolo desenhado na grelha de pontos. */
  glyph: string;
  tagline: string;
  /** Ecrãs do módulo; "index" é o ecrã principal. */
  screens: Record<string, React.ComponentType<ScreenProps>>;
  /** Cartão opcional para a página inicial. */
  HomeCard?: React.ComponentType;
  /** Pesquisa global opcional. */
  search?: (query: string) => Promise<SearchResult[]>;
  /** Fontes de dados, mostradas na página "Fontes e licenças". */
  sources: { name: string; url: string; licence: string }[];
  order?: number;
  /** Módulo interno: fora do ecrã inicial, da gaveta e da pesquisa (por exemplo, o registo de APIs). */
  hidden?: boolean;
  /** English name and tagline (docs/I18N.md). title and tagline read them while the language is English. */
  en?: { title?: string; tagline?: string };
};

const modules = new Map<string, ModuleDefinition>();

/**
 * Regista um módulo. Um módulo novo é uma pasta em src/modules com um index.ts
 * que exporta a definição, mais uma linha em src/modules/index.ts.
 */
export function registerModule(def: ModuleDefinition) {
  if (modules.has(def.id)) throw new Error(`Módulo duplicado: ${def.id}`);
  // title and tagline follow the current language every time they are read (home, drawer, search, Recents).
  // Writing title or tagline later (an app that changes another module's entry) replaces the Portuguese text; the
  // English text is in entry.en and can be replaced the same way.
  const entry: ModuleDefinition = { ...def };
  const pt = { title: def.title, tagline: def.tagline };
  Object.defineProperty(entry, 'title', { enumerable: true, get: () => (getLanguage() === 'en' && entry.en?.title) || pt.title, set: (v: string) => { pt.title = v; } });
  Object.defineProperty(entry, 'tagline', { enumerable: true, get: () => (getLanguage() === 'en' && entry.en?.tagline) || pt.tagline, set: (v: string) => { pt.tagline = v; } });
  modules.set(def.id, entry);
}

const byOrder = (a: ModuleDefinition, b: ModuleDefinition) => (a.order ?? 99) - (b.order ?? 99);
/** Apps visíveis para o utilizador. */
export const getModules = () => [...modules.values()].filter((m) => !m.hidden).sort(byOrder);
export const getModule = (id: string) => modules.get(id);
/**
 * O módulo está neste pacote? Numa app autónoma só existem os módulos dela: antes de abrir um módulo de outra
 * app, confirmar com hasModule (scripts/verificar-autonomas.mjs aceita a navegação protegida assim).
 */
export const hasModule = (id: string) => modules.has(id);
