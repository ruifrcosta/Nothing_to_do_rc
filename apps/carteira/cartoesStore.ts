// Carteira: cartões de cliente guardados no telefone (sem interface, para os ecrãs e para as ferramentas do FDAIE).
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { uid } from '@nothing/services/productivity/shared';
import { cartoesValidos, type Cartao } from './codigos';

const CHAVE = 'wallet:cartoes';
let cartoes: Cartao[] = [];
let pronto: Promise<void> | null = null;
const ouvintes = new Set<(c: Cartao[]) => void>();
const emitir = (n: Cartao[]) => { cartoes = n; save(CHAVE, n); ouvintes.forEach((f) => f(n)); };

export function garantirCartoes() {
  if (!pronto) pronto = load<unknown>(CHAVE, []).then((v) => { cartoes = cartoesValidos(v); ouvintes.forEach((f) => f(cartoes)); }).catch(() => {});
  return pronto;
}
export async function lerCartoes() { await garantirCartoes(); return cartoes; }
export function useCartoes() {
  const [c, setC] = useState(cartoes);
  useEffect(() => { ouvintes.add(setC); garantirCartoes().then(() => setC(cartoes)); return () => { ouvintes.delete(setC); }; }, []);
  return c;
}
export const guardarCartao = (c: Cartao) => emitir(cartoes.some((x) => x.id === c.id) ? cartoes.map((x) => (x.id === c.id ? c : x)) : [c, ...cartoes]);
export const apagarCartao = (id: string) => { const c = cartoes.find((x) => x.id === id); emitir(cartoes.filter((x) => x.id !== id)); return c; };
export const existeCartao = (id: string) => cartoes.some((x) => x.id === id);
export const novoCartao = (p: Partial<Cartao> = {}): Cartao => ({ id: uid(), nome: '', numero: '', formato: 'code128', nota: '', criado: Date.now(), usado: 0, usos: 0, ...p });

