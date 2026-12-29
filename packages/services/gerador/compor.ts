import { fold } from '../agente/texto';
import { ARGS_ACCAO, CAMPOS, ferramentaDe, metricaDe, serveAccao, serveLeitura, type Catalogo } from './catalogo';
import { ESPEC_VERSAO, type Espec, type No, type Tamanho } from './espec';
import { tamanhoMinimo, validarEspec } from './validar';

/*
 * Compositor por regras: sem modelo, percebe pedidos como "jejum e água lado a lado", "próximos 3 eventos e tarefas"
 * ou "música e tempo". Cada conceito (água, jejum, agenda...) tem uma receita feita só com métricas e ferramentas que
 * existem neste telefone; a disposição e o tamanho vêm de palavras do pedido ("lado a lado", "em coluna", "grande").
 */

export type Modo = 'widget' | 'painel';
type Ctx = { cat: Catalogo; n: number | null; compacto: boolean; modo: Modo; texto: string };

type Conceito = {
  id: string;
  nome: string;
  palavras: RegExp;
  /** Peças do conceito, ou null se a app que o serve não está neste telefone. */
  pecas: (c: Ctx) => No[] | null;
};

const temMetrica = (c: Ctx, id: string) => !!metricaDe(c.cat, id);
const temLeitura = (c: Ctx, nome: string) => serveLeitura(ferramentaDe(c.cat, nome));
const temAccao = (c: Ctx, nome: string) => serveAccao(ferramentaDe(c.cat, nome));
const botao = (c: Ctx, nome: string, rotulo: string, args?: Record<string, string | number | boolean>): No[] =>
  (temAccao(c, nome) ? [{ t: 'botao', rotulo, accao: { ferramenta: nome, ...(args ?? ARGS_ACCAO[nome] ? { args: args ?? ARGS_ACCAO[nome] } : {}) } }] : []);
const lerDe = (nome: string, args?: Record<string, string | number | boolean>, campo?: string) => ({ k: 'ferramenta' as const, nome, ...(args ? { args } : {}), ...(campo !== undefined ? { campo } : {}) });
const quantos = (c: Ctx, omissao: number) => Math.max(1, Math.min(5, c.n ?? (c.modo === 'painel' ? 5 : omissao)));

