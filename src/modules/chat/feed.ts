// Conversas: lógica pura sobre os sinais do Realtime (tabela chat_rt.feed, db/neon/004_realtime.sql).
// Cada linha é (conversation_id, seq): seq sobe sempre que a conversa muda. Sem dependências nativas,
// para poder ser testada.

export type FeedRow = { conversation_id: unknown; seq: unknown };
export type FeedState = Map<string, string>;

/** Converte as linhas recebidas num mapa conversa -> contador. */
export function feedState(rows: readonly FeedRow[] | undefined | null): FeedState {
  const out: FeedState = new Map();
  for (const r of rows ?? []) {
    if (r && r.conversation_id != null) out.set(String(r.conversation_id), String(r.seq ?? ''));
  }
  return out;
}

/** Conversas cujo contador mudou, que apareceram ou que desapareceram (por exemplo, ao sair). */
export function changedConversations(prev: FeedState, next: FeedState): string[] {
  const ids: string[] = [];
  for (const [id, seq] of next) if (prev.get(id) !== seq) ids.push(id);
  for (const id of prev.keys()) if (!next.has(id)) ids.push(id);
  return ids;
}

/** Espera antes de voltar a ligar: 2 s, 4 s, 8 s... até 60 s, com uma pequena variação. */
export function backoffMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(60_000, 2_000 * 2 ** Math.max(0, Math.min(attempt, 10)));
  return Math.round(base * (0.8 + 0.4 * random()));
}
