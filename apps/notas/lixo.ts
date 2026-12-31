// Lixo das Notas: uma nota apagada fica 30 dias no telefone e pode ser restaurada.
// As regras estão em ./logic (testadas); aqui só se guarda e se avisa quem está a ver.
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { getNotes, removeNote, upsertNote, type Note } from '@nothing/services/productivity/notesStore';
import { lixoValido, paraLixo, purgarLixo, tirarDoLixo, type NaLixeira } from './logic';

const CHAVE = 'notes:lixo';
type Entrada = NaLixeira<Note>;

let lixo: Entrada[] = [];
let pronto: Promise<void> | null = null;
const ouvintes = new Set<(l: Entrada[]) => void>();

function emitir(next: Entrada[]) {
  lixo = next;
  save(CHAVE, lixo);
  ouvintes.forEach((f) => f(lixo));
}

export function garantirLixo() {
  if (!pronto) {
    pronto = load<unknown>(CHAVE, []).then((v) => {
      const limpo = purgarLixo(lixoValido<Note>(v), Date.now());
      lixo = limpo;
      if (limpo.length !== lixoValido(v).length) save(CHAVE, limpo);
      ouvintes.forEach((f) => f(lixo));
    }).catch(() => {});
  }
  return pronto;
}

export async function lerLixo(): Promise<Entrada[]> { await garantirLixo(); return lixo; }

export function useLixo() {
  const [l, setL] = useState(lixo);
  useEffect(() => { ouvintes.add(setL); garantirLixo().then(() => setL(lixo)); return () => { ouvintes.delete(setL); }; }, []);
  return l;
}

/** Apaga a nota das Notas e guarda-a no Lixo. Devolve a nota apagada (para o Desfazer) ou null. */
export async function apagarParaLixo(id: string): Promise<Note | null> {
  await garantirLixo();
  const removida = removeNote(id) ?? null;
  if (removida && (removida.title.trim() || removida.body.trim() || (removida.photos ?? []).length)) emitir(paraLixo(lixo, removida, Date.now()));
  return removida;
}

/** Devolve a nota às Notas e tira-a do Lixo. */
export async function restaurarDoLixo(id: string): Promise<Note | null> {
  await garantirLixo();
  const r = tirarDoLixo(lixo, id);
  if (!r.nota) return null;
  emitir(r.lixo);
  await getNotes();
  upsertNote({ ...r.nota, updatedAt: Date.now() });
  return r.nota;
}

/** Desfazer logo depois de apagar: a nota volta como estava e sai do Lixo. */
export function desfazerApagar(n: Note) {
  upsertNote(n);
  emitir(tirarDoLixo(lixo, n.id).lixo);
}

export const apagarDeVez = (id: string) => emitir(tirarDoLixo(lixo, id).lixo);
export const esvaziarLixo = () => emitir([]);