const CONCEITOS: Conceito[] = [
  {
    id: 'agua', nome: 'Água', palavras: /\b(agua|beber|bebi|hidrata\w*|copos?)\b/,
    pecas: (c) => {
      let base: No | null = null;
      if (temLeitura(c, 'saude.agua.ver')) base = { t: 'anel', fonte: lerDe('saude.agua.ver', undefined, CAMPOS['saude.agua.ver'].numero), metaCampo: 'meta', rotulo: 'Água', unidade: 'ml' };
      else if (temMetrica(c, 'saude.agua.ml')) base = { t: 'numero', fonte: { k: 'metrica', id: 'saude.agua.ml', agg: 'hoje' }, rotulo: 'Água' };
      if (!base) return null;
      const extra: No[] = c.modo === 'painel' && temMetrica(c, 'saude.agua.ml') ? [{ t: 'barras', fonte: { k: 'metrica', id: 'saude.agua.ml' }, dias: 7, rotulo: 'Água, 7 dias' }] : [];
      return [base, ...botao(c, 'saude.agua.adicionar', 'Mais 250 ml', { ml: 250 }), ...extra];
    },
  },
  {
    id: 'jejum', nome: 'Jejum', palavras: /\b(jejum|jejuar|jejuns)\b/,
    pecas: (c) => {
      if (temLeitura(c, 'saude.jejum.ver')) {
        const anel: No = { t: 'anel', fonte: lerDe('saude.jejum.ver', undefined, 'horas'), metaCampo: 'metaHoras', rotulo: 'Jejum', unidade: 'h' };
        const sw: No[] = !c.compacto && temAccao(c, 'saude.jejum.comecar') && temAccao(c, 'saude.jejum.terminar')
          ? [{ t: 'interruptor', rotulo: 'Em jejum', fonte: lerDe('saude.jejum.ver', undefined, 'activo'), ligar: { ferramenta: 'saude.jejum.comecar' }, desligar: { ferramenta: 'saude.jejum.terminar' } }] : [];
        return [anel, ...sw];
      }
      if (temMetrica(c, 'saude.jejum.horas')) return [{ t: 'numero', fonte: { k: 'metrica', id: 'saude.jejum.horas', agg: 'ultimo' }, rotulo: 'Jejum', casas: 1 }];
      return null;
    },
  },
  {
    id: 'eventos', nome: 'Agenda', palavras: /\b(eventos?|agenda|calendario|reunio\w*|compromissos?|marcac\w*)\b/,
    pecas: (c) => {
      const periodo = /\bsemana\b/.test(c.texto) ? 'semana' : /\bamanha\b/.test(c.texto) ? 'amanha' : 'hoje';
      if (temLeitura(c, 'agenda.eventos.listar')) return [{ t: 'lista', fonte: lerDe('agenda.eventos.listar', { periodo }, 'eventos'), max: quantos(c, 3), rotulo: periodo === 'semana' ? 'Esta semana' : periodo === 'amanha' ? 'Amanhã' : 'Agenda' }];
      if (temLeitura(c, 'fdaie.agenda')) return [{ t: 'texto', fonte: lerDe('fdaie.agenda'), tam: 'p' }];
      return null;
    },
  },
  {
    id: 'tarefas', nome: 'Tarefas', palavras: /\b(tarefas?|afazeres|por fazer|pendentes?)\b/,
    pecas: (c) => {
      const vista = /\bsemana\b/.test(c.texto) ? 'semana' : /\batrasad\w*\b/.test(c.texto) ? 'atrasadas' : 'hoje';
      if (temLeitura(c, 'tarefas.tarefa.listar')) return [{ t: 'lista', fonte: lerDe('tarefas.tarefa.listar', { vista }, 'tarefas'), max: quantos(c, 3), rotulo: 'Tarefas' }];
      if (temLeitura(c, 'fdaie.tarefas')) return [{ t: 'lista', fonte: lerDe('fdaie.tarefas', undefined, ''), max: quantos(c, 3), rotulo: 'Tarefas' }];
      return null;
    },
  },
  {
    id: 'musica', nome: 'Música', palavras: /\b(musica|musicas|cancao|leitor|faixa|a tocar|som)\b/,
    pecas: (c) => {
      if (!temLeitura(c, 'musica.leitor.ver')) return null;
      const out: No[] = [{ t: 'texto', fonte: lerDe('musica.leitor.ver'), tam: 'm' }];
      if (temAccao(c, 'musica.leitor.retomar') && temAccao(c, 'musica.leitor.pausar')) out.push({ t: 'interruptor', rotulo: 'A tocar', fonte: lerDe('musica.leitor.ver', undefined, 'aTocar'), ligar: { ferramenta: 'musica.leitor.retomar' }, desligar: { ferramenta: 'musica.leitor.pausar' } });
      if (!c.compacto) {
        const nav = [...botao(c, 'musica.leitor.anterior', 'Anterior'), ...botao(c, 'musica.leitor.seguinte', 'Seguinte')];
        if (nav.length === 2) out.push({ t: 'linha', filhos: nav });
        else out.push(...nav);
      }
      return out;
    },
  },
  {
    id: 'tempo', nome: 'Tempo', palavras: /\b(tempo|meteorologia|chuva|chover|temperatura|clima)\b/,
    pecas: (c) => (temLeitura(c, 'fdaie.tempo') ? [{ t: 'texto', fonte: lerDe('fdaie.tempo'), tam: 'p' }] : null),
  },
  { id: 'hora', nome: 'Hora', palavras: /\b(hora|horas|relogio)\b/, pecas: () => [{ t: 'numero', fonte: { k: 'hora' }, rotulo: 'Hora' }] },
  { id: 'data', nome: 'Data', palavras: /\b(data|dia da semana|que dia)\b/, pecas: () => [{ t: 'texto', fonte: { k: 'data' }, tam: 'm' }] },
  {
    id: 'passos', nome: 'Passos', palavras: /\b(passos|caminhad\w*|andar)\b/,
    pecas: (c) => (temMetrica(c, 'saude.passos') ? [{ t: 'numero', fonte: { k: 'metrica', id: 'saude.passos', agg: 'hoje' }, rotulo: 'Passos' }, ...(c.compacto ? [] : [{ t: 'tendencia', fonte: { k: 'metrica', id: 'saude.passos' }, dias: 7, rotulo: '7 dias' } as No])] : null),
  },
  {
    id: 'sono', nome: 'Sono', palavras: /\b(sono|dormi\w*|noites?)\b/,
    pecas: (c) => (temMetrica(c, 'saude.sono.h') ? [{ t: 'barras', fonte: { k: 'metrica', id: 'saude.sono.h' }, dias: 7, rotulo: 'Sono' }] : null),
  },
  {
    id: 'treino', nome: 'Treino', palavras: /\b(treinos?|exercicio|ginasio|judo)\b/,
    pecas: (c) => (temMetrica(c, 'saude.treino.min') ? [{ t: 'barras', fonte: { k: 'metrica', id: 'saude.treino.min' }, dias: 7, rotulo: 'Treino' }] : null),
  },
  {
    id: 'humor', nome: 'Humor', palavras: /\b(humor|disposicao|como me sinto)\b/,
    pecas: (c) => (temMetrica(c, 'saude.humor') ? [{ t: 'tendencia', fonte: { k: 'metrica', id: 'saude.humor' }, dias: 14, rotulo: 'Humor' }] : null),
  },
  {
    id: 'peso', nome: 'Peso', palavras: /\b(peso|balanca)\b/,
    pecas: (c) => (temMetrica(c, 'saude.peso') ? [{ t: 'numero', fonte: { k: 'metrica', id: 'saude.peso', agg: 'ultimo' }, rotulo: 'Peso', casas: 1 }, ...(c.compacto ? [] : [{ t: 'tendencia', fonte: { k: 'metrica', id: 'saude.peso' }, dias: 30, rotulo: '30 dias' } as No])] : null),
  },
  {
    id: 'calorias', nome: 'Calorias', palavras: /\b(calorias|kcal|comida|refeic\w*)\b/,
    pecas: (c) => (temMetrica(c, 'saude.kcal') ? [{ t: 'numero', fonte: { k: 'metrica', id: 'saude.kcal', agg: 'hoje' }, rotulo: 'Calorias' }] : null),
  },
  {
    id: 'bateria', nome: 'Bateria', palavras: /\b(bateria|carga)\b/,
    pecas: (c) => (temLeitura(c, 'telefone.battery') ? [{ t: 'texto', fonte: lerDe('telefone.battery'), tam: 'm' }] : null),
  },
  {
    id: 'temporizador', nome: 'Temporizador', palavras: /\b(temporizador|contagem|cronometr\w*|pomodoro)\b/,
    pecas: (c) => {
      const m = /(\d{1,3})\s*(?:min|minutos?)\b/.exec(c.texto);
      const minutos = m ? Number(m[1]) : /\bpomodoro\b/.test(c.texto) ? 25 : 10;
      return [{ t: 'temporizador', minutos, rotulo: /\bpomodoro\b/.test(c.texto) ? 'Pomodoro' : 'Temporizador', ...(temAccao(c, 'relogio.temporizador.iniciar') ? { accao: { ferramenta: 'relogio.temporizador.iniciar', args: { duracao: `${minutos} minutos` } } } : {}) }];
    },
  },
  {
    id: 'alarme', nome: 'Alarme', palavras: /\b(alarmes?|despertador|acordar)\b/,
    pecas: (c) => (temLeitura(c, 'relogio.proximo.ver') ? [{ t: 'texto', fonte: lerDe('relogio.proximo.ver'), tam: 'p' }] : null),
  },
  {
    id: 'carteira', nome: 'Carteira', palavras: /\b(saldo|carteira|dinheiro|despesas?|gastos?)\b/,
    pecas: (c) => (temLeitura(c, 'carteira.saldo.ver') ? [{ t: 'texto', fonte: lerDe('carteira.saldo.ver'), tam: 'p' }] : null),
  },
  {
    id: 'noticias', nome: 'Notícias', palavras: /\b(noticias?|manchetes?|jornal)\b/,
    pecas: (c) => (temLeitura(c, 'noticias.principais.listar') ? [{ t: 'lista', fonte: lerDe('noticias.principais.listar', { limite: quantos(c, 3) }, 'noticias'), max: quantos(c, 3), rotulo: 'Notícias' }] : null),
  },
  {
    id: 'conversas', nome: 'Conversas', palavras: /\b(mensagens?|conversas?|por ler)\b/,
    pecas: (c) => (temLeitura(c, 'conversas.conversa.listar') ? [{ t: 'lista', fonte: lerDe('conversas.conversa.listar', undefined, 'conversas'), max: quantos(c, 3), rotulo: 'Por ler' }] : null),
  },
  {
    id: 'frase', nome: 'Frase do dia', palavras: /\b(frase|motivac\w*|citac\w*|inspirac\w*)\b/,
    pecas: (c) => (temLeitura(c, 'motivacao.frase.ver') ? [{ t: 'texto', fonte: lerDe('motivacao.frase.ver'), tam: 'p' }] : null),
  },
  {
    id: 'leituras', nome: 'Leituras dos dados', palavras: /\b(leituras|os meus dados|tendencias?)\b/,
    pecas: (c) => (temLeitura(c, 'dados.leituras') ? [{ t: 'texto', fonte: lerDe('dados.leituras'), tam: 'p' }] : null),
  },
];

