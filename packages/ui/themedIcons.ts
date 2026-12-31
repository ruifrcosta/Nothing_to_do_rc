import { createContext, useEffect, useReducer, useSyncExternalStore } from 'react';
import { Ponto, type IconPack, type ThemedIcon } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { appGlyphFor } from './hairline';

/*
 * Ícones temáticos das apps instaladas.
 * Monocromático: silhueta de uma só cor feita no Kotlin (IconPacks.kt), pintada aqui com a cor do tema.
 * Traço fino: desenhos próprios do NOTHING para as apps mais comuns; as restantes ficam em monocromático.
 * Original: o ícone da app. Um pacote de ícones escolhido vem antes do estilo; o que lhe faltar segue o estilo.
 * Os pedidos ao Kotlin vão em lotes, numa fila de fundo, e o resultado fica numa cache LRU em memória.
 */

export type IconStyle = 'mono' | 'traco' | 'original';
/** Forma da placa por trás de cada ícone, igual na grelha, na gaveta, na barra, nas pastas e nas definições. */
export type IconShape = 'circulo' | 'squircle' | 'arredondado' | 'nenhuma';
export type IconPrefs = { style: IconStyle; pack: string | null; packLabel: string | null; shape: IconShape };

export const ICON_SHAPES: { id: IconShape; label: string; desc: string }[] = [
  { id: 'circulo', label: 'Círculo', desc: 'A forma de origem do FDAIE' },
  { id: 'squircle', label: 'Quadrado suave', desc: 'Entre o círculo e o quadrado, cantos largos' },
  { id: 'arredondado', label: 'Quadrado arredondado', desc: 'Cantos mais curtos, como os ícones clássicos do Android' },
  { id: 'nenhuma', label: 'Sem forma', desc: 'Só o desenho, sem placa por trás, ao estilo minimalista' },
];

/** Raio da placa (fracção do lado) para cada forma. O quadrado suave aproxima a superelipse da folha de ícones. */
const RAIO_FORMA: Record<IconShape, number> = { circulo: 0.5, squircle: 0.36, arredondado: 0.24, nenhuma: 0 };

/**
 * Placa do ícone: raio em píxeis, se tem placa e a escala do desenho (sem placa, o desenho cresce um quarto para o
 * peso visual ficar igual ao dos ícones com placa).
 */
export function iconPlate(shape: IconShape | undefined, size: number): { radius: number; bare: boolean; glyphScale: number } {
  const sh: IconShape = shape && shape in RAIO_FORMA ? shape : 'circulo';
  return { radius: size * RAIO_FORMA[sh], bare: sh === 'nenhuma', glyphScale: sh === 'nenhuma' ? 1.25 : 1 };
}

export const ICON_STYLES: { id: IconStyle; label: string; desc: string }[] = [
  { id: 'mono', label: 'Monocromático', desc: 'O ícone temático do Android ou um desenho gerado a partir do ícone, na cor do tema' },
  { id: 'traco', label: 'Traço fino', desc: 'Desenhos de traço fino do NOTHING para as apps mais comuns. As outras ficam em monocromático' },
  { id: 'original', label: 'Original', desc: 'O ícone da própria app' },
];

const DEFAULT: IconPrefs = { style: 'mono', pack: null, packLabel: null, shape: 'circulo' };
let prefs: IconPrefs = DEFAULT;
const prefListeners = new Set<() => void>();
load<IconPrefs>('icons:prefs', DEFAULT).then((p) => {
  prefs = { ...DEFAULT, ...(p ?? {}) };
  if (!ICON_SHAPES.some((x) => x.id === prefs.shape)) prefs.shape = 'circulo';
  prefListeners.forEach((l) => l());
}).catch(() => {});

export const getIconPrefs = () => prefs;

export function setIconPrefs(p: Partial<IconPrefs>) {
  prefs = { ...prefs, ...p };
  save('icons:prefs', prefs).catch(() => {});
  prefListeners.forEach((l) => l());
}

const subscribePrefs = (l: () => void) => { prefListeners.add(l); return () => { prefListeners.delete(l); }; };
export function useIconPrefs(): IconPrefs {
  return useSyncExternalStore(subscribePrefs, getIconPrefs, getIconPrefs);
}

const getShape = () => prefs.shape;
/** Forma escolhida para os ícones (só volta a desenhar quem a usa quando a forma muda). */
export function useIconShape(): IconShape {
  return useSyncExternalStore(subscribePrefs, getShape, getShape);
}

// ---- cache LRU e fila de pedidos

const MAX = 700;
const cache = new Map<string, ThemedIcon | null>();
const keyListeners = new Map<string, Set<() => void>>();

function cacheGet(k: string) {
  const v = cache.get(k);
  if (v !== undefined) { cache.delete(k); cache.set(k, v); }
  return v;
}
function cachePut(k: string, v: ThemedIcon | null) {
  cache.set(k, v);
  if (cache.size > MAX) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  keyListeners.get(k)?.forEach((l) => l());
}

type Req = { key: string; pkg: string; act: string; mono: boolean; pack: string | null };
const pending = new Map<string, Req>();
const inflight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let running = 0;
const BATCH = 12;
const PARALLEL = 2;

function schedule() {
  if (timer || !pending.size) return;
  // Junta os pedidos de um fotograma (uma página da grelha) num só lote.
  timer = setTimeout(() => { timer = null; pump(); }, 16);
}

