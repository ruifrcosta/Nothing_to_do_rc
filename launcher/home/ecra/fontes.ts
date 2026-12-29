/*
 * Fontes de dados partilhadas pelos widgets: cada fonte (agenda, tempo, carteira...) tem no máximo um
 * temporizador, aberto só enquanto há widgets a ouvir e a app está à frente. A primeira leitura é preguiçosa
 * (quando o primeiro widget a pede) e o valor fica em memória para os seguintes. Lógica pura com relógio
 * injectável, testada em __tests__/ecra-inicial.test.ts.
 */

export type FonteState<T> = { value: T | undefined; at: number; error: string | null; loading: boolean };
type Entry = {
  key: string; ms: number; read: () => Promise<unknown>; state: FonteState<unknown>;
  subs: Set<(s: FonteState<unknown>) => void>; timer: unknown | null; inflight: Promise<void> | null;
};
export type Timers = { setInterval: (f: () => void, ms: number) => unknown; clearInterval: (t: unknown) => void; now: () => number };

export function createFontes(t: Timers) {
  const map = new Map<string, Entry>();
  let active = true;

  const emit = (e: Entry) => e.subs.forEach((f) => f(e.state));
  const run = (e: Entry): Promise<void> => {
    if (e.inflight) return e.inflight;
    e.state = { ...e.state, loading: true };
    e.inflight = e.read()
      .then((v) => { e.state = { value: v, at: t.now(), error: null, loading: false }; })
      .catch((err) => { e.state = { ...e.state, error: String(err?.message ?? err ?? 'erro'), loading: false }; })
      .finally(() => { e.inflight = null; emit(e); });
    return e.inflight;
  };
  const sync = (e: Entry) => {
    const want = active && e.subs.size > 0 && e.ms > 0;
    if (want && !e.timer) e.timer = t.setInterval(() => { run(e); }, e.ms);
    else if (!want && e.timer) { t.clearInterval(e.timer); e.timer = null; }
  };

  return {
    /** Ouve uma fonte; lê-a se nunca foi lida ou se o valor tem mais de ms. Devolve a função para deixar de ouvir. */
    subscribe<T>(key: string, read: () => Promise<T>, ms: number, fn: (s: FonteState<T>) => void): () => void {
      let e = map.get(key);
      if (!e) {
        e = { key, ms, read, state: { value: undefined, at: 0, error: null, loading: false }, subs: new Set(), timer: null, inflight: null };
        map.set(key, e);
      } else if (ms > 0 && (e.ms <= 0 || ms < e.ms)) {
        // O widget mais exigente manda no intervalo, mas continua a ser um só temporizador.
        e.ms = ms;
        if (e.timer) { t.clearInterval(e.timer); e.timer = null; }
      }
      const f = fn as (s: FonteState<unknown>) => void;
      e.subs.add(f);
      const stale = !e.state.at || (ms > 0 && t.now() - e.state.at >= ms);
      if (active && stale && !e.inflight) run(e);
      sync(e);
      const entry = e;
      return () => { entry.subs.delete(f); sync(entry); };
    },
    /** Valor actual sem ouvir. */
    peek<T>(key: string): FonteState<T> | undefined { return map.get(key)?.state as FonteState<T> | undefined; },
    /** Lê já (depois de uma acção que mudou os dados). */
    refresh(key: string): Promise<void> { const e = map.get(key); return e ? run(e) : Promise.resolve(); },
    /** App à frente ou em segundo plano: pára e retoma os temporizadores; ao voltar, relê o que ficou velho. */
    setActive(a: boolean) {
      if (a === active) return;
      active = a;
      map.forEach((e) => {
        sync(e);
        if (a && e.subs.size && e.ms > 0 && t.now() - e.state.at >= e.ms) run(e);
      });
    },
    /** Temporizadores abertos (para testes e diagnóstico). */
    timers(): number { let n = 0; map.forEach((e) => { if (e.timer) n++; }); return n; },
  };
}
export type Fontes = ReturnType<typeof createFontes>;
