import type { Tool } from './tools';
import { checkArgs } from './tools';
import { cut, fold } from './texto';
import { normalizar, type Rota } from './intencao';
import { diaDe, duracaoDe, duracaoTexto, enumDe, horaDe, limpar, numeroDe, periodoDe } from './slots';

/*
 * Estado da conversa a curto prazo: o último passo (ferramenta, valores e resultado), a última pessoa de quem se
 * falou e a última resposta. Serve para perceber seguimentos sem modelo:
 * - elipses: "e amanhã?", "e no mês?", "e as do Pedro?", "e à Talatona?", "e sobre o 1º de Agosto?";
 * - correcções: "não, às 8", "afinal 6 e meia", "muda para as 16", "não, à Joana", "não, foram dois";
 * - repetições: "outra vez", "de novo";
 * - referências: "manda isso à Joana", "responde-lhe que chego às 8", "guarda isso numa nota",
 *   "cria uma tarefa com isso", "lembra-me disso amanhã às 9", "o que disse ela?".
 * Vive só na memória da sessão (nunca vai para o disco) e expira ao fim de 15 minutos sem conversa.
 */

const VALIDADE_MS = 15 * 60_000;

type PassoVisto = { tool: string; args: Record<string, unknown>; resultado: string };
export type Dialogo = {
  ultimo: (PassoVisto & { pedido: string }) | null;
  pessoa: string | null;
  resposta: string | null;
  at: number;
};

export const dialogoVazio = (): Dialogo => ({ ultimo: null, pessoa: null, resposta: null, at: 0 });

/** Junta um turno ao estado: o último passo com ferramenta, a pessoa mencionada e a resposta final. */
export function lembrar(d: Dialogo, pedido: string, passos: { tool: string; args: Record<string, unknown>; status?: string; resultado?: string }[], final: string, now: number): Dialogo {
  const validos = passos.filter((p) => p.tool && p.status !== 'skip' && p.status !== 'undone');
  const ult = validos[validos.length - 1];
  let pessoa = d.pessoa;
  for (const p of validos) { const c = p.args?.conversa ?? p.args?.para; if (typeof c === 'string' && c.trim()) pessoa = c.trim(); }
  return {
    ultimo: ult ? { tool: ult.tool, args: { ...ult.args }, resultado: cut(ult.resultado ?? '', 600), pedido } : d.ultimo,
    pessoa,
    resposta: final ? cut(final, 600) : d.resposta,
    at: now,
  };
}

export type Seguimento =
  | { tipo: 'passos'; goal: string; passos: { tool: Tool; args: Record<string, unknown> }[]; corrige: boolean }
  | { tipo: 'pergunta'; pergunta: string; rota: Rota | null };

const PREP = /^(?:(?:para|pra|pro|com|de|do|da|dos|das|em|no|na|nos|nas|sobre|acerca de|a|ao|aos|as|o|os|um|uma)\s+)+/;
/** Tira preposições e artigos do início ("às do Pedro" fica "Pedro"), mantendo acentos e maiúsculas do original. */
function semPrep(orig: string): string {
  const f = fold(orig);
  const m = f.match(PREP);
  return limpar(m ? orig.slice(m[0].length) : orig).replace(/[?!.]+$/, '').trim();
}

const temParam = (t: Tool, k: string) => !!t.params[k];