function pump() {
  while (running < PARALLEL && pending.size) {
    // Um lote só pode levar um pacote de ícones: agrupa pelo primeiro.
    const first = pending.values().next().value as Req;
    const batch: Req[] = [];
    for (const r of pending.values()) {
      if (r.pack === first.pack) batch.push(r);
      if (batch.length >= BATCH) break;
    }
    batch.forEach((r) => { pending.delete(r.key); inflight.add(r.key); });
    running++;
    run(batch).finally(() => { running--; pump(); });
  }
}

async function run(batch: Req[]) {
  let res: Record<string, ThemedIcon | null> = {};
  try {
    res = (await Ponto?.themedIcons(batch.map((r) => r.pkg), batch.map((r) => r.act), batch.map((r) => r.mono), batch[0]?.pack ?? null)) ?? {};
  } catch {
    res = {};
  }
  for (const r of batch) {
    inflight.delete(r.key);
    const v = res[`${r.pkg}/${r.act}`];
    cachePut(r.key, v && typeof v.uri === 'string' ? { uri: v.uri, pack: !!v.pack } : null);
  }
}

function request(r: Req) {
  if (cache.has(r.key) || inflight.has(r.key) || pending.has(r.key)) return;
  pending.set(r.key, r);
  schedule();
}

/** Esquece os ícones já gerados (por exemplo depois de limpar a cache nativa). */
export function resetThemedIcons() {
  try { Ponto?.clearThemedIcons(); } catch {}
  const keys = [...cache.keys()];
  cache.clear();
  keys.forEach((k) => keyListeners.get(k)?.forEach((l) => l()));
  prefListeners.forEach((l) => l());
}

// ---- apps a partir do ficheiro do ícone original

export type AppRef = { package: string; activity: string };
const uriRefs = new Map<string, AppRef | null>();
/**
 * O ícone original vem de cache/icones/<pacote>-<actividade>-<m|c>-<data>.png (Launcher.kt). Pacotes e nomes de
 * actividade Java não têm hífen, por isso o nome do ficheiro diz que app é. Serve os ecrãs que só passam a imagem.
 */
export function appFromIconUri(uri?: string | null): AppRef | null {
  if (!uri) return null;
  let r = uriRefs.get(uri);
  if (r !== undefined) return r;
  const m = /\/icones\/([A-Za-z0-9._]+)-([A-Za-z0-9._]+)-[mc]-\d+\.png$/.exec(uri);
  r = m ? { package: m[1], activity: m[2] } : null;
  if (uriRefs.size > 800) uriRefs.clear();
  uriRefs.set(uri, r);
  return r;
}

// ---- o que mostrar

export type IconLook =
  | { kind: 'original' }
  | { kind: 'hair'; id: string }
  | { kind: 'image'; uri: string; tint: boolean }
  | { kind: 'pending' };

const ORIGINAL: IconLook = { kind: 'original' };
const PENDING: IconLook = { kind: 'pending' };
const looks = new Map<string, IconLook>();
const hairLook = (id: string): IconLook => {
  const k = `h:${id}`;
  let v = looks.get(k);
  if (!v) { v = { kind: 'hair', id }; looks.set(k, v); }
  return v;
};
const imageLook = (t: ThemedIcon): IconLook => {
  const k = `i:${t.pack ? 1 : 0}:${t.uri}`;
  let v = looks.get(k);
  if (!v) {
    v = { kind: 'image', uri: t.uri, tint: !t.pack };
    if (looks.size > 1500) looks.clear();
    looks.set(k, v);
  }
  return v;
};

function plan(app: AppRef, label: string, version: string, p: IconPrefs) {
  const glyph = p.style === 'traco' ? appGlyphFor(app.package, app.activity, label) : undefined;
  const mono = p.style !== 'original' && !glyph;
  const native = !!Ponto && (!!p.pack || mono);
  const key = `${p.pack ?? ''}|${mono ? 1 : 0}|${app.package}/${app.activity}|${version}`;
  return { glyph, mono, native, key };
}

/**
 * Aspecto do ícone de uma app instalada conforme as preferências. Pede o ícone ao Kotlin só quando é preciso,
 * e o componente volta a desenhar-se quando o ícone chega.
 */
export function useAppIconLook(app: AppRef | null, label: string, version = ''): IconLook {
  const p = useIconPrefs();
  const [, force] = useReducer((x: number) => x + 1, 0);
  const pl = app ? plan(app, label, version, p) : null;
  const key = pl?.native ? pl.key : null;

  useEffect(() => {
    if (!key || !app || !pl) return;
    let set = keyListeners.get(key);
    if (!set) { set = new Set(); keyListeners.set(key, set); }
    set.add(force);
    request({ key, pkg: app.package, act: app.activity, mono: pl.mono, pack: p.pack });
    return () => {
      set!.delete(force);
      if (!set!.size) keyListeners.delete(key);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!app || !pl) return ORIGINAL;
  if (!pl.native) return pl.glyph ? hairLook(pl.glyph) : ORIGINAL;
  const r = cacheGet(pl.key);
  if (r === undefined) {
    // Também depois de "Gerar os ícones de novo": o pedido é idempotente e só agenda um lote.
    request({ key: pl.key, pkg: app.package, act: app.activity, mono: pl.mono, pack: p.pack });
    return PENDING;
  }
  if (r) return imageLook(r);
  return pl.glyph ? hairLook(pl.glyph) : ORIGINAL;
}

/** Pacotes de ícones instalados. */
export async function listIconPacks(): Promise<IconPack[]> {
  try { return (await Ponto?.iconPacks()) ?? []; } catch { return []; }
}

/**
 * Contador que muda sempre que a gaveta abre: os desenhos de traço fino visíveis repetem a sua animação curta.
 */
export const IconPlayContext = createContext(0);
