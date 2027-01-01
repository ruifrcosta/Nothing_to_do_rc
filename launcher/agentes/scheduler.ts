import { useEffect } from 'react';
import { AppState } from 'react-native';
import { getTool, listTools, runTool, type ToolResult } from '@nothing/services/agente/tools';
import { decide } from '@nothing/services/agente/policy';
import { addResult, cleanTaint } from '@nothing/services/agente/taint';
import { describeCall } from '@nothing/services/agente/step';
import { getCanAct } from '@nothing/services/agente/settings';
import { configOf, getConfigs, getRuns, isDue, lastRunAt, pushCard, recordRun, type CardSuggestion } from '@nothing/services/agente/proactivos';
import { getSafeMode } from '@nothing/services/dados/saude-app';
import { safeModeActive } from '../safeMode';
import { PROACTIVE, type ProactiveDef } from './definicoes';

/*
 * Corre os agentes proactivos ligados, uma vez por minuto, só com o NOTHING aberto e à frente, fora do modo
 * seguro. Cada execução tem 30 segundos no máximo e fica registada no ecrã Agentes.
 */

const RUN_TIMEOUT_MS = 30_000;
let running = false;

export async function runProactive(def: ProactiveDef, now = Date.now()): Promise<{ ok: boolean; text: string }> {
  const canAct = await getCanAct();
  let taint = cleanTaint();
  const suggestions: CardSuggestion[] = [];
  const ctx = {
    now,
    find: (re: RegExp, risk?: 'read' | 'write' | 'external') => listTools().find((t) => re.test(t.name) && (!risk || t.risk === risk) && !t.internal),
    suggest: (s: CardSuggestion) => { if (getTool(s.tool) && !suggestions.some((x) => x.tool === s.tool)) suggestions.push(s); },
    use: async (name: string, args: Record<string, unknown> = {}): Promise<ToolResult | null> => {
      const t = getTool(name);
      if (!t) return null;
      const d = decide(t, args, { origin: 'proactive', canAct, safe: getSafeMode(t.app), taint, goal: def.title });
      if (d.action === 'deny') return null;
      if (d.action === 'suggest' || d.action === 'confirm') { ctx.suggest({ label: describeCall(t, args), tool: name, args }); return null; }
      const r = await runTool(name, args, { origin: 'proactive', canAct, safe: getSafeMode(t.app), taint, request: def.title });
      taint = addResult(taint, t, r);
      return r;
    },
  };
  try {
    const out = await Promise.race([
      def.run(ctx),
      new Promise<null>((r) => setTimeout(() => r(null), RUN_TIMEOUT_MS)),
    ]);
    if (!out) { await recordRun(def.id, { at: now, ok: false, text: 'Demorou demasiado.', cards: 0 }); return { ok: false, text: 'Demorou demasiado.' }; }
    if (!out.text) { await recordRun(def.id, { at: now, ok: true, text: 'Nada a dizer agora.', cards: 0 }); return { ok: true, text: 'Nada a dizer agora.' }; }
    await pushCard({ agent: def.id, title: def.title, text: out.text, suggestions, outside: !!out.outside || taint.tainted, at: now });
    await recordRun(def.id, { at: now, ok: true, text: out.text, cards: 1 });
    return { ok: true, text: out.text };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Falhou.';
    await recordRun(def.id, { at: now, ok: false, text: msg, cards: 0 });
    return { ok: false, text: msg };
  }
}

/** Uma volta: corre os agentes ligados que estão na hora. */
export async function tickProactive(now = Date.now()) {
  if (running || safeModeActive() || getSafeMode('assistant')) return;
  running = true;
  try {
    const [cfgs, runs] = await Promise.all([getConfigs(), getRuns()]);
    for (const def of PROACTIVE) {
      const c = configOf(cfgs, def.id, def.schedule);
      if (c.on && isDue(c.schedule, lastRunAt(runs, def.id), now)) await runProactive(def, now);
    }
  } finally {
    running = false;
  }
}

/** Liga o relógio dos agentes proactivos enquanto o NOTHING está aberto. */
export function useProactiveAgents() {
  useEffect(() => {
    const tick = () => { if (AppState.currentState === 'active') tickProactive().catch(() => {}); };
    const first = setTimeout(tick, 8000);
    const i = setInterval(tick, 60000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') tick(); });
    return () => { clearTimeout(first); clearInterval(i); sub.remove(); };
  }, []);
}
