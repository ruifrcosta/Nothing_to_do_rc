import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { useNav, useRouteState } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Screen, SearchField, SectionTitle, Sheet, T, tap } from '../../ui/kit';
import { useUndo } from '../workout/undo';
import { exportAndOffer, textToHtml } from '../pdf/native';
import { Check, Group, Labeled, Line, Stat, fmtDateTime, uid } from '../tasks/shared';
import {
  COLOR_LABEL, checklistCount, findNote, getNotes, newNote, preview, removeNote, saveFolders, toggleCheckLine, upsertNote, useNotes,
  type Folder, type Note, type NoteColor,
} from './store';

function useColor() {
  const { theme } = useTheme();
  return (c: NoteColor) => (c === 'accent' ? theme.accent : c === 'ink' ? theme.ink : c === 'muted' ? theme.muted : 'transparent');
}

/** Texto com **negrito**. */
function Inline({ text, style }: { text: string; style?: any }) {
  const { theme } = useTheme();
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <Text style={[{ color: theme.ink, fontSize: 17, lineHeight: 28 }, style]} selectable>
      {parts.map((p, i) => (/^\*\*[^*]+\*\*$/.test(p) ? <Text key={i} style={{ fontWeight: '700' }}>{p.slice(2, -2)}</Text> : p))}
    </Text>
  );
}

/** Mostra o texto da nota formatado: títulos com #, listas com -, caixas com [ ] e negrito com **. */
function Rich({ body, onToggle }: { body: string; onToggle?: (line: number) => void }) {
  const { theme } = useTheme();
  const lines = body.split('\n');
  return (
    <View style={{ gap: 4 }}>
      {lines.map((raw, i) => {
        const check = /^\s*(?:- )?\[( |x|X)\] (.*)$/.exec(raw);
        if (check) {
          const on = check[1] !== ' ';
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
              {onToggle ? <Check on={on} onPress={() => onToggle(i)} label={on ? `Desmarcar ${check[2]}` : `Marcar ${check[2]}`} /> : null}
              <Inline text={check[2]} style={on ? { color: theme.muted, textDecorationLine: 'line-through' } : undefined} />
            </View>
          );
        }
        const h = /^(#{1,3}) (.*)$/.exec(raw);
        if (h) return <Inline key={i} text={h[2]} style={{ fontSize: h[1].length === 1 ? 22 : 19, lineHeight: h[1].length === 1 ? 30 : 27, fontWeight: '700', marginTop: 10 }} />;
        const bullet = /^\s*[-*] (.*)$/.exec(raw);
        if (bullet) {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 12, paddingLeft: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent, marginTop: 11 }} />
              <View style={{ flex: 1 }}><Inline text={bullet[1]} /></View>
            </View>
          );
        }
        const num = /^\s*(\d+)\. (.*)$/.exec(raw);
        if (num) {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 10, paddingLeft: 2 }}>
              <T size={17} muted style={{ lineHeight: 28, minWidth: 20 }}>{`${num[1]}.`}</T>
              <View style={{ flex: 1 }}><Inline text={num[2]} /></View>
            </View>
          );
        }
        if (!raw.trim()) return <View key={i} style={{ height: 12 }} />;
        return <Inline key={i} text={raw} />;
      })}
    </View>
  );
}

function subtitle(n: Note, folders: Folder[]) {
  const parts: string[] = [];
  const p = preview(n.body);
  if (p && p !== n.title) parts.push(p);
  const c = checklistCount(n.body);
  if (c.total) parts.push(`${c.done} de ${c.total} feitos`);
  const f = n.folderId ? folders.find((x) => x.id === n.folderId) : undefined;
  if (f) parts.push(f.name);
  parts.push(fmtDateTime(n.updatedAt));
  return parts.join(', ');
}

function NotesHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const color = useColor();
  const { notes, folders, ready } = useNotes();
  const [q, setQ] = useRouteState('q', '');
  const [folder, setFolder] = useRouteState('folder', '');
  const [tag, setTag] = useRouteState('tag', '');
  const [sel, setSel] = useState<Note | null>(null);
  const undo = useUndo();
  const tags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags))].sort(), [notes]);
  const list = useMemo(() => notes
    .filter((n) => (!folder || n.folderId === folder) && (!tag || n.tags.includes(tag)) && (!q || `${n.title}\n${n.body}\n${n.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.updatedAt - a.updatedAt), [notes, folder, tag, q]);
  const pinned = list.filter((n) => n.pinned);
  const rest = list.filter((n) => !n.pinned);
  const last = [...notes].sort((a, b) => b.updatedAt - a.updatedAt)[0];

  const del = (n: Note) => {
    const removed = removeNote(n.id);
    setSel(null);
    if (removed) undo.show('Nota apagada.', () => upsertNote(removed));
  };
  const open = (n: Note) => go('notes', 'ver', { id: n.id });
  const lines = (items: Note[]) => (
    <Group>
      {items.map((n, i) => (
        <Line key={n.id} last={i === items.length - 1} title={n.title || preview(n.body) || 'Nota sem título'} subtitle={subtitle(n, folders)}
          left={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color(n.color), borderWidth: n.color === 'none' ? 1 : 0, borderColor: theme.line }} />}
          onPress={() => open(n)} onLongPress={() => setSel(n)} />
      ))}
    </Group>
  );

  return (
    <Screen title="Notas">
      <Card tone="invert" onPress={last ? () => open(last) : undefined} accessibilityLabel={last ? `Abrir a última nota, ${last.title || 'sem título'}` : undefined}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
          <Stat invert value={String(notes.length)} label={notes.length === 1 ? 'nota' : 'notas'} />
          <Button kind="accent" label="Nova nota" onPress={() => go('notes', 'editar', { folderId: folder || null })} />
        </View>
        {last && (
          <View style={{ marginTop: 14, gap: 2 }}>
            <T size={12} style={{ color: theme.onInvert, opacity: 0.7 }}>Última editada</T>
            <T size={16} weight="600" numberOfLines={1} style={{ color: theme.onInvert }}>{last.title || preview(last.body) || 'Nota sem título'}</T>
          </View>
        )}
      </Card>
      <Chips>
        <Chip label="Todas" active={!folder} onPress={() => setFolder('')} />
        {folders.map((f) => <Chip key={f.id} label={f.name} active={folder === f.id} onPress={() => setFolder(folder === f.id ? '' : f.id)} />)}
        <Chip label="Gerir pastas" onPress={() => go('notes', 'pastas')} />
      </Chips>
      {tags.length > 0 && <Chips>{tags.map((x) => <Chip key={x} label={`#${x}`} active={tag === x} onPress={() => setTag(tag === x ? '' : x)} />)}</Chips>}
      {notes.length > 0 && <SearchField placeholder="Procurar nas notas" value={q} onChangeText={setQ} onSubmit={setQ} />}
      {undo.bar}
      {!ready && <Loading />}
      {ready && !notes.length && <EmptyState title="Ainda sem notas" hint="Escreva ideias, listas de compras ou apontamentos. Ficam guardados só no telefone." action={{ label: 'Escrever a primeira', onPress: () => go('notes', 'editar', {}) }} />}
      {ready && notes.length > 0 && !list.length && <EmptyState title="Nenhuma nota encontrada" hint="Experimente outra palavra ou retire o filtro." action={{ label: 'Limpar filtros', onPress: () => { setQ(''); setFolder(''); setTag(''); } }} />}
      {pinned.length > 0 && <SectionTitle>Fixadas</SectionTitle>}
      {pinned.length > 0 && lines(pinned)}
      {rest.length > 0 && <SectionTitle>{pinned.length ? 'Outras' : 'Notas'}</SectionTitle>}
      {rest.length > 0 && lines(rest)}
      {list.length > 0 && <T size={12} muted>Mantenha uma nota premida para fixar, partilhar ou apagar.</T>}
      <Sheet visible={!!sel} onClose={() => setSel(null)}>
        {sel && (
          <>
            <Dot size={22} numberOfLines={1}>{sel.title || 'Nota sem título'}</Dot>
            <Button label={sel.pinned ? 'Desafixar' : 'Fixar no topo'} onPress={() => { upsertNote({ ...sel, pinned: !sel.pinned }); setSel(null); }} />
            <Button kind="ghost" label="Partilhar" onPress={() => { shareNote(sel); setSel(null); }} />
            <Button kind="ghost" label="Apagar" onPress={() => del(sel)} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}

async function shareNote(n: Note) {
  try { await Share.share({ title: n.title || 'Nota', message: n.title ? `${n.title}\n\n${n.body}` : n.body }); } catch {}
}

function ViewNote({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const color = useColor();
  const { notes, folders, ready } = useNotes();
  const n = notes.find((x) => x.id === params.id);
  if (!ready) return <Screen title="Nota"><Loading /></Screen>;
  if (!n) return <Screen title="Nota"><EmptyState title="Nota não encontrada" hint="Pode ter sido apagada." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const folder = n.folderId ? folders.find((f) => f.id === n.folderId) : undefined;
  const del = () => Alert.alert('Apagar nota?', n.title || 'Esta nota', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { removeNote(n.id); back(); } },
  ]);
  return (
    <Screen title="Nota">
      <View style={{ maxWidth: 680, width: '100%', alignSelf: 'center', gap: 14, paddingHorizontal: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {n.color !== 'none' && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color(n.color) }} />}
          <Dot size={30} style={{ flex: 1 }} accessibilityRole="header">{n.title || 'Nota sem título'}</Dot>
        </View>
        <T size={13} muted>{[folder?.name, n.pinned ? 'fixada' : '', `editada ${fmtDateTime(n.updatedAt)}`, n.tags.map((t) => `#${t}`).join(' ')].filter(Boolean).join(', ')}</T>
        <View style={{ height: 1, backgroundColor: theme.line }} />
        {n.body.trim() ? <Rich body={n.body} onToggle={(line) => upsertNote({ ...n, body: toggleCheckLine(n.body, line), updatedAt: Date.now() })} /> : <T muted>Nota vazia.</T>}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Button label="Editar" onPress={() => go('notes', 'editar', { id: n.id })} style={{ flex: 1 }} />
        <Button kind="ghost" label={n.pinned ? 'Desafixar' : 'Fixar'} onPress={() => upsertNote({ ...n, pinned: !n.pinned })} style={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label="Partilhar" onPress={() => shareNote(n)} style={{ flex: 1 }} />
        <Button kind="ghost" label="Exportar PDF" onPress={() => exportAndOffer(n.title || 'Nota', textToHtml(n.title || 'Nota', n.body), 'notas')} style={{ flex: 1 }} />
      </View>
      <Button kind="ghost" label="Apagar nota" onPress={del} />
    </Screen>
  );
}

function EditNote({ params }: ScreenProps) {
  const { ready } = useNotes();
  if (!ready) return <Screen title="Nota"><Loading /></Screen>;
  const existing = params.id ? findNote(params.id) : undefined;
  return <NoteForm initial={existing ?? newNote({ folderId: params.folderId ?? null })} isNew={!existing} />;
}

function NoteForm({ initial, isNew: isNewProp }: { initial: Note; isNew: boolean }) {
  const { theme } = useTheme();
  // Fixa o estado inicial: a primeira gravação automática não transforma a nota nova em edição.
  const [isNew] = useState(isNewProp);
  const color = useColor();
  const { folders } = useNotes();
  const [n, setN] = useState<Note>(initial);
  const [tagsText, setTagsText] = useState(initial.tags.join(', '));
  const sel = useRef({ start: initial.body.length, end: initial.body.length });
  const latest = useRef(n);
  latest.current = n;

  // Gravação automática: um instante depois de parar de escrever e ao sair do ecrã.
  useEffect(() => {
    const t = setTimeout(() => persist(latest.current), 500);
    return () => clearTimeout(t);
  }, [n]);
  useEffect(() => () => {
    const cur = latest.current;
    if (!cur.title.trim() && !cur.body.trim()) { if (!isNew) removeNote(cur.id); return; }
    persist(cur);
  }, [isNew]);
  function persist(cur: Note) {
    if (!cur.title.trim() && !cur.body.trim()) return;
    const prev = findNote(cur.id);
    if (prev && prev.title === cur.title && prev.body === cur.body && prev.color === cur.color && prev.folderId === cur.folderId && prev.pinned === cur.pinned && prev.tags.join() === cur.tags.join()) return;
    upsertNote({ ...cur, updatedAt: Date.now() });
  }
  const set = (p: Partial<Note>) => setN((cur) => ({ ...cur, ...p }));

  /** Insere marcas de formatação na posição do cursor. */
  const insert = (kind: 'bold' | 'list' | 'check' | 'title') => {
    tap('select');
    const { start, end } = sel.current;
    const b = n.body;
    if (kind === 'bold') {
      const mid = b.slice(start, end) || 'texto';
      set({ body: `${b.slice(0, start)}**${mid}**${b.slice(end)}` });
      return;
    }
    const prefix = kind === 'list' ? '- ' : kind === 'check' ? '[ ] ' : '# ';
    const lineStart = b.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const atLineStart = start === lineStart;
    const lineText = b.slice(lineStart, b.indexOf('\n', lineStart) === -1 ? b.length : b.indexOf('\n', lineStart));
    if (atLineStart || !lineText.trim()) set({ body: `${b.slice(0, lineStart)}${prefix}${b.slice(lineStart)}` });
    else set({ body: `${b.slice(0, start)}\n${prefix}${b.slice(start)}` });
  };

  return (
    <Screen title={isNew ? 'Nova nota' : 'Editar nota'}>
      <Field value={n.title} onChangeText={(v) => set({ title: v })} placeholder="Título" style={{ fontSize: 20, minHeight: 56, fontWeight: '600' }} accessibilityLabel="Título" />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {([['bold', 'Negrito'], ['list', 'Lista'], ['check', 'Caixa'], ['title', 'Título']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => insert(k)} accessibilityRole="button" accessibilityLabel={`Inserir ${l.toLowerCase()}`}
            style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: theme.line, justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <T size={14} weight={k === 'bold' ? '800' : '500'}>{l}</T>
          </Pressable>
        ))}
      </View>
      <Field value={n.body} onChangeText={(v) => set({ body: v })} onSelectionChange={(e) => { sel.current = e.nativeEvent.selection; }}
        placeholder={'Escreva aqui.\n- para listas\n[ ] para caixas de verificação\n**texto** para negrito'} multiline textAlignVertical="top" autoFocus={isNew}
        style={{ minHeight: 280, paddingTop: 14, fontSize: 17, lineHeight: 26 }} accessibilityLabel="Texto da nota" />
      <Labeled label="Cor">
        <Chips>
          {(Object.keys(COLOR_LABEL) as NoteColor[]).map((c) => (
            <Pressable key={c} onPress={() => { tap('select'); set({ color: c }); }} accessibilityRole="button" accessibilityLabel={COLOR_LABEL[c]} accessibilityState={{ selected: n.color === c }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 36, borderRadius: 999, borderWidth: 1, borderColor: n.color === c ? theme.ink : theme.line }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color(c), borderWidth: c === 'none' ? 1 : 0, borderColor: theme.muted }} />
              <T size={14}>{COLOR_LABEL[c]}</T>
            </Pressable>
          ))}
        </Chips>
      </Labeled>
      <Labeled label="Pasta">
        <Chips>
          <Chip label="Sem pasta" active={!n.folderId} onPress={() => set({ folderId: null })} />
          {folders.map((f) => <Chip key={f.id} label={f.name} active={n.folderId === f.id} onPress={() => set({ folderId: f.id })} />)}
        </Chips>
      </Labeled>
      <Labeled label="Etiquetas">
        <Field value={tagsText} onChangeText={(v) => { setTagsText(v); set({ tags: [...new Set(v.split(/[,;]/).map((x) => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))] }); }}
          placeholder="ideias, casa" autoCapitalize="none" accessibilityLabel="Etiquetas separadas por vírgulas" />
      </Labeled>
      <Button kind="ghost" label={n.pinned ? 'Desafixar' : 'Fixar no topo'} onPress={() => set({ pinned: !n.pinned })} />
      <T size={12} muted>A nota é gravada sozinha enquanto escreve. Uma nota vazia não é guardada.</T>
    </Screen>
  );
}

function FoldersScreen() {
  const { folders, notes } = useNotes();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const add = () => { const v = name.trim(); if (!v) return; saveFolders([...folders, { id: uid(), name: v }]); setName(''); };
  const remove = (f: Folder) => Alert.alert(`Apagar a pasta ${f.name}?`, 'As notas desta pasta ficam sem pasta. Não são apagadas.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar pasta', style: 'destructive', onPress: () => saveFolders(folders.filter((x) => x.id !== f.id)) },
  ]);
  return (
    <Screen title="Pastas">
      <Field value={name} onChangeText={setName} placeholder="Nova pasta, por exemplo Receitas" onSubmitEditing={add} returnKeyType="done" accessibilityLabel="Nome da nova pasta" />
      <Button label="Criar pasta" disabled={!name.trim()} onPress={add} />
      {!folders.length && <EmptyState title="Sem pastas" hint="As pastas ajudam a separar notas de trabalho, casa e estudo." />}
      {folders.length > 0 && (
        <Group>
          {folders.map((f, i) => editing === f.id ? (
            <View key={f.id} style={{ paddingVertical: 10, gap: 8 }}>
              <Field value={editName} onChangeText={setEditName} autoFocus accessibilityLabel="Novo nome da pasta" />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button kind="ghost" label="Cancelar" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                <Button label="Guardar" disabled={!editName.trim()} onPress={() => { saveFolders(folders.map((x) => (x.id === f.id ? { ...x, name: editName.trim() } : x))); setEditing(null); }} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <Line key={f.id} last={i === folders.length - 1} title={f.name} subtitle={`${notes.filter((x) => x.folderId === f.id).length} notas`} onPress={() => { setEditing(f.id); setEditName(f.name); }} onLongPress={() => remove(f)} />
          ))}
        </Group>
      )}
      {folders.length > 0 && <T size={12} muted>Toque para mudar o nome. Mantenha premido para apagar.</T>}
    </Screen>
  );
}

