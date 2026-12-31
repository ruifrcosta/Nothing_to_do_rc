/*
 * Conjunto de servidores com recurso: o Audius serve a API por vários nós e api.audius.co já falhou em telefones.
 * Ordem: o último que respondeu, depois os restantes; um nó que falha fica de parte durante algum tempo.
 * Puro (sem rede nem armazenamento), para testar e usar na app e na função catalogo.
 */

export type HostPoolOptions = { cooldownMs?: number; now?: () => number; max?: number };

export class HostPool {
  private hosts: string[] = [];
  private failedAt = new Map<string, number>();
  private good: string | null = null;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly max: number;

  constructor(seeds: string[] = [], o: HostPoolOptions = {}) {
    this.cooldownMs = o.cooldownMs ?? 5 * 60000;
    this.now = o.now ?? Date.now;
    this.max = o.max ?? 24;
    this.add(seeds);
  }

  static clean(u: unknown): string | null {
    if (typeof u !== 'string') return null;
    const s = u.trim().replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s) ? s.toLowerCase() : null;
  }

  /** Junta servidores novos (descobertos), sem repetir, até ao máximo. */
  add(list: unknown[]): void {
    for (const u of list) {
      const h = HostPool.clean(u);
      if (h && !this.hosts.includes(h) && this.hosts.length < this.max) this.hosts.push(h);
    }
  }

  /** Servidores por ordem de preferência; os que falharam há pouco vão para o fim. */
  order(): string[] {
    const t = this.now();
    const cooling = (h: string) => { const at = this.failedAt.get(h); return at != null && t - at < this.cooldownMs; };
    const ready = this.hosts.filter((h) => !cooling(h));
    const later = this.hosts.filter(cooling).sort((a, b) => (this.failedAt.get(a)! - this.failedAt.get(b)!));
    if (this.good && ready.includes(this.good)) return [this.good, ...ready.filter((h) => h !== this.good), ...later];
    return [...ready, ...later];
  }

  ok(h: string): void { this.good = h; this.failedAt.delete(h); }
  fail(h: string): void { this.failedAt.set(h, this.now()); if (this.good === h) this.good = null; }
  get preferred(): string | null { return this.good; }
  get size(): number { return this.hosts.length; }
}

/** Nós conhecidos do Audius, usados quando a descoberta falha. A primeira entrada serve a API directamente. */
export const AUDIUS_SEEDS = [
  'https://api.audius.co',
  'https://discoveryprovider.audius.co',
  'https://discoveryprovider2.audius.co',
  'https://discoveryprovider3.audius.co',
];

/**
 * Corre `fn` com um servidor do conjunto; se falhar, tenta o seguinte (no máximo `tries`).
 * `discover` é chamado uma vez quando todos falham, para juntar nós novos.
 */
export async function withHost<T>(pool: HostPool, fn: (host: string) => Promise<T>, o: { tries?: number; discover?: () => Promise<unknown[]> } = {}): Promise<T> {
  const tries = o.tries ?? 3;
  let last: unknown = null;
  let discovered = false;
  for (let round = 0; round < 2; round++) {
    const list = pool.order().slice(0, tries);
    for (const h of list) {
      try {
        const r = await fn(h);
        pool.ok(h);
        return r;
      } catch (e) {
        last = e;
        pool.fail(h);
      }
    }
    if (discovered || !o.discover) break;
    discovered = true;
    try { pool.add(await o.discover()); } catch {}
  }
  throw last instanceof Error ? last : new Error('Nenhum servidor respondeu.');
}
