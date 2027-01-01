import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { load, save } from './storage';
import { TEMA_ORIGEM, temaPorId } from './temas/catalogo';
import { normHex, parseHex } from './temas/cor';
import { comDestaque, type Estilo, type Familia, type Icones, type Modo, type Movimento, type Paleta, type Superficie, type Tema } from './temas/modelo';
import { PREFIXO_PERSONALIZADO, comAjustes, normalizarAjustes, resolverEspec, type EspecPersonalizado, type TemaPersonalizado } from './temas/personalizado';
import { LETRA_BASE, comLetra, mesmaLetra, normalizarLetra, type Letra } from './temas/letra';
import { paletaDe, tokensDe, type Tokens } from './temas/tokens';
import { definirTemaActual } from './temas/estado';
import { sincronizarTeclado } from './temas/aplicar';

/*
 * Tema do NOTHING: um estilo completo (packages/core/temas) com paleta clara e escura, letras, forma, densidade,
 * ícones, superfícies e movimento. Lido pelo launcher e pelas apps autónomas (cada uma com a sua cópia guardada),
 * enviado ao teclado sempre que muda e, a pedido, aplicado ao telefone (launcher/systemTheme.tsx).
 */

const origem = temaPorId(TEMA_ORIGEM)!;
const tkOrigem = tokensDe(origem, StyleSheet.hairlineWidth);

type PaletaCompat = Paleta & { radius: number; dot?: string };

/**
 * Paletas do tema activo (claro e escuro). Continua a chamar-se `palettes` para quem já a usava; o ThemeProvider
 * actualiza-a quando o tema muda, por isso deve ser lida no momento de desenhar.
 */
export const palettes: { light: PaletaCompat; dark: PaletaCompat } = {
  light: { ...origem.claro, radius: 22, dot: tkOrigem.dot },
  dark: { ...origem.escuro, radius: 22, dot: tkOrigem.dot },
};

export type Theme = Paleta & Tokens & {
  /**
   * Fundo sempre opaco para folhas, diálogos, menus e painéis. Sobre a imagem de fundo do início, bg fica
   * transparente para a imagem se ver; tudo o que se abre por cima tem de usar solid para ser legível.
   */
  solid: string;
  /**
   * O texto está desenhado directamente sobre a imagem de fundo do início (sem cartão por baixo). T, Dot, Etiqueta
   * e o relógio juntam-lhe uma sombra na cor `sombra`, para se lerem sobre qualquer imagem. Tudo o que é opaco
   * (folhas, diálogos, gaveta, pastas) usa `Opaco`, que desliga isto e torna bg igual a solid.
   */
  sobreImagem?: boolean;
  /** Cor da sombra do texto sobre a imagem: escura para tinta clara, clara para tinta escura. */
  sombra?: string;
  mode: Modo;
  /** Raio de origem dos cartões grandes (compatibilidade). */
  radius: number;
  styleId: string;
  family: Familia;
  icons: Icones;
  surface: Superficie;
  motion: Movimento;
  /** Cor de partida viva para o Android tirar as cores do sistema do fundo (Material You). */
  seed: string;
};
export type ThemePref = 'system' | 'light' | 'dark';
export const ACCENTS = { vermelho: '#E5322D', laranja: '#EE6A1F', verde: '#1E9A5A', azul: '#2F6BEA', violeta: '#7A4FE0', amarelo: '#D9A21B', rosa: '#E0457B', ciano: '#1BA3B8', areia: '#B08D57', grafite: '#9CA3AF', coral: '#F2664B', turquesa: '#14A89A', terracota: '#C1623F', indigo: '#4C55C9', lima: '#8DBF2E', menta: '#3CC8A0' } as const;
export type AccentName = keyof typeof ACCENTS;

/** Cor nomeada mais próxima de uma cor qualquer (para o código antigo que só conhece os nomes). */
export function nearestNamedAccent(hex: string): AccentName {
  const c = parseHex(hex);
  if (!c) return 'vermelho';
  let best: AccentName = 'vermelho';
  let d = Infinity;
  for (const [k, v] of Object.entries(ACCENTS) as [AccentName, string][]) {
    const x = parseHex(v)!;
    const e = (x[0] - c[0]) ** 2 + (x[1] - c[1]) ** 2 + (x[2] - c[2]) ** 2;
    if (e < d) { d = e; best = k; }
  }
  return best;
}