function NotesCard() {
  const { go } = useNav();
  const { notes } = useNotes();
  const top = [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)[0];
  return (
    <Card onPress={() => (top ? go('notes', 'ver', { id: top.id }) : go('notes', 'editar', {}))}>
      <T size={12} muted weight="600">Notas</T>
      <Dot size={22} numberOfLines={1} style={{ marginTop: 4 }}>{top ? top.title || 'Nota sem título' : 'Escrever uma nota'}</Dot>
      {top && <T size={14} muted numberOfLines={2} style={{ marginTop: 4 }}>{preview(top.body)}</T>}
    </Card>
  );
}

registerModule({
  id: 'notes',
  title: 'Notas',
  glyph: 'N',
  tagline: 'Apontamentos, listas e pastas',
  order: 16,
  screens: { index: NotesHome, ver: ViewNote, editar: EditNote, pastas: FoldersScreen },
  HomeCard: NotesCard,
  search: async (q) => {
    const n = q.toLowerCase();
    const { notes } = await getNotes();
    return notes.filter((x) => `${x.title}\n${x.body}\n${x.tags.join(' ')}`.toLowerCase().includes(n)).slice(0, 8)
      .map((x) => ({ id: x.id, moduleId: 'notes', title: x.title || preview(x.body) || 'Nota sem título', subtitle: preview(x.body) && x.title ? preview(x.body) : 'Nota', screen: 'ver', params: { id: x.id } }));
  },
  sources: [],
});
