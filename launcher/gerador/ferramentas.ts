import { load, save } from '@nothing/core/storage';
import { registerTool } from '@nothing/services/agente/tools';
import { fold } from '@nothing/services/agente/texto';
import { getTraces, onProactiveChange } from '@nothing/services/agente/proactivos';
import { catalogoActual } from '@nothing/services/gerador/catalogo';
import { comporPorRegras, conceitosDe } from '@nothing/services/gerador/compor';
import { observacoesDeExecucoes } from '@nothing/services/gerador/aprender';
import { registarObservacoes } from '@nothing/services/gerador/store';

/*
 * O Ecrã por pedido no agente do FDAIE: duas ferramentas de leitura que só abrem ecrãs (a barra e o chat mostram o
 * botão Abrir) e o observador que aprende, das execuções do agente, que coisas a pessoa consulta juntas.
 */

const espacos = (t: string) => String(t ?? '').normalize('NFC').replace(/[?!.]+$/, '').replace(/\s+/g, ' ').trim();
const limpo = (t: string) => fold(espacos(t));
/** O fim da frase como a pessoa a escreveu (com acentos), quando o texto dobrado tem o mesmo comprimento. */
function original(texto: string, dobrado: string, resto: string): string {
  const o = espacos(texto);
  return o.length === dobrado.length ? o.slice(dobrado.length - resto.length).trim() : resto;
}

/** "mostra-me o meu dia", "painel da saúde", "monta um painel com água e jejum": devolve o pedido do painel. */
export function pedidoDePainel(texto: string): string | null {
  const t = limpo(texto);
  const m = /^(?:mostra(?:-me| me)?|abre|monta(?:-me| me)?|faz(?:-me| me)?)\s+(?:um |o )?painel(?:\s+(?:de|do|da|com|para))?\s+(.+)$/.exec(t)
    ?? /^painel(?:\s+(?:de|do|da|com|para))?\s+(.+)$/.exec(t)
    ?? /^mostra(?:-me| me)?\s+(.+)$/.exec(t);
  if (!m) return null;
  const resto = m[1].trim();
  // Sem a palavra painel, só pedidos que juntam várias coisas (ou "o meu dia"), para não tirar frases a outras ferramentas.
  const { ids, macro } = conceitosDe(resto);
  if (!/painel/.test(t) && !macro && ids.length < 2) return null;
  return ids.length || macro ? original(texto, t, resto) : null;
}

/** "cria um widget com jejum e água": devolve o pedido do widget. */
export function pedidoDeWidget(texto: string): string | null {
  const t = limpo(texto);
  const m = /^(?:cria(?:-me| me)?|criar|faz(?:-me| me)?|monta(?:-me| me)?|quero|gera(?:-me| me)?)\s+(?:um |uns )?widgets?(?:\s+(?:com|de|do|da|para|que mostre|a mostrar))?\s*(.*)$/.exec(t);
  return m ? (m[1].trim() ? original(texto, t, m[1].trim()) : '') : null;
}

let registadas = false;
export function registarFerramentasGerador() {
  if (registadas) return;
  registadas = true;

  registerTool({
    name: 'gerador.painel.mostrar', app: 'gerador', risk: 'read', final: true,
    description: 'Mostrar um painel feito por pedido com os dados do telefone, por exemplo o meu dia, saúde de hoje, jejum e água',
    params: { pedido: { type: 'string', description: 'O que mostrar no painel, por omissão o meu dia.' } },
    examples: ['mostra-me o meu dia', 'painel da saúde', 'monta um painel com água e jejum'],
    match: (t) => { const p = pedidoDePainel(t); return p ? { pedido: p } : null; },
    run: async (a) => {
      const pedido = String(a.pedido ?? '').trim().slice(0, 200) || 'o meu dia';
      const r = comporPorRegras(pedido, catalogoActual(), { modo: 'painel' });
      const text = r.espec ? `Painel pronto: ${r.espec.titulo}.` : 'Abro o Painel por pedido para compor isto.';
      return { ok: true, text, data: { titulo: r.espec?.titulo ?? null, open: { module: 'gerador', screen: 'painel', params: { pedido } } } };
    },
  });

  registerTool({
    name: 'gerador.widget.criar', app: 'gerador', risk: 'read', final: true,
    description: 'Abrir a criação de um widget por pedido para o ecrã inicial, com o que a pessoa quer ver',
    params: { pedido: { type: 'string', description: 'O que o widget deve mostrar, por exemplo jejum e água lado a lado.' } },
    examples: ['cria um widget com jejum e água', 'quero um widget de música e tempo'],
    match: (t) => { const p = pedidoDeWidget(t); return p === null ? null : p ? { pedido: p } : {}; },
    run: async (a) => {
      const pedido = String(a.pedido ?? '').trim().slice(0, 200);
      return { ok: true, text: pedido ? `Abro a criação do widget: ${pedido}.` : 'Abro a criação de um widget por pedido.', data: { open: { module: 'gerador', screen: 'index', params: { criar: true, ...(pedido ? { pedido } : {}) } } } };
    },
  });
}

// ------------------------------------------------------------------ observador das execuções do agente

const ULTIMA = 'gerador:ultimaExecucao';
let aObservar = false;
type Exec = { startedAt?: number; steps?: { tool?: string | null; status?: string }[] };

async function lerNovas() {
  const desde = await load<number>(ULTIMA, 0);
  const execucoes = await getTraces<Exec>();
  const novas = observacoesDeExecucoes(execucoes, typeof desde === 'number' ? desde : 0);
  const ultima = Math.max(desde || 0, ...execucoes.map((e) => (typeof e?.startedAt === 'number' ? e.startedAt : 0)));
  if (ultima > (desde || 0)) await save(ULTIMA, ultima);
  await registarObservacoes(novas);
}

/** Cada execução guardada no registo do agente passa a consultas (só o conceito e a hora). */
export function observarExecucoes() {
  if (aObservar) return;
  aObservar = true;
  lerNovas().catch(() => {});
  onProactiveChange(() => { lerNovas().catch(() => {}); });
}
