import type { Tool, ToolRisk } from '@nothing/services/agente/tools';
import { rotaPronta as matchPart } from '@nothing/services/agente/intencao';
import { rankTools } from '@nothing/services/agente/rank';
import { cut } from '@nothing/services/agente/texto';

/*
 * Acções do agente fora do chat: "Fazer: ..." na pesquisa universal e as acções de uma app no menu do toque sem
 * largar (ícones, widgets e Recentes). Lógica pura, testada em __tests__/launcher-agentico.test.ts.
 */

export type ToolAction = {
  id: string;
  title: string;
  subtitle: string;
  tool: string;
  args: Record<string, unknown>;
  risk: ToolRisk;
  /** Corre já com estes argumentos; falso quando a ferramenta precisa de dados que só a pessoa pode dar. */
  direct: boolean;
  /** Frase de exemplo para pôr na barra quando não corre já. */
  example?: string;
};

/** Nome curto de uma ferramenta: a primeira frase da descrição, sem ponto final, até 48 caracteres. */
export function toolLabel(t: Pick<Tool, 'description' | 'name'>): string {
  const first = String(t.description ?? '').split(/(?<=[a-zà-ú0-9)])\.(?:\s|$)|:\s/i)[0].trim().replace(/[.:]+$/, '');
  return cut(first || t.name, 48);
}

/** Título de uma chamada: o nome curto e os valores, por exemplo "Mudar o volume da música: 30". */
export function actionTitle(t: Pick<Tool, 'description' | 'name' | 'params'>, args: Record<string, unknown>): string {
  const vals = Object.keys(t.params)
    .filter((k) => args[k] !== undefined && args[k] !== '')
    .map((k) => (typeof args[k] === 'boolean' ? (args[k] ? 'ligar' : 'desligar') : cut(String(args[k]), 40)));
  return vals.length ? `${toolLabel(t)}: ${vals.join(', ')}` : toolLabel(t);
}

/** O que acontece ao tocar, em palavras simples. */
export function riskText(risk: ToolRisk): string {
  return risk === 'read' ? 'Só lê' : risk === 'write' ? 'Muda dados no telefone, com Desfazer quando possível' : 'Pede a sua confirmação antes';
}

const RISK_ORDER: Record<ToolRisk, number> = { read: 0, write: 1, external: 2 };
const needsInput = (t: Tool) => Object.values(t.params).some((p) => p.required);

/**
 * "Fazer: ..." para a pesquisa universal. Primeiro a ferramenta que reconhece a frase (corre com esses argumentos);
 * depois as mais parecidas que correm sem dados. Nunca ferramentas internas.
 */
export function searchActions(q: string, tools: Tool[], weights: Record<string, number> = {}, k = 3): ToolAction[] {
  const text = q.trim();
  if (text.length < 2) return [];
  const usable = tools.filter((t) => !t.internal);
  const out: ToolAction[] = [];
  const m = matchPart(text, usable, weights);
  if (m) out.push({ id: `fazer:${m.tool.name}`, title: `Fazer: ${actionTitle(m.tool, m.args)}`, subtitle: riskText(m.tool.risk), tool: m.tool.name, args: m.args, risk: m.tool.risk, direct: true });
  for (const r of rankTools(text, usable, { k: k + 2, weights })) {
    if (out.length >= k) break;
    if (m && r.tool.name === m.tool.name) continue;
    if (needsInput(r.tool) || r.score < 3) continue;
    out.push({ id: `fazer:${r.tool.name}`, title: `Fazer: ${toolLabel(r.tool)}`, subtitle: riskText(r.tool.risk), tool: r.tool.name, args: {}, risk: r.tool.risk, direct: true });
  }
  return out.slice(0, k);
}

/**
 * Acções de uma app (ou de várias, como a família Saúde) para o toque sem largar: as que correm já primeiro,
 * depois pelo peso aprendido e pelo risco (ler antes de mudar, mudar antes de externo). Nunca internas.
 */
export function appActions(apps: string | string[], tools: Tool[], weights: Record<string, number> = {}, k = 4): ToolAction[] {
  const ids = new Set(Array.isArray(apps) ? apps : [apps]);
  return tools
    .filter((t) => ids.has(t.app) && !t.internal)
    .sort((a, b) => Number(needsInput(a)) - Number(needsInput(b))
      || (weights[b.name] ?? 1) - (weights[a.name] ?? 1)
      || RISK_ORDER[a.risk] - RISK_ORDER[b.risk]
      || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, k))
    .map((t) => {
      const direct = !needsInput(t);
      return {
        id: `app:${t.name}`, title: toolLabel(t), tool: t.name, args: {}, risk: t.risk, direct,
        subtitle: direct ? riskText(t.risk) : 'Abre a barra FDAIE para dizer o que quer',
        example: direct ? undefined : (t.examples?.[0] ?? toolLabel(t)),
      };
    });
}

/** Módulos de cada widget, para as acções do agente no toque sem largar de um widget. */
export const WIDGET_APPS: Record<string, string[]> = {
  music: ['audio', 'music'], event: ['calendar', 'assistant'], holiday: ['calendar'], date: ['calendar'], weather: ['assistant'],
  battery: ['assistant'], fdaie: ['assistant'], clock: ['assistant'], digital: ['assistant'], torch: ['assistant'],
  quote: ['motivation'], aprende: ['study'], search: ['assistant'],
};
