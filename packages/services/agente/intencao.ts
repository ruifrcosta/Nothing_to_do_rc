import { checkArgs, type Tool } from './tools';
import { scoreTool } from './rank';
import { fold } from './texto';
import { metricasPara } from './dadosTools';
import { diaDe, duracaoDe, duracaoTexto, enumDe, horaDe, limpar, numeroDe, periodoDe } from './slots';

/*
 * Encaminhador de intenções: o caminho rápido do agente, sem modelo.
 * Para um pedido simples devolve a ferramenta, os argumentos e a confiança. Acima do LIMIAR o pedido corre já
 * (as regras de segurança continuam a valer: o que é externo pede confirmação). Abaixo, o modelo decide, mas
 * só entre os candidatos que o encaminhador escolheu (prompt mais curto).
 *
 * Três fontes, por esta ordem de confiança:
 * 1. O catálogo central de intenções em português (abaixo), com leitura de horas, durações, nomes e números.
 * 2. A leitura determinística de cada ferramenta (campo match).
 * 3. A pontuação por palavras (rank.ts), só para ferramentas de leitura sem parâmetros obrigatórios e com
 *    vantagem clara sobre a segunda.
 * Quando falta um valor obrigatório (por exemplo o texto da mensagem), devolve a pergunta a fazer à pessoa;
 * a resposta seguinte completa o pedido com completar().
 */

export const LIMIAR = 0.75;

export type Rota = {
  tool: Tool;
  args: Record<string, unknown>;
  confianca: number;
  origem: 'intencao' | 'match' | 'pontuacao';
  /** Parâmetros obrigatórios em falta. */
  falta?: string[];
  /** Pergunta curta para a pessoa, quando falta um valor. */
  pergunta?: string;
};

// ------------------------------------------------------------------ normalização

const PREFIXOS = [
  /^(?:fdaie|nothing|ola|ei|hey|ok)\s*[,!:]?\s+/,
  /^(?:por favor|se faz favor|faz favor)\s*,?\s+/,
  /^(?:podes|pode|podias|podia|poderias|consegues|consegue|queres|quer|preciso que|quero que|gostava que|gostaria que|era possivel)\s+(?:me\s+)?/,
  /^(?:-me|me)\s+/,
];
const SUFIXOS = [/\s*,?\s*(?:por favor|se faz favor|faz favor|obrigad[oa]|ja)\s*$/, /[\s.!?]+$/];