/** Novo valor para um parâmetro da última ferramenta, a partir do resto da frase ("às 8", "amanhã", "à Joana"). */
function novoValor(t: Tool, args: Record<string, unknown>, restoOrig: string): Record<string, unknown> | null {
  const r = fold(restoOrig).trim();
  if (!r) return null;
  // Períodos e dias (agenda, métricas, tarefas).
  for (const k of ['periodo', 'vista']) {
    const p = t.params[k];
    if (!p?.enum) continue;
    const v = enumDe(r, p.enum) ?? (() => { const per = periodoDe(r); if (per && p.enum!.includes(per)) return per; const d = diaDe(r); return d && p.enum!.includes(d) ? d : null; })();
    if (v) return { [k]: v };
  }
  // Horas.
  if (temParam(t, 'hora')) {
    const h = horaDe(/^\d{1,2}$/.test(r) ? `as ${r}` : r);
    if (h) return { hora: h, ...(temParam(t, 'value') && t.name === 'telefone.set_alarm' ? { value: Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) } : {}) };
  }
  if (temParam(t, 'duracao')) {
    const s = duracaoDe(r) ?? (() => { const n = numeroDe(r); if (!n) return null; const antes = duracaoDe(String(args.duracao ?? '')) ?? 60; return antes % 3600 === 0 && antes >= 3600 ? n * 3600 : antes < 60 ? n : n * 60; })();
    if (s) return { duracao: duracaoTexto(s) };
  }
  // Números: água, valores, volume e brilho.
  const n = numeroDe(r);
  if (n !== null) {
    if (temParam(t, 'ml')) return { ml: /\b(ml|litros?)\b/.test(r) ? (/\blitros?\b/.test(r) ? n * 1000 : n) : n <= 10 ? Math.round(n * 250) : n };
    if (temParam(t, 'valor')) return { valor: n };
    if (temParam(t, 'value')) return { value: n };
    if (temParam(t, 'humor')) return { humor: n };
  }
  // Texto: pessoa, destino, pesquisa, termo.
  const txt = semPrep(restoOrig);
  if (!txt || txt.length > 80) return null;
  for (const k of ['conversa', 'para', 'destino', 'pesquisa', 'termo', 'referencia', 'endereco']) if (temParam(t, k)) return { [k]: txt };
  return null;
}

const ELIPSE = /^(?:e|e entao|e quanto a|e para|e pra)\s+(.+)$/;
const CORRIGE = /^(?:nao|não)\s*[,.]?\s+(?:(?:e|era|foi|foram|sao|antes|mas)\s+)?(.+)$|^afinal\s+(?:(?:e|foi|foram|sao)\s+)?(.+)$|^(?:muda|mude|altera|troca|passa)(?:\s+(?:isso|para|pra|isto))*\s+(?:para|pra)?\s*(.+)$|^(?:antes|melhor|corrige)\s*[,:]?\s+(.+)$/;
const REPETE = /^(?:outra vez|de novo|novamente|repete|repetir|mais uma vez|faz outra vez|faz de novo)$/;
const ISSO = '(?:isso|isto|esse resultado|essa resposta|a resposta|o resultado|essa lista|essa informacao)';

/**
 * Resolve um pedido que só faz sentido com o turno anterior. Devolve null quando o pedido se percebe sozinho
 * (ou não há contexto recente), para seguir o caminho normal.
 */