/** Permite aos temas prontos e ao assistente mudar o tema fora dos componentes. */
export const themeControl: {
  setPref?: (p: ThemePref) => void;
  setAccent?: (a: AccentName) => void;
  setAccentHex?: (hex: string | null) => void;
  setStyle?: (id: string) => void;
  setLetra?: (l: Letra) => void;
  setAjustes?: (a: Partial<Estilo>) => void;
} = {};

/** Constrói o objecto de tema dos componentes a partir de um tema e do modo. */
export function buildTheme(t: Tema, mode: Modo, letra: Letra = LETRA_BASE): Theme {
  const tk = tokensDe(t, StyleSheet.hairlineWidth, letra);
  return {
    ...paletaDe(t, mode), solid: paletaDe(t, mode).bg, ...tk, mode, radius: tk.rad(22), styleId: t.id, family: t.familia,
    icons: t.icones, surface: t.superficie, motion: t.movimento, seed: t.fundo.semente,
  };
}

type Ctx = {
  theme: Theme;
  /** Tema completo activo, já com a cor de destaque escolhida. */
  tema: Tema;
  pref: ThemePref;
  setPref: (p: ThemePref) => void;
  /** Cor nomeada (a escolhida ou a mais próxima da cor livre). */
  accent: AccentName;
  setAccent: (a: AccentName) => void;
  /** Cor de destaque livre (null: a do tema). */
  accentHex: string | null;
  setAccentHex: (hex: string | null) => void;
  styleId: string;
  setStyle: (id: string) => void;
  custom: TemaPersonalizado[];
  saveCustom: (nome: string, espec: EspecPersonalizado, id?: string) => TemaPersonalizado;
  removeCustom: (id: string) => void;
  favourites: string[];
  toggleFavourite: (id: string) => void;
  /** Letra escolhida em Personalizar (par, tamanho, peso, pontos). */
  letra: Letra;
  setLetra: (l: Letra) => void;
  /** Ajustes ao tema escolhido (cantos, superfícies, densidade...), sem criar um tema novo. */
  ajustes: Partial<Estilo>;
  setAjustes: (a: Partial<Estilo>) => void;
};

const noop = () => {};
const Context = createContext<Ctx>({
  theme: buildTheme(origem, 'light'), tema: origem, pref: 'system', setPref: noop, accent: 'vermelho', setAccent: noop,
  accentHex: null, setAccentHex: noop, styleId: TEMA_ORIGEM, setStyle: noop, custom: [],
  saveCustom: (nome, espec, id) => ({ id: id ?? `${PREFIXO_PERSONALIZADO}0`, nome, espec, criado: 0 }), removeCustom: noop, favourites: [], toggleFavourite: noop,
  letra: LETRA_BASE, setLetra: noop, ajustes: {}, setAjustes: noop,
});

/** Tema guardado com este id: do catálogo ou da pessoa. */
export function resolveStyle(id: string, custom: TemaPersonalizado[]): Tema {
  const meu = custom.find((c) => c.id === id);
  if (meu) return resolverEspec(meu.espec, meu.id, meu.nome);
  return temaPorId(id) ?? origem;
}

/*
 * Várias superfícies React partilham o mesmo JavaScript (o launcher e as apps nas suas tarefas próprias,
 * docs/APPS-REAIS.md), cada uma com o seu ThemeProvider. Uma mudança de tema numa passa logo às outras.
 */
