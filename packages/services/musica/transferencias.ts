/*
 * Gestor de transferências da Música: máquina de estados pura (sem ficheiros nem rede).
 * A app (apps/musica/downloads.ts) liga-a ao expo-file-system; aqui ficam as regras:
 * fila, transferências em paralelo, pausa e retoma, novas tentativas, limite de espaço,
 * transferência automática das favoritas só por Wi-Fi, e o que se mostra no ecrã Transferências.
 */

export type DlStatus = 'fila' | 'transferir' | 'pausada' | 'concluida' | 'falhou';
export type DlOrigin = 'manual' | 'auto';

export type DlItem<T = unknown> = {
  id: string;
  track: T;
  url: string;
  status: DlStatus;
  bytes: number;
  /** Tamanho total esperado; 0 quando a fonte não diz. */
  total: number;
  file?: string;
  error?: string;
  attempts: number;
  /** Quando entrou na fila (ms). */
  at: number;
  origin: DlOrigin;
  /** Álbum ou lista de onde veio, para transferir e apagar em grupo. */
  group?: string;
  /** Estado para retomar depois de fechar a app (DownloadResumable.savable()). */
  resume?: string;
  /** Endereço da cópia exportada para a pasta Música do telefone. */
  exported?: string;
};

export type DlSettings = {
  /** Limite de espaço em bytes; 0 sem limite. */
  limitBytes: number;
  /** Transferir sozinho as faixas favoritas que a licença deixa guardar. */
  autoLiked: boolean;
  /** As transferências automáticas só correm em Wi-Fi. */
  wifiOnly: boolean;
  /** Transferências ao mesmo tempo. */
  parallel: number;
};

export const DEFAULT_SETTINGS: DlSettings = { limitBytes: 2 * 1024 ** 3, autoLiked: false, wifiOnly: true, parallel: 2 };
export const LIMIT_OPTIONS = [512 * 1024 ** 2, 1024 ** 3, 2 * 1024 ** 3, 5 * 1024 ** 3, 10 * 1024 ** 3, 0];
export const MAX_ATTEMPTS = 3;

export type DlState<T = unknown> = { items: Record<string, DlItem<T>>; order: string[]; settings: DlSettings };

export const emptyState = <T>(settings: Partial<DlSettings> = {}): DlState<T> => ({ items: {}, order: [], settings: { ...DEFAULT_SETTINGS, ...settings } });

export type DlEvent<T = unknown> =
  | { type: 'enqueue'; items: { id: string; track: T; url: string; origin?: DlOrigin; group?: string }[]; at: number }
  | { type: 'start'; id: string }
  | { type: 'progress'; id: string; bytes: number; total: number }
  | { type: 'pause'; id: string; resume?: string }
  | { type: 'resume'; id: string }
  | { type: 'complete'; id: string; file: string; bytes: number }
  | { type: 'fail'; id: string; error: string; fatal?: boolean }
  | { type: 'retry'; id: string }
  | { type: 'remove'; id: string }
  | { type: 'removeGroup'; group: string }
  | { type: 'exported'; id: string; uri: string }
  | { type: 'settings'; settings: Partial<DlSettings> }
  | { type: 'restore' };

const put = <T>(s: DlState<T>, id: string, patch: Partial<DlItem<T>>): DlState<T> => {
  const cur = s.items[id];
  if (!cur) return s;
  return { ...s, items: { ...s.items, [id]: { ...cur, ...patch } } };
};

const cleanSettings = (x: Partial<DlSettings>, base: DlSettings): DlSettings => ({
  limitBytes: Number.isFinite(x.limitBytes) && (x.limitBytes as number) >= 0 ? Math.floor(x.limitBytes as number) : base.limitBytes,
  autoLiked: typeof x.autoLiked === 'boolean' ? x.autoLiked : base.autoLiked,
  wifiOnly: typeof x.wifiOnly === 'boolean' ? x.wifiOnly : base.wifiOnly,
  parallel: Number.isFinite(x.parallel) ? Math.max(1, Math.min(4, Math.round(x.parallel as number))) : base.parallel,
});