/** Pedidos que juntam vários conceitos. */
const MACROS: { palavras: RegExp; nome: string; conceitos: string[] }[] = [
  { palavras: /\b(o meu dia|meu dia|dia de hoje|resumo do dia|o que tenho hoje)\b/, nome: 'O meu dia', conceitos: ['data', 'tempo', 'eventos', 'tarefas'] },
  { palavras: /\b(manha|bom dia)\b/, nome: 'A minha manhã', conceitos: ['hora', 'tempo', 'eventos', 'agua'] },
  { palavras: /\b(saude|bem-estar|bem estar)\b/, nome: 'Saúde de hoje', conceitos: ['agua', 'passos', 'sono'] },
  { palavras: /\b(foco|concentrac\w*|estudar)\b/, nome: 'Foco', conceitos: ['temporizador', 'tarefas'] },
];

export const EXEMPLOS = [
  'Jejum e água lado a lado',
  'Próximos 3 eventos e tarefas',
  'Música e tempo',
  'Passos e sono desta semana',
  'Pomodoro de 25 min e tarefas',
  'O meu dia',
  'Hora, data e bateria em coluna',
  'Peso dos últimos 30 dias',
];

const NUMEROS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5 };
/** Quantidade pedida para as listas ("próximos 3", "as cinco tarefas"). */
export function quantidadeDe(texto: string): number | null {
  const m = /\b(?:proxim[oa]s|ultim[oa]s|primeir[oa]s|as|os)?\s*(\d|um|uma|dois|duas|tres|quatro|cinco)\s+(?:eventos?|tarefas?|noticias?|mensagens?|conversas?|coisas|itens)\b/.exec(texto)
    ?? /\bproxim[oa]s\s+(\d|um|uma|dois|duas|tres|quatro|cinco)\b/.exec(texto);
  if (!m) return null;
  const v = /^\d$/.test(m[1]) ? Number(m[1]) : NUMEROS[m[1]];
  return v ? Math.max(1, Math.min(5, v)) : null;
}

