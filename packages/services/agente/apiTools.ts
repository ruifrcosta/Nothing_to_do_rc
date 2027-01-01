import { API, type ApiAction, type ApiDef, type ApiParam } from '@nothing/core/api';
import { registerTool, type Tool, type ToolContext, type ToolParam } from './tools';
import { fold } from './texto';
import { ENGLISH_FAILURE, MATCHERS_EN, englishText } from './ingles';

/*
 * Adaptador: cada acção da API do NOTHING (packages/core/api.ts) passa a ferramenta do registo do agente,
 * com o mesmo nível de risco e a mesma marca de acção interna. Quem executa é o FDAIE (setApiExecutor),
 * que já sabe falar com o Android. Cada ferramenta traz também uma leitura determinística da frase (match)
 * para o agente funcionar sem modelo.
 */

export type ApiOutcome = { text: string | null; undo?: () => Promise<void>; data?: unknown };
export type ApiExecutor = (a: ApiAction, ctx: ToolContext) => Promise<ApiOutcome | string | null>;

let executor: ApiExecutor | null = null;
export function setApiExecutor(fn: ApiExecutor | null) { executor = fn; }

export const apiToolName = (type: string) => `telefone.${type}`;

/** A resposta do FDAIE diz que correu bem? (as falhas começam por estas palavras) */
export function okText(text: string): boolean {
  if (ENGLISH_FAILURE.test(text.trim().toLowerCase().replace(/\u2019/g, "'"))) return false;
  return !/^(nao consegui|nao encontrei|nao conheco|nao percebi|nao toquei|para |o controlo do telefone so|os .{2,30} so |as .{2,30} so |o .{2,30} so |a .{2,30} so |esta versao|este telefone nao|o calendario nao|o android nao|ja ha uma tarefa)/.test(fold(text.trim()));
}

const PARAM_TYPE: Record<ApiParam, ToolParam['type']> = { id: 'string', query: 'string', value: 'number', on: 'boolean' };

/** Argumentos da ferramenta para a acção da API. */
export function argsToAction(type: string, args: Record<string, unknown>): ApiAction {
  const a: ApiAction = { type };
  if (typeof args.id === 'string' && args.id) a.id = args.id;
  if (typeof args.query === 'string' && args.query) a.query = args.query;
  if (typeof args.value === 'number' && Number.isFinite(args.value)) a.value = args.value;
  if (typeof args.on === 'boolean') a.on = args.on;
  return a;
}

// ------------------------------------------------------------------ leitura determinística das frases

/** Parte do texto original que corresponde ao grupo encontrado no texto sem acentos (mesmo comprimento). */
function grab(orig: string, f: string, m: RegExpMatchArray, g = 1): string {
  const part = m[g] ?? '';
  if (orig.length !== f.length) return part;
  const at = f.indexOf(part, m.index ?? 0);
  return at >= 0 ? orig.slice(at, at + part.length) : part;
}

type Matcher = (orig: string, f: string) => Record<string, unknown> | null;
const re = (r: RegExp, make: (m: RegExpMatchArray, orig: string, f: string) => Record<string, unknown> | null): Matcher => (orig, f) => {
  const m = f.match(r);
  return m ? make(m, orig, f) : null;
};

const PANEL = /^(?:abrir|abre|abra|ligar|liga|desligar|desliga|ativar|activar|desativar|desactivar|mostrar|definicoes de|definicoes do|definicoes da) (?:o |a |os |as )?(wi-?fi|internet|dados|dados moveis|bluetooth|nfc|localizacao|gps|modo aviao|aviao|hotspot|ponto de acesso)$/;