export function resolverSeguimento(texto: string, d: Dialogo, tools: Tool[], now: number): Seguimento | null {
  const { orig, f } = normalizar(texto);
  if (!f) return null;
  const recente = d.at > 0 && now - d.at <= VALIDADE_MS;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const passo = (name: string, args: Record<string, unknown>, corrige = false): Seguimento | null => {
    const t = byName.get(name);
    if (!t) return null;
    const c = checkArgs(t, args);
    return c.ok ? { tipo: 'passos', goal: orig, passos: [{ tool: t, args: c.args }], corrige } : null;
  };
  const conteudo = d.resposta ?? d.ultimo?.resultado ?? null;

  // "manda isso à Joana", "envia-lhe isto", "partilha isso com o Pedro"
  const manda = f.match(new RegExp(`^(?:manda|mandar|envia|enviar|mande|envie|partilha|partilhar|reencaminha)(?:-lhe| lhe)?\\s+${ISSO}(?:\\s+(?:a|ao|para|pra|pro|com)\\s+(.+))?$|^(?:manda|envia|mande|envie)-lhe\\s+${ISSO}$`));
  if (manda) {
    if (!recente || !conteudo) return { tipo: 'pergunta', pergunta: 'O que quer que envie? Não tenho nada recente para enviar.', rota: null };
    const quem = manda[1] ? semPrep(orig.slice(orig.length - manda[1].length)) : d.pessoa;
    const t = byName.get('conversas.mensagem.enviar');
    if (!t) return null;
    if (!quem) return { tipo: 'pergunta', pergunta: 'A quem envio?', rota: { tool: t, args: { texto: conteudo }, confianca: 0.95, origem: 'intencao', falta: ['conversa'], pergunta: 'A quem envio?' } };
    return passo('conversas.mensagem.enviar', { conversa: quem, texto: conteudo });
  }

  // "responde-lhe que chego às 8", "diz-lhe que já saí"
  const responde = f.match(/^(?:responde|responder|responda|diz|diga|escreve|escreva|manda|envia)(?:-lhe| lhe)\s+(?:a dizer\s+|dizendo\s+)?(?:que\s+)?(.+)$|^responde(?:r)?\s+(?:a dizer\s+|dizendo\s+)?que\s+(.+)$/);
  if (responde && recente && d.pessoa) {
    const g = responde[1] ?? responde[2];
    const at = f.lastIndexOf(g);
    return passo('conversas.mensagem.enviar', { conversa: d.pessoa, texto: limpar(orig.slice(at)) });
  }

  // "o que disse ela?", "e o que respondeu ele?"
  if (/^(?:e\s+)?o que (?:e que )?(?:disse|respondeu|escreveu|mandou)\s+(?:ela|ele)$/.test(f) && recente && d.pessoa) return passo('conversas.mensagens.ler', { conversa: d.pessoa });

  // "guarda isso numa nota", "anota isso", "cria uma tarefa com isso", "lembra-me disso amanhã às 9"
  if (new RegExp(`^(?:guarda|grava|anota|aponta|poe|mete|regista)\\s+${ISSO}(?:\\s+(?:numa|nas|em|como)\\s+notas?)?$|^(?:faz|cria|criar)\\s+uma nota com ${ISSO}$`).test(f)) {
    if (!recente || !conteudo) return { tipo: 'pergunta', pergunta: 'O que quer que anote?', rota: null };
    return passo('notas.nota.criar', { titulo: cut(d.ultimo?.pedido ?? 'Do FDAIE', 40), texto: conteudo });
  }
  if (new RegExp(`^(?:faz|cria|criar|adiciona)\\s+uma tarefa com ${ISSO}$`).test(f)) {
    if (!recente || !conteudo) return { tipo: 'pergunta', pergunta: 'Qual é a tarefa?', rota: null };
    return passo('tarefas.tarefa.criar', { titulo: cut(conteudo, 120) });
  }
  const lembra = f.match(/^(?:lembra-me|lembra me|lembra|avisa-me|avisa me|avisa)\s+(?:disso|disto|dessa|desse)(.*)$/);
  if (lembra) {
    if (!recente || !(d.ultimo?.pedido || conteudo)) return { tipo: 'pergunta', pergunta: 'De que quer que o lembre, e a que horas?', rota: null };
    const titulo = cut(conteudo ?? d.ultimo!.pedido, 120);
    const hora = horaDe(lembra[1]);
    const t = byName.get('agenda.lembrete.criar');
    if (!t) return null;
    const dia = diaDe(lembra[1]) === 'amanha' ? isoDe(now + 86_400_000) : undefined;
    if (!hora) return { tipo: 'pergunta', pergunta: 'A que horas?', rota: { tool: t, args: { titulo, ...(dia ? { data: dia } : {}) }, confianca: 0.95, origem: 'intencao', falta: ['hora'], pergunta: 'A que horas?' } };
    return passo('agenda.lembrete.criar', { titulo, hora, ...(dia ? { data: dia } : {}) });
  }

  if (!recente || !d.ultimo) return null;
  const ult = d.ultimo;
  const t = byName.get(ult.tool);
  if (!t) return null;

  if (REPETE.test(f)) return passo(ult.tool, ult.args);

  const mc = f.match(CORRIGE);
  const me = mc ? null : f.match(ELIPSE);
  const g = mc ? (mc[1] ?? mc[2] ?? mc[3] ?? mc[4]) : me?.[1];
  if (!g) return null;
  // Um pedido completo depois de "e" ("e liga a lanterna") segue o caminho normal.
  if (me && /^(?:liga|desliga|abre|toca|poe|mete|cria|marca|manda|envia|procura|anota|regista|comeca|inicia|termina)\b/.test(g)) return null;
  const restoOrig = orig.slice(orig.length - g.length);
  const novo = novoValor(t, ult.args, restoOrig);
  if (!novo) return null;
  const corrige = !!mc && t.risk !== 'read';
  return passo(ult.tool, { ...ult.args, ...novo }, corrige);
}

const p2 = (n: number) => String(n).padStart(2, '0');
function isoDe(t: number) { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