export type Disposicao = 'linha' | 'coluna' | 'grelha' | null;
export function disposicaoDe(texto: string): Disposicao {
  if (/\b(lado a lado|ao lado|em linha|na horizontal|juntos)\b/.test(texto)) return 'linha';
  if (/\b(em coluna|por baixo|na vertical|empilhad\w*|uns sobre os outros|em lista)\b/.test(texto)) return 'coluna';
  if (/\b(grelha|quadrado|em quadro|mosaico)\b/.test(texto)) return 'grelha';
  return null;
}

export function tamanhoDe(texto: string): Partial<Tamanho> & { compacto: boolean } {
  if (/\b(pequen\w*|mini|compacto|discreto)\b/.test(texto)) return { w: 2, h: 1, compacto: true };
  if (/\b(grande|enorme|ecra inteiro|tudo)\b/.test(texto)) return { w: 4, h: 3, compacto: false };
  if (/\b(largo|comprido)\b/.test(texto)) return { w: 4, compacto: false };
  if (/\balto\b/.test(texto)) return { h: 3, compacto: false };
  return { compacto: false };
}

export type Composicao = {
  espec: Espec | null;
  /** Conceitos percebidos, pela ordem do pedido. */
  entendidos: string[];
  /** Conceitos percebidos cuja app não está neste telefone. */
  faltam: string[];
  avisos: string[];
};

