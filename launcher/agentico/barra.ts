import type { Tool, ToolRisk } from '@nothing/services/agente/tools';
import { explicitGoal, looksLikeGoal } from '@nothing/services/agente/planner';
import { rotaPronta as matchPart } from '@nothing/services/agente/intencao';
import { planFast } from '@nothing/services/agente/runtime';
import { rankTools } from '@nothing/services/agente/rank';
import { fold } from '@nothing/services/agente/texto';
import { actionTitle, riskText, toolLabel } from './pesquisa';
import { tLauncher } from '../i18n';

/*
 * Barra FDAIE do ecrã inicial: enquanto a pessoa escreve, junta o que pode fazer já (uma ferramenta que reconhece
 * a frase), um objectivo em vários passos para o agente, ferramentas parecidas, apps, contactos das Conversas e
 * secções das Definições. Lógica pura, testada em __tests__/launcher-agentico.test.ts.
 */

export type BarKind = 'fazer' | 'objectivo' | 'ferramenta' | 'app' | 'contacto' | 'definicao' | 'perguntar' | 'pesquisar';

export type BarItem = {
  id: string;
  kind: BarKind;
  title: string;
  subtitle?: string;
  score: number;
  tool?: string;
  args?: Record<string, unknown>;
  risk?: ToolRisk;
  /** Passos planeados por regras, para mostrar antes de correr. */
  steps?: string[];
  /** Texto para pôr na barra quando a ferramenta precisa de mais dados. */
  example?: string;
  appKey?: string;
  contactId?: string;
  settingId?: string;
  query?: string;
};

export type BarApp = { key: string; label: string };
export type BarContact = { id: string; name: string; unread: number };
export type BarSetting = { id: string; title: string; keywords: string };

export type BarSources = {
  tools: Tool[];
  apps: BarApp[];
  contacts: BarContact[];
  settings: BarSetting[];
  weights?: Record<string, number>;
  /** O modelo do telefone está pronto e fora do modo seguro. */
  modelReady: boolean;
};

export type Intent = 'vazio' | 'comando' | 'objectivo' | 'texto';

/** Ferramentas que a barra usa: as internas (tocar e escrever noutras apps) ficam no chat do FDAIE. */
export const barTools = (tools: Tool[]) => tools.filter((t) => !t.internal);

/** Que tipo de pedido é: um comando que uma ferramenta percebe, um objectivo para o agente, ou texto livre. */
export function intentOf(q: string, tools: Tool[], modelReady: boolean, weights: Record<string, number> = {}): Intent {
  const t = q.trim();
  if (!t) return 'vazio';
  const usable = barTools(tools);
  if (explicitGoal(t)) return 'objectivo';
  if (looksLikeGoal(t)) {
    const plan = planFast(t, usable, { weights });
    if (plan.steps.length >= 2 && !plan.unmatched.length) return 'objectivo';
    if (modelReady) return 'objectivo';
  }
  if (matchPart(t, usable, weights)) return 'comando';
  return 'texto';
}

/** Pontuação de um nome para o que foi escrito: começo do nome, começo de uma palavra, ou parte. */
export function nameScore(name: string, q: string): number {
  const n = fold(name).trim(), f = fold(q).trim();
  if (!f || !n) return 0;
  if (n === f) return 34;
  if (n.startsWith(f)) return 30;
  if (n.split(/[^a-z0-9]+/).some((w) => w.startsWith(f))) return 22;
  if (f.length >= 3 && n.includes(f)) return 12;
  return 0;
}

/** Sugestões ao vivo para o texto da barra, das mais úteis para as menos. As duas últimas são sempre perguntar e procurar. */
export function barSuggestions(q: string, src: BarSources, limit = 8): BarItem[] {
  const text = q.trim();
  if (!text) return [];
  const weights = src.weights ?? {};
  const usable = barTools(src.tools);
  const items: BarItem[] = [];
  const intent = intentOf(text, src.tools, src.modelReady, weights);

  if (intent === 'objectivo') {
    const plan = planFast(text, usable, { weights });
    const byRules = plan.steps.length >= 2 && !plan.unmatched.length;
    items.push({
      id: 'objectivo', kind: 'objectivo', score: 95, query: text,
      title: byRules ? `Fazer ${plan.steps.length} passos` : 'Pedir ao agente',
      subtitle: byRules ? plan.steps.map((s) => toolLabel(s.tool)).join(', ') : src.modelReady ? 'Planeia com o modelo do telefone e mostra cada passo' : 'O agente mostra cada passo e pede confirmação no que é externo',
      steps: byRules ? plan.steps.map((s) => actionTitle(s.tool, s.args)) : undefined,
    });
  }

  const direct = matchPart(text, usable, weights);
  if (direct && intent !== 'objectivo') {
    items.push({ id: `fazer:${direct.tool.name}`, kind: 'fazer', score: 100, tool: direct.tool.name, args: direct.args, risk: direct.tool.risk, title: actionTitle(direct.tool, direct.args), subtitle: riskText(direct.tool.risk) });
  }

  for (const r of rankTools(text, usable, { k: 4, weights })) {
    if (direct && r.tool.name === direct.tool.name) continue;
    const needs = Object.values(r.tool.params).some((p) => p.required);
    items.push({
      id: `ferramenta:${r.tool.name}`, kind: 'ferramenta', score: 40 + Math.min(30, r.score), tool: r.tool.name, args: {}, risk: r.tool.risk,
      title: toolLabel(r.tool), subtitle: needs ? 'Precisa de mais dados: toque para escrever' : riskText(r.tool.risk),
      example: needs ? (r.tool.examples?.[0] ?? undefined) : undefined,
    });
  }

  for (const a of src.apps) {
    const s = nameScore(a.label, text);
    if (s) items.push({ id: `app:${a.key}`, kind: 'app', score: 26 + s, title: a.label, get subtitle() { return tLauncher('d_agentico_barra.abrir'); }, appKey: a.key });
  }
  for (const c of src.contacts) {
    const s = nameScore(c.name, text);
    if (s) items.push({ id: `contacto:${c.id}`, kind: 'contacto', score: 20 + s, title: c.name, subtitle: c.unread ? `${c.unread} por ler nas Conversas` : 'Abrir a conversa', contactId: c.id });
  }
  for (const st of src.settings) {
    const s = Math.max(nameScore(st.title, text), fold(st.keywords).split(/[^a-z0-9]+/).some((w) => w.length >= 3 && w.startsWith(fold(text).trim())) ? 14 : 0);
    if (s) items.push({ id: `definicao:${st.id}`, kind: 'definicao', score: 10 + s, title: st.title, get subtitle() { return tLauncher('d_agentico_barra.definicoes'); }, settingId: st.id });
  }

  const seen = new Set<string>();
  const top = items
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
    .slice(0, Math.max(0, limit - 2));
  return [
    ...top,
    { id: 'perguntar', kind: 'perguntar', score: 2, get title() { return tLauncher('d_agentico_barra.perguntar_ao_fdaie'); }, subtitle: text, query: text },
    { id: 'pesquisar', kind: 'pesquisar', score: 1, get title() { return tLauncher('d_agentico_barra.procurar_tudo'); }, subtitle: text, query: text },
  ];
}
