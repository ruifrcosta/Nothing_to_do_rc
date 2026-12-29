import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { learningEnabled } from '@nothing/core/usage';
import type { Espec } from './espec';
import { juntarObservacoes, ordenarBiblioteca, type Guardado, type Observacao } from './aprender';

/*
 * Biblioteca local do Ecrã por pedido: widgets guardados, especificação de cada widget gerado no início (uma por
 * instância), consultas observadas para a aprendizagem e sugestões dispensadas. Tudo no armazenamento do telefone.
 */

const BIB = 'gerador:biblioteca';
const INST = 'gerador:instancias';
const OBS = 'gerador:observacoes';
const DISP = 'gerador:dispensados';
const MAX_BIB = 60;

let bib: Guardado[] | null = null;
let inst: Record<string, { espec: Espec; guardado?: string }> | null = null;
const subs = new Set<() => void>();
const emitir = () => subs.forEach((f) => f());
export function aoMudar(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }

const novoId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function lerBiblioteca(): Promise<Guardado[]> {
  if (!bib) { const v = await load<Guardado[]>(BIB, []); bib = Array.isArray(v) ? v.filter((x) => x && x.espec && typeof x.id === 'string') : []; }
  return bib;
}
async function escreverBiblioteca(l: Guardado[]) { bib = l.slice(-MAX_BIB); await save(BIB, bib); emitir(); }

export async function guardarNaBiblioteca(espec: Espec, pedido: string, origem: Guardado['origem'], agora = Date.now()): Promise<Guardado> {
  const g: Guardado = { id: novoId('g'), espec, pedido: pedido.slice(0, 300), criadoEm: agora, origem, usos: 0, ultimoUso: null, noInicioDesde: null, removidoDoInicio: 0 };
  await escreverBiblioteca([...(await lerBiblioteca()), g]);
  return g;
}
export async function actualizarGuardado(id: string, p: Partial<Omit<Guardado, 'id'>>) {
  await escreverBiblioteca((await lerBiblioteca()).map((g) => (g.id === id ? { ...g, ...p } : g)));
}
export async function removerDaBiblioteca(id: string) { await escreverBiblioteca((await lerBiblioteca()).filter((g) => g.id !== id)); }
export async function registarUso(id: string, agora = Date.now()) {
  const g = (await lerBiblioteca()).find((x) => x.id === id);
  if (g) await actualizarGuardado(id, { usos: g.usos + 1, ultimoUso: agora });
}

export function useBiblioteca(): Guardado[] {
  const [l, setL] = useState<Guardado[]>(bib ? ordenarBiblioteca(bib, Date.now()) : []);
  useEffect(() => {
    const ler = () => { lerBiblioteca().then((x) => setL(ordenarBiblioteca(x, Date.now()))).catch(() => {}); };
    ler();
    return aoMudar(ler);
  }, []);
  return l;
}

// ------------------------------------------------------------------ instâncias no ecrã inicial

export async function lerInstancias() {
  if (!inst) { const v = await load<Record<string, { espec: Espec; guardado?: string }>>(INST, {}); inst = v && typeof v === 'object' ? v : {}; }
  return inst;
}
export async function especDaInstancia(id: string): Promise<Espec | null> { return (await lerInstancias())[id]?.espec ?? null; }
/** Liga uma instância do início a uma especificação (e à entrada da biblioteca, para contar o que se mantém). */
export async function definirInstancia(id: string, espec: Espec, guardado?: string, agora = Date.now()) {
  const all = { ...(await lerInstancias()), [id]: { espec, ...(guardado ? { guardado } : {}) } };
  inst = all; await save(INST, all);
  if (guardado) { const g = (await lerBiblioteca()).find((x) => x.id === guardado); if (g && !g.noInicioDesde) await actualizarGuardado(guardado, { noInicioDesde: agora }); }
  emitir();
}
export async function removerInstancia(id: string) {
  const all = { ...(await lerInstancias()) };
  const g = all[id]?.guardado;
  delete all[id];
  inst = all; await save(INST, all);
  if (g && !Object.values(all).some((x) => x.guardado === g)) {
    const e = (await lerBiblioteca()).find((x) => x.id === g);
    if (e) await actualizarGuardado(g, { noInicioDesde: null, removidoDoInicio: e.removidoDoInicio + 1 });
  }
  emitir();
}
export function useEspecDaInstancia(id: string): Espec | null | undefined {
  const [e, setE] = useState<Espec | null | undefined>(inst ? inst[id]?.espec ?? null : undefined);
  useEffect(() => {
    const ler = () => { especDaInstancia(id).then(setE).catch(() => setE(null)); };
    ler();
    return aoMudar(ler);
  }, [id]);
  return e;
}

// ------------------------------------------------------------------ aprendizagem

export async function lerObservacoes(): Promise<Observacao[]> { const v = await load<Observacao[]>(OBS, []); return Array.isArray(v) ? v : []; }
/** Junta consultas observadas, só com a aprendizagem ligada (o mesmo interruptor do resto do NOTHING). */
export async function registarObservacoes(novas: Observacao[], agora = Date.now()) {
  if (!novas.length || !(await learningEnabled())) return;
  await save(OBS, juntarObservacoes(await lerObservacoes(), novas, agora));
  emitir();
}
export async function lerDispensados(): Promise<{ chave: string; at: number }[]> { const v = await load<{ chave: string; at: number }[]>(DISP, []); return Array.isArray(v) ? v : []; }
export async function dispensarSugestao(chave: string, agora = Date.now()) { await save(DISP, [...(await lerDispensados()), { chave, at: agora }].slice(-40)); emitir(); }

/** Apaga o que o Ecrã por pedido aprendeu (consultas e dispensas). A biblioteca fica. */
export async function esquecerAprendizagem() { await save(OBS, []); await save(DISP, []); await save('gerador:ultimaExecucao', Date.now()); emitir(); }

/** Só para testes: esquece as cópias em memória. */
export function _limparMemoria() { bib = null; inst = null; }
