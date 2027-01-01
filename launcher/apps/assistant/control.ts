import { Ponto, type ScreenNode, type ScreenRead } from '@nothing/native';
import { fold } from '@nothing/core/launcher';
import { structured, type ChatMsg } from '@nothing/core/llm';
import { openSetup } from '@nothing/services/setup/store';
import { getLanguage } from '@nothing/core/i18n/engine';

/*
 * Controlo do telefone pelo FDAIE, em vários passos.
 * Usa o serviço de acessibilidade do NOTHING, que só a pessoa pode ligar nas definições do Android.
 * Em cada passo o modelo recebe o objectivo, os passos já feitos e os elementos do ecrã numerados,
 * e escolhe UMA acção de uma lista fixa (JSON com esquema). No máximo 8 passos.
 * Antes de tocar em algo que envia, apaga, liga, paga ou aceita, o FDAIE pede confirmação no chat.
 */

export const MAX_STEPS = 8;

export type ControlStatus = 'unsupported' | 'off' | 'on';
export function controlStatus(): ControlStatus {
  if (!Ponto) return 'unsupported';
  try { return Ponto.isControlEnabled() ? 'on' : 'off'; } catch { return 'unsupported'; }
}

export const CONTROL_OFF_TEXT = 'Para eu controlar o telefone, falta ligar o serviço "NOTHING, controlo do telefone pelo FDAIE". Abri a configuração no passo certo: siga-a e peça de novo. Pode desligá-lo em Definições do Android, Acessibilidade, quando quiser.';

/** Serviço desligado: abre o assistente de configuração no passo da acessibilidade e devolve a explicação para o chat. */
export function controlOff(): string {
  try { openSetup('acessibilidade'); } catch {}
  return CONTROL_OFF_TEXT;
}

/** Palavras de botões que enviam, apagam, ligam, pagam ou aceitam: pedem confirmação antes do toque. */
const RISKY = /\b(enviar|envia|send|apagar|apaga|eliminar|elimina|excluir|delete|remover|remove|desinstalar|uninstall|chamada|chamar|call|telefonar|ligar para|videochamada|pagar|paga|pay|pagamento|payment|comprar|compra|buy|purchase|encomendar|order|checkout|transferir|transferencia|transfer|confirmar|confirm|publicar|publish|post|partilhar|share|aceitar|accept|agree|concordo|subscrever|subscribe|assinar|repor|reset|formatar|terminar sessao|sair da conta|logout|sign out|bloquear contacto|denunciar|report)\b/;
export const isRisky = (text: string) => RISKY.test(fold(text ?? ''));

export type Step = { n: number; text: string; status: 'run' | 'ok' | 'fail' | 'stop' | 'wait' };
export type TaskHooks = {
  onStep: (steps: Step[]) => void;
  /** Pergunta no chat; devolve true se a pessoa confirmar. */
  confirm: (question: string) => Promise<boolean>;
  shouldStop: () => boolean;
  /** Abre uma app instalada pelo nome; devolve o nome e o pacote, ou null. */
  openApp: (name: string) => { label: string; package: string } | null;
};

type StepAction = {
  action: 'open_app' | 'tap' | 'type' | 'scroll' | 'back' | 'home' | 'wait' | 'done' | 'ask';
  target?: number; text?: string; direction?: 'up' | 'down' | 'left' | 'right'; reply?: string;
};

const STEP_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['action'],
  properties: {
    action: { type: 'string', enum: ['open_app', 'tap', 'type', 'scroll', 'back', 'home', 'wait', 'done', 'ask'] },
    target: { type: 'integer' },
    text: { type: 'string', maxLength: 200 },
    direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
    reply: { type: 'string', maxLength: 240 },
  },
};

/** Prompt fixo (igual em todos os passos), para o modelo reaproveitar a leitura em cache. */
const AGENT_SYSTEM = `És o FDAIE a controlar o telefone Android da pessoa, a pedido dela. Recebes o objectivo, os passos feitos e os elementos do ecrã numerados. Responde só com UMA acção em JSON.
Acções:
open_app (text: nome da app) abre uma app instalada.
tap (target: número do elemento) toca nesse elemento.
type (text: texto) escreve no campo com cursor; se nenhum campo tem cursor, toca primeiro no campo.
scroll (direction: up, down, left ou right) desliza para ver mais.
back volta atrás. home vai ao ecrã inicial.
wait espera o ecrã carregar.
done (reply: frase curta em português) quando o objectivo está cumprido ou não é possível.
ask (reply: pergunta curta) quando falta uma informação da pessoa.
Regras: usa só números que estão na lista do ecrã. Se a app pedida não está aberta, começa por open_app. Não repitas a mesma acção três vezes. Nunca escrevas palavras-passe nem códigos.
Exemplos:
Objectivo: abrir as definições de Wi-Fi. Ecrã: [1] Rede e Internet (botão) [2] Bluetooth (botão) -> {"action":"tap","target":1}
Objectivo: escrever olá ao Pedro no WhatsApp. Ecrã: [1] Pedro (botão) [2] Ana (botão) -> {"action":"tap","target":1}
Objectivo: escrever olá ao Pedro no WhatsApp. Ecrã: [1] Mensagem (campo com cursor) [2] Enviar (botão) -> {"action":"type","text":"olá"}
Objectivo: escrever olá ao Pedro no WhatsApp. Passos: type olá (ok). Ecrã: [1] olá (campo) [2] Enviar (botão) -> {"action":"done","reply":"Escrevi olá ao Pedro. Toque em Enviar quando quiser, ou peça-me para enviar."}`;

