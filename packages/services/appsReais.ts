import { PontoStore } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { iconChanges, iconPlan } from '@nothing/core/appTasks';
import { TASK_TABLE, standaloneInstalled, tasksAvailable } from '@nothing/core/tasks';

/*
 * Ícones das apps do NOTHING na gaveta do telefone (docs/APPS-REAIS.md). Cada app com tarefa própria tem um
 * activity-alias .m.<módulo>, ligado por omissão. A pessoa pode esconder todos (Definições) ou um a um; quando a
 * versão autónoma da app está instalada, o ícone do launcher esconde-se para não haver duas apps iguais.
 */

const GLOBAL_KEY = 'tarefas:gaveta';
const USER_KEY = 'tarefas:icones';

type IconNative = { moduleIconStates?: (ids: string[]) => Record<string, boolean>; setModuleIconEnabled?: (id: string, on: boolean) => boolean };
const native = () => PontoStore as unknown as IconNative | null;

export const taskIconsAvailable = () => tasksAvailable() && typeof native()?.setModuleIconEnabled === 'function';

/** Módulos com tarefa própria (os únicos cujos ícones seguem estas regras). */
export const taskModules = () => TASK_TABLE.flatMap((t) => t.modules);

export async function loadIconPrefs() {
  const [global, user] = await Promise.all([load<boolean>(GLOBAL_KEY, true), load<Record<string, boolean>>(USER_KEY, {})]);
  return { global: global !== false, user: user && typeof user === 'object' ? user : {} };
}

/** Aplica as regras ao Android e devolve o plano (módulo: visível). Só chama o Android para o que muda. */
export async function syncTaskIcons(): Promise<Record<string, boolean>> {
  if (!taskIconsAvailable()) return {};
  try {
    const n = native();
    const current = n?.moduleIconStates?.(taskModules()) ?? {};
    const { global, user } = await loadIconPrefs();
    const plan = iconPlan({ table: TASK_TABLE, aliasIds: Object.keys(current), global, user, standalone: standaloneInstalled() });
    for (const [id, on] of iconChanges(current, plan)) n?.setModuleIconEnabled?.(id, on);
    return plan;
  } catch {
    return {};
  }
}

/** Mostrar ou esconder todas as apps do NOTHING na gaveta do telefone. */
export async function setTaskIconsGlobal(on: boolean) {
  await save(GLOBAL_KEY, on);
  return syncTaskIcons();
}

/** Escolha de um ícone (só para módulos com tarefa própria). */
export async function setTaskIcon(moduleId: string, on: boolean) {
  const { user } = await loadIconPrefs();
  await save(USER_KEY, { ...user, [moduleId]: on });
  return syncTaskIcons();
}
