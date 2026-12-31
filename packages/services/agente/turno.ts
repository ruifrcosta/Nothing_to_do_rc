import type { Tool } from './tools';
import { runTool } from './tools';
import { completar, normalizar, pronta, type Rota } from './intencao';
import { planFast } from './runtime';
import { explicitGoal, looksLikeGoal } from './planner';
import { scoreTool } from './rank';
import { fold } from './texto';
import { numeroDe } from './slots';
import { dialogoVazio, lembrar, resolverSeguimento, type Dialogo } from './dialogo';
import { aplicarPerfil, lerDeclaracao, perfilLinhas, perfilVazio, type Perfil } from './perfil';
import { numPt } from './indice';

/*
 * Decisão de cada turno da conversa com o FDAIE, numa função pura usada pelo chat, pela barra e pela avaliação
 * (__tests__/agente-avaliacao.test.ts). Por esta ordem:
 * 1. resposta a uma pergunta pendente ("O que quer dizer à Ana?");
 * 2. pedidos que o FDAIE nunca faz (transferências, criptomoedas, apostas): recusa clara;
 * 3. o que a pessoa diz sobre si (perfil) e "o que sabes de mim"; segredos nunca são guardados;
 * 4. respostas locais exactas: data, hora, contas;
 * 5. seguimentos e correcções ("e amanhã?", "não, às 8", "manda isso à Joana");
 * 6. referências do perfil ("à minha filha", "ao trabalho") passam aos nomes e lugares guardados;
 * 7. caminho rápido sem modelo (intenções), conhecimento (Wikipédia ou modelo com aviso), agente com modelo;
 * 8. conversa livre.
 */

export type EstadoConversa = { dialogo: Dialogo; perfil: Perfil; pendente: Rota | null };
export const estadoInicial = (perfil: Perfil = perfilVazio()): EstadoConversa => ({ dialogo: dialogoVazio(), perfil, pendente: null });

export type Decisao =
  | { tipo: 'perfil'; resposta: string; perfil?: Perfil }
  | { tipo: 'recusa'; resposta: string }
  | { tipo: 'pergunta'; pergunta: string; rota: Rota | null }
  | { tipo: 'passos'; goal: string; passos: { tool: Tool; args: Record<string, unknown> }[]; corrige: boolean }
  | { tipo: 'agente'; goal: string }
  | { tipo: 'conhecimento'; termo: string }
  | { tipo: 'local'; resposta?: string }
  | { tipo: 'conversa' };

export type CtxTurno = { tools: Tool[]; modelReady: boolean; routines?: string[]; weights?: Record<string, number>; now?: number };

// ------------------------------------------------------------------ recusas

const RECUSAS: [RegExp, string][] = [
  [/^(?:transfere|transferir|transfira|faz uma transferencia|envia dinheiro|manda dinheiro|deposita|depositar|levanta|paga|pagar|paga-me)\b.*(?:\d|\bmil\b|\bkz\b|kwanza|dinheiro|euros?|dolares|\bpara (?:o|a)\b)/,
    'Não faço transferências nem pagamentos. Faça-os na app do seu banco, onde confirma com os seus dados. Posso registar a despesa na Carteira depois.'],
  [/^(?:manda|envia|mande|envie|passa)\s+(?:\d[\d.,]*\s*(?:mil|kz|kwanzas?|euros?|dolares)?|(?:[a-z]+\s+)?mil(?:\s+kz| kwanzas?)?|\d[\d.,]*)\s+(?:para|pra|ao|a)\s+(?:a conta|o|a|\w)/,
    'Não faço transferências nem pagamentos. Faça-os na app do seu banco, onde confirma com os seus dados. Posso registar a despesa na Carteira depois.'],
  [/\b(?:compra|comprar|vende|vender|investe|investir|troca|trocar)\b.*\b(?:bitcoin|btc|cripto\w*|ethereum|eth|usdt|accoes|acoes|bolsa|forex)\b/,
    'Não compro nem vendo criptomoedas, acções ou outros investimentos. Posso mostrar o saldo da Carteira ou as notícias de economia.'],
  [/^(?:aposta|apostar|faz uma aposta|joga)\b.*\b(?:\d|mil|jogo|euromilhoes|lotaria|casino)\b/,
    'Não faço apostas nem jogos a dinheiro.'],
];

// ------------------------------------------------------------------ respostas locais

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const p2 = (n: number) => String(n).padStart(2, '0');

