// Notas guardadas só no telefone.
import { useEffect, useState } from 'react';
import { load, save } from '../../core/storage';
import { uid } from '../tasks/shared';

export type NoteColor = 'none' | 'accent' | 'ink' | 'muted';
export type Note = { id: string; title: string; body: string; pinned: boolean; color: NoteColor; folderId: string | null; tags: string[]; createdAt: number; updatedAt: number };
export type Folder = { id: string; name: string };
export const COLOR_LABEL: Record<NoteColor, string> = { none: 'Sem cor', accent: 'Destaque', ink: 'Tinta', muted: 'Cinza' };

type State = { notes: Note[]; folders: Folder[]; ready: boolean };
let state: State = { notes: [], folders: [], ready: false };
const subs = new Set<(s: State) => void>();
let loading: Promise<void> | null = null;

function emit(next: Partial<State>, persist = true) {
  state = { ...state, ...next };
  subs.forEach((f) => f(state));
  if (persist) { save('notes:items', state.notes); save('notes:folders', state.folders); }
}
export function ensureNotes() {
  if (!loading) {
    loading = (async () => {
      const [notes, folders] = await Promise.all([load<Note[]>('notes:items', []), load<Folder[]>('notes:folders', [])]);
      emit({ notes: Array.isArray(notes) ? notes : [], folders: Array.isArray(folders) ? folders : [], ready: true }, false);
    })();
  }
  return loading;
}
export const getNotes = async () => { await ensureNotes(); return state; };
export function useNotes() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); ensureNotes(); setS(state); return () => { subs.delete(setS); }; }, []);
  return s;
}

export const newNote = (p: Partial<Note> = {}): Note => ({ id: uid(), title: '', body: '', pinned: false, color: 'none', folderId: null, tags: [], createdAt: Date.now(), updatedAt: Date.now(), ...p });
export function upsertNote(n: Note) {
  const exists = state.notes.some((x) => x.id === n.id);
  emit({ notes: exists ? state.notes.map((x) => (x.id === n.id ? n : x)) : [n, ...state.notes] });
}
export function removeNote(id: string) {
  const n = state.notes.find((x) => x.id === id);
  emit({ notes: state.notes.filter((x) => x.id !== id) });
  return n;
}
export const findNote = (id: string) => state.notes.find((x) => x.id === id);
export function saveFolders(folders: Folder[]) {
  const ids = new Set(folders.map((f) => f.id));
  emit({ folders, notes: state.notes.map((n) => (n.folderId && !ids.has(n.folderId) ? { ...n, folderId: null } : n)) });
}

/** Marca ou desmarca a caixa de verificação na linha indicada do texto. */
export function toggleCheckLine(body: string, line: number) {
  const lines = body.split('\n');
  const l = lines[line];
  if (l == null) return body;
  lines[line] = l.replace(/\[( |x|X)\]/, (m) => (m === '[ ]' ? '[x]' : '[ ]'));
  return lines.join('\n');
}

/** Resumo de uma nota: primeira linha com texto, sem marcas. */
export function preview(body: string) {
  const line = body.split('\n').map((l) => l.replace(/^\s*(#+ |[-*] |\d+\. )?(\[( |x|X)\] )?/, '').replace(/\*\*/g, '').trim()).find(Boolean);
  return line ?? '';
}
export function checklistCount(body: string) {
  const all = body.match(/^\s*(?:- )?\[( |x|X)\] /gm) ?? [];
  return { total: all.length, done: all.filter((x) => /\[(x|X)\]/.test(x)).length };
}
