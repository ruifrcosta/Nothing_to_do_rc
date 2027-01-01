// Treinador FDAIE: plano pessoal a partir das competências fracas, avaliação das explicações (jogo Feynman) e
// validação do que o modelo do telefone escreve. O modelo nunca acrescenta factos: reformula perguntas cujas
// opções e resposta certa vêm do pacote verificado, e a reformulação só passa se não trouxer números nem versões
// que o original não tinha.
import TEMAS from '../conteudo/temas.json';
import { fold } from '@nothing/core/texto';
import { classificacaoDe, diasSeguidos, nomeMestria, type Estado } from './progresso';
import { paraRever } from './fsrs';
import { COMPETENCIAS, nomeCompetencia, type Competencia, type Jogo, type Pergunta } from './tipos';
import { nivelPara } from './glicko2';

export type Tema = { id: string; titulo: string; competencia: Competencia; livre?: boolean; pontos: { ideia: string; palavras: string[] }[] };
export const TEMAS_FEYNMAN = TEMAS.temas as Tema[];
export const JARGAO = TEMAS.jargao;
export type Publico = 'cliente' | 'engenheiro' | 'investidor';
export const PUBLICOS: [Publico, string][] = [['cliente', 'Cliente'], ['engenheiro', 'Engenheiro'], ['investidor', 'Investidor']];

// ---------- Plano ----------

export type PassoPlano = { jogo: Jogo; nivel: number; competencia?: Competencia; porque: string };

const JOGO_DA_COMPETENCIA: Record<Competencia, Jogo> = {
  frontend: 'diag', mobile: 'compat', backend: 'compat', dados: 'diag', cloud: 'arq', arquitectura: 'arq', agentes: 'agentes', seguranca: 'diag', negocio: 'feynman', raciocinio: 'raciocinio',
};

/** Plano de hoje: revisões em atraso, as três competências mais fracas e um jogo de raciocínio. */
export function plano(e: Estado, agora: number): PassoPlano[] {
  const passos: PassoPlano[] = [];
  const atraso = paraRever(e.cartoes, agora).length;
  if (atraso) passos.push({ jogo: 'revisao', nivel: 0, porque: `${atraso} ${atraso === 1 ? 'pergunta falhada volta' : 'perguntas falhadas voltam'} hoje. Rever agora fixa mais do que daqui a uma semana.` });
  const porAvaliar = COMPETENCIAS.filter((c) => c.id !== 'raciocinio' && (e.mestria[c.id]?.n ?? 0) < 5);
  const avaliadas = COMPETENCIAS.filter((c) => c.id !== 'raciocinio' && (e.mestria[c.id]?.n ?? 0) >= 5).sort((a, b) => (e.mestria[a.id]!.ema - e.mestria[b.id]!.ema));
  const escolhidas = [...avaliadas.slice(0, 2), ...porAvaliar].slice(0, atraso ? 2 : 3);
  for (const c of escolhidas) {
    const jogo = JOGO_DA_COMPETENCIA[c.id];
    const m = e.mestria[c.id];
    const porque = m && m.n >= 5 ? `${c.nome} está em ${nomeMestria(m)} (${Math.round(m.ema * 100)}% nas últimas respostas).` : `Primeira avaliação de ${c.nome}: a ronda mostra onde está e acerta o nível.`;
    passos.push({ jogo, competencia: c.id, nivel: jogo === 'feynman' ? 0 : nivelPara(classificacaoDe(e, jogo)), porque });
  }
  if (!passos.some((p) => p.jogo === 'raciocinio')) passos.push({ jogo: 'raciocinio', nivel: nivelPara(classificacaoDe(e, 'raciocinio')), porque: 'Três minutos de padrões e lógica, no nível em que acerta cerca de 70%.' });
  return passos.slice(0, 4);
}

/** Frase curta do estado para o agente e o cartão do ecrã inicial. */
export function resumo(e: Estado, agora: number): string {
  const s = diasSeguidos(e.dias, agora);
  const fracas = COMPETENCIAS.filter((c) => (e.mestria[c.id]?.n ?? 0) >= 5).sort((a, b) => e.mestria[a.id]!.ema - e.mestria[b.id]!.ema).slice(0, 2).map((c) => c.nome);
  const rev = paraRever(e.cartoes, agora).length;
  const partes = [`${e.xp} pontos de experiência`, s.dias ? `${s.dias} ${s.dias === 1 ? 'dia seguido' : 'dias seguidos'}` : 'sem série activa'];
  if (rev) partes.push(`${rev} para rever`);
  if (fracas.length) partes.push(`a treinar mais: ${fracas.join(' e ')}`);
  return `${partes.join(', ')}.`;
}

