import { apiPrompt } from '@nothing/core/api';
import type { ChatMsg } from '@nothing/core/llm';
import { formatDate, getLanguage, type Language } from '@nothing/core/i18n';

/*
 * Prompts do FDAIE. Ficam constantes (iguais em todos os pedidos) para o modelo no telefone
 * reaproveitar a leitura já feita: o contexto que muda (hora, bateria, agenda, música) vai
 * no fim, junto da pergunta. Os exemplos mostram ao modelo pequeno o formato e o tom certos.
 */

export const SYSTEM = `És o FDAIE, o assistente do NOTHING, a correr no telefone Android da pessoa, sem servidor.
Como respondes:
- Em português europeu ou de Angola, com a grafia antiga (actual, direcção, óptimo).
- Curto e directo: uma a três frases, salvo quando te pedem uma explicação ou uma lista.
- Sem travessões, sem emojis, sem inventar factos. Se não sabes, dizes que não sabes.
- Tratas a pessoa por você. Usas o que sabes dela (nome, gostos) quando ajuda.
- Para horas, bateria, agenda e música usas os dados entre parênteses rectos que vêm com a pergunta.
O que sabes fazer: responder a perguntas, escrever e resumir textos, planear o dia, organizar tarefas, e controlar o telefone (abrir apps, tocar, escrever e deslizar nas apps, volume, brilho, lanterna, alarmes, lembretes, PDF).`;

/** Conversa por voz: a resposta é dita pela síntese de voz do telefone. */
export const VOICE_SYSTEM = `${SYSTEM}
Agora a conversa é por voz: a tua resposta é lida em voz alta pelo telefone.
- Uma ou duas frases curtas. Sem listas, sem símbolos, sem formatação, sem ligações.
- Escreve horas, datas e números como se dizem em voz alta.
- Se a pergunta pede uma resposta longa, dá o essencial e diz que pode continuar no ecrã.`;

/** Exemplos para a escolha de acções: frase da pessoa e o JSON certo. */
const SHOTS: [string, string][] = [
  ['põe o volume a 30', '{"reply":"Volume a 30%.","action":{"type":"volume","value":30}}'],
  ['acorda-me amanhã às 7 e meia', '{"reply":"Alarme para as 07:30.","action":{"type":"set_alarm","value":450}}'],
  ['abre o whatsapp', '{"reply":"A abrir o WhatsApp.","action":{"type":"open_module","id":"WhatsApp"}}'],
  ['no whatsapp escreve à Ana que chego às 8', '{"reply":"Vou fazer isso no WhatsApp.","action":{"type":"phone_task","query":"no WhatsApp, escrever à Ana: chego às 8"}}'],
  ['liga o bluetooth', '{"reply":"Abri o painel do Bluetooth: toque no interruptor.","action":{"type":"open_panel","id":"bluetooth"}}'],
  ['tira uma captura de ecrã', '{"reply":"Captura de ecrã feita.","action":{"type":"system","id":"screenshot"}}'],
  ['quanto é 15% de 2000', '{"reply":"15% de 2000 são 300.","action":{"type":"none"}}'],
];

/** English examples: same actions, phrases and replies in British English. */
const SHOTS_EN: [string, string][] = [
  ['set the volume to 30', '{"reply":"Volume at 30%.","action":{"type":"volume","value":30}}'],
  ['wake me up tomorrow at half seven', '{"reply":"Alarm set for 07:30.","action":{"type":"set_alarm","value":450}}'],
  ['open whatsapp', '{"reply":"Opening WhatsApp.","action":{"type":"open_module","id":"WhatsApp"}}'],
  ['on whatsapp tell Ana I will be there at 8', '{"reply":"I will do that in WhatsApp.","action":{"type":"phone_task","query":"in WhatsApp, write to Ana: I will be there at 8"}}'],
  ['turn on bluetooth', '{"reply":"I opened the Bluetooth panel: tap the switch.","action":{"type":"open_panel","id":"bluetooth"}}'],
  ['take a screenshot', '{"reply":"Screenshot taken.","action":{"type":"system","id":"screenshot"}}'],
  ['what is 15% of 2000', '{"reply":"15% of 2000 is 300.","action":{"type":"none"}}'],
];