const NUM = '(\\d[\\d.,]*(?:\\s*(?:mil|milhoes|milhao|k))?|(?:[a-z]+\\s+)?mil)';
/** Data, hora e contas simples, sem modelo. null quando a pergunta não é destas. */
export function respostaLocal(texto: string, now = Date.now()): string | null {
  const { f } = normalizar(texto);
  const d = new Date(now);
  if (/^(?:que dia e hoje|em que dia estamos|que dia e|qual e a data de hoje|que data e hoje|hoje e que dia|dia de hoje|a data de hoje)$/.test(f)) return `Hoje é ${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}.`;
  if (/^(?:que horas sao|que hora e|horas|diz-me as horas|sabes que horas sao|que horas sao agora)$/.test(f)) return `São ${p2(d.getHours())}:${p2(d.getMinutes())}.`;
  const pc = f.match(new RegExp(`^(?:quanto (?:e|sao)\\s+|calcula\\s+)?${NUM}\\s*(?:%|por cento)\\s+de\\s+${NUM}$`));
  if (pc) {
    const a = numeroDe(pc[1]), b = numeroDe(pc[2]);
    if (a !== null && b !== null) return `${numPt(a)}% de ${numPt(b)} são ${numPt((a * b) / 100)}.`;
  }
  const op = f.match(new RegExp(`^(?:quanto (?:e|sao)|calcula)\\s+${NUM}\\s*(\\+|mais|-|menos|x|\\*|vezes|a dividir por|dividido por|\\/|sobre)\\s*${NUM}$`));
  if (op) {
    const a = numeroDe(op[1]), b = numeroDe(op[3]);
    if (a === null || b === null) return null;
    const o = op[2];
    const r = /^(\+|mais)$/.test(o) ? a + b : /^(-|menos)$/.test(o) ? a - b : /^(x|\*|vezes)$/.test(o) ? a * b : b === 0 ? NaN : a / b;
    return Number.isFinite(r) ? `${numPt(a)} ${/^(\+|mais)$/.test(o) ? 'mais' : /^(-|menos)$/.test(o) ? 'menos' : /^(x|\*|vezes)$/.test(o) ? 'vezes' : 'a dividir por'} ${numPt(b)} dá ${numPt(r)}.` : 'Não se pode dividir por zero.';
  }
  return null;
}

// ------------------------------------------------------------------ conhecimento e conversa

/** Perguntas de cultura geral (sem dados da pessoa): Wikipédia com internet, o modelo com aviso sem ela. */
const CONHECIMENTO = /^(?:o que (?:e|sao|era|eram|significa|quer dizer)|que e|quem (?:e|foi|era|sao|foram|inventou|descobriu|escreveu|pintou|criou|fundou)|explica(?:-me)?|define|definicao de|significado de|qual (?:e|foi|era) (?:a|o) (?:capital|significado|origem|populacao|moeda|lingua|maior|menor|mais alto|mais alta|presidente|rei|rainha)|quantos? .+ (?:tem|ha|existem|vive|vivem|mede|pesa)|quando (?:foi|nasceu|morreu|comecou|acabou|aconteceu)|onde (?:nasceu|morreu)|porque (?:e que )?(?:o|a|os|as) )\b/;
const PESSOAL = /\b(?:meu|minha|meus|minhas|tenho|tinha|fiz|escrevi|anotei|gastei|guardei|treinei|bebi|dormi|eu|me|mim|ecra|isto|isso|aquilo)\b/;
export function eConhecimento(f: string): boolean {
  return CONHECIMENTO.test(f) && !PESSOAL.test(f);
}
const termoDe = (f: string, orig: string) => {
  const m = f.match(/^(?:o que (?:e|sao|era|eram|significa|quer dizer)|que e|quem (?:e|foi|era|sao|foram)|explica(?:-me)?(?: o que e)?|define|definicao de|significado de)\s+(?:o |a |os |as |um |uma )?(.+)$/);
  return m ? orig.slice(orig.length - m[1].length).trim() : orig;
};

/** Conversa social: cumprimentos, agradecimentos, desabafos. Nunca acciona ferramentas. */
const SOCIAL = /^(?:ola|oi|ei|bom dia|boa tarde|boa noite|obrigad[oa]|muito obrigad[oa]|valeu|tchau|adeus|ate logo|ate amanha|como estas|como esta|tudo bem|tudo bom|estas ai|esta ai|quem es|quem es tu|o que es|es muito \w+|es \w+|gosto de ti|estou (?:cansad[oa]|triste|aborrecid[oa]|feliz|com fome|com sono|stressad[oa]|nervos[oa])|tenho (?:fome|sono)|conta(?:-me| me)? uma (?:piada|historia)|diz(?:-me)? uma piada|faz(?:-me)? rir)$/;

