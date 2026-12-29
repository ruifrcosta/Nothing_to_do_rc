import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { readMetric, getMetric } from '@nothing/services/dados/metrics';
import { getTool, runTool, type ToolResult } from '@nothing/services/agente/tools';
import { getSafeMode } from '@nothing/services/dados/saude-app';
import { intervaloDe, lerFontes, type Dependencias, type InfoMetrica, type Leituras } from '@nothing/services/gerador/ligacoes';
import type { Espec } from '@nothing/services/gerador/espec';

/*
 * Dados dos widgets gerados no telefone: lê métricas e corre só ferramentas de leitura (verificado outra vez aqui,
 * no momento de correr), com uma cache curta partilhada por todos os widgets e um só relógio por intervalo.
 * Nada corre com a app em segundo plano.
 */

const TTL = 60_000;
const cache = new Map<string, { at: number; v: Promise<unknown> }>();

/** Corre uma ferramenta só se for de leitura, não interna e a app não estiver em modo seguro. */
async function correrLeitura(nome: string, args: Record<string, unknown>): Promise<ToolResult> {
  const t = getTool(nome);
  if (!t || t.risk !== 'read' || t.internal) return { ok: false, text: 'Esta leitura já não está disponível.' };
  if (getSafeMode(t.app)) return { ok: false, text: 'Esta app está em modo seguro.' };
  return runTool(nome, args, { origin: 'agent' });
}

function comCache<T>(k: string, ler: () => Promise<T>, fresco: boolean): Promise<T> {
  const c = cache.get(k);
  if (!fresco && c && Date.now() - c.at < TTL) return c.v as Promise<T>;
  const v = ler();
  cache.set(k, { at: Date.now(), v });
  v.catch(() => cache.delete(k));
  return v;
}

export function dependencias(fresco = false): Dependencias {
  return {
    lerMetrica: (id, dias) => comCache(`m:${id}:${dias}`, () => readMetric(id, dias), fresco),
    correrLeitura: (nome, args) => comCache(`f:${nome}:${JSON.stringify(args)}`, () => correrLeitura(nome, args), fresco),
    agora: Date.now,
  };
}

export const infoMetrica = (id: string): InfoMetrica | undefined => { const m = getMetric(id); return m ? { unit: m.unit, daily: m.daily } : undefined; };

/** Esquece as leituras guardadas (depois de uma acção mudar dados, todos os widgets voltam a ler). */
export function invalidar() { cache.clear(); }

// ------------------------------------------------------------------ relógios partilhados

let activa = AppState.currentState !== 'background';
const tiques = new Map<number, { subs: Set<() => void>; t: ReturnType<typeof setTimeout> | null }>();
function agendar(ms: number) {
  const r = tiques.get(ms);
  if (!r) return;
  if (r.t) { clearTimeout(r.t); r.t = null; }
  if (!activa || !r.subs.size) return;
  r.t = setTimeout(() => { r.subs.forEach((f) => f()); agendar(ms); }, ms - (Date.now() % ms) + 20);
}
AppState.addEventListener('change', (s) => {
  const antes = activa;
  activa = s !== 'background';
  if (activa !== antes) for (const ms of tiques.keys()) agendar(ms);
  if (activa && !antes) for (const r of tiques.values()) r.subs.forEach((f) => f());
});

/** Um só relógio por intervalo para todos os widgets gerados. */
export function useRelogio(ms: number | null, fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!ms) return;
    let r = tiques.get(ms);
    if (!r) { r = { subs: new Set(), t: null }; tiques.set(ms, r); }
    const f = () => ref.current();
    r.subs.add(f);
    if (r.subs.size === 1) agendar(ms);
    return () => { r!.subs.delete(f); if (!r!.subs.size) agendar(ms); };
  }, [ms]);
}

/** Leituras de uma especificação, actualizadas no intervalo certo e quando a app volta à frente. */
export function useLeituras(espec: Espec | null, activo = true): { leituras: Leituras; agora: number; actualizar: () => void; aLer: boolean } {
  const [leituras, setLeituras] = useState<Leituras>({});
  const [agora, setAgora] = useState(Date.now());
  const [aLer, setALer] = useState(false);
  const vivo = useRef(true);
  const chave = espec ? JSON.stringify(espec.raiz) : '';
  const ler = (fresco = false) => {
    if (!espec || !activo) return;
    setALer(true);
    lerFontes(espec, dependencias(fresco)).then((l) => { if (vivo.current) { setLeituras(l); setAgora(Date.now()); } }).catch(() => {}).finally(() => { if (vivo.current) setALer(false); });
  };
  useEffect(() => { vivo.current = true; ler(); return () => { vivo.current = false; }; }, [chave, activo]); // eslint-disable-line react-hooks/exhaustive-deps
  const iv = espec ? intervaloDe(espec) : { tique: null, dados: null };
  useRelogio(activo ? iv.tique : null, () => setAgora(Date.now()));
  useRelogio(activo ? iv.dados : null, () => ler());
  return { leituras, agora, actualizar: () => { invalidar(); ler(true); }, aLer };
}