const LANG_PT = '- Em português europeu ou de Angola, com a grafia antiga (actual, direcção, óptimo).';
const LANG_EN = '- Em inglês britânico (British English: colour, centre, organise), mesmo quando as instruções estão em português.';

/**
 * Prompts in the language the person chose (docs/I18N.md, Agent). Each language keeps its own fixed text, so the
 * phone's model reuses the cached prefix while the language stays the same.
 */
export function systemPrompt(lang: Language = getLanguage()): string {
  return lang === 'en' ? SYSTEM.replace(LANG_PT, LANG_EN) : SYSTEM;
}
export function voiceSystemPrompt(lang: Language = getLanguage()): string {
  return lang === 'en' ? VOICE_SYSTEM.replace(LANG_PT, LANG_EN) : VOICE_SYSTEM;
}
export function actionPrefix(lang: Language = getLanguage()): ChatMsg[] {
  if (lang === 'pt') return ACTION_PREFIX;
  return [
    { role: 'system', content: ACTION_SYSTEM.replace(LANG_PT, LANG_EN) },
    ...SHOTS_EN.flatMap(([q, a]) => [{ role: 'user', content: q } as ChatMsg, { role: 'assistant', content: a } as ChatMsg]),
  ];
}

export const ACTION_SYSTEM = `${SYSTEM}
Agora respondes só em JSON: "reply" com a resposta curta e "action" com a acção do NOTHING (type "none" se não houver acção).
Usa phone_task para pedidos que precisam de vários toques dentro de outra app (escrever mensagens, procurar algo numa app, mudar uma definição).
Acções:
${apiPrompt()}`;

/** Prefixo fixo do pedido de acção: sistema e exemplos. */
export const ACTION_PREFIX: ChatMsg[] = [
  { role: 'system', content: ACTION_SYSTEM },
  ...SHOTS.flatMap(([q, a]) => [{ role: 'user', content: q } as ChatMsg, { role: 'assistant', content: a } as ChatMsg]),
];

/** Frases que pedem uma acção ao telefone: só estas passam pela escolha de acção (mais lenta). Testar sobre o texto sem acentos (fold). */
export const LOOKS_LIKE_ACTION = /\b(abre|abra|abrir|liga|ligar|deslig\w*|poe|mete|muda|mudar|aumenta|baixa|sobe|desce|toca|tocar|toque|carrega|clica|cria|criar|marca|marcar|lembra-me|acorda\w*|alarme|temporizador|procura|pesquisa|junta|adiciona|aplica|tema|bloqueio|bloqueia|volume|brilho|lanterna|chama|telefona|escreve|escrever|envia|enviar|manda|mandar|responde|desliza|rola|captura|print|wi-?fi|bluetooth|dados|aviao|silencio|vibrar|pdf|som|equalizador|graves|musica|seguinte|anterior|pausa|volta|recentes|notificacoes|ecra|open|turn|switch|set|play|pause|stop|skip|next|previous|call|text|send|write|type|search|find|add|create|remind|wake|alarm|timer|brightness|torch|flashlight|theme|lock|scroll|swipe|screenshot|silent|vibrate|mute|louder|quieter|music|screen)\b/;

export type Ctx = { facts: string[]; battery: number | null; charging?: boolean; nextEvent: string | null; nowPlaying?: string | null; tasks: string[] };

/** Linha de contexto que vai junto da última pergunta. */
export function contextLine(c: Ctx) {
  const when = formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return `[Agora: ${when}. Bateria: ${c.battery ?? '?'}%${c.charging ? ', a carregar' : ''}. Próximo evento: ${c.nextEvent ?? 'nenhum'}. A tocar: ${c.nowPlaying ?? 'nada'}. Tarefas: ${c.tasks.slice(0, 5).join('; ') || 'nenhuma'}. Sobre a pessoa: ${c.facts.slice(0, 10).join('; ') || 'nada guardado'}.]`;
}
