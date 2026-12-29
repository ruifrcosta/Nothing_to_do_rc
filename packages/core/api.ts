/*
 * API do NOTHING: a lista única das acções que o launcher sabe fazer.
 * Serve três clientes com o mesmo contrato:
 * - o FDAIE (comandos escritos ou falados e o modelo no telefone, que só pode escolher acções desta lista);
 * - ligações nothingapp://api/<acção>?id=&query=&value=&on= (atalhos, Definições rápidas, outras apps);
 * - a documentação em docs/API.md.
 * Cada acção usa só APIs oficiais do Android ou fontes públicas; nada de serviços privados de terceiros.
 */

export type ApiParam = 'id' | 'query' | 'value' | 'on';
export type ApiAction = { type: string; id?: string; query?: string; value?: number; on?: boolean };
/** read: só lê ou mostra. write: muda algo no telefone da própria pessoa. external: chega a outra pessoa ou age dentro de outra app; pede sempre confirmação. */
export type ApiRisk = 'read' | 'write' | 'external';
/**
 * internal: só se executa a partir do chat do FDAIE, nunca por uma ligação nothingapp://api (outra app não pode controlar o telefone).
 * risk: nível de risco para o agente do FDAIE (o registo de ferramentas em packages/services/agente/tools.ts).
 * final: abre outra app ou ecrã; o agente termina depois. untrusted: o resultado traz texto de fora (o ecrã de outra app).
 */
export type ApiDef = { type: string; title: string; params: Partial<Record<ApiParam, string>>; example: string; internal?: boolean; risk: ApiRisk; final?: boolean; untrusted?: boolean };

export const API: ApiDef[] = [
  { type: 'open_module', title: 'Abrir uma app do NOTHING ou do telefone', params: { id: 'id ou nome da app' }, example: 'abrir rádio', risk: 'read', final: true },
  { type: 'play', title: 'Tocar uma estação de rádio', params: { query: 'nome da estação' }, example: 'tocar rádio nacional', risk: 'write' },
  { type: 'torch', title: 'Ligar ou desligar a lanterna', params: { on: 'true para ligar' }, example: 'ligar a lanterna', risk: 'write' },
  { type: 'battery', title: 'Dizer o nível da bateria', params: {}, example: 'bateria', risk: 'read' },
  { type: 'volume', title: 'Mudar o volume da música', params: { value: '0 a 100' }, example: 'volume 40', risk: 'write' },
  { type: 'brightness', title: 'Mudar o brilho do ecrã', params: { value: '1 a 100' }, example: 'brilho 60', risk: 'write' },
  { type: 'dnd', title: 'Ligar ou desligar o Não incomodar', params: { on: 'true para ligar' }, example: 'ligar não incomodar', risk: 'write' },
  { type: 'set_style', title: 'Mudar o estilo do ecrã inicial', params: { id: 'widgets, grelha, inteligente, minimal, paginas, painel' }, example: 'estilo minimal', risk: 'write' },
  { type: 'add_widget', title: 'Juntar um widget ao ecrã inicial', params: { id: 'nome do widget' }, example: 'adicionar widget tempo', risk: 'write' },
  { type: 'open_settings', title: 'Abrir as Definições do NOTHING', params: { id: 'secção (opcional)' }, example: 'definições', risk: 'read', final: true },
  { type: 'set_alarm', title: 'Criar um alarme no Relógio do NOTHING', params: { value: 'hora em minutos desde a meia-noite', query: 'nome (opcional)' }, example: 'alarme às 6:30', risk: 'write' },
  { type: 'set_timer', title: 'Iniciar o temporizador do Relógio do NOTHING', params: { value: 'duração em segundos', query: 'nome (opcional)' }, example: 'temporizador de 10 minutos', risk: 'write' },
  { type: 'show_alarms', title: 'Mostrar os alarmes do Relógio do NOTHING', params: {}, example: 'mostrar alarmes', risk: 'read', final: true },
  { type: 'call', title: 'Abrir o marcador com um número', params: { query: 'número de telefone' }, example: 'ligar para 923000000', risk: 'external' },
  { type: 'reminder', title: 'Criar um lembrete na agenda, com aviso', params: { query: 'texto do lembrete', value: 'minutos a partir de agora' }, example: 'lembra-me de ligar ao banco daqui a 30 minutos', risk: 'write' },
  { type: 'search', title: 'Procurar no telefone e nas apps do NOTHING', params: { query: 'o que procurar' }, example: 'procura judo', risk: 'read', final: true },
  { type: 'set_theme', title: 'Aplicar um dos 10 temas prontos', params: { id: 'nome do tema' }, example: 'tema oceano', risk: 'write' },
  { type: 'set_lock_theme', title: 'Mudar o tema do ecrã de bloqueio', params: { id: 'semana, data, grelha, anel, linha, minimo, papel, foto' }, example: 'bloqueio anel', risk: 'write' },
  { type: 'add_task', title: 'Juntar uma tarefa à lista do FDAIE', params: { query: 'texto da tarefa' }, example: 'tarefa comprar pão', risk: 'write' },
  { type: 'open_panel', title: 'Abrir um painel do Android (Wi-Fi, Bluetooth, dados, etc.)', params: { id: 'wifi, internet, bluetooth, volume, nfc, location, airplane, battery, display, hotspot' }, example: 'abrir wi-fi', risk: 'read', final: true },
  { type: 'media', title: 'Controlar a música que toca noutra app', params: { id: 'toggle, next, previous' }, example: 'música seguinte', risk: 'write' },
  { type: 'ringer', title: 'Mudar o modo do toque', params: { id: 'normal, vibrate, silent' }, example: 'modo silêncio', risk: 'write' },
  { type: 'sound', title: 'Abrir o centro de som ou aplicar uma predefinição', params: { id: 'nome da predefinição (opcional)' }, example: 'som graves', risk: 'write' },
  { type: 'phone_task', title: 'Fazer uma tarefa no telefone em vários passos, a tocar e escrever nas apps', params: { query: 'o objectivo, em poucas palavras' }, example: 'faz: no WhatsApp escreve olá ao Pedro', internal: true, risk: 'external' },
  { type: 'system', title: 'Botões do sistema: voltar, início, recentes, notificações, definições rápidas, menu de energia, bloquear, captura de ecrã, ecrã dividido', params: { id: 'back, home, recents, notifications, quick_settings, power_dialog, lock_screen, screenshot, split_screen' }, example: 'captura de ecrã', internal: true, risk: 'write' },
  { type: 'read_screen', title: 'Dizer o texto que está no ecrã', params: {}, example: 'o que está no ecrã', internal: true, risk: 'read', untrusted: true },
  { type: 'tap', title: 'Tocar num botão ou texto do ecrã', params: { query: 'texto do botão' }, example: 'toca em Aceitar', internal: true, risk: 'external' },
  { type: 'long_press', title: 'Tocar sem largar num texto do ecrã', params: { query: 'texto' }, example: 'toque longo em Fotos', internal: true, risk: 'external' },
  { type: 'scroll', title: 'Deslizar o ecrã', params: { id: 'up, down, left, right' }, example: 'desliza para baixo', internal: true, risk: 'write' },
  { type: 'type_text', title: 'Escrever no campo com o cursor', params: { query: 'texto a escrever' }, example: 'escreve bom dia', internal: true, risk: 'external' },
  { type: 'write_pdf', title: 'Criar um PDF com um texto', params: { id: 'título', query: 'texto do documento' }, example: 'cria um pdf com a lista de compras', internal: true, risk: 'write' },
];

