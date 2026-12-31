import { useEffect, useState } from 'react';

/*
 * Desenho progressivo de listas e grelhas longas: o primeiro fotograma leva só o que cabe no ecrã e o resto
 * entra aos blocos, depois das animações e entre fotogramas. Evita os bloqueios do JavaScript ao abrir ecrãs
 * com dezenas de miniaturas (Temas, Definições), sem mudar o que a pessoa vê no fim.
 */

/**
 * Corre depois do desenho, quando o fio de JavaScript fica livre (requestIdleCallback), ou ao fim de delay ms.
 * O React Native 0.88 já não tem InteractionManager. Devolve a função que cancela.
 */
export function afterIdle(fn: () => void, delay = 900): () => void {
  const ric = (globalThis as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => number);
  const cic = (globalThis as any).cancelIdleCallback as undefined | ((id: number) => void);
  if (ric) { const id = ric(fn, { timeout: delay }); return () => cic?.(id); }
  const t = setTimeout(fn, delay);
  return () => clearTimeout(t);
}

/** Quantos itens desenhar a seguir: o bloco seguinte, sem passar do total. Função pura, testada. */
export function nextCount(current: number, total: number, step: number): number {
  if (total <= 0) return 0;
  return Math.min(total, Math.max(current, 0) + Math.max(1, Math.floor(step)));
}

/** Primeiro número de itens a desenhar: o que cabe no primeiro ecrã, sem passar do total. Função pura, testada. */
export function firstCount(total: number, first: number): number {
  return Math.max(0, Math.min(total, Math.floor(first)));
}

/**
 * Número de itens a desenhar agora. Começa em `first` e cresce `step` a `step` quando o fio de JavaScript fica livre,
 * um bloco por fotograma, até ao total. Quando o total muda (filtro, pesquisa), recomeça pelo primeiro ecrã.
 */
export function useProgressive(total: number, first = 12, step = 12): number {
  const [count, setCount] = useState(() => firstCount(total, first));
  useEffect(() => {
    setCount(firstCount(total, first));
    if (total <= first) return;
    let alive = true;
    let raf: number | null = null;
    let n = firstCount(total, first);
    const grow = () => {
      if (!alive) return;
      n = nextCount(n, total, step);
      setCount(n);
      if (n < total) raf = requestAnimationFrame(grow);
    };
    // Começa depois da animação de abertura (cerca de 280 ms) ou quando o fio fica livre.
    const cancel = afterIdle(() => { raf = requestAnimationFrame(grow); }, 320);
    return () => {
      alive = false;
      cancel();
      if (raf != null) cancelAnimationFrame(raf);
    };
  }, [total, first, step]);
  return Math.min(count, total);
}