// ---------- Reformulação pelo modelo ----------

const NUMEROS = /\d+(?:[.,]\d+)*/g;

/**
 * Aceita a pergunta reformulada pelo modelo só se: tiver entre 15 e 220 caracteres, acabar em ponto de
 * interrogação, não trouxer números que o original e as opções não tenham, e mantiver os nomes próprios
 * (Expo, Node.js, Next.js...) do original.
 */
export function validarReformulacao(p: Pergunta, nova: string): string | null {
  const s = (nova ?? '').trim().replace(/\s+/g, ' ');
  if (s.length < 15 || s.length > 220 || !s.endsWith('?')) return null;
  if (/[\u2013\u2014\u00b7\u00ab\u00bb]/.test(s)) return null;
  const permitidos = new Set([...(p.enunciado.match(NUMEROS) ?? []), ...p.opcoes.flatMap((o) => o.match(NUMEROS) ?? [])]);
  for (const n of s.match(NUMEROS) ?? []) if (!permitidos.has(n)) return null;
  // A reformulação não pode revelar a resposta certa quando o original não a mostra.
  if (p.tipo === 'escolha') {
    const certa = p.opcoes[p.certa as number];
    if (certa && certa.length > 2 && fold(s).includes(fold(certa)) && !fold(p.enunciado).includes(fold(certa))) return null;
  }
  const nomes = p.enunciado.match(/\b(Expo SDK|React Native|Node\.js|Next\.js|Django|Python|Android|TypeScript|React|Postgres)\b/g) ?? [];
  for (const n of new Set(nomes)) if (!s.includes(n)) return null;
  return s;
}

// ---------- Avaliação das explicações ----------

export type Rubrica = { precisao: number; estrutura: number; clareza: number; publico: number };
export type AvaliacaoFeynman = { rubrica: Rubrica; nota: number; cobertos: string[]; lacunas: string[]; conselhos: string[]; pelaIa: boolean };

const palavrasDe = (t: string) => fold(t).split(/[^a-z0-9.+-]+/).filter(Boolean);
const frasesDe = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter((x) => x.length > 2);

/** Avaliação sem modelo: pontos-chave cobertos pelas palavras, estrutura, frases curtas e jargão para o público. */
export function avaliarLocal(tema: Tema, texto: string, publico: Publico, marcados: string[] = []): AvaliacaoFeynman {
  const f = fold(texto);
  const cobertos = tema.pontos.filter((p) => marcados.includes(p.ideia) || p.palavras.some((w) => f.includes(fold(w)))).map((p) => p.ideia);
  const lacunas = tema.pontos.map((p) => p.ideia).filter((i) => !cobertos.includes(i));
  const palavras = palavrasDe(texto);
  const frases = frasesDe(texto);
  const media = frases.length ? palavras.length / frases.length : palavras.length;
  const temExemplo = /por exemplo|imagin|como quando|tal como|exemplo/.test(f);
  const jargao = JARGAO.filter((j) => palavras.includes(fold(j))).length;
  const conselhos: string[] = [];
  const precisao = Math.round((cobertos.length / tema.pontos.length) * 4);
  let estrutura = 0;
  if (palavras.length >= 40) estrutura++;
  if (frases.length >= 3) estrutura++;
  if (temExemplo) estrutura++; else conselhos.push('Junte um exemplo concreto: uma situação que a pessoa reconheça.');
  if (/porque|por isso|assim|entao|logo/.test(f)) estrutura++; else conselhos.push('Ligue as ideias: diga porque é que uma leva à outra.');
  if (palavras.length < 40) conselhos.push('Está curto demais para explicar o tema. Tente quatro ou cinco frases.');
  let clareza = 4;
  if (media > 28) { clareza -= 2; conselhos.push('Frases longas demais: corte em frases de uma ideia.'); } else if (media > 20) clareza -= 1;
  if (palavras.length > 350) { clareza -= 1; conselhos.push('Mais curto explica melhor: guarde só o essencial.'); }
  let pub = 4;
  if (publico === 'cliente' && jargao >= 2) { pub -= Math.min(3, jargao - 1); conselhos.push('Para um cliente, troque os termos técnicos por palavras do dia a dia.'); }
  if (publico === 'investidor' && !/custo|receita|cliente|mercado|risco|valor|poupa/.test(f)) { pub -= 2; conselhos.push('Para um investidor, diga o valor: que custo poupa, que risco tira ou que receita traz.'); }
  if (publico === 'engenheiro' && jargao === 0 && palavras.length > 40) { pub -= 1; conselhos.push('Para um engenheiro, pode usar os nomes técnicos certos.'); }
  const rubrica = { precisao, estrutura, clareza: Math.max(0, clareza), publico: Math.max(0, pub) };
  return { rubrica, nota: notaDaRubrica(rubrica), cobertos, lacunas, conselhos: conselhos.slice(0, 4), pelaIa: false };
}

