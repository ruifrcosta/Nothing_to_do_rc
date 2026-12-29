import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import type { ActionFb } from './contexto';

/*
 * Estado do launcher agêntico guardado no telefone: o que a pessoa tocou ou dispensou nas sugestões do início,
 * os cartões dos agentes dispensados, as preferências do FDAIE no ecrã inicial, e dois avisos em memória
 * (o agente está a trabalhar; abrir o painel do agente com um pedido).
 */

// ------------------------------------------------------------------ preferências

export type HomeAgentPrefs = {
  /** Barra FDAIE em todos os estilos do início. */
  bar: boolean;
  /** Fila de acções seguintes. */
  actions: boolean;
  /** Cartões dos agentes automáticos ligados. */
  cards: boolean;
};
export const DEFAULT_AGENT_PREFS: HomeAgentPrefs = { bar: true, actions: true, cards: true };
const PREFS = 'home:agentico';
let prefs: HomeAgentPrefs | null = null;
const prefSubs = new Set<(p: HomeAgentPrefs) => void>();

export async function getAgentPrefs(): Promise<HomeAgentPrefs> {
  if (!prefs) { const v = await load<Partial<HomeAgentPrefs>>(PREFS, {}); prefs = { ...DEFAULT_AGENT_PREFS, ...(v && typeof v === 'object' ? v : {}) }; }
  return prefs;
}
export async function setAgentPrefs(p: Partial<HomeAgentPrefs>) {
  prefs = { ...(await getAgentPrefs()), ...p };
  await save(PREFS, prefs);
  prefSubs.forEach((f) => f(prefs!));
}
export function useAgentPrefs(): HomeAgentPrefs {
  const [v, setV] = useState<HomeAgentPrefs>(prefs ?? DEFAULT_AGENT_PREFS);
  useEffect(() => { prefSubs.add(setV); getAgentPrefs().then(setV).catch(() => {}); return () => { prefSubs.delete(setV); }; }, []);
  return v;
}

// ------------------------------------------------------------------ toques e dispensas das sugestões

const FB = 'home:accoes:fb';
const MAX_FB = 400;
let fb: ActionFb[] | null = null;
const fbSubs = new Set<(r: ActionFb[]) => void>();

export async function getActionFb(): Promise<ActionFb[]> {
  if (!fb) { const r = await load<ActionFb[]>(FB, []); fb = Array.isArray(r) ? r : []; }
  return fb;
}
export async function recordActionFb(id: string, kind: ActionFb['kind'], at = Date.now()) {
  fb = [...(await getActionFb()), { at, id, kind }].slice(-MAX_FB);
  await save(FB, fb);
  fbSubs.forEach((f) => f(fb!));
}
export async function clearActionFb() { fb = []; await save(FB, []); fbSubs.forEach((f) => f([])); }
export function useActionFb(): ActionFb[] {
  const [v, setV] = useState<ActionFb[]>(fb ?? []);
  useEffect(() => { fbSubs.add(setV); getActionFb().then(setV).catch(() => {}); return () => { fbSubs.delete(setV); }; }, []);
  return v;
}

// ------------------------------------------------------------------ cartões dispensados

const GONE = 'home:cartoes:dispensados';
export async function getDismissedCards(): Promise<string[]> { const v = await load<string[]>(GONE, []); return Array.isArray(v) ? v : []; }
export async function dismissCard(id: string) { await save(GONE, [...(await getDismissedCards()), id].slice(-60)); }

// ------------------------------------------------------------------ o agente está a trabalhar

let busy = false;
const busySubs = new Set<(b: boolean) => void>();
export function setAgentBusy(b: boolean) { if (busy === b) return; busy = b; busySubs.forEach((f) => f(b)); }
export const agentBusyNow = () => busy;
export function useAgentBusy(): boolean {
  const [v, setV] = useState(busy);
  useEffect(() => { busySubs.add(setV); setV(busy); return () => { busySubs.delete(setV); }; }, []);
  return v;
}

// ------------------------------------------------------------------ pedidos ao painel do agente

/** O que abre o painel: só a barra, um texto já escrito, ou um passo a correr (com as regras de segurança). */
export type PanelRequest =
  | { kind: 'escrever'; text?: string; voice?: boolean }
  | { kind: 'passo'; tool: string; args: Record<string, unknown>; label: string; feedbackId?: string }
  | { kind: 'objectivo'; goal: string };

let pending: { req: PanelRequest; seq: number } | null = null;
let seq = 0;
const panelSubs = new Set<(r: { req: PanelRequest; seq: number } | null) => void>();
export function openAgentPanel(req: PanelRequest = { kind: 'escrever' }) {
  pending = { req, seq: ++seq };
  panelSubs.forEach((f) => f(pending));
}
export function closeAgentPanel() { pending = null; panelSubs.forEach((f) => f(null)); }
export function usePanelRequest() {
  const [v, setV] = useState(pending);
  useEffect(() => { panelSubs.add(setV); setV(pending); return () => { panelSubs.delete(setV); }; }, []);
  return v;
}