/** Conceitos pedidos, pela ordem em que aparecem no texto (as macros expandem-se no sítio). */
export function conceitosDe(texto: string): { ids: string[]; macro: string | null } {
  const achados: { pos: number; ids: string[] }[] = [];
  let macro: string | null = null;
  for (const m of MACROS) {
    const r = m.palavras.exec(texto);
    if (r) { achados.push({ pos: r.index, ids: m.conceitos }); macro = macro ?? m.nome; }
  }
  for (const c of CONCEITOS) {
    const r = c.palavras.exec(texto);
    if (r) achados.push({ pos: r.index, ids: [c.id] });
  }
  const ids: string[] = [];
  for (const a of achados.sort((x, y) => x.pos - y.pos)) for (const id of a.ids) if (!ids.includes(id)) ids.push(id);
  // "tempo" dentro de "quanto tempo" de um temporizador ou de horas de jejum não é o tempo do dia.
  if (ids.includes('tempo') && /\b(quanto tempo|tempo de jejum|tempo do temporizador)\b/.test(texto) && !/\b(meteorologia|chuva|temperatura)\b/.test(texto)) ids.splice(ids.indexOf('tempo'), 1);
  if (ids.includes('hora') && /\bhoras (de|do|a) (jejum|sono|treino|dormir)\b/.test(texto) && !/\b(que horas|relogio|a hora)\b/.test(texto)) ids.splice(ids.indexOf('hora'), 1);
  return { ids, macro };
}

const nomeDe = (id: string) => CONCEITOS.find((c) => c.id === id)?.nome ?? id;

/** Junta os grupos de peças segundo a disposição pedida ou a que melhor cabe. */
function dispor(grupos: No[][], disp: Disposicao, modo: Modo): No {
  const blocos: No[] = grupos.map((g) => (g.length === 1 ? g[0] : { t: 'coluna', filhos: g }));
  if (blocos.length === 1) return blocos[0];
  if (modo === 'painel') return { t: 'coluna', filhos: blocos };
  const escolha = disp ?? (() => {
    const temLista = blocos.some((b) => tamanhoMinimo(b).h >= 2 && JSON.stringify(b).includes('"lista"'));
    if (temLista) return 'coluna';
    if (blocos.length === 2) return blocos.every((b) => tamanhoMinimo(b).w <= 2) ? 'linha' : 'coluna';
    return 'grelha';
  })();
  if (escolha === 'grelha') return { t: 'grelha', colunas: blocos.length >= 5 ? 3 : 2, filhos: blocos };
  return { t: escolha, filhos: blocos };
}

/** Compõe uma especificação por regras. Devolve espec null quando nada do pedido serve neste telefone. */
export function comporPorRegras(pedido: string, cat: Catalogo, o: { modo?: Modo } = {}): Composicao {
  const modo = o.modo ?? 'widget';
  const texto = fold(pedido).replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const { ids, macro } = conceitosDe(texto);
  const tam = tamanhoDe(texto);
  const ctx: Ctx = { cat, n: quantidadeDe(texto), compacto: tam.compacto || (modo === 'widget' && ids.length >= 3), modo, texto };
  const grupos: No[][] = [];
  const entendidos: string[] = [];
  const faltam: string[] = [];
  for (const id of ids) {
    const c = CONCEITOS.find((x) => x.id === id);
    if (!c) continue;
    const p = c.pecas(ctx);
    if (p && p.length) { grupos.push(p); entendidos.push(c.nome); } else faltam.push(c.nome);
  }
  const avisos = faltam.map((n) => `${n}: a app que o mostra não está neste telefone.`);
  if (!grupos.length) return { espec: null, entendidos, faltam, avisos: ids.length ? avisos : ['Não percebi o que mostrar. Experimente um dos exemplos.'] };
  const raiz = dispor(grupos.slice(0, modo === 'painel' ? 6 : 4), disposicaoDe(texto), modo);
  if (grupos.length > 4 && modo === 'widget') avisos.push('Fiquei com as quatro primeiras partes: um widget com mais fica ilegível.');
  const titulo = macro ?? (entendidos.length > 2 ? `${entendidos.slice(0, -1).join(', ')} e ${entendidos[entendidos.length - 1]}` : entendidos.join(' e '));
  const bruto = { v: ESPEC_VERSAO, titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1).toLowerCase(), tamanho: { w: tam.w, h: tam.h }, raiz };
  const v = validarEspec(bruto, cat);
  if (!v.ok) return { espec: null, entendidos, faltam, avisos: [...avisos, ...v.erros] };
  return { espec: v.espec, entendidos, faltam, avisos: [...avisos, ...v.avisos] };
}

export { nomeDe as nomeDoConceito, CONCEITOS as _CONCEITOS };