export const notaDaRubrica = (r: Rubrica) => Math.round(((r.precisao * 0.4 + r.estrutura * 0.2 + r.clareza * 0.2 + r.publico * 0.2) / 4) * 100);

/** Esquema JSON da resposta do modelo (gramática do llama.rn). */
export const ESQUEMA_RUBRICA = {
  type: 'object', additionalProperties: false, required: ['precisao', 'estrutura', 'clareza', 'publico', 'lacunas', 'conselhos'],
  properties: {
    precisao: { type: 'integer', minimum: 0, maximum: 4 }, estrutura: { type: 'integer', minimum: 0, maximum: 4 },
    clareza: { type: 'integer', minimum: 0, maximum: 4 }, publico: { type: 'integer', minimum: 0, maximum: 4 },
    lacunas: { type: 'array', maxItems: 4, items: { type: 'string' } }, conselhos: { type: 'array', maxItems: 3, items: { type: 'string' } },
  },
};

export function instrucoesRubrica(tema: Tema, publico: Publico): string {
  const alvo = publico === 'cliente' ? 'um cliente sem formação técnica' : publico === 'investidor' ? 'um investidor que decide se paga' : 'um engenheiro experiente';
  return [
    `Avalias uma explicação sobre "${tema.titulo}" escrita para ${alvo}.`,
    'Compara só com estes pontos-chave; não acrescentes factos nem corrijas com conhecimento de fora:',
    ...tema.pontos.map((p, i) => `${i + 1}. ${p.ideia}`),
    'Dá de 0 a 4: precisao (pontos-chave certos), estrutura (ordem e ligação), clareza (frases simples), publico (adequação a quem ouve).',
    'Em lacunas, lista os pontos-chave em falta ou errados, pelas palavras da lista. Em conselhos, até três frases curtas.',
  ].join('\n');
}

/** Valida o que o modelo devolveu. Lacunas têm de ser pontos-chave do tema; números fora de 0 a 4 anulam tudo. */
export function validarRubricaModelo(tema: Tema, v: unknown, local: AvaliacaoFeynman): AvaliacaoFeynman | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  const n = (k: string) => (Number.isInteger(x[k]) && (x[k] as number) >= 0 && (x[k] as number) <= 4 ? (x[k] as number) : null);
  const r = { precisao: n('precisao'), estrutura: n('estrutura'), clareza: n('clareza'), publico: n('publico') };
  if (Object.values(r).some((y) => y === null)) return null;
  const ideias = tema.pontos.map((p) => p.ideia);
  const lacunasModelo = Array.isArray(x.lacunas) ? x.lacunas.map(String) : [];
  const lacunas = ideias.filter((i) => lacunasModelo.some((l) => fold(l).includes(fold(i).slice(0, 24)) || fold(i).includes(fold(l).slice(0, 24))));
  const conselhos = (Array.isArray(x.conselhos) ? x.conselhos.map(String) : []).map((c) => c.trim()).filter((c) => c.length > 5 && c.length < 200 && !/[\u2013\u2014]/.test(c)).slice(0, 3);
  const rubrica = r as Rubrica;
  // A precisão do modelo não pode ficar muito acima do que as palavras mostram: evita notas generosas sem base.
  rubrica.precisao = Math.min(rubrica.precisao, local.rubrica.precisao + 1);
  const finais = lacunas.length ? lacunas : local.lacunas;
  return { rubrica, nota: notaDaRubrica(rubrica), cobertos: ideias.filter((i) => !finais.includes(i)), lacunas: finais, conselhos: conselhos.length ? conselhos : local.conselhos, pelaIa: true };
}

export const nomeDaCompetencia = nomeCompetencia;