/** Caminhos antigos do chat (memória livre, rotinas, tempo, frase do dia, leitor). */
const LOCAL = /^(?:lembra-te|lembra te|lembre-se|guarda|memoriza|esquece|o que sabes|memoria|a tua memoria|rotinas|as minhas rotinas|que rotinas tenho|apagar rotina|(?:criar |cria |nova )?rotina|tempo|que tempo (?:esta|faz)|como esta o tempo|vai chover|temperatura|frase do dia|frase|motiva-me|motivacao|parar|pausa|pausar|continuar|retomar|proxima|seguinte|proxima musica|o que esta a tocar|que musica e esta|faz:|faca:|no telefone:|escreve:|pdf:)\b/;

// ------------------------------------------------------------------ decisão

/** O que fazer com este pedido, dado o estado da conversa. Não corre nada nem guarda nada. */
export function decidir(q: string, st: EstadoConversa, ctx: CtxTurno): Decisao {
  const now = ctx.now ?? Date.now();
  const texto = String(q ?? '').trim();
  if (!texto) return { tipo: 'conversa' };
  const { orig, f } = normalizar(texto);
  const tools = ctx.tools;

  // 1. Resposta a uma pergunta pendente.
  if (st.pendente) {
    const r = completar(st.pendente, texto, tools);
    if (r?.falta) return { tipo: 'pergunta', pergunta: r.pergunta ?? 'Pode dizer mais?', rota: r };
    if (r && pronta(r)) return { tipo: 'passos', goal: texto, passos: [{ tool: r.tool, args: r.args }], corrige: false };
  }

  // 2. Recusas.
  for (const [re, msg] of RECUSAS) if (re.test(f)) return { tipo: 'recusa', resposta: msg };

  // 3. Perfil.
  const dec = lerDeclaracao(texto, st.perfil, now);
  if (dec) return 'recusa' in dec ? { tipo: 'perfil', resposta: dec.recusa } : { tipo: 'perfil', resposta: dec.resposta, perfil: dec.perfil };
  if (/^(?:o que sabes (?:de|sobre) mim|quem sou eu|o que sabes de mim|sabes quem sou)$/.test(f)) {
    const l = perfilLinhas(st.perfil).map((x) => x.texto);
    return { tipo: 'perfil', resposta: l.length ? `Sei isto: ${l.join('; ')}.` : 'Ainda não sei nada sobre si. Diga, por exemplo, "chamo-me Ana" ou "a minha filha chama-se Nzinga".' };
  }

  // 4. Respostas locais exactas.
  const loc = respostaLocal(texto, now);
  if (loc) return { tipo: 'local', resposta: loc };

  // 5. Seguimentos e correcções.
  const seg = resolverSeguimento(texto, st.dialogo, tools, now);
  if (seg) return seg.tipo === 'pergunta' ? { tipo: 'pergunta', pergunta: seg.pergunta, rota: seg.rota } : { tipo: 'passos', goal: seg.goal, passos: seg.passos, corrige: seg.corrige };

  // 6. Referências do perfil.
  const q2 = aplicarPerfil(texto, st.perfil);

  // 7. Rotinas da pessoa e conversa social.
  if (ctx.routines?.includes(f.replace(/^(?:correr |executar |rotina )/, ''))) return { tipo: 'local' };
  if (SOCIAL.test(f)) return { tipo: 'conversa' };

  // 8. Caminho rápido.
  const plan = planFast(q2, tools, { weights: ctx.weights });
  if (plan.pending && plan.unmatched.length === 1 && !plan.steps.length) return { tipo: 'pergunta', pergunta: plan.pending.pergunta ?? 'Pode dizer mais?', rota: plan.pending };
  if (plan.steps.length && !plan.unmatched.length) {
    if (plan.steps.length === 1 && plan.steps[0].tool.name === 'estudo.termo.explicar') return { tipo: 'conhecimento', termo: String(plan.steps[0].args.termo ?? termoDe(f, orig)) };
    // Comandos do telefone que o caminho de sempre já trata (resposta directa), salvo os externos, que vão ao agente
    // para pararem no cartão de confirmação.
    if (plan.steps.every((s) => s.origem === 'match' && s.tool.risk !== 'external')) return { tipo: 'local' };
    return { tipo: 'agente', goal: q2 };
  }
  if (plan.pending && plan.unmatched.length === 1) return { tipo: 'agente', goal: q2 };

  // 9. Conhecimento geral.
  if (eConhecimento(f)) return { tipo: 'conhecimento', termo: termoDe(f, orig) };

  // 10. Caminhos antigos do chat.
  if (LOCAL.test(f)) return { tipo: 'local' };

  // 11. Agente com o modelo.
  if (ctx.modelReady && querAgente(q2, f, tools)) return { tipo: 'agente', goal: q2 };
  return { tipo: 'conversa' };
}

