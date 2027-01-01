import { checkArgs, type Tool } from './tools';
import { scoreTool } from './rank';
import { fold } from './texto';
import { metricasPara } from './dadosTools';
import { dataDe, diaDe, duracaoDe, duracaoTexto, enumDe, horaDe, limpar, numeroDe, numeroInicial, periodoDe } from './slots';
import { INTENTS_EN, englishText } from './ingles';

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
  // "diz-me quanto gastei", "sabes o que tenho amanhã": a pergunta fica.
  /^(?:diz-me|diz|diga-me|diga|mostra-me|sabes|sabe|podes dizer|pode dizer)\s+(?=(?:quanto|quanta|quantos|quantas|o que|qual|quais|que|se|como|quando|onde|a que)\b)/,
];

/** Abreviaturas e variantes (Angola, Portugal, Brasil) trocadas pela forma que as intenções conhecem. */
const VARIANTES: Record<string, string> = {
  qto: 'quanto', qta: 'quanta', qtos: 'quantos', qtas: 'quantas', qdo: 'quando', qd: 'quando', vc: 'voce', tb: 'tambem', tbm: 'tambem',
  msg: 'mensagem', msgs: 'mensagens', sms: 'mensagem', pq: 'porque', hj: 'hoje', amn: 'amanha', amnh: 'amanha', td: 'tudo', tou: 'estou',
  "d'agua": 'de agua', bota: 'poe', botar: 'por', boto: 'ponho', coloca: 'poe', colocar: 'por', celular: 'telefone', zap: 'whatsapp',
  agende: 'marca', agendar: 'marcar',
};
/** Palavras dos pedidos onde uma gralha de uma letra se corrige ("alrme", "notcias", "trieno"). */
const VOCAB = ['alarme', 'alarmes', 'despertador', 'temporizador', 'mensagem', 'mensagens', 'lembrete', 'lembretes', 'noticias', 'musica', 'volume', 'brilho', 'lanterna', 'bateria', 'jejum', 'treino', 'despesa', 'despesas', 'tarefa', 'tarefas', 'calendario', 'reuniao'];
const PROTEGIDAS = new Set(['treina', 'treinar', 'alarma', 'brilha', 'tarefe', 'musico', 'musicas', 'volumes', 'jejua']);

/** Distância de edição com troca de letras vizinhas (até 2; acima devolve 3). */
export function distancia(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return Math.min(3, d[a.length][b.length]);
}
function corrigeGralha(w: string): string | null {
  if (w.length < 5 || PROTEGIDAS.has(w) || VOCAB.includes(w) || !/^[a-z]+$/.test(w)) return null;
  const alvo = VOCAB.find((v) => v[0] === w[0] && distancia(w, v) === 1);
  return alvo ?? null;
}
/** Troca variantes e gralhas palavra a palavra nos dois textos (o original e o sem acentos). */
function trocarPalavras(orig: string, f: string): { orig: string; f: string } {
  const os = orig.split(' '), fs = f.split(' ');
  if (os.length !== fs.length) return { orig, f };
  let mudou = false;
  for (let i = 0; i < fs.length; i++) {
    const w = fs[i];
    const v = VARIANTES[w] ?? corrigeGralha(w);
    if (v && v !== w) { fs[i] = v; os[i] = v; mudou = true; }
  }
  return mudou ? { orig: os.join(' '), f: fs.join(' ') } : { orig, f };
}
const SUFIXOS = [/\s*,?\s*(?:por favor|se faz favor|faz favor|obrigad[oa]|ja)\s*$/, /[\s.!?]+$/];

