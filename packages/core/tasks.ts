import Constants from 'expo-constants';
import { NothingAppTasks } from '@nothing/native/appTasks';
import { getModule } from './registry';
import { decideOpen, normaliseTable, ownersOf, taskColour, type OpenTarget, type TaskApp } from './appTasks';
import { setInsideFront } from './openInside';

/*
 * Tarefas das apps do NOTHING no launcher (docs/APPS-REAIS.md). A tabela vem de app.config.js (extra.nothingTasks,
 * só no launcher); o Android guarda a mesma lista no manifesto. Sem o módulo nativo (web, versão antiga, app
 * autónoma), tudo abre dentro do launcher, como antes.
 */

const extra = (Constants.expoConfig?.extra ?? {}) as { nothingTasks?: unknown };
/** Apps com tarefa própria nesta compilação. */
export const TASK_TABLE: TaskApp[] = normaliseTable(extra.nothingTasks);
const OWNERS = ownersOf(TASK_TABLE);

const safe = <R,>(fn: () => R, fallback: R): R => { try { return fn(); } catch { return fallback; } };

/** As tarefas próprias funcionam nesta instalação. */
export const tasksAvailable = () => TASK_TABLE.length > 0 && typeof NothingAppTasks?.open === 'function';

/** App dona de um módulo, se tiver tarefa própria. */
export const taskOwner = (moduleId: string | null | undefined) => (moduleId ? OWNERS[moduleId] ?? null : null);
export const taskApp = (app: string) => TASK_TABLE.find((t) => t.app === app) ?? null;

/** Onde abre um destino pedido a partir da superfície `from` (null no launcher). */
export function openTarget(from: string | null, moduleId: string | null): OpenTarget {
  return decideOpen({
    from, moduleId, owners: OWNERS, native: tasksAvailable(),
    known: (id) => !!getModule(id), hidden: (id) => !!getModule(id)?.hidden,
  });
}

// Origem do último toque num ícone (dp), deixada por @nothing/ui/motion, para a tarefa abrir a crescer dele.
let origin: { x: number; y: number; at: number } | null = null;
export function noteTaskOrigin(x: number, y: number) { origin = { x, y, at: Date.now() }; }
function takeOrigin() {
  const o = origin;
  origin = null;
  return o && Date.now() - o.at < 1200 ? o : null;
}

/** Abre a app na sua tarefa (ou a versão autónoma, se instalada). Devolve false se não abriu. */
export function openTask(app: string, link: string | null): boolean {
  const o = takeOrigin();
  return safe(() => !!NothingAppTasks?.open(app, link, o ? o.x : -1, o ? o.y : -1), false);
}

/** Traz o launcher para a frente com uma ligação opcional (nothingapp://m/..., nothingapp://central). */
export const openLauncher = (link: string | null) => safe(() => !!NothingAppTasks?.openLauncher(link), false);

/**
 * A superfície desta app está à frente? null é o launcher. Sem o módulo, só há uma superfície: sempre sim.
 * Usado pelo botão de voltar e pela leitura das ligações, que são globais no JavaScript.
 */
export function isFrontRoot(app: string | null): boolean {
  if (!NothingAppTasks || typeof NothingAppTasks.frontApp !== 'function') return true;
  return safe(() => (NothingAppTasks!.frontApp() ?? null) === app, true);
}

/** Superfície à frente agora: a app da tarefa, ou null no launcher. */
export function frontRoot(): string | null {
  if (!NothingAppTasks || typeof NothingAppTasks.frontApp !== 'function') return null;
  return safe(() => NothingAppTasks!.frontApp() ?? null, null);
}

// Os endereços abertos com openInside vão para a superfície da frente.
setInsideFront(() => frontRoot());

export const consumeTaskLink = (app: string) => safe(() => NothingAppTasks?.consumeLink(app) ?? null, null);
export const moveTaskToBack = (app: string) => safe(() => !!NothingAppTasks?.moveToBack(app), false);

/** Nome e cor da tarefa nos Recentes (a cor de fundo do tema). */
export function describeTask(app: string, label: string | null, colour: string | null) {
  safe(() => NothingAppTasks?.describe(app, label, taskColour(colour)), false);
}

/** Ligações novas para uma tarefa já aberta (ícone, atalho ou outra app a abri-la de novo). */
export function onTaskLink(app: string, fn: (link: string) => void): () => void {
  // O aviso só diz que há ligação; lê-la limpa-a, para não abrir outra vez se a tarefa for recriada.
  const sub = safe(() => NothingAppTasks?.addListener?.('onTaskLink', (e) => {
    if (e?.app !== app) return;
    const link = consumeTaskLink(app);
    if (link) fn(link);
  }) ?? null, null);
  return () => { try { sub?.remove(); } catch {} };
}

/** A tarefa não fecha sozinha quando há demasiadas abertas (AppTasks.MAX_LIVE), por exemplo enquanto toca áudio. */
export const keepTask = (app: string, on: boolean) => safe(() => !!NothingAppTasks?.keep?.(app, on), false);

/** Apps com a versão autónoma instalada (o ícone do launcher esconde-se para não haver duas). */
export const standaloneInstalled = (): string[] => safe(() => NothingAppTasks?.standaloneInstalled?.() ?? [], []);
