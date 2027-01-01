import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { load, save } from '@nothing/core/storage';
import { SOLO } from '@nothing/core/solo';
import {
  EMPTY_MEMORY, NO_FACTS, health, itemsFor, needsForApp, normalizeMemory, statesFor,
  type Facts, type Health, type ItemState, type Memory, type SetupId, type StatusInput, type WizardStep,
} from './logic';
import { readSnapshot } from './native';

/*
 * Estado partilhado da configuração: memória guardada no telefone, pedidos para abrir o assistente
 * a partir de qualquer ecrã (botão Configurar) e a leitura do telefone, refeita ao voltar das definições.
 */

const KEY = 'setup:memoria';
let memory: Memory = EMPTY_MEMORY;
let loaded: Promise<Memory> | null = null;
const memSubs = new Set<(m: Memory) => void>();

export function loadMemory(): Promise<Memory> {
  if (!loaded) loaded = load<unknown>(KEY, null).then((raw) => { memory = normalizeMemory(raw); memSubs.forEach((f) => f(memory)); return memory; });
  return loaded;
}

export function getMemory(): Memory { return memory; }

export async function updateMemory(fn: (m: Memory) => Memory): Promise<Memory> {
  await loadMemory();
  memory = fn(memory);
  memSubs.forEach((f) => f(memory));
  await save(KEY, memory);
  return memory;
}

export function useMemory(): Memory {
  const [m, setM] = useState(memory);
  useEffect(() => { memSubs.add(setM); loadMemory().then(setM).catch(() => {}); return () => { memSubs.delete(setM); }; }, []);
  return m;
}

// ---- pedidos para abrir o assistente

export type OpenRequest = { step: WizardStep | null; at: number };
const openSubs = new Set<(r: OpenRequest) => void>();
let pending: OpenRequest | null = null;

/**
 * Abre o assistente no passo pedido (ou no primeiro que falta). Usado pelos botões Configurar das funções
 * que precisam de uma autorização. Devolve false se o assistente não está montado (o chamador usa a alternativa).
 */
export function openSetup(step: WizardStep | null = null): boolean {
  const r = { step, at: Date.now() };
  if (openSubs.size === 0) { pending = r; return false; }
  openSubs.forEach((f) => f(r));
  return true;
}

export function onOpenSetup(fn: (r: OpenRequest) => void): () => void {
  openSubs.add(fn);
  if (pending) { const p = pending; pending = null; fn(p); }
  return () => { openSubs.delete(fn); };
}

// ---- leitura do telefone

export type SetupView = {
  ready: boolean;
  facts: Facts;
  status: StatusInput | null;
  items: SetupId[];
  states: Partial<Record<SetupId, ItemState>>;
  health: Health;
  memory: Memory;
  app: string | null;
  installer: { pkg: string | null; label: string | null } | null;
  /** Marca, modelo e versão do Android (e da One UI ou do EMUI), para a ficha do Estado das autorizações. */
  device: string | null;
  refresh: () => Promise<void>;
};

/** Passos desta compilação: todos no launcher, os da app numa app autónoma. */
export function scopeItems(f: Facts): SetupId[] {
  return SOLO ? needsForApp(SOLO.app, f) : itemsFor('launcher', f);
}

let lastFacts: Facts = NO_FACTS;
let lastStatus: StatusInput | null = null;
let lastInstaller: SetupView['installer'] = null;
let lastDevice: string | null = null;
const viewSubs = new Set<() => void>();
let reading: Promise<void> | null = null;

/** Relê o telefone (uma leitura de cada vez) e avisa os ecrãs abertos. */
export function refreshSetup(): Promise<void> {
  if (reading) return reading;
  reading = (async () => {
    try {
      const s = await readSnapshot();
      lastFacts = s.facts;
      lastStatus = s.status;
      const n = s.native;
      lastInstaller = n ? { pkg: n.installer ?? null, label: n.installerLabel ?? null } : null;
      lastDevice = n ? [
        `${n.manufacturer ?? ''} ${n.model ?? ''}`.trim(),
        n.release ? `Android ${n.release}` : null,
        n.oneUi ? `One UI ${n.oneUi}` : null,
        n.emui ? `EMUI ${n.emui}` : null,
        s.facts.hasGms ? null : 'sem serviços Google',
      ].filter(Boolean).join(', ') : null;
    } catch {}
    viewSubs.forEach((f) => f());
  })().finally(() => { reading = null; });
  return reading;
}

export function currentView(): Omit<SetupView, 'refresh'> {
  const items = scopeItems(lastFacts);
  const app = SOLO?.app ?? null;
  const states = lastStatus ? statesFor(items, lastStatus, lastFacts, memory) : {};
  return { ready: !!lastStatus, facts: lastFacts, status: lastStatus, items, states, health: health(items, states, app), memory, app, installer: lastInstaller, device: lastDevice };
}

/** Estado da configuração, relido ao montar e sempre que a pessoa volta ao NOTHING (por exemplo das definições). */
export function useSetup(): SetupView {
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  const mem = useMemory();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const f = () => { if (alive.current) bump(); };
    viewSubs.add(f);
    refreshSetup().catch(() => {});
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refreshSetup().catch(() => {}); });
    return () => { alive.current = false; viewSubs.delete(f); sub.remove(); };
  }, [bump]);
  void mem;
  return { ...currentView(), refresh: refreshSetup };
}

/** Estado de um só passo, para as funções mostrarem Configurar em vez de um erro. null fora do Android ou se o passo não existe aqui. */
export function useSetupItem(id: SetupId): ItemState | null {
  const v = useSetup();
  if (!v.ready || !v.items.includes(id)) return null;
  return v.states[id] ?? null;
}