/** Aplica um acontecimento ao estado. Nunca muda o estado recebido. */
export function reduce<T>(s: DlState<T>, e: DlEvent<T>): DlState<T> {
  switch (e.type) {
    case 'enqueue': {
      let items = s.items;
      const order = s.order.slice();
      for (const it of e.items) {
        if (!it?.id || !/^https:\/\//.test(it.url)) continue;
        const cur = items[it.id];
        if (cur && cur.status !== 'falhou') continue; // já está, ou já foi transferida
        items = { ...items, [it.id]: { id: it.id, track: it.track, url: it.url, status: 'fila', bytes: 0, total: 0, attempts: 0, at: e.at, origin: it.origin ?? 'manual', ...(it.group ? { group: it.group } : {}) } };
        if (!order.includes(it.id)) order.push(it.id);
      }
      return items === s.items ? s : { ...s, items, order };
    }
    case 'start': {
      const cur = s.items[e.id];
      if (!cur || (cur.status !== 'fila' && cur.status !== 'pausada')) return s;
      return put(s, e.id, { status: 'transferir', error: undefined });
    }
    case 'progress': {
      const cur = s.items[e.id];
      if (!cur || cur.status !== 'transferir') return s;
      return put(s, e.id, { bytes: Math.max(0, e.bytes), total: e.total > 0 ? e.total : cur.total });
    }
    case 'pause': {
      const cur = s.items[e.id];
      if (!cur || (cur.status !== 'transferir' && cur.status !== 'fila')) return s;
      return put(s, e.id, { status: 'pausada', ...(e.resume ? { resume: e.resume } : {}) });
    }
    case 'resume': {
      const cur = s.items[e.id];
      if (!cur || cur.status !== 'pausada') return s;
      return put(s, e.id, { status: 'fila' });
    }
    case 'complete': {
      const cur = s.items[e.id];
      if (!cur) return s;
      return put(s, e.id, { status: 'concluida', file: e.file, bytes: e.bytes, total: e.bytes, resume: undefined, error: undefined });
    }
    case 'fail': {
      const cur = s.items[e.id];
      if (!cur) return s;
      const attempts = cur.attempts + 1;
      const again = !e.fatal && attempts < MAX_ATTEMPTS;
      return put(s, e.id, { status: again ? 'fila' : 'falhou', attempts, error: e.error, bytes: again ? cur.bytes : 0 });
    }
    case 'retry': {
      const cur = s.items[e.id];
      if (!cur || cur.status !== 'falhou') return s;
      return put(s, e.id, { status: 'fila', attempts: 0, error: undefined, bytes: 0, resume: undefined });
    }
    case 'remove': {
      if (!s.items[e.id]) return s;
      const { [e.id]: _gone, ...items } = s.items;
      return { ...s, items, order: s.order.filter((x) => x !== e.id) };
    }
    case 'removeGroup': {
      const ids = s.order.filter((id) => s.items[id]?.group === e.group);
      return ids.reduce((acc, id) => reduce(acc, { type: 'remove', id }), s);
    }
    case 'exported':
      return put(s, e.id, { exported: e.uri });
    case 'settings':
      return { ...s, settings: cleanSettings(e.settings, s.settings) };
    case 'restore': {
      // Depois de fechar a app: o que estava a transferir volta à fila (ou fica em pausa, se se pode retomar).
      let next = s;
      for (const id of s.order) {
        const it = s.items[id];
        if (it?.status === 'transferir') next = put(next, id, { status: it.resume ? 'pausada' : 'fila' });
      }
      return next;
    }
    default:
      return s;
  }
}

// ---- leitura do estado

export const list = <T>(s: DlState<T>) => s.order.map((id) => s.items[id]).filter((x): x is DlItem<T> => !!x);
export const done = <T>(s: DlState<T>) => list(s).filter((x) => x.status === 'concluida');
export const active = <T>(s: DlState<T>) => list(s).filter((x) => x.status === 'transferir');
export const pending = <T>(s: DlState<T>) => list(s).filter((x) => x.status === 'fila' || x.status === 'pausada' || x.status === 'transferir');

/** Espaço ocupado pelas transferências concluídas e pelo que já chegou das que estão a correr. */
export const usedBytes = <T>(s: DlState<T>) => list(s).reduce((n, x) => n + (x.status === 'concluida' || x.status === 'transferir' || x.status === 'pausada' ? x.bytes : 0), 0);

/** Percentagem de uma transferência, de 0 a 100. */
export function percent(x: Pick<DlItem, 'bytes' | 'total' | 'status'>): number {
  if (x.status === 'concluida') return 100;
  if (!(x.total > 0)) return 0;
  return Math.max(0, Math.min(99, Math.floor((x.bytes / x.total) * 100)));
}

/** O limite de espaço não deixa começar mais nada. */
export function spaceFull<T>(s: DlState<T>, extra = 0): boolean {
  const lim = s.settings.limitBytes;
  return lim > 0 && usedBytes(s) + extra >= lim;
}

export type NetState = { online: boolean; wifi: boolean | null };

/**
 * O que pode começar agora: respeita o número de transferências em paralelo, o limite de espaço
 * e o Wi-Fi para as automáticas (sem saber o tipo de rede, as automáticas esperam).
 */
export function nextToStart<T>(s: DlState<T>, net: NetState): string[] {
  if (!net.online) return [];
  const free = s.settings.parallel - active(s).length;
  if (free <= 0) return [];
  if (spaceFull(s)) return [];
  const out: string[] = [];
  for (const it of list(s)) {
    if (out.length >= free) break;
    if (it.status !== 'fila') continue;
    if (it.origin === 'auto' && s.settings.wifiOnly && net.wifi !== true) continue;
    out.push(it.id);
  }
  return out;
}

/** Explica porque uma faixa na fila ainda não começou. */
export function waitingReason<T>(s: DlState<T>, it: DlItem<T>, net: NetState): string | null {
  if (it.status !== 'fila') return null;
  if (!net.online) return 'À espera de ligação';
  if (spaceFull(s)) return 'Limite de espaço atingido';
  if (it.origin === 'auto' && s.settings.wifiOnly && net.wifi !== true) return 'À espera de Wi-Fi';
  return 'Na fila';
}

/** Favoritas que ainda não estão no telefone e cuja licença deixa guardar (para a transferência automática). */
export function autoCandidates<T extends { id: string }>(s: DlState<unknown>, liked: T[], canDownload: (t: T) => boolean): T[] {
  if (!s.settings.autoLiked) return [];
  return liked.filter((t) => canDownload(t) && !s.items[t.id]);
}

/** Tamanho legível em português: "12,3 MB". */
export function bytesLabel(n: number): string {
  if (!(n > 0)) return '0 MB';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

export const limitLabel = (n: number) => (n > 0 ? bytesLabel(n) : 'Sem limite');

/** Estado guardado em disco: sem progresso transitório. */
export function forStorage<T>(s: DlState<T>): DlState<T> {
  return reduce(s, { type: 'restore' });
}
