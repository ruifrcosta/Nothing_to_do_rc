import { load, save } from './storage';

/*
 * Registo de erros do NOTHING: cada erro apanhado por uma app (fronteira de erro) ou pelo
 * tratamento global do JavaScript fica guardado no aparelho, para as Definições o mostrarem.
 * Guarda só os 30 mais recentes. Nada sai do telefone.
 */

export type ErrorEntry = {
  /** Mensagem do erro, curta. */
  message: string;
  /** Pilha de componentes ou de chamadas, cortada. */
  stack?: string;
  /** App onde aconteceu (id do módulo), 'inicio' para os ecrãs do NOTHING, ou 'global'. */
  module: string;
  /** Erro que teria fechado a app. */
  fatal: boolean;
  /** Momento, em milissegundos desde 1970. */
  at: number;
};

const KEY = 'errors:log';
const MAX = 30;

let cache: ErrorEntry[] | null = null;

/** Quem quer saber de cada erro registado (telemetry.ts, que só envia com autorização). */
const errorListeners = new Set<(e: ErrorEntry) => void>();
export function onErrorRecorded(fn: (e: ErrorEntry) => void) {
  errorListeners.add(fn);
  return () => { errorListeners.delete(fn); };
}
let chain: Promise<unknown> = Promise.resolve();

/** Corta uma pilha às primeiras linhas úteis. */
export function trimStack(s?: string | null, lines = 8) {
  if (!s) return undefined;
  return s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, lines)
    .join('\n')
    .slice(0, 1200);
}

function messageOf(e: unknown) {
  if (e instanceof Error) return e.message || e.name || 'Erro sem mensagem';
  if (typeof e === 'string') return e;
  try { return JSON.stringify(e).slice(0, 300); } catch { return 'Erro desconhecido'; }
}

/** Junta um erro ao registo. Devolve a promessa da gravação (útil antes de a app fechar). */
export function recordError(e: unknown, info: { module?: string | null; stack?: string | null; fatal?: boolean } = {}): Promise<void> {
  const entry: ErrorEntry = {
    message: messageOf(e).slice(0, 400),
    stack: trimStack(info.stack ?? (e instanceof Error ? e.stack : undefined)),
    module: info.module ?? 'global',
    fatal: !!info.fatal,
    at: Date.now(),
  };
  errorListeners.forEach((fn) => { try { fn(entry); } catch {} });
  const run = chain.then(async () => {
    const list = cache ?? (await load<ErrorEntry[]>(KEY, []));
    const next = [entry, ...(Array.isArray(list) ? list : [])].slice(0, MAX);
    cache = next;
    await save(KEY, next);
  }).catch(() => {});
  chain = run;
  return run;
}

/** Erros guardados, do mais recente para o mais antigo. */
export async function getErrorLog(): Promise<ErrorEntry[]> {
  await chain.catch(() => {});
  const list = cache ?? (await load<ErrorEntry[]>(KEY, []));
  cache = Array.isArray(list) ? list : [];
  return cache;
}

/** Apaga o registo de erros. */
export async function clearErrorLog(): Promise<void> {
  cache = [];
  const run = chain.then(() => save(KEY, [])).catch(() => {});
  chain = run;
  await run;
}

let installed = false;

/**
 * Instala o tratamento global: regista erros de JavaScript que fechariam a app antes de passar
 * ao tratamento anterior, e, na versão instalada, as promessas rejeitadas sem tratamento.
 */
export function installGlobalErrorHandler() {
  if (installed) return;
  installed = true;
  const g = globalThis as any;
  const EU = g.ErrorUtils;
  if (EU?.setGlobalHandler) {
    const previous = EU.getGlobalHandler?.();
    EU.setGlobalHandler((error: unknown, isFatal?: boolean) => {
      const write = recordError(error, { module: 'global', fatal: !!isFatal });
      if (!isFatal) { try { previous?.(error, isFatal); } catch {} return; }
      // Dá meio segundo para gravar antes de entregar ao tratamento do sistema.
      let done = false;
      const pass = () => { if (done) return; done = true; try { previous?.(error, isFatal); } catch {} };
      write.then(pass, pass);
      setTimeout(pass, 500);
    });
  }
  // Em desenvolvimento o React Native já acompanha as promessas; na versão instalada ficariam em silêncio.
  if (!__DEV__) {
    try {
      g.HermesInternal?.enablePromiseRejectionTracker?.({
        allRejections: true,
        onUnhandled: (_id: number, reason: unknown) => { recordError(reason, { module: 'promessa', fatal: false }); },
        onHandled: () => {},
      });
    } catch {}
  }
}

// Instala logo ao carregar este ficheiro: o App importa-o antes de todos os módulos.
installGlobalErrorHandler();