/** Texto original e sem acentos, sem cortesias nem pontuação final, com o mesmo comprimento nos dois. */
export function normalizar(texto: string): { orig: string; f: string } {
  let orig = String(texto ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  let f = fold(orig);
  if (f.length !== orig.length) orig = f; // carácter raro: os cortes deixam de poder copiar do original
  ({ orig, f } = trocarPalavras(orig, f));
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

// Nome de uma ou duas palavras ("Ana", "Ana Maria", "Pedro da Silva"); a segunda nunca é a ligação para o texto.
const NOME = '([a-z][a-z\'-]*(?: (?:da |de |do |dos )?(?!(?:dizendo|falando|que|a|com|sobre)\\b)[a-z][a-z\'-]*)?)';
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
      // "conta uma história" não é um temporizador: com "conta" só vale com duração.
      if (!s && !/\b(?:temporizador|timer|cronometro|contagem decrescente)\b/.test(f)) return null;
      const nome = f.match(/\bpara (?:o |a )?([a-z ]{2,30})$/);
      return { duracao: s ? duracaoTexto(s) : undefined, value: s ?? undefined, nome: nome ? nome[1].trim() : undefined };
    },
  },
  // Registos da própria pessoa (índice local): "o que escrevi sobre o judo", "quanto gastei em combustível".
  {
    tool: 'dados.registos.procurar',
    ler: (f, orig) => {
      let m = f.match(/^quanto (?:e que )?(?:gastei|paguei|gastamos|gastaste)\s+(?:em|no|na|nos|nas|com|de|para)\s+(.+)$/);
      if (m) {
        const per = periodoDe(m[1]);
        const resto = m[1].replace(/\s*\b(?:hoje|ontem|(?:esta|nesta|essa|nessa|da|na) semana|(?:este|neste|esse|nesse|do|no) mes|(?:este|neste|esse|nesse) ano|nos ultimos 30 dias)\b\s*/g, ' ').trim();
        if (!resto) return null;
        return { pesquisa: limpar(grab(orig, f, m, 1).slice(0, resto.length)) || resto, tipo: 'soma', periodo: per === '7dias' ? 'semana' : per ?? undefined, fonte: 'despesas' };
      }
      m = f.match(/^quando (?:e que )?(?:foi|fiz|tive|treinei|fui)\s+(?:a |o )?(?:ultima vez que\s+|ultimo\s+|ultima\s+)(.{2,80})$/);
      if (m) return { pesquisa: limpar(grab(orig, f, m, 1)), tipo: 'ultimo' };
      m = f.match(/^(?:o que (?:e que )?(?:escrevi|anotei|apontei|guardei|registei|tenho (?:anotado|escrito|guardado|registado|apontado)))\s+(?:sobre|acerca d[eoa]s?|de|do|da|dos|das|com)\s+(.{2,80})$/);
      if (m) return { pesquisa: limpar(grab(orig, f, m, 1)) };
      m = f.match(/^(?:que|quais)\s+(notas|registos|apontamentos|ficheiros|documentos|despesas|treinos)\s+tenho\s+(?:sobre|de|do|da|dos|das|com|acerca d[eoa]s?)\s+(.{2,80})$/);
      if (m) return { pesquisa: limpar(grab(orig, f, m, 2)), fonte: ({ notas: 'notas', apontamentos: 'notas', ficheiros: 'ficheiros', documentos: 'ficheiros', despesas: 'despesas', treinos: 'treinos' } as Record<string, string>)[m[1]] };
      m = f.match(/^onde (?:e que )?(?:guardei|pus|meti|deixei|tenho|esta|estao|ficou|ficaram)\s+(?:o |a |os |as |aquele |aquela )?(?!(?:fica|e)\b)(.{2,80})$/);
      if (m && /\b(?:guardei|pus|meti|deixei|tenho)\b/.test(f) || m && /\b(?:ficheiro|documento|pdf|contrato|recibo|factura|foto|fotografia)\b/.test(f)) return { pesquisa: limpar(grab(orig, f, m!, 1)), fonte: /\b(?:ficheiro|documento|pdf|contrato|recibo|factura|foto)\b/.test(f) ? 'ficheiros' : undefined };
      m = f.match(/^(?:procura|pesquisa|encontra)\s+(?:nos|nas)\s+(?:meus|minhas)\s+(?:dados|registos|coisas)\s+(?:por\s+|sobre\s+)?(.{2,80})$/);
      if (m) return { pesquisa: limpar(grab(orig, f, m, 1)) };
      return null;
    },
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
      const m = f.match(new RegExp(`^(?:manda|mandar|envia|enviar|escreve|escrever|diz|dizer)\\s+(?:uma |a )?(mensagem|msg|sms)?\\s*(?:a|ao|para|pra|pro)\\s+(?:o |a )?${NOME}(?:\\s*(?:,|:)\\s*|\\s+(?:a dizer|dizendo|que diz|a falar|falando)(?: que)?\\s+|\\s+que\\s+)(.+)$`))
        ?? f.match(new RegExp(`^(?:manda|mandar|envia|enviar)\\s+(?:uma )?(mensagem|msg|sms)\\s+(?:a|ao|para|pra|pro)\\s+(?:o |a )?${NOME}()$`));
      if (!m) return null;
      if (!m[1] && !/^(?:diz|dizer|escreve|escrever)\b/.test(f)) return null;
      if (!m[1] && /\bnota\b/.test(f)) return null;
      return { conversa: grab(orig, f, m, 2), texto: limpar(grab(orig, f, m, 3)) || undefined };
    },
  },
  { tool: 'correio.entrada.resumir', ler: se(/^(?:tenho|ha)\s+(?:emails?|e-mails?|correio|mails?)\b|\b(?:resume|resumo d[oa])\s+(?:o )?(?:correio|email|caixa de entrada)\b/) },
  // Agenda e tarefas
  { tool: 'agenda.lembrete.criar', ler: se(/^(?:marca|cria|poe|novo|faz)\s+(?:um )?lembrete$|^lembrete$/) },
  // Lembretes com hora marcada: "lembrete às 15h para buscar as crianças", "marca reunião com a Joana amanhã às 10".
  {
    tool: 'agenda.lembrete.criar',
    ler: (f, orig) => {
      if (/\b(?:daqui a|dentro de|em \d+ ?(?:min|minutos?|horas?|h)\b)/.test(f)) return null;
      let m = f.match(/^(?:lembrete|cria (?:um )?lembrete|marca (?:um )?lembrete|poe (?:um )?lembrete|novo lembrete|lembra|avisa)(?:-me| me)?\s+(?:de |para |que |a )?(.{2,200})$/);
      let titulo: string | null = null;
      if (m) titulo = grab(orig, f, m, 1);
      else {
        m = f.match(/^(?:marca|marcar|cria|criar|agenda|agendar|poe)\s+(?:uma |um |a |o )?((?:reuniao|encontro|consulta|evento|almoco|jantar|chamada|entrevista|treino|aula|missa|visita)\b.{0,160})$/);
        if (!m) return null;
        titulo = grab(orig, f, m, 1);
      }
      if (/^(?:disso|disto|dessa|desse)\b/.test(fold(titulo))) return null;
      const ft = fold(titulo);
      const hora = horaDe(ft);
      const data = dataDe(ft) ?? undefined;
      // O título é o texto sem a hora e sem o dia ("buscar as crianças").
      const sem = (s: string) => s
        .replace(/\s*\b(?:as|pelas|para as|pras|a|ao)\s+(?:\d{1,2}(?:\s*[:h.]\s*\d{2}|\s*h\b)?|uma|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|meio[- ]dia|meia[- ]noite)(?:\s+e\s+(?:meia|um quarto|quinze|\d{1,2}))?(?:\s*(?:horas)?\s*(?:da|de)\s+(?:manha|tarde|noite))?\b/g, ' ')
        .replace(/\s*\b(?:hoje|amanha|depois de amanha|(?:na |no |a |esta |este |proxima |proximo )?(?:domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira| feira)?|dia \d{1,2}(?:\s*\/\s*\d{1,2})?)\b/g, ' ')
        .replace(/^\s*(?:para|de|que)\s+/, '')
        .replace(/\s+/g, ' ').trim();
      const tf = sem(ft);
      if (!tf) return hora ? null : null;
      // Recorta do original o mesmo texto (com acentos), quando os comprimentos coincidem.
      const at = ft.indexOf(tf.split(' ')[0]);
      let t = titulo.length === ft.length && at >= 0 ? titulo.slice(at, at + tf.length) : tf;
      if (fold(t) !== tf) t = tf;
      t = t.charAt(0).toUpperCase() + t.slice(1);
      return { titulo: t, hora: hora ?? undefined, data };
    },
  },
  { tool: ['agenda.eventos.listar', 'fdaie.agenda'], ler: nao(/^(?:marca|marcar|cria|criar|agendar|poe|lembra|avisa)\b/, se(/\b(?:agenda|eventos?|reunioes|reuniao|compromissos|consultas?|marcacoes)\b|^o que (?:e que )?tenho (?:para |pra |marcado )?(?:hoje|amanha|esta semana|nesta semana|depois de amanha)\b|^tenho (?:alguma coisa|algo|alguma|nada) (?:marcad[oa]|agendad[oa])\b/, (f) => ({ periodo: diaDe(f) ?? undefined }))) },
  { tool: 'tarefas.tarefa.listar', ler: se(/^(?:as )?(?:minhas )?tarefas\b|\b(?:que|quais) tarefas\b|\bo que tenho (?:para|por) fazer\b|^(?:quais sao|mostra|ver|lista|le|diz)\s+(?:as )?(?:minhas )?tarefas\b|^tenho (?:alguma |algumas )?tarefas?\b/, (f) => ({ vista: /\batrasad/.test(f) ? 'atrasadas' : /\bsemana\b/.test(f) ? 'semana' : /\btodas\b/.test(f) ? 'todas' : 'hoje' })) },
  { tool: 'tarefas.tarefa.concluir', ler: re(/^(?:conclui|concluir|marca como feita|ja fiz|fiz)\s+(?:a tarefa\s+)?(.{2,120})$/, (m, orig, f) => ({ titulo: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'tarefas.tarefa.criar', ler: se(/^(?:nova tarefa|cria (?:uma )?tarefa|adiciona (?:uma )?tarefa)$/) },
  { tool: 'tarefas.tarefa.criar', ler: re(/^(?:nova tarefa|adiciona (?:a |uma )?tarefa|cria (?:a |uma )?tarefa|tarefa|tenho de|tenho que|preciso de)\s*:?\s+(.{2,200})$/, (m, orig, f) => ({ titulo: limpar(grab(orig, f, m, 1)) })) },
  // Notas
  { tool: 'notas.nota.criar', ler: se(/^(?:anota|anotar|aponta|toma nota|nova nota|cria (?:uma )?nota)$/) },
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
  { tool: 'carteira.despesa.registar', ler: se(/^(?:regista|registar|nova|adiciona|cria)\s+(?:uma )?despesa$/) },
  {
    tool: 'carteira.despesa.registar',
    ler: (f, orig) => {
      const m = f.match(/^(?:gastei|paguei|despesa de|regista (?:uma )?despesa de|regista|registar|adiciona (?:uma )?despesa de)\s+(.+)$/);
      if (!m) return null;
      const restoOrig = grab(orig, f, m, 1);
      const n = numeroInicial(restoOrig);
      if (!n || !n.valor) return null;
      // "regista 3000" só é despesa com moeda ou com o que se pagou.
      const r = fold(n.resto);
      if (/^regista/.test(f) && !/^(?:kz|kwanzas?|akz|euros?|eur|dolares|usd)\b/.test(r)) return null;
      const nota = limpar(n.resto.replace(/^(?:kz|kwanzas?|akz|euros?|eur|dólares|dolares|usd)\b\s*/i, '').replace(/^(?:em|no|na|nos|nas|com|de|do|da|para|pelo|pela)\s+/i, ''));
      return { valor: n.valor, nota: nota || undefined };
    },
  },
  { tool: 'carteira.despesas.resumir', ler: se(/^quanto (?:e que )?gastei\b|\bresumo d[ao]s? (?:gastos|despesas)\b/) },
  { tool: 'carteira.saldo.ver', ler: se(/\bsaldo\b|^quanto dinheiro tenho\b/) },
  // Mapas
  { tool: 'mapas.rota.calcular', ler: se(/^(?:como (?:chego|vou)(?: la)?|qual (?:e )?o caminho|leva-me|leva me|navega|rota)$/) },
  { tool: 'mapas.rota.calcular', ler: re(/^(?:como (?:chego|vou)|quanto tempo (?:demora|leva)?\s*(?:ate|para|a)|qual a distancia (?:ate|para|a)|distancia (?:ate|para))\s+(?:a |ao |a |ate |para )?(?:o |a )?(.{2,80})$/, (m, orig, f) => ({ destino: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'mapas.local.procurar', ler: re(/^(?:onde fica|onde e|onde ha|procura no mapa|mostra no mapa)\s+(?:o |a |um |uma )?(.{2,80})$|^(.{3,40}?)\s+(?:perto de mim|aqui perto|perto daqui)$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, m[1] ? 1 : 2)) })) },
  // Música e rádio
  { tool: 'musica.faixa.tocar', ler: re(/^(?:toca|tocar|poe|por|mete|ouvir|quero ouvir|apetece-me ouvir)\s+(?:a |uma |as )?(?:musicas?|cancao|cancoes|faixa)\s+(?:de |do |da |dos |das |chamada )(.{2,80})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  { tool: 'radio.estacao.tocar', ler: se(/^(?:toca|poe|mete|quero ouvir|apetece-me ouvir|ouvir)\s+(?:qualquer coisa|alguma coisa|algo|musica|uma musica|um som|um bocado de musica)$/, () => ({ pesquisa: 'Rádio Nacional de Angola' })) },
  { tool: 'radio.estacao.tocar', ler: re(/^(?:toca|tocar|poe|por|mete|liga|ligar|ouvir|quero ouvir|apetece-me ouvir|sintoniza)\s+(?:a )?radio\s*(.{0,60})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) || 'Rádio Nacional de Angola' })) },
  { tool: 'musica.leitor.ver', ler: se(/^(?:o que esta a tocar|que musica e esta|o que estou a ouvir)$/) },
  // Bíblia, conhecimento
  { tool: 'biblia.passagem.ler', ler: re(/^(?:le|ler|mostra|abre)?\s*(?:a )?(?:biblia|passagem|versiculo)?\s*(?:de |em )?((?:[1-3] ?)?[a-z]{2,15} \d{1,3}(?::\d{1,3}(?:-\d{1,3})?)?)$/, (m, orig, f) => (/:/.test(m[1]) || /\b(?:biblia|passagem|versiculo|salmos?|genesis|joao|mateus|marcos|lucas)\b/.test(f) ? { referencia: grab(orig, f, m, 1) } : null)) },
  { tool: 'estudo.artigo.procurar', ler: re(/^(?:procura|pesquisa|encontra|procurar|pesquisar)\s+(?:artigos?|estudos?|papers?|investigacao|publicacoes)\s+(?:cientificos?\s+)?(?:sobre|de|acerca de)\s+(.{2,80})$/, (m, orig, f) => ({ pesquisa: limpar(grab(orig, f, m, 1)) })) },
  {
    tool: 'estudo.termo.explicar',
    confianca: 0.8,
    ler: nao(/^o que (?:e que )?(?:tenho|ha|se passa|esta|estou|faco|achas|dizes)\b|\b(?:isto|isso|aquilo|ecra)\b/, re(/^(?:o que (?:e|sao|significa|quer dizer)|que e|explica(?:-me)?(?: o que e)?|define|definicao de|significado de|quem (?:e|foi|era))\s+(?:o |a |os |as |um |uma )?(.{2,80})$/, (m, orig, f) => ({ termo: limpar(grab(orig, f, m, 1)) }))),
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
  { tool: 'telefone.search', ler: se(/^(?:procura|pesquisa|encontra|procurar|pesquisar)$/) },
  { tool: 'pdf.documento.listar', ler: se(/^(?:os )?(?:meus )?pdfs?$|^(?:que|quais) pdfs?\b/) },
  // Dados de todas as apps (métricas): "quanto treinei esta semana", "quanta água bebi hoje"
  {
    tool: 'dados.metrica.ler',
    confianca: 0.9,
    ler: re(/^(?:quanto|quanta|quantos|quantas|quantas vezes|qual (?:foi|e) (?:o|a)|como (?:vai|vao|esta|estao|foi|foram) (?:o|a|os|as)|resumo d[eoa]s?)\s+(.+)$/, (m) => {
      if (!metricasPara(m[1]).length) return null;
      const periodo = periodoDe(m[1]);
      return { metrica: limpar(m[1].replace(/\b(?:hoje|ontem|esta semana|nesta semana|da semana|este mes|neste mes|do mes|ultimos? \d+ dias)\b/g, '')), periodo: periodo ?? undefined };
    }),
  },
];

// ------------------------------------------------------------------ perguntas para valores em falta

const PERGUNTAS: Record<string, (args: Record<string, unknown>) => string> = {
  texto: (a) => (a.conversa ? `O que quer dizer a ${a.conversa}?` : 'O que anoto?'),
  query: () => 'O que procuro?',
  conversa: () => 'A quem envio?',
  hora: () => 'A que horas?',
  duracao: () => 'Por quanto tempo?',
  destino: () => 'Para onde?',
  pesquisa: () => 'O que procuro?',
  termo: () => 'O que quer que explique?',
  titulo: () => 'Qual é o título da tarefa?',
  valor: () => 'Qual foi o valor?',
  referencia: () => 'Que passagem?',
  humor: () => 'Como se sente, de 1 a 5?',
};

function perguntaPara(t: Tool, falta: string[], args: Record<string, unknown>): string {
  const k = falta[0];
  if (k === 'titulo' && /lembrete/.test(t.name)) return 'Lembrar de quê?';
  if (k === 'texto' && /^correio\./.test(t.name)) return 'O que escrevo no email?';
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
  // English: the same core intents, read when no Portuguese intent matched completely (docs/I18N.md, Agent).
  if (cands.every((c) => c.falta)) {
    // From the text before the Portuguese corrections ("alarm" must not become "alarme").
    const e = englishText(fold(texto).replace(/\u2019/g, "'").replace(/\s+/g, ' '));
    for (const it of INTENTS_EN) {
      const names = Array.isArray(it.tool) ? it.tool : [it.tool];
      const t = names.map((n) => byName.get(n)).find(Boolean);
      if (!t) continue;
      let raw: Record<string, unknown> | null = null;
      try { raw = it.read(e); } catch { raw = null; }
      if (!raw) continue;
      const r = rotaDe(t, raw, e, it.confidence ?? 0.95, 'intencao');
      if (r) { cands.push(r); break; }
    }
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
  // "diz-lhe que já saí" responde a "O que quer dizer à Ana?" com "já saí".
  if (k === 'texto') { const m = f.match(/^(?:diz|diga|escreve|escreva|responde|responda|manda|envia)(?:-lhe| lhe)?\s+(?:a dizer\s+|dizendo\s+)?(?:que\s+)?/); if (m && m[0].length < orig.length) v = orig.slice(m[0].length).trim(); }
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