export const API_TYPES = API.map((a) => a.type);

/** Texto curto que explica as acções ao modelo no telefone. */
export function apiPrompt() {
  return API.map((a) => `${a.type}: ${a.title}${Object.keys(a.params).length ? ` (${Object.entries(a.params).map(([k, v]) => `${k}: ${v}`).join('; ')})` : ''}`).join('\n');
}

/** Quem executa as acções (o FDAIE regista-se ao arrancar). */
let handler: ((a: ApiAction) => Promise<string | null>) | null = null;
const pending: ApiAction[] = [];
export function setApiHandler(fn: (a: ApiAction) => Promise<string | null>) {
  handler = fn;
  while (pending.length) fn(pending.shift()!).catch(() => {});
}
export const isInternalAction = (type: string) => !!API.find((x) => x.type === type)?.internal;

/** Chamada de fora (ligação nothingapp://api): acções internas de controlo do telefone são recusadas. */
export async function runApi(a: ApiAction): Promise<string | null> {
  if (!API_TYPES.includes(a.type) || isInternalAction(a.type)) return null;
  if (!handler) { pending.push(a); return null; }
  return handler(a);
}

/** Lê nothingapp://api/<acção>?id=&query=&value=&on= e devolve a acção, ou null. */
export function parseApiUrl(url: string): ApiAction | null {
  const m = url.match(/^nothingapp:\/\/api\/([a-z_]+)(?:\?(.*))?$/i);
  if (!m) return null;
  const q = new URLSearchParams(m[2] ?? '');
  const a: ApiAction = { type: m[1] };
  if (q.get('id')) a.id = q.get('id')!;
  if (q.get('query')) a.query = q.get('query')!;
  if (q.get('value') && !Number.isNaN(Number(q.get('value')))) a.value = Number(q.get('value'));
  if (q.get('on')) a.on = q.get('on') !== 'false';
  return a;
}
