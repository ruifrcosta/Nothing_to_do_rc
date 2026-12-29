import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';

/*
 * Interruptor "Agente pode agir": ligado, o agente corre ferramentas que mudam dados (com Desfazer) e pede
 * confirmação para as externas. Desligado, só lê; tudo o resto fica como sugestão. Ligado por omissão porque
 * cada acção externa já pede confirmação; os agentes proactivos têm interruptores próprios, desligados.
 */

const KEY = 'agente:podeAgir';
let value: boolean | null = null;
const subs = new Set<(v: boolean) => void>();

export async function getCanAct(): Promise<boolean> {
  if (value === null) value = (await load<boolean>(KEY, true)) !== false;
  return value;
}
/** Valor já lido (ligado enquanto não se leu). */
export const canActNow = () => value ?? true;

export async function setCanAct(v: boolean) {
  value = v;
  await save(KEY, v);
  subs.forEach((f) => f(v));
}

export function useCanAct(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(canActNow());
  useEffect(() => {
    subs.add(setV);
    getCanAct().then(setV).catch(() => {});
    return () => { subs.delete(setV); };
  }, []);
  return [v, (x: boolean) => { setCanAct(x).catch(() => {}); }];
}