type ThemeSync = Partial<{ pref: ThemePref; styleId: string; accentHex: string | null; custom: TemaPersonalizado[]; favourites: string[]; letra: Letra; ajustes: Partial<Estilo> }>;
const themePeers = new Set<(patch: ThemeSync, from: object) => void>();
const shareTheme = (from: object, patch: ThemeSync) => themePeers.forEach((fn) => fn(patch, from));

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');
  const [styleId, setStyleId] = useState<string>(TEMA_ORIGEM);
  const [accentHex, setAccentHexState] = useState<string | null>(null);
  const [custom, setCustom] = useState<TemaPersonalizado[]>([]);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [letra, setLetraState] = useState<Letra>(LETRA_BASE);
  const [ajustes, setAjustesState] = useState<Partial<Estilo>>({});
  const customRef = React.useRef(custom);
  customRef.current = custom;
  const styleRef = React.useRef(styleId);
  styleRef.current = styleId;
  const favRef = React.useRef(favourites);
  favRef.current = favourites;
  const me = React.useRef({}).current;
  useEffect(() => {
    const fn = (p: ThemeSync, from: object) => {
      if (from === me) return;
      if (p.pref !== undefined) setPrefState(p.pref);
      if (p.styleId !== undefined) setStyleId(p.styleId);
      if (p.accentHex !== undefined) setAccentHexState(p.accentHex);
      if (p.custom !== undefined) { customRef.current = p.custom; setCustom(p.custom); }
      if (p.favourites !== undefined) setFavourites(p.favourites);
      if (p.letra !== undefined) setLetraState(p.letra);
      if (p.ajustes !== undefined) setAjustesState(p.ajustes);
    };
    themePeers.add(fn);
    return () => { themePeers.delete(fn); };
  }, [me]);

  useEffect(() => {
    (async () => {
      const [p, id, hex, meus, fav, legacy, l, aj] = await Promise.all([
        load<ThemePref>('theme', 'system'), load<string | null>('tema:estilo', null), load<string | null | undefined>('tema:destaque', undefined),
        load<TemaPersonalizado[]>('tema:meus', []), load<string[]>('tema:favoritos', []), load<string>('accent', 'vermelho'),
        load<unknown>('tema:letra', null), load<unknown>('tema:ajustes', null),
      ]);
      setLetraState(normalizarLetra(l));
      setAjustesState(normalizarAjustes(aj));
      setPrefState(p === 'light' || p === 'dark' ? p : 'system');
      setCustom(Array.isArray(meus) ? meus.filter((m) => m && typeof m.id === 'string' && m.espec) : []);
      setFavourites(Array.isArray(fav) ? fav.filter((x) => typeof x === 'string') : []);
      setStyleId(typeof id === 'string' && id ? id : TEMA_ORIGEM);
      // Versões antigas só guardavam o nome da cor: passa a ser a cor livre, excepto o vermelho de origem.
      if (hex === undefined) setAccentHexState(legacy && legacy !== 'vermelho' && legacy in ACCENTS ? ACCENTS[legacy as AccentName] : null);
      else setAccentHexState(hex && normHex(hex) ? normHex(hex) : null);
    })().catch(() => {});
  }, []);

  const setPref = useCallback((p: ThemePref) => { setPrefState(p); save('theme', p); shareTheme(me, { pref: p }); }, [me]);
  const setAccentHex = useCallback((hex: string | null) => {
    const h = hex ? normHex(hex) : null;
    setAccentHexState(h);
    save('tema:destaque', h);
    save('accent', h ? nearestNamedAccent(h) : 'vermelho');
    shareTheme(me, { accentHex: h });
  }, [me]);
  const setAccent = useCallback((a: AccentName) => { setAccentHexState(ACCENTS[a]); save('tema:destaque', ACCENTS[a]); save('accent', a); shareTheme(me, { accentHex: ACCENTS[a] }); }, [me]);
  const setLetra = useCallback((l: Letra) => {
    const n = normalizarLetra(l);
    setLetraState((cur) => (mesmaLetra(cur, n) ? cur : n));
    save('tema:letra', n);
    shareTheme(me, { letra: n });
  }, [me]);
  const setAjustes = useCallback((a: Partial<Estilo>) => {
    const n = normalizarAjustes(a);
    setAjustesState(n);
    save('tema:ajustes', n);
    shareTheme(me, { ajustes: n });
  }, [me]);
  const setStyle = useCallback((id: string) => {
    setStyleId(id);
    save('tema:estilo', id);
    setAccentHexState(null);
    save('tema:destaque', null);
    // Um tema novo começa sem os ajustes do anterior.
    setAjustesState({});
    save('tema:ajustes', {});
    shareTheme(me, { styleId: id, accentHex: null, ajustes: {} });
    const t = resolveStyle(id, customRef.current);
    if (t.modo === 'claro') setPref('light');
    else if (t.modo === 'escuro') setPref('dark');
  }, [setPref, me]);

  const saveCustom = useCallback((nome: string, espec: EspecPersonalizado, id?: string) => {
    const item: TemaPersonalizado = { id: id ?? `${PREFIXO_PERSONALIZADO}${Date.now().toString(36)}`, nome: nome.trim() || 'O meu tema', espec, criado: Date.now() };
    const next = [...customRef.current.filter((x) => x.id !== item.id), item];
    customRef.current = next;
    setCustom(next);
    save('tema:meus', next);
    shareTheme(me, { custom: next });
    return item;
  }, [me]);
  const removeCustom = useCallback((id: string) => {
    const next = customRef.current.filter((x) => x.id !== id);
    customRef.current = next;
    setCustom(next);
    save('tema:meus', next);
    shareTheme(me, { custom: next });
    if (styleRef.current === id) { setStyleId(TEMA_ORIGEM); save('tema:estilo', TEMA_ORIGEM); shareTheme(me, { styleId: TEMA_ORIGEM }); }
  }, [me]);
  const toggleFavourite = useCallback((id: string) => {
    const list = favRef.current;
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    favRef.current = next;
    setFavourites(next);
    save('tema:favoritos', next);
    shareTheme(me, { favourites: next });
  }, [me]);

  themeControl.setPref = setPref;
  themeControl.setAccent = setAccent;
  themeControl.setAccentHex = setAccentHex;
  themeControl.setStyle = setStyle;
  themeControl.setLetra = setLetra;
  themeControl.setAjustes = setAjustes;

  const mode: Modo = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  const tema = useMemo(() => {
    const t = comLetra(comAjustes(resolveStyle(styleId, custom), ajustes), letra);
    return accentHex ? comDestaque(t, accentHex) : t;
  }, [styleId, custom, accentHex, ajustes, letra]);
  const theme = useMemo(() => buildTheme(tema, mode, letra), [tema, mode, letra]);

  useEffect(() => {
    palettes.light = { ...tema.claro, radius: theme.radius, dot: theme.dot };
    palettes.dark = { ...tema.escuro, radius: theme.radius, dot: theme.dot };
    definirTemaActual(tema, mode);
    // O teclado segue o tema: cores do modo activo, só quando o teclado está em "Seguir o NOTHING".
    sincronizarTeclado(tema, mode).catch(() => {});
  }, [tema, mode, theme.radius, theme.dot]);

  const accent = useMemo(() => nearestNamedAccent(theme.accent), [theme.accent]);
  const value = useMemo<Ctx>(() => ({
    theme, tema, pref, setPref, accent, setAccent, accentHex, setAccentHex, styleId, setStyle, custom, saveCustom, removeCustom, favourites, toggleFavourite,
    letra, setLetra, ajustes, setAjustes,
  }), [theme, tema, pref, setPref, accent, setAccent, accentHex, setAccentHex, styleId, setStyle, custom, saveCustom, removeCustom, favourites, toggleFavourite, letra, setLetra, ajustes, setAjustes]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useTheme = () => useContext(Context);

/** Substitui as cores do tema numa parte da interface, por exemplo os widgets sobre a imagem de fundo. */
export function ThemeOverride({ patch, children }: { patch: Partial<Theme> | null; children: React.ReactNode }) {
  const parent = useContext(Context);
  const value = useMemo(() => (patch ? { ...parent, theme: { ...parent.theme, ...patch } } : parent), [parent, patch]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/**
 * Superfície opaca (folha, diálogo, gaveta, pasta aberta): por baixo dela nunca se vê a imagem de fundo, por isso o
 * fundo do tema passa a ser solid e o texto deixa de levar sombra. Quem usa theme.bg lá dentro recebe uma cor opaca.
 */
export function Opaco({ children }: { children: React.ReactNode }) {
  const parent = useContext(Context);
  const t = parent.theme;
  const value = useMemo(() => (t.bg === t.solid && !t.sobreImagem ? parent : { ...parent, theme: { ...t, bg: t.solid, sobreImagem: false } }), [parent, t]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Mostra uma parte da interface com outro tema (pré-visualizações da galeria e do editor). */
export function ThemePreview({ tema, mode, letra, children }: { tema: Tema; mode: Modo; letra?: Letra; children: React.ReactNode }) {
  const parent = useContext(Context);
  const value = useMemo(() => ({ ...parent, tema, theme: buildTheme(tema, mode, letra ?? parent.letra) }), [parent, tema, mode, letra]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