export const MATCHERS: Record<string, Matcher> = {
  volume: re(/^(?:volume|por o volume|poe o volume|mete o volume|muda o volume para|muda o volume|sobe o volume|baixa o volume|aumenta o volume|diminui o volume)(?: a| em| no| na| para| pra| ate)? (\d{1,3}|maximo|minimo|metade)\s*%?$/, (m) => ({ value: m[1] === 'maximo' ? 100 : m[1] === 'minimo' ? 0 : m[1] === 'metade' ? 50 : Math.min(100, Number(m[1])) })),
  brightness: re(/^(?:brilho|por o brilho|poe o brilho|mete o brilho|muda o brilho|sobe o brilho|baixa o brilho|aumenta o brilho|diminui o brilho)(?: a| em| no| na| para| pra| ate)? (\d{1,3}|maximo|minimo|metade)\s*%?$/, (m) => ({ value: m[1] === 'maximo' ? 100 : m[1] === 'minimo' ? 1 : m[1] === 'metade' ? 50 : Math.max(1, Math.min(100, Number(m[1]))) })),
  torch: re(/^(ligar|ligue|liga|acender|acende|desligar|desligue|desliga|apagar|apaga) (?:a )?lanterna$/, (m) => ({ on: !/^(des|apag)/.test(m[1]) })),
  dnd: re(/^(ligar|ligue|liga|ativar|activar|desligar|desligue|desliga|desativar|desactivar) (?:o )?nao incomodar$/, (m) => ({ on: !/^des/.test(m[1]) })),
  battery: re(/^(?:bateria|quanta bateria tenho|nivel da bateria|ver a bateria|diz-me a bateria)$/, () => ({})),
  set_alarm: re(/^(?:alarme|despertador|acorda-me|acordar|desperta-me|marca um alarme|cria um alarme)(?: para| as| a)? (\d{1,2})(?:[:h.](\d{2}))?h?(?: da (manha|tarde|noite))?$/, (m) => {
    let h = Number(m[1]); const min = Number(m[2] ?? 0);
    if ((m[3] === 'tarde' || m[3] === 'noite') && h < 12) h += 12;
    return h > 23 || min > 59 ? null : { value: h * 60 + min };
  }),
  set_timer: re(/^(?:temporizador|timer|cronometro|contagem)(?: de)? (\d{1,3}) ?(segundos?|s|minutos?|min|m|horas?|h)$/, (m) => {
    const n = Number(m[1]); const u = m[2][0];
    return { value: u === 's' ? n : u === 'h' ? n * 3600 : n * 60 };
  }),
  show_alarms: re(/^(?:mostrar|ver|abrir) (?:os )?alarmes$/, () => ({})),
  call: re(/^(?:liga|ligar|telefona|telefonar)(?: para| ao| a)? ([+\d][\d\s]{5,})$/, (m) => ({ query: m[1].replace(/\s+/g, '') })),
  reminder: (orig, f) => {
    const m = f.match(/^lembra-me (?:de |para )?(.+?) (?:daqui a|em|dentro de) (\d{1,3}) ?(minutos?|min|horas?|h)$/);
    if (!m) return null;
    return { query: grab(orig, f, m, 1), value: Number(m[2]) * (m[3][0] === 'h' ? 60 : 1) };
  },
  add_task: (orig, f) => {
    const m = f.match(/^(?:adicionar|adiciona|junta|nova tarefa|tarefa|adiciona a tarefa|cria a tarefa|cria uma tarefa)[:\s]+(.{2,200})$/);
    if (!m || /^(widget|o widget)\b/.test(m[1])) return null;
    return { query: grab(orig, f, m, 1).replace(/^(?:a tarefa|uma tarefa|tarefa)[:\s]+/i, '') };
  },
  search: (orig, f) => {
    const m = f.match(/^(?:procura|procurar|pesquisa|pesquisar|encontra|encontrar) (?:por )?(.+)$/);
    return m ? { query: grab(orig, f, m, 1) } : null;
  },
  set_theme: (orig, f) => { const m = f.match(/^(?:tema|aplicar o tema|aplica o tema|muda para o tema|poe o tema) (.+)$/); return m ? { id: grab(orig, f, m, 1) } : null; },
  set_lock_theme: re(/^(?:bloqueio|ecra de bloqueio|tema do bloqueio) (semana|data|grelha|anel|linha|minimo|papel|foto)$/, (m) => ({ id: m[1] })),
  set_style: re(/^(?:estilo|ecra inicial|ecra) (widgets|grelha|inteligente|minimal|paginas|painel)$/, (m) => ({ id: m[1] })),
  add_widget: re(/^(?:adicionar|adiciona|juntar|junta|por|poe) (?:o )?widget (?:de |do |da )?(.+)$/, (m) => ({ id: m[1] })),
  open_settings: re(/^(?:definicoes|abrir definicoes|abre as definicoes|abrir as definicoes)$/, () => ({})),
  open_panel: re(PANEL, (m) => ({ id: m[1].replace('wifi', 'wi-fi') })),
  ringer: re(/^(?:modo |por em |poe em |telefone em )?(silencio|silencioso|vibrar|vibracao|som normal|toque normal|modo normal)$/, (m) => ({ id: /^silenc/.test(m[1]) ? 'silent' : /^vibra/.test(m[1]) ? 'vibrate' : 'normal' })),
  media: re(/^(?:musica |radio )?(seguinte|proxima musica|proxima faixa|proxima|anterior|musica anterior|pausa|pausar|continuar|continua|retoma|retomar)(?: a (?:musica|radio|faixa))?$|^(?:musica|faixa) (seguinte|anterior)$|^(pausa|para|parar|pausar|continua|retoma) a (?:musica|radio)$/, (m) => { const w = m[1] ?? m[2] ?? m[3]; return { id: /seguinte|proxima/.test(w) ? 'next' : /anterior/.test(w) ? 'previous' : 'toggle' }; }),
  sound: re(/^(?:som|equalizador|predefinicao) (normal|graves|voz|agudos|kizomba|rock|pop|classica|noite|filmes)$/, (m) => ({ id: m[1] })),
  play: (orig, f) => {
    if (/^(?:toca|toque|tocar) (?:no |na |em |sobre )/.test(f)) return null;
    const m = f.match(/^(?:tocar|toca|toque|ouvir|poe a radio|por a radio) (?:a )?(?:radio )?(.{2,60})$/);
    return m ? { query: grab(orig, f, m, 1) } : null;
  },
  open_module: (orig, f) => {
    if (PANEL.test(f) || /^(?:abrir|abre) (?:as )?definicoes$/.test(f)) return null;
    const m = f.match(/^(?:abrir|abre|abra|iniciar) (?:o |a |as |os )?(.{2,40})$/);
    return m ? { id: grab(orig, f, m, 1) } : null;
  },
};

