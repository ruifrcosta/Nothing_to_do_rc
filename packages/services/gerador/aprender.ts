import { usos, type Espec } from './espec';

/*
 * Aprendizagem do Ecrã por pedido, no telefone e apagável:
 * - que widgets gerados a pessoa mantém (no início há dias, usados), para os pôr primeiro na biblioteca;
 * - padrões que se repetem (ver água e jejum juntos todas as manhãs), para sugerir um widget que os junte.
 * Só se guardam o conceito e a hora de cada consulta, nunca valores.
 */

export type Observacao = { at: number; c: string };
export type Periodo = 'madrugada' | 'manha' | 'tarde' | 'noite';
export const NOME_PERIODO: Record<Periodo, string> = { madrugada: 'de madrugada', manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' };

/** Conceito de uma ferramenta, métrica ou módulo (prefixos por ordem: o mais específico primeiro). */
const PREFIXOS: [string, string][] = [
  ['saude.agua', 'agua'], ['saude.jejum', 'jejum'], ['saude.passos', 'passos'], ['saude.sono', 'sono'], ['saude.treino', 'treino'],
  ['saude.humor', 'humor'], ['saude.peso', 'peso'], ['saude.kcal', 'calorias'], ['agenda.', 'eventos'], ['fdaie.agenda', 'eventos'],
  ['tarefas.', 'tarefas'], ['fdaie.tarefas', 'tarefas'], ['musica.', 'musica'], ['fdaie.tempo', 'tempo'], ['telefone.battery', 'bateria'],
  ['relogio.temporizador', 'temporizador'], ['relogio.', 'alarme'], ['carteira.', 'carteira'], ['noticias.', 'noticias'],
  ['conversas.', 'conversas'], ['motivacao.', 'frase'], ['dados.leituras', 'leituras'],
];
/** Módulos do launcher que contam como consultar um conceito ao serem abertos. */
const MODULOS: Record<string, string> = {
  fasting: 'jejum', wellbeing: 'agua', calendar: 'eventos', tasks: 'tarefas', music: 'musica', wallet: 'carteira', news: 'noticias', chat: 'conversas',
};

export function conceitoDe(nome: string): string | null {
  if (MODULOS[nome]) return MODULOS[nome];
  for (const [p, c] of PREFIXOS) if (nome === p || nome.startsWith(p)) return c;
  return null;
}

export const NOME_CONCEITO: Record<string, string> = {
  agua: 'água', jejum: 'jejum', passos: 'passos', sono: 'sono', treino: 'treino', humor: 'humor', peso: 'peso', calorias: 'calorias',
  eventos: 'agenda', tarefas: 'tarefas', musica: 'música', tempo: 'tempo', bateria: 'bateria', temporizador: 'temporizador',
  alarme: 'alarmes', carteira: 'carteira', noticias: 'notícias', conversas: 'conversas', frase: 'frase do dia', leituras: 'leituras',
};

/** Conceitos que um widget mostra. */
export function conceitosDaEspec(e: Pick<Espec, 'raiz'>): string[] {
  const u = usos(e);
  return [...new Set([...u.metricas, ...u.leituras, ...u.accoes].map(conceitoDe).filter((c): c is string => !!c))];
}

export function periodoDe(t: number): Periodo {
  const h = new Date(t).getHours();
  return h < 5 ? 'madrugada' : h < 12 ? 'manha' : h < 18 ? 'tarde' : 'noite';
}
const diaDe = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export type Sugestao = { chave: string; conceitos: [string, string]; periodo: Periodo; dias: number; pedido: string; motivo: string };

const DIA = 86400000;

/**
 * Pares de conceitos consultados juntos (a menos de 15 minutos) no mesmo período do dia, em pelo menos `minDias`
 * dias distintos das últimas duas semanas. Fica de fora o que já está num widget mantido e o que a pessoa dispensou
 * há menos de 7 dias.
 */
export function padroes(obs: Observacao[], agora: number, o: { cobertos?: string[][]; dispensados?: { chave: string; at: number }[]; minDias?: number; janelaMin?: number; limite?: number } = {}): Sugestao[] {
  const minDias = o.minDias ?? 3;
  const janela = (o.janelaMin ?? 15) * 60000;
  const recentes = obs.filter((x) => x && typeof x.c === 'string' && agora - x.at <= 14 * DIA && x.at <= agora).sort((a, b) => a.at - b.at);
  const dias = new Map<string, Set<string>>();
  // Sessões: consultas seguidas com menos de `janela` entre elas.
  let sessao: Observacao[] = [];
  const fechar = () => {
    const cs = [...new Set(sessao.map((x) => x.c))].sort();
    if (cs.length >= 2) {
      const per = periodoDe(sessao[0].at); const dia = diaDe(sessao[0].at);
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
        const k = `${cs[i]}+${cs[j]}@${per}`;
        if (!dias.has(k)) dias.set(k, new Set());
        dias.get(k)!.add(dia);
      }
    }
    sessao = [];
  };
  for (const x of recentes) {
    if (sessao.length && x.at - sessao[sessao.length - 1].at > janela) fechar();
    sessao.push(x);
  }
  fechar();
  const cobertos = (o.cobertos ?? []).map((cs) => new Set(cs));
  const dispensados = new Set((o.dispensados ?? []).filter((d) => agora - d.at < 7 * DIA).map((d) => d.chave));
  const out: Sugestao[] = [];
  for (const [chave, ds] of dias) {
    if (ds.size < minDias || dispensados.has(chave)) continue;
    const [par, per] = chave.split('@') as [string, Periodo];
    const [a, b] = par.split('+') as [string, string];
    if (cobertos.some((s) => s.has(a) && s.has(b))) continue;
    const na = NOME_CONCEITO[a] ?? a; const nb = NOME_CONCEITO[b] ?? b;
    out.push({
      chave, conceitos: [a, b], periodo: per, dias: ds.size,
      pedido: `${na.charAt(0).toUpperCase()}${na.slice(1)} e ${nb} lado a lado`,
      motivo: `Vê ${na} e ${nb} juntos ${NOME_PERIODO[per]} em ${ds.size} dos últimos 14 dias.`,
    });
  }
  return out.sort((x, y) => y.dias - x.dias || x.chave.localeCompare(y.chave)).slice(0, o.limite ?? 2);
}