/** Texto original e sem acentos, sem cortesias nem pontuação final, com o mesmo comprimento nos dois. */
export function normalizar(texto: string): { orig: string; f: string } {
  let orig = String(texto ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  let f = fold(orig);
  if (f.length !== orig.length) orig = f; // carácter raro: os cortes deixam de poder copiar do original
  for (let k = 0; k < 3; k++) {
    for (const re of PREFIXOS) { const m = f.match(re); if (m) { orig = orig.slice(m[0].length); f = f.slice(m[0].length); } }
    for (const re of SUFIXOS) { const m = f.match(re); if (m && m.index !== undefined) { orig = orig.slice(0, m.index); f = f.slice(0, m.index); } }
  }
  // "podes-me pôr" e "põe-me" ficam "pôr" e "põe".
  const cl = f.match(/^(\w+)-me\b/);
  if (cl) { orig = orig.slice(0, cl[1].length) + orig.slice(cl[0].length); f = f.slice(0, cl[1].length) + f.slice(cl[0].length); }
  return { orig: orig.trim(), f: f.trim() };
}

/** Parte do texto original que corresponde a um grupo encontrado no texto sem acentos. */
function grab(orig: string, f: string, m: RegExpMatchArray, g: number): string {
  const part = m[g] ?? '';
  if (!part) return '';
  if (orig.length !== f.length) return part;
  const at = f.indexOf(part, m.index ?? 0);
  return at >= 0 ? orig.slice(at, at + part.length) : part;
}

// ------------------------------------------------------------------ catálogo de intenções

type Ler = (f: string, orig: string) => Record<string, unknown> | null;
type Intencao = { tool: string | string[]; ler: Ler; confianca?: number };

const re = (r: RegExp, make: (m: RegExpMatchArray, orig: string, f: string) => Record<string, unknown> | null): Ler => (f, orig) => {
  const m = f.match(r);
  return m ? make(m, orig, f) : null;
};
const se = (r: RegExp, make: (f: string, orig: string) => Record<string, unknown> | null = () => ({})): Ler => (f, orig) => (r.test(f) ? make(f, orig) : null);
const nao = (r: RegExp, ler: Ler): Ler => (f, orig) => (r.test(f) ? null : ler(f, orig));

const NOME = '([a-z][a-z\'-]*(?: (?:da |de |do |dos )?[a-z][a-z\'-]*)?)';
const DIAS = (f: string) => (/\bdias uteis\b/.test(f) ? 'dias úteis' : /\btodos os dias\b|\bdiariamente\b/.test(f) ? 'todos os dias' : /\bfins? de semana\b/.test(f) ? 'fim de semana' : undefined);

/** Intenções em português para as acções mais pedidas. A primeira ferramenta registada da lista ganha. */
export const INTENCOES: Intencao[] = [
  // Relógio
  { tool: ['relogio.alarme.listar', 'telefone.show_alarms'], ler: se(/^(?:que|quais|mostra|mostrar|ver|lista|listar)\b.*\balarmes\b|^(?:os )?(?:meus )?alarmes$/) },
  { tool: 'relogio.proximo.ver', ler: se(/\b(?:a que horas toca|proximo alarme|quando toca o (?:alarme|despertador))\b/) },
  { tool: 'relogio.alarme.remover', ler: re(/^(?:apaga|apagar|remove|remover|elimina|eliminar|tira)\s+(?:o )?(?:alarme|despertador)\b(.*)$/, (m, _o, f) => { const h = horaDe(m[1]); return h ? { hora: h } : { nome: limpar(m[1]) || undefined }; }) },
  { tool: 'relogio.alarme.ligar', ler: re(/^(liga|ligar|activa|ativa|activar|ativar|desliga|desligar|desactiva|desativa|desactivar|desativar)\s+(?:o )?(?:alarme|despertador)\b(.*)$/, (m) => { const h = horaDe(m[2]); return { ligado: !/^des/.test(m[1]), ...(h ? { hora: h } : { nome: limpar(m[2]) || undefined }) }; }) },
  {
    tool: ['relogio.alarme.criar', 'telefone.set_alarm'],
    ler: nao(/\b(?:apaga|remove|cancela|desliga|que alarmes|quais|mostra)\b/, (f) => {
      if (!/\b(?:alarme|despertador)\b|^(?:acorda|acordar|desperta)\b/.test(f)) return null;
      const h = horaDe(f.replace(/^.*?\b(?:alarme|despertador|acorda|acordar|desperta)\b/, ''));
      const nome = f.match(/\b(?:chamado|com o nome|para o|para a)\s+([a-z ]{2,30})$/);
      const value = h ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) : undefined;
      return { hora: h ?? undefined, value, dias: DIAS(f), nome: nome && !/^\d/.test(nome[1]) ? nome[1].trim() : undefined };
    }),
  },
  { tool: 'relogio.temporizador.cancelar', ler: se(/^(?:cancela|cancelar|para|parar|pára)\s+(?:o )?(?:temporizador|timer|cronometro)$/) },
  { tool: 'relogio.temporizador.ver', ler: se(/\bquanto (?:falta|tempo falta)\b.*\b(?:temporizador|timer)\b|^(?:temporizador|timer)\?*$/) },
  {
    tool: ['relogio.temporizador.iniciar', 'telefone.set_timer'],
    ler: (f) => {
      if (!/\b(?:temporizador|timer|cronometro|contagem decrescente)\b|^(?:conta|contar|avisa-me daqui a)\s+/.test(f)) return null;
      const s = duracaoDe(f);
      const nome = f.match(/\bpara (?:o |a )?([a-z ]{2,30})$/);
      return { duracao: s ? duracaoTexto(s) : undefined, value: s ?? undefined, nome: nome ? nome[1].trim() : undefined };
    },
  },
  // Dados de todas as apps (métricas): "quanto treinei esta semana", "quanta água bebi hoje"
  {
    tool: 'dados.metrica.ler',
    confianca: 0.9,
    ler: re(/^(?:quanto|quantos|quantas|quantas vezes|qual (?:foi|e) (?:o|a)|como (?:vai|vao|esta|estao|foi|foram) (?:o|a|os|as)|resumo d[eoa]s?)\s+(.+)$/, (m) => {
      if (!metricasPara(m[1]).length) return null;
      const periodo = periodoDe(m[1]);
      return { metrica: limpar(m[1].replace(/\b(?:hoje|ontem|esta semana|nesta semana|da semana|este mes|neste mes|do mes|ultimos? \d+ dias)\b/g, '')), periodo: periodo ?? undefined };
    }),
  },
  // Notícias
  { tool: 'noticias.ia.listar', ler: se(/\bnoticias?\b.*\b(?:ia|inteligencia artificial)\b/) },
  { tool: 'noticias.noticia.procurar', ler: re(/^(?:procura|procurar|pesquisa|pesquisar)\s+(?:as )?noticias?\s+(?:sobre|de|acerca de)\s+(.+)$|^noticias?\s+sobre\s+(.+)$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, m[1] ? 1 : 2)) })) },
  {
    tool: 'noticias.principais.listar',
    ler: (f, _o) => {
      if (!/\b(?:noticias?|novidades|manchetes|ultima hora)\b|\bo que (?:ha|se passa) de novo\b/.test(f)) return null;
      return {};
    },
  },
  // Conversas e mensagens
  { tool: 'conversas.conversa.listar', ler: se(/^(?:tenho|ha)\s+(?:mensagens|msgs|conversas)\b|\bmensagens (?:novas|por ler)\b/) },
  { tool: 'conversas.mensagens.ler', ler: re(new RegExp(`^(?:le|ler|mostra|mostrar|resume|resumir)\\s+(?:as )?(?:ultimas )?mensagens\\s+(?:da|do|de)\\s+${NOME}$`), (m, orig, f) => ({ conversa: grab(orig, f, m, 1) })) },
  {
    tool: 'conversas.mensagem.enviar',
    ler: (f, orig) => {
      const m = f.match(new RegExp(`^(?:manda|mandar|envia|enviar|escreve|escrever|diz|dizer)\\s+(?:uma |a )?(mensagem|msg|sms)?\\s*(?:a|ao|para|pra)\\s+(?:o |a )?${NOME}(?:\\s*(?:,|:)\\s*|\\s+(?:a dizer|dizendo|que diz)(?: que)?\\s+|\\s+que\\s+)(.+)$`))
        ?? f.match(new RegExp(`^(?:manda|mandar|envia|enviar)\\s+(?:uma )?(mensagem|msg|sms)\\s+(?:a|ao|para|pra)\\s+(?:o |a )?${NOME}()$`));
      if (!m) return null;
      if (!m[1] && !/^(?:diz|dizer|escreve|escrever)\b/.test(f)) return null;
      if (!m[1] && /\bnota\b/.test(f)) return null;
      return { conversa: grab(orig, f, m, 2), texto: limpar(grab(orig, f, m, 3)) || undefined };
    },
  },
  { tool: 'correio.entrada.resumir', ler: se(/^(?:tenho|ha)\s+(?:emails?|e-mails?|correio|mails?)\b|\b(?:resume|resumo d[oa])\s+(?:o )?(?:correio|email|caixa de entrada)\b/) },
  // Agenda e tarefas
  { tool: ['agenda.eventos.listar', 'fdaie.agenda'], ler: se(/\b(?:agenda|eventos?|reunioes|compromissos)\b|^o que tenho (?:hoje|amanha|esta semana)\b/, (f) => ({ periodo: diaDe(f) ?? undefined })) },
  { tool: 'tarefas.tarefa.listar', ler: se(/^(?:as )?(?:minhas )?tarefas\b|\b(?:que|quais) tarefas\b|\bo que tenho (?:para|por) fazer\b/, (f) => ({ vista: /\batrasad/.test(f) ? 'atrasadas' : /\bsemana\b/.test(f) ? 'semana' : /\btodas\b/.test(f) ? 'todas' : 'hoje' })) },
  { tool: 'tarefas.tarefa.concluir', ler: re(/^(?:conclui|concluir|marca como feita|ja fiz|fiz)\s+(?:a tarefa\s+)?(.{2,120})$/, (m, orig, f) => ({ titulo: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'tarefas.tarefa.criar', ler: re(/^(?:nova tarefa|adiciona (?:a |uma )?tarefa|cria (?:a |uma )?tarefa|tarefa|tenho de|tenho que|preciso de)\s*:?\s+(.{2,200})$/, (m, orig, f) => ({ titulo: limpar(grab(orig, f, m, 1)) })) },
  // Notas
  { tool: 'notas.nota.criar', ler: re(/^(?:anota|anotar|aponta|apontar|toma nota|nova nota|cria (?:uma )?nota|nota)\s*(?:que|de|:)?\s*:?\s+(.{2,2000})$/, (m, orig, f) => { const t = limpar(grab(orig, f, m, 1)); return { titulo: t.slice(0, 40), texto: t }; }) },
  { tool: 'notas.nota.procurar', ler: re(/^(?:procura|procurar|encontra)\s+(?:nas |a |as )?notas?\s+(?:sobre |de |com )?(.+)$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  // Saúde
  {
    tool: 'saude.agua.adicionar',
    ler: (f) => {
      if (!/^(?:bebi|tomei|regista|registar|adiciona)\b.*\b(?:agua|copos?|garrafa|ml|litros?)\b/.test(f)) return null;
      const n = numeroDe(f);
      let ml = 250;
      if (/\blitros?\b/.test(f)) ml = Math.round((n ?? 1) * 1000);
      else if (/\bml\b/.test(f) && n) ml = n;
      else if (/\bgarrafa\b/.test(f)) ml = 500 * (n ?? 1);
      else if (/\bcopos?\b/.test(f) && n) ml = 250 * n;
      return { ml: Math.min(3000, Math.max(1, Math.round(ml))) };
    },
  },
  { tool: 'saude.agua.ver', ler: se(/^(?:quanta agua|agua de hoje|agua bebida)\b/) },
  { tool: 'saude.jejum.comecar', ler: se(/^(?:comeca|comecar|inicia|iniciar)\s+(?:o |um )?jejum\b/) },
  { tool: 'saude.jejum.terminar', ler: se(/^(?:termina|terminar|acaba|acabar|para|parar)\s+(?:o )?jejum\b/) },
  { tool: 'saude.jejum.ver', ler: se(/^(?:como (?:vai|esta) o )?jejum\??$|\bha quanto tempo (?:estou|estou em) jejum\b/) },
  { tool: 'saude.hoje.resumir', ler: se(/^(?:como esta a minha saude|resumo da saude|saude de hoje|como estou hoje)$/) },
  {
    tool: 'saude.humor.registar',
    ler: re(/^(?:estou|sinto-me|hoje estou|ando)\s+(muito mal|mal|triste|em baixo|assim assim|mais ou menos|normal|bem|contente|feliz|muito bem|optimo|otimo|excelente)$/, (m) => ({ humor: /muito mal/.test(m[1]) ? 1 : /^(mal|triste|em baixo)$/.test(m[1]) ? 2 : /assim|mais ou menos|normal/.test(m[1]) ? 3 : /muito bem|optimo|otimo|excelente/.test(m[1]) ? 5 : 4 })),
  },
  // Treino (ferramentas da app Treino)
  { tool: 'treino.sessao.comecar', ler: se(/^(?:comeca|comecar|inicia|iniciar)\s+(?:o )?treino\b|^vamos treinar$/) },
  { tool: ['treino.hoje.ver', 'saude.treino.ver'], ler: se(/^(?:que|qual (?:e )?o?)\s*treino\b.*\bhoje\b|^treino de hoje$|^o que treino hoje$/) },
  { tool: 'treino.recordes.ver', ler: se(/\brecordes?\b/) },
  { tool: 'treino.progressao.ver', ler: se(/\bprogressao\b|\bproximo treino\b/) },
  // Carteira
  {
    tool: 'carteira.despesa.registar',
    ler: re(/^(?:gastei|paguei|despesa de|regista (?:uma )?despesa de)\s+(\d[\d.,]*\s*(?:mil|k)?|[a-z]+ mil)\s*(?:kz|kwanzas?|akz|euros?|eur|dolares|usd)?\s*(?:em|no|na|com|de|para)?\s*(.*)$/, (m, orig, f) => {
      const valor = numeroDe(m[1]);
      if (!valor) return null;
      const nota = limpar(grab(orig, f, m, 2));
      return { valor, nota: nota || undefined };
    }),
  },
  { tool: 'carteira.despesas.resumir', ler: se(/^quanto (?:e que )?gastei\b|\bresumo d[ao]s? (?:gastos|despesas)\b/) },
  { tool: 'carteira.saldo.ver', ler: se(/\bsaldo\b|^quanto dinheiro tenho\b/) },
  // Mapas
  { tool: 'mapas.rota.calcular', ler: re(/^(?:como (?:chego|vou)|quanto tempo (?:demora|leva)?\s*(?:ate|para|a)|qual a distancia (?:ate|para|a)|distancia (?:ate|para))\s+(?:a |ao |a |ate |para )?(?:o |a )?(.{2,80})$/, (m, orig, f) => ({ destino: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'mapas.local.procurar', ler: re(/^(?:onde fica|onde e|onde ha|procura no mapa|mostra no mapa)\s+(?:o |a |um |uma )?(.{2,80})$|^(.{3,40}?)\s+(?:perto de mim|aqui perto|perto daqui)$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, m[1] ? 1 : 2)) })) },
  // Música e rádio
  { tool: 'musica.faixa.tocar', ler: re(/^(?:toca|tocar|poe|por|mete|ouvir|quero ouvir)\s+(?:a |uma )?(?:musica|cancao|faixa)\s+(?:de |do |da |dos |chamada )?(.{2,80})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'radio.estacao.tocar', ler: re(/^(?:toca|tocar|poe|por|mete|liga|ligar|ouvir)\s+(?:a )?radio\s*(.{0,60})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) || 'Rádio Nacional de Angola' })) },
  { tool: 'musica.leitor.ver', ler: se(/^(?:o que esta a tocar|que musica e esta|o que estou a ouvir)$/) },
  // Bíblia, conhecimento
  { tool: 'biblia.passagem.ler', ler: re(/^(?:le|ler|mostra|abre)?\s*(?:a )?(?:biblia|passagem|versiculo)?\s*(?:de |em )?((?:[1-3] ?)?[a-z]{2,15} \d{1,3}(?::\d{1,3}(?:-\d{1,3})?)?)$/, (m, orig, f) => (/:/.test(m[1]) || /\b(?:biblia|passagem|versiculo|salmos?|genesis|joao|mateus|marcos|lucas)\b/.test(f) ? { referencia: grab(orig, f, m, 1) } : null)) },
  {
    tool: 'estudo.termo.explicar',
    confianca: 0.8,
    ler: nao(/^o que (?:e que )?(?:tenho|ha|se passa|esta|estou|faco|achas|dizes)\b|\b(?:isto|isso|aquilo|ecra)\b/, re(/^(?:o que (?:e|sao)|que e|explica(?: o que e)?|define|definicao de|quem (?:e|foi|era))\s+(?:o |a |os |as |um |uma )?(.{2,80})$/, (m, orig, f) => ({ termo: limpar(grab(orig, f, m, 1)) }))),
  },
  // Store
  { tool: 'store.actualizacoes.verificar', ler: se(/\b(?:actualizacoes|atualizacoes)\b/) },
  { tool: 'store.app.procurar', ler: re(/^(?:procura|procurar|instala|instalar)\s+(?:a )?(?:app|aplicacao)\s+(.{2,60}?)(?:\s+na store)?$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  // Conteúdos: filmes, livros, anime, Web, PDF
  { tool: 'streaming.titulo.procurar', ler: re(/^(?:procura|procurar|encontra|quero ver)\s+(?:o |a |um |uma )?(?:filme|serie|documentario|video)\s+(?:de |do |da |sobre )?(.{2,80})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'leitura.livro.procurar', ler: re(/^(?:procura|procurar|encontra|quero ler)\s+(?:o |um )?livro\s+(?:de |do |da |sobre )?(.{2,80})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'anime.titulo.procurar', ler: re(/^(?:procura|procurar|encontra)\s+(?:o |um )?(?:anime|manga)\s+(.{2,80})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'navegador.pagina.abrir', ler: re(/^(?:abre|abrir|vai a|vai ao)\s+(?:o site |a pagina |o endereco )?([a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?)$|^(?:pesquisa|procura|pesquisar|procurar)\s+(?:na web|na internet|no google)\s+(?:por\s+)?(.{2,120})$/, (m, orig, f) => ({ endereco: m[1] ? m[1] : limpar(grab(orig, f, m, 2)) })) },
  // Motivação
  { tool: 'motivacao.intencao.definir', ler: re(/^(?:a minha intencao (?:para hoje|de hoje) e|intencao(?: de hoje| para hoje)?\s*:)\s*(.{2,200})$/, (m, orig, f) => ({ texto: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'motivacao.intencao.ver', ler: se(/^(?:qual e )?a minha intencao(?: para hoje| de hoje)?\??$/) },
  { tool: 'motivacao.frase.ver', ler: se(/^(?:a )?frase do dia$|^motiva-me$/) },
  { tool: 'pdf.documento.listar', ler: se(/^(?:os )?(?:meus )?pdfs?$|^(?:que|quais) pdfs?\b/) },
];

// ------------------------------------------------------------------ perguntas para valores em falta

const PERGUNTAS: Record<string, (args: Record<string, unknown>) => string> = {
  texto: (a) => (a.conversa ? `O que quer dizer a ${a.conversa}?` : 'Qual é o texto?'),
  conversa: () => 'A quem envio?',
  hora: () => 'A que horas?',
  duracao: () => 'Por quanto tempo?',
  destino: () => 'Para onde?',
  pesquisa: () => 'O que procuro?',
  termo: () => 'O que quer que explique?',
  titulo: () => 'Qual é o título?',
  valor: () => 'Qual foi o valor?',
  referencia: () => 'Que passagem?',
  humor: () => 'Como se sente, de 1 a 5?',
};

function perguntaPara(t: Tool, falta: string[], args: Record<string, unknown>): string {
  const k = falta[0];
  return PERGUNTAS[k]?.(args) ?? `Falta: ${t.params[k]?.description ?? k}`;
}

/** Junta valores de listas fechadas que aparecem no texto (secção das notícias, vista das tarefas). */
function comEnums(t: Tool, args: Record<string, unknown>, f: string) {
  const out = { ...args };
  for (const [k, p] of Object.entries(t.params)) if (p.enum && out[k] === undefined) { const v = enumDe(f, p.enum); if (v) out[k] = v; }
  return out;
}

/** Tira os valores vazios e só deixa parâmetros da ferramenta. */
function soParams(t: Tool, args: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(t.params)) if (args[k] !== undefined && args[k] !== null && args[k] !== '') out[k] = args[k];
  return out;
}

function rotaDe(t: Tool, raw: Record<string, unknown>, f: string, confianca: number, origem: Rota['origem']): Rota | null {
  const args = soParams(t, comEnums(t, raw, f));
  const falta = Object.entries(t.params).filter(([k, p]) => p.required && args[k] === undefined).map(([k]) => k);
  if (falta.length) return { tool: t, args, confianca, origem, falta, pergunta: perguntaPara(t, falta, args) };
  const c = checkArgs(t, args);
  if (!c.ok) return null;
  return { tool: t, args: c.args, confianca, origem };
}

/** Ferramentas da API que apanham quase tudo ("toca X", "abre X", "procura X"): valem menos do que uma intenção. */
const GENERICAS = new Set(['telefone.play', 'telefone.open_module', 'telefone.search', 'telefone.add_task']);

export type OpcoesRota = { weights?: Record<string, number>; allow?: (t: Tool) => boolean };

/** Melhor rota para um pedido simples, ou null. Pode devolver uma rota com falta de valores (pergunta). */
export function encaminhar(texto: string, tools: Tool[], o: OpcoesRota = {}): Rota | null {
  const { orig, f } = normalizar(texto);
  if (!f) return null;
  const list = o.allow ? tools.filter(o.allow) : tools;
  const byName = new Map(list.map((t) => [t.name, t]));
  const cands: Rota[] = [];
  for (const it of INTENCOES) {
    const names = Array.isArray(it.tool) ? it.tool : [it.tool];
    const t = names.map((n) => byName.get(n)).find(Boolean);
    if (!t) continue;
    let raw: Record<string, unknown> | null = null;
    try { raw = it.ler(f, orig); } catch { raw = null; }
    if (!raw) continue;
    const r = rotaDe(t, raw, f, it.confianca ?? 0.95, 'intencao');
    if (r) { cands.push(r); break; }
  }
  for (const t of list) {
    if (!t.match) continue;
    let a: Record<string, unknown> | null = null;
    try { a = t.match(texto.trim()) ?? t.match(orig) ?? t.match(f); } catch { a = null; }
    if (!a) continue;
    const r = rotaDe(t, a, f, GENERICAS.has(t.name) ? 0.8 : 0.9, 'match');
    if (r) cands.push(r);
  }
  if (cands.length) {
    // Completas antes das que perguntam; depois confiança e peso aprendido.
    cands.sort((a, b) => Number(!!a.falta) - Number(!!b.falta) || b.confianca * (o.weights?.[b.tool.name] ?? 1) - a.confianca * (o.weights?.[a.tool.name] ?? 1));
    return cands[0];
  }
  // Pontuação: só leitura, sem parâmetros obrigatórios, com vantagem clara.
  const scored = list
    .map((t) => ({ t, s: scoreTool(t, f) * (o.weights?.[t.name] ?? 1) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  const top = scored[0];
  if (!top) return null;
  const second = scored[1]?.s ?? 0;
  const noRequired = !Object.values(top.t.params).some((p) => p.required);
  if (top.t.risk !== 'read' || !noRequired || top.s < 5) return null;
  const margem = second ? top.s / second : 3;
  const confianca = Math.min(0.85, 0.5 + 0.15 * Math.min(margem, 3) + (top.s >= 8 ? 0.05 : 0));
  return rotaDe(top.t, {}, f, confianca, 'pontuacao');
}

/** Rota pronta a correr sem modelo (confiança acima do limiar e sem valores em falta). */
export const pronta = (r: Rota | null): boolean => !!r && !r.falta && r.confianca >= LIMIAR;

/** Ferramenta e argumentos para um pedido simples quando a rota é segura; null nos outros casos. */
export function rotaPronta(texto: string, tools: Tool[], weights: Record<string, number> = {}): { tool: Tool; args: Record<string, unknown> } | null {
  const r = encaminhar(texto, tools, { weights });
  return r && pronta(r) ? { tool: r.tool, args: r.args } : null;
}

/**
 * Completa uma rota que perguntou por um valor, com a resposta da pessoa. Devolve null quando a resposta
 * parece outro pedido (a rota pendente cai).
 */
export function completar(pendente: Rota, resposta: string, tools: Tool[]): Rota | null {
  const { orig, f } = normalizar(resposta);
  if (!f || /^(?:cancela|cancelar|esquece|deixa|nao|nada)$/.test(f)) return null;
  const outra = encaminhar(resposta, tools);
  if (outra && pronta(outra) && outra.tool.name !== pendente.tool.name && outra.origem !== 'pontuacao') return null;
  const k = pendente.falta?.[0];
  if (!k) return null;
  const p = pendente.tool.params[k];
  let v: unknown = orig;
  if (p?.type === 'number') v = numeroDe(f);
  else if (k === 'hora') v = horaDe(f) ?? orig;
  else if (k === 'duracao') { const s = duracaoDe(f); v = s ? duracaoTexto(s) : orig; }
  if (v === null || v === undefined || v === '') return null;
  return rotaDe(pendente.tool, { ...pendente.args, [k]: v }, f, Math.max(pendente.confianca, LIMIAR), pendente.origem);
}

/** Candidatos para o modelo, quando o encaminhador não tem certeza: os de maior pontuação, primeiro a rota encontrada. */
export function candidatos(texto: string, tools: Tool[], k: number, o: OpcoesRota = {}): Tool[] {
  const { f } = normalizar(texto);
  const r = encaminhar(texto, tools, o);
  const list = (o.allow ? tools.filter(o.allow) : tools)
    .map((t) => ({ t, s: scoreTool(t, f) * (o.weights?.[t.name] ?? 1) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.t.name.localeCompare(b.t.name))
    .map((x) => x.t);
  const out = r ? [r.tool, ...list.filter((t) => t !== r.tool)] : list;
  return out.slice(0, Math.max(0, k));
}