export const CONFIRM: Record<string, (a: Record<string, unknown>) => string> = {
  call: (a) => `Abrir o marcador com o número ${a.query}. A chamada só começa quando tocar em ligar.`,
  phone_task: (a) => `Fazer no telefone, a tocar e escrever noutras apps: ${a.query}. Cada botão que envia, apaga ou paga volta a pedir confirmação.`,
  tap: (a) => `Tocar em "${a.query}" na app aberta.`,
  long_press: (a) => `Tocar sem largar em "${a.query}" na app aberta.`,
  type_text: (a) => `Escrever "${a.query}" no campo aberto da app. Não envio nada.`,
};

/** Ferramenta do registo para uma acção da API. */
export function toolFromApi(def: ApiDef): Tool {
  const params: Record<string, ToolParam> = {};
  for (const [k, desc] of Object.entries(def.params) as [ApiParam, string][]) {
    params[k] = { type: PARAM_TYPE[k], description: desc, required: PARAM_TYPE[k] !== 'boolean' && !/opcional/i.test(desc) };
  }
  const pt = MATCHERS[def.type];
  const en = MATCHERS_EN[def.type];
  // Portuguese first; English phrasing of the same action as a second reading (docs/I18N.md, Agent).
  const m: Matcher | undefined = pt || en ? (orig, f) => (pt ? pt(orig, f) : null) ?? (en ? en(englishText(f.replace(/\u2019/g, "'"))) : null) : undefined;
  return {
    name: apiToolName(def.type),
    app: 'assistant',
    description: def.title,
    params,
    risk: def.risk,
    internal: def.internal,
    untrusted: def.untrusted,
    final: def.final,
    examples: [def.example],
    match: m ? (text: string) => { const t = text.trim().replace(/[.!?]+$/, ''); return m(t, fold(t)); } : undefined,
    confirmText: CONFIRM[def.type],
    run: async (args, ctx) => {
      if (!executor) return { ok: false, text: 'O FDAIE ainda não está pronto para agir.' };
      const out = await executor(argsToAction(def.type, args), ctx ?? { origin: 'chat' });
      const o: ApiOutcome = typeof out === 'string' || out === null ? { text: out } : out;
      if (o.text === null || o.text === undefined) return { ok: false, text: 'O telefone não aceitou este pedido.' };
      return { ok: okText(o.text), text: o.text, data: o.data, undo: o.undo };
    },
  };
}

/** Regista todas as acções da API como ferramentas (pode chamar-se mais de uma vez). */
export function registerApiTools() {
  for (const def of API) registerTool(toolFromApi(def));
}