/** Resumo curto do ecrã: elementos com texto, campos primeiro marcados, sem repetidos. */
export function screenSummary(read: ScreenRead, max = 36): { lines: string; nodes: ScreenNode[] } {
  const seen = new Set<string>();
  const nodes: ScreenNode[] = [];
  for (const n of read.nodes) {
    const key = `${fold(n.text)}|${n.edit}`;
    if (seen.has(key)) continue;
    if (!n.text && !n.edit) continue;
    seen.add(key);
    nodes.push(n);
    if (nodes.length >= max) break;
  }
  const lines = nodes.map((n, i) => {
    const kind = n.edit ? (n.focused ? 'campo com cursor' : 'campo') : n.click ? 'botão' : n.scroll ? 'lista' : 'texto';
    const t = (n.text || '(vazio)').replace(/\s+/g, ' ').slice(0, 60);
    return `[${i + 1}] ${t} (${kind})`;
  }).join('\n');
  return { lines, nodes };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function describe(a: StepAction, nodes: ScreenNode[]): string {
  const node = a.target ? nodes[a.target - 1] : undefined;
  switch (a.action) {
    case 'open_app': return `Abrir ${a.text ?? 'app'}`;
    case 'tap': return `Tocar em ${node?.text || `elemento ${a.target}`}`;
    case 'type': return `Escrever "${(a.text ?? '').slice(0, 40)}"`;
    case 'scroll': return a.direction === 'up' ? 'Deslizar para cima' : a.direction === 'left' ? 'Deslizar para a esquerda' : a.direction === 'right' ? 'Deslizar para a direita' : 'Deslizar para baixo';
    case 'back': return 'Voltar atrás';
    case 'home': return 'Ir ao ecrã inicial';
    case 'wait': return 'Esperar o ecrã carregar';
    default: return 'Terminar';
  }
}

/**
 * Comando directo pedido no chat ("toca em Aceitar", "o que está no ecrã"): com o NOTHING à frente,
 * volta primeiro à última app usada. Devolve null quando se pode agir, ou o texto do problema.
 */
export async function toTargetApp(): Promise<string | null> {
  if (!Ponto) return 'O controlo do telefone só funciona na app instalada no Android.';
  if (controlStatus() !== 'on') return controlOff();
  let read: ScreenRead;
  try { read = await Ponto.readScreen(); } catch { return 'Não consegui ler o ecrã agora.'; }
  if (!read.ok) return read.reason === 'blocked' ? resultText('blocked') : controlOff();
  if (!read.own) return null;
  const prev = Ponto.controlPreviousApp();
  if (!prev) return 'Não sei em que app agir. Abra a app e peça de novo, ou diga, por exemplo, "faz: no WhatsApp toca em Conversas".';
  if (!Ponto.openApp(prev)) return 'Não consegui voltar à app anterior.';
  await wait(1100);
  return null;
}

/** Texto para cada resultado do Kotlin. */
export function resultText(r: string): string {
  switch (r) {
    case 'ok': return 'Feito.';
    case 'off': return controlOff();
    case 'blocked': return 'Não ajo nesta app: está na lista de bloqueio (bancos, carteiras, palavras-passe ou escolhida por si).';
    case 'self': return 'Não toco nem escrevo no próprio NOTHING. Diga-me que app abrir, ou abra-a e peça de novo.';
    case 'not_found': return 'Não encontrei esse texto no ecrã.';
    case 'no_field': return 'Não há nenhum campo de texto activo. Toque primeiro no campo.';
    case 'password': return 'Não escrevo em campos de palavra-passe.';
    case 'unsupported': return 'Esta versão do Android não tem essa função.';
    default: return 'O Android não aceitou a acção.';
  }
}

/**
 * Corre uma tarefa no telefone. Devolve a frase final para o chat.
 * Cada passo aparece no chat e num aviso curto por cima da app aberta.
 */
export async function runPhoneTask(goal: string, hooks: TaskHooks): Promise<string> {
  if (!Ponto) return 'O controlo do telefone só funciona na app instalada no Android.';
  if (controlStatus() !== 'on') return controlOff();
  const steps: Step[] = [];
  const history: string[] = [];
  const push = (text: string, status: Step['status']) => { steps.push({ n: steps.length + 1, text, status }); hooks.onStep([...steps]); };
  const mark = (status: Step['status']) => { const s = steps[steps.length - 1]; if (s) { s.status = status; hooks.onStep([...steps]); } };
  let lastKey = '';
  let repeats = 0;

  for (let i = 0; i < MAX_STEPS; i++) {
    if (hooks.shouldStop()) { push('Parado por si', 'stop'); return 'Parei a tarefa, como pediu.'; }
    let read: ScreenRead;
    try { read = await Ponto.readScreen(); } catch { return 'Não consegui ler o ecrã agora.'; }
    if (!read.ok) return read.reason === 'blocked' ? resultText('blocked') : controlOff();
    const { lines, nodes } = screenSummary(read);
    const user = `Objectivo: ${goal}\nPassos feitos: ${history.length ? history.join('; ') : 'nenhum'}\nApp aberta: ${read.package || 'desconhecida'}\nEcrã:\n${lines || '(sem texto)'}`;
    const msgs: ChatMsg[] = [{ role: 'system', content: getLanguage() === 'en' ? AGENT_SYSTEM.replace('frase curta em português', 'frase curta em inglês britânico') : AGENT_SYSTEM }, { role: 'user', content: user }];
    // Erros do modelo (sem modelo, pouca memória) sobem para o chat, que mostra a mensagem certa.
    const a = await structured<StepAction>(msgs, STEP_SCHEMA, 120);
    if (!a || !a.action) { push('Não percebi o próximo passo', 'fail'); return 'Não consegui decidir o próximo passo. Tente pedir de outra forma, com o nome da app.'; }
    if (hooks.shouldStop()) { push('Parado por si', 'stop'); return 'Parei a tarefa, como pediu.'; }

    if (a.action === 'done') return a.reply?.trim() || 'Tarefa concluída.';
    if (a.action === 'ask') return a.reply?.trim() || 'Preciso de mais informação para continuar.';

    const key = `${a.action}|${a.target ?? ''}|${a.text ?? ''}|${a.direction ?? ''}`;
    repeats = key === lastKey ? repeats + 1 : 0;
    lastKey = key;
    if (repeats >= 2) { push('A mesma acção três vezes', 'fail'); return 'Parei: estava a repetir a mesma acção sem avançar.'; }

    // Com o NOTHING à frente, só se pode abrir outra app (o FDAIE nunca toca no próprio chat).
    if (read.own && (a.action === 'tap' || a.action === 'type' || a.action === 'scroll')) {
      push('O NOTHING está à frente: falta abrir a app', 'fail');
      history.push('tocar no NOTHING não é permitido, usa open_app primeiro (falhou)');
      continue;
    }

    const label = describe(a, nodes);
    push(label, 'run');
    try { Ponto.toast(`FDAIE: ${label}. Para parar, volte ao NOTHING.`); } catch {}
    let r = 'failed';
    try {
      if (a.action === 'open_app') {
        const app = hooks.openApp(a.text ?? '');
        if (!app) r = 'not_found';
        else if (Ponto.isPackageBlocked(app.package)) r = 'blocked';
        else r = 'ok';
      } else if (a.action === 'tap') {
        const node = a.target ? nodes[a.target - 1] : undefined;
        if (!node) r = 'not_found';
        else {
          if (isRisky(node.text) || (node.text === '' && isRisky(goal))) {
            mark('wait');
            const pkg = read.package;
            try { Ponto.bringToFront(); } catch {}
            const ok = await hooks.confirm(`Posso tocar em "${node.text || 'este botão'}"? Este passo pode enviar, apagar, ligar, pagar ou aceitar algo.`);
            if (!ok) { mark('stop'); return 'Não toquei. Parei a tarefa.'; }
            if (hooks.shouldStop()) { mark('stop'); return 'Parei a tarefa, como pediu.'; }
            mark('run');
            if (pkg) { try { Ponto.openApp(pkg); } catch {} await wait(1100); }
            r = node.text ? await Ponto.tapText(node.text) : await Ponto.tapAt(node.x, node.y);
          } else {
            const unique = node.text && nodes.filter((x) => fold(x.text) === fold(node.text)).length === 1;
            r = unique ? await Ponto.tapText(node.text) : await Ponto.tapAt(node.x, node.y);
          }
        }
      } else if (a.action === 'type') {
        r = await Ponto.typeText(a.text ?? '');
      } else if (a.action === 'scroll') {
        r = await Ponto.scroll(a.direction ?? 'down');
      } else if (a.action === 'back' || a.action === 'home') {
        r = Ponto.globalAction(a.action);
      } else if (a.action === 'wait') {
        await wait(1500); r = 'ok';
      }
    } catch { r = 'failed'; }
    mark(r === 'ok' ? 'ok' : 'fail');
    history.push(`${label} (${r === 'ok' ? 'ok' : 'falhou'})`);
    if (r === 'off' || r === 'blocked' || r === 'password') return resultText(r);
    await wait(a.action === 'open_app' ? 1600 : 900);
  }
  return `Fiz ${MAX_STEPS} passos e parei, que é o limite. Diga-me o que falta para eu continuar.`;
}
