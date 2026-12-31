import type { Tool } from './tools';
import { checkArgs } from './tools';
import { scoreTool } from './rank';
import { fold } from './texto';

/*
 * Planeador sem modelo: divide o objectivo em pedidos e procura, para cada um, a ferramenta que o reconhece
 * (campo match). Serve quando o telefone não tem modelo descarregado, está em modo seguro, ou o pedido é
 * claro o bastante para não gastar o modelo.
 */

/** Verbos que começam um novo pedido depois de "e" ou de vírgula. */
const VERBS = 'abre|abrir|abra|liga|ligar|desliga|desligar|poe|mete|muda|mudar|aumenta|baixa|toca|tocar|cria|criar|marca|marcar|lembra-me|acorda-me|'
  + 'procura|procurar|pesquisa|pesquisar|junta|juntar|adiciona|adicionar|aplica|aplicar|regista|registar|mostra|mostrar|diz-me|ler|resume|resumir|'
  + 'envia|enviar|manda|mandar|escreve|escrever|guarda|guardar|apaga|apagar|comeca|comecar|inicia|iniciar|termina|terminar|parar|verifica|verificar|'
  + 'alarme|temporizador|volume|brilho|tema|lanterna|tarefa|bateria';
const SPLIT = new RegExp(`\\s*(?:;|\\be depois\\b|\\bdepois disso\\b|\\be a seguir\\b|\\be em seguida\\b|,?\\s+e\\s+(?=(?:${VERBS})\\b)|,\\s*(?=(?:${VERBS})\\b))\\s*`, 'i');

/** Tira o prefixo que pede o agente ("agente:", "objectivo:"). */
export function stripGoalPrefix(text: string): string {
  return text.trim().replace(/^(?:agente|objectivo|objetivo|faz por mim|trata disto)\s*:\s*/i, '').trim();
}

/** Divide um objectivo em pedidos simples. */
export function splitGoal(text: string): string[] {
  const t = stripGoalPrefix(text);
  // A divisão é feita sobre o texto sem acentos, para os verbos coincidirem; os cortes voltam ao texto original.
  const f = fold(t);
  const out: string[] = [];
  let rest = t, restF = f;
  const same = t.length === f.length;
  for (let guard = 0; guard < 20; guard++) {
    // "é" fica "e" sem acentos: "a minha intenção é terminar" não se divide (só "e" no original).
    let from = 0, m: RegExpExecArray | null = null;
    for (let k = 0; k < 10; k++) {
      const g = new RegExp(SPLIT.source, 'gi'); g.lastIndex = from;
      const x = g.exec(restF);
      if (!x) break;
      if (same && /[éÉ]/.test(rest.slice(x.index, x.index + x[0].length))) { from = x.index + x[0].length; continue; }
      m = x; break;
    }
    if (!m) break;
    out.push(rest.slice(0, m.index));
    rest = rest.slice(m.index + m[0].length);
    restF = restF.slice(m.index + m[0].length);
  }
  out.push(rest);
  return out.map((x) => x.trim().replace(/[.!]+$/, '')).filter(Boolean);
}

export type PlannedStep = { part: string; tool: Tool; args: Record<string, unknown> };
export type Plan = { steps: PlannedStep[]; unmatched: string[] };

/** Ferramenta e argumentos para um pedido simples, ou null. Entre várias que reconhecem o pedido, ganha a de maior pontuação. */
export function matchPart(part: string, tools: Tool[], weights: Record<string, number> = {}): { tool: Tool; args: Record<string, unknown> } | null {
  let best: { tool: Tool; args: Record<string, unknown>; s: number } | null = null;
  for (const t of tools) {
    if (!t.match) continue;
    let a: Record<string, unknown> | null = null;
    try { a = t.match(part); } catch { a = null; }
    if (!a) continue;
    const c = checkArgs(t, a);
    if (!c.ok) continue;
    const s = scoreTool(t, part) * (weights[t.name] ?? 1);
    if (!best || s > best.s) best = { tool: t, args: c.args, s };
  }
  return best ? { tool: best.tool, args: best.args } : null;
}

/** Plano completo, até max passos. */
export function planGoal(goal: string, tools: Tool[], o: { split?: (s: string) => string[]; weights?: Record<string, number>; max?: number } = {}): Plan {
  const parts = (o.split ?? splitGoal)(stripGoalPrefix(goal)).slice(0, o.max ?? 6);
  const steps: PlannedStep[] = [];
  const unmatched: string[] = [];
  for (const part of parts) {
    const m = matchPart(part, tools, o.weights);
    if (m) steps.push({ part, ...m });
    else unmatched.push(part);
  }
  return { steps, unmatched };
}

/**
 * O pedido parece um objectivo em vários passos (e não um comando simples)?
 * Prefixo explícito, verbos de planear, ou dois ou mais pedidos ligados.
 */
export function looksLikeGoal(text: string): boolean {
  const t = fold(text.trim());
  if (/^(agente|objectivo|objetivo|faz por mim|trata disto)\s*:/.test(t)) return true;
  if (/^(prepara|prepara-me|organiza|organiza-me|planeia|planeia-me|trata de|ajuda-me a preparar)\b/.test(t)) return true;
  return splitGoal(text).length >= 2;
}

/** Pedido com prefixo explícito ou verbo de planear (vai sempre ao agente). */
export function explicitGoal(text: string): boolean {
  const t = fold(text.trim());
  return /^(agente|objectivo|objetivo|faz por mim|trata disto)\s*:/.test(t) || /^(prepara|prepara-me|organiza|organiza-me|planeia|planeia-me|trata de|ajuda-me a preparar)\b/.test(t);
}