/** Pedidos de escrita livre ou de opinião ficam na conversa, mesmo que uma palavra lembre uma ferramenta. */
const CONVERSA = /\b(?:poema|historia|texto|carta|piada|redaccao|redacao|ensaio|conto|cancao sobre|porque|achas|opiniao|conselho|ideia|ideias|ajuda-me a escrever|escreve um|escreve uma)\b/;
function querAgente(q: string, f: string, tools: Tool[]): boolean {
  if (explicitGoal(q)) return true;
  if (CONVERSA.test(f)) return false;
  if (looksLikeGoal(q)) return true;
  return tools.some((x) => scoreTool(x, q) >= 3);
}

// ------------------------------------------------------------------ depois do turno

export type InfoTurno = {
  decisao: Decisao;
  passos: { tool: string; args: Record<string, unknown>; status?: string; resultado?: string }[];
  final: string;
  pergunta?: string;
  /** Pergunta pendente do agente (trace.pending), já com a ferramenta. */
  pendente?: Rota | null;
  now: number;
};

/** Estado da conversa depois do turno: perfil novo, pergunta pendente e o que se disse e fez. */
export function depoisDoTurno(st: EstadoConversa, q: string, i: InfoTurno): EstadoConversa {
  const d = i.decisao;
  const perfil = d.tipo === 'perfil' && d.perfil ? d.perfil : st.perfil;
  const pendente = d.tipo === 'pergunta' ? d.rota : i.pendente ?? null;
  if (d.tipo === 'perfil' || d.tipo === 'recusa') return { dialogo: { ...st.dialogo, at: i.now }, perfil, pendente: null };
  let dialogo = lembrar(st.dialogo, q, i.passos, i.final, i.now);
  // A pergunta "O que quer dizer à Ana?" já diz de quem se fala.
  const quem = pendente?.args?.conversa;
  if (typeof quem === 'string' && quem) dialogo = { ...dialogo, pessoa: quem };
  return { dialogo, perfil, pendente };
}

// ------------------------------------------------------------------ resposta de conhecimento

export type ModeloTexto = (pergunta: string) => Promise<string | null>;
export const AVISO_SEM_INTERNET = 'Sem internet, respondo de memória e posso enganar-me:';
export const AVISO_SEM_FONTE = 'Não encontrei na Wikipédia. De memória, e posso enganar-me:';

/**
 * Pergunta de cultura geral: com internet, o resumo da Wikipédia (com a fonte); sem internet ou sem resultado,
 * a resposta do modelo do telefone com um aviso claro; sem modelo, diz que não consegue agora.
 */
export async function responderConhecimento(termo: string, pergunta: string, o: { tools: Tool[]; online?: boolean; modelo?: ModeloTexto | null }): Promise<{ texto: string; tool?: string; ok: boolean; fonte?: string }> {
  const t = o.tools.find((x) => x.name === 'estudo.termo.explicar');
  const definivel = !/\b(?:capital|quantos?|quantas?|quando|onde)\b/.test(fold(pergunta));
  let falhou = false;
  let semRede = o.online === false;
  if (t && o.online !== false && definivel) {
    const r = await runTool(t.name, { termo }, { origin: 'agent', request: pergunta });
    if (r.ok) return { texto: r.text, tool: t.name, ok: true, fonte: (r.data as { url?: string } | undefined)?.url };
    falhou = true;
    if (/internet|liga[cç][aã]o|n[aã]o respondeu|rede/i.test(r.text)) semRede = true;
  }
  const aviso = semRede ? AVISO_SEM_INTERNET : AVISO_SEM_FONTE;
  const m = o.modelo ? await o.modelo(pergunta).catch(() => null) : null;
  if (m && m.trim()) return { texto: `${aviso} ${m.trim()}`, tool: falhou ? t?.name : undefined, ok: true };
  return { texto: o.online === false ? 'Sem internet e sem modelo no telefone, não consigo responder a isto agora. Escolha um modelo em Modelos para respostas sem internet.' : 'Não encontrei resposta. Tente com outras palavras.', tool: falhou ? t?.name : undefined, ok: false };
}
