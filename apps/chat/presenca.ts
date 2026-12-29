// Conversas: quem está perto agora (Perto de mim) e se há rede. Partilhado entre ecrãs, só em memória.
import { useEffect, useState } from 'react';

let nearby: string[] = [];
const subs = new Set<() => void>();

/** Perto de mim actualiza a lista de chaves de identidade dos telefones ligados. */
export function setNearbyKeys(keys: string[]) {
  const next = [...new Set(keys)].sort();
  if (next.join(',') === nearby.join(',')) return;
  nearby = next;
  subs.forEach((f) => f());
}
export const nearbyKeys = () => nearby;
export function useNearbyKeys() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return nearby;
}
