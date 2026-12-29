import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Apps do NOTHING em tarefas próprias do Android (AppTasks.kt, AppTasksModule.kt e a AppTaskActivity gerada por
 * plugins/withAppTasks.js). Só existe na app Android com o módulo registado; noutros casos é null e as apps abrem
 * dentro do launcher, como antes.
 */

export type AppTaskInfo = { app: string; modules: string[]; android: string; activity: string; label: string };

type AppTasksNative = {
  version(): number;
  /** Apps com tarefa declarada nesta instalação (lidas do manifesto). */
  list(): AppTaskInfo[];
  /**
   * Abre a app: a versão autónoma se estiver instalada, senão a tarefa dela. Coordenadas em dp do toque no ícone
   * (ou -1) para a abertura crescer a partir dele. Devolve 'standalone', 'task' ou ''.
   */
  open(app: string, link: string | null, x: number, y: number): string;
  /** Traz o launcher para a frente, com uma ligação nothingapp:// opcional. */
  openLauncher(link: string | null): boolean;
  /** App da tarefa que está à frente agora, ou null quando é o launcher (ou nenhuma). */
  frontApp(): string | null;
  /** Lê e limpa a ligação pendente de uma tarefa. */
  consumeLink(app: string): string | null;
  /** Nome e cor da tarefa nos Recentes. */
  describe(app: string, label: string | null, colour: string | null): boolean;
  /** Manda a tarefa para trás, como o voltar na raiz de uma app normal. */
  moveToBack(app: string): boolean;
  /** Marca a tarefa para não fechar quando há demasiadas abertas (por exemplo, a que toca áudio). */
  keep(app: string, on: boolean): boolean;
  /** Apps com versão autónoma instalada (com.osam.nothing.<nome>). */
  standaloneInstalled(): string[];
  addListener(event: 'onTaskLink', fn: (e: { app: string }) => void): { remove(): void };
};

export const NothingAppTasks: AppTasksNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<AppTasksNative>('NothingAppTasks') : null;
