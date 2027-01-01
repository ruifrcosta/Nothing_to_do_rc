// Estado da Academia no telefone: experiência, séries, classificações, cartões de revisão e conquistas.
// Tudo fica no aparelho (AsyncStorage); o servidor só recebe as rondas oficiais, e só com conta.
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { ESTADO_INICIAL, normalizarEstado, type Estado, type Ganho } from './logica/progresso';

const CHAVE = 'academia:estado';
let estado: Estado = ESTADO_INICIAL;
let carregado = false;
let aCarregar: Promise<Estado> | null = null;
const subs = new Set<(e: Estado) => void>();

export async function lerEstado(): Promise<Estado> {
  if (carregado) return estado;
  if (!aCarregar) aCarregar = load<unknown>(CHAVE, null).then((v) => { estado = normalizarEstado(v); carregado = true; subs.forEach((f) => f(estado)); return estado; });
  return aCarregar;
}

export const estadoActual = () => estado;

export async function guardarEstado(e: Estado) {
  estado = e;
  carregado = true;
  subs.forEach((f) => f(e));
  await save(CHAVE, e);
}

/** Aplica um ganho (ronda, revisão, explicação) e guarda. */
export async function aplicar(g: Ganho) { await guardarEstado(g.estado); return g; }

export async function apagarProgresso() { await guardarEstado(ESTADO_INICIAL); }

export function useEstado(): { estado: Estado; pronto: boolean } {
  const [e, setE] = useState<Estado>(estado);
  const [pronto, setPronto] = useState(carregado);
  useEffect(() => {
    const f = (x: Estado) => { setE(x); setPronto(true); };
    subs.add(f);
    lerEstado().then(f).catch(() => setPronto(true));
    return () => { subs.delete(f); };
  }, []);
  return { estado: e, pronto };
}