/** Uma entrada da biblioteca, com o que conta para "mantido". */
export type Guardado = { id: string; espec: Espec; pedido: string; criadoEm: number; origem: 'modelo' | 'regras' | 'codigo'; usos: number; ultimoUso: number | null; noInicioDesde: number | null; removidoDoInicio: number };

/**
 * Pontuação para ordenar a biblioteca: está no início há dias (o mais forte), é usado, foi pouco removido.
 * Um widget conta como mantido quando está no início há pelo menos 3 dias.
 */
export function pontuacao(g: Guardado, agora: number): number {
  const diasNoInicio = g.noInicioDesde ? (agora - g.noInicioDesde) / DIA : 0;
  const recencia = g.ultimoUso ? Math.pow(0.5, (agora - g.ultimoUso) / (14 * DIA)) : 0;
  return Math.min(diasNoInicio, 30) * 2 + Math.min(g.usos, 50) * recencia - g.removidoDoInicio * 3;
}
export const mantido = (g: Guardado, agora: number) => !!g.noInicioDesde && agora - g.noInicioDesde >= 3 * DIA;

export function ordenarBiblioteca(lista: Guardado[], agora: number): Guardado[] {
  return [...lista].sort((a, b) => pontuacao(b, agora) - pontuacao(a, agora) || b.criadoEm - a.criadoEm);
}

/** Junta observações novas, sem repetir a mesma consulta no mesmo minuto, e corta as antigas. */
export function juntarObservacoes(antigas: Observacao[], novas: Observacao[], agora: number, max = 600): Observacao[] {
  const vistos = new Set<string>();
  const todas = [...antigas, ...novas].filter((x) => x && typeof x.c === 'string' && Number.isFinite(x.at) && agora - x.at <= 21 * DIA);
  const out: Observacao[] = [];
  for (const x of todas.sort((a, b) => a.at - b.at)) {
    const k = `${x.c}:${Math.floor(x.at / 60000)}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push(x);
  }
  return out.slice(-max);
}

/** Observações das execuções do agente (cada passo de uma ferramenta conhecida conta como consulta). */
export function observacoesDeExecucoes(execucoes: { startedAt?: number; steps?: { tool?: string | null; status?: string }[] }[], desde: number): Observacao[] {
  const out: Observacao[] = [];
  for (const e of execucoes) {
    if (!e || typeof e.startedAt !== 'number' || e.startedAt <= desde) continue;
    for (const s of e.steps ?? []) {
      const c = s?.tool && s.status === 'ok' ? conceitoDe(s.tool) : null;
      if (c) out.push({ at: e.startedAt, c });
    }
  }
  return out;
}
