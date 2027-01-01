import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, Keyboard, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputInstance } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useBackIntercept, useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { BigTitle, ScreenBar, Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SearchField, Sheet, T, tap, alerta, aviso } from '@nothing/ui/componentes';
import { exportAndOffer, textToHtml } from '@nothing/services/pdf/native';
import { usePdfViewerLink } from '@nothing/services/pdf/useViewer';
import { PHOTO_ERROR, takePhoto } from '@nothing/services/camara';
import { Check, Group, Line, SwipeRow, fmtDateTime, uid } from '@nothing/services/productivity/shared';
import { Fab, Glyph, GlyphButton, useSnack, type GlyphName } from '@nothing/services/productivity/taskUi';
import { AccaoTopo, AccoesTopo } from '@nothing/services/ui-apps/topo';
import {
  COLOR_LABEL, checklistCount, findNote, getNotes, newNote, preview, removeNote, saveFolders, toggleCheckLine, upsertNote, useNotes,
  type Folder, type Note, type NoteColor,
} from '@nothing/services/productivity/notesStore';
import { ORDEM_NOME, applyFormat, cleanPhotos, continueList, highlightParts, masonry, matches, noteWeight, ordenarNotas, prazoLixo, snippet, tituloCopia, wordCount, type Format, type Ordem, type Sel } from './logic';
import { apagarDeVez, apagarParaLixo, desfazerApagar, esvaziarLixo, restaurarDoLixo, useLixo } from './lixo';
import './tools';

function useColor() {
  const { theme } = useTheme();
  return (c: NoteColor) => (c === 'accent' ? theme.accent : c === 'ink' ? theme.ink : c === 'muted' ? theme.muted : 'transparent');
}

/** Texto com as palavras da pesquisa realçadas na cor de destaque. */
function HL({ text, q, size = 15, weight, muted, lines }: { text: string; q: string; size?: number; weight?: '400' | '500' | '600' | '700'; muted?: boolean; lines?: number }) {
  const { theme } = useTheme();
  const parts = q ? highlightParts(text, q) : [{ text, hit: false }];
  return (
    <Text numberOfLines={lines} style={{ color: muted ? theme.muted : theme.ink, fontSize: size, lineHeight: Math.round(size * 1.45), fontWeight: weight }}>
      {parts.map((p, i) => (p.hit ? <Text key={i} style={{ color: theme.accent, fontWeight: '700' }}>{p.text}</Text> : p.text))}
    </Text>
  );
}

/** Texto com **negrito**. */
function Inline({ text, style }: { text: string; style?: any }) {
  const { theme } = useTheme();
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <Text style={[{ color: theme.ink, fontSize: 17, lineHeight: 28 }, style]}>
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
        const check = /^\s*(?:- )?\[( |x|X)\] ?(.*)$/.exec(raw);
        if (check) {
          const on = check[1] !== ' ';
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
              {onToggle ? <Check on={on} onPress={() => onToggle(i)} label={on ? `Desmarcar ${check[2]}` : `Marcar ${check[2]}`} /> : null}
              <View style={{ flex: 1 }}><Inline text={check[2]} style={on ? { color: theme.muted, textDecorationLine: 'line-through' } : undefined} /></View>
            </View>
          );
        }
        const h = /^(#{1,3}) (.*)$/.exec(raw);
        if (h) return <Inline key={i} text={h[2]} style={{ fontSize: h[1].length === 1 ? 23 : 19, lineHeight: h[1].length === 1 ? 31 : 27, fontWeight: '700', marginTop: 12 }} />;
        const bullet = /^\s*[-*] (.*)$/.exec(raw);
        if (bullet) {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 12, paddingLeft: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent, marginTop: 12 }} />
              <View style={{ flex: 1 }}><Inline text={bullet[1]} /></View>
            </View>
          );
        }
        const num = /^\s*(\d+)\. (.*)$/.exec(raw);
        if (num) {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 12, paddingLeft: 2 }}>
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

/** Cópia da nota, com o mesmo texto, cor, pasta e etiquetas, e "(cópia)" no título. */
function duplicar(n: Note) {
  const titulos = getNotesNow().map((x) => x.title);
  const copia = newNote({ title: tituloCopia(n.title || preview(n.body), titulos), body: n.body, color: n.color, folderId: n.folderId, tags: [...n.tags], pinned: false });
  upsertNote(copia);
  tap('success');
  aviso('Nota duplicada');
}
let notasAgora: Note[] = [];
const getNotesNow = () => notasAgora;

async function shareNote(n: Note) {
  try { await Share.share({ title: n.title || 'Nota', message: n.title ? `${n.title}\n\n${n.body}` : n.body }); } catch {}
}
const exportNote = (n: Note) => exportAndOffer(n.title || 'Nota', textToHtml(n.title || 'Nota', n.body), 'notas');
const titleOf = (n: Note) => n.title || preview(n.body) || 'Nota sem título';

/** Pré-visualização curta do corpo na grelha: até seis linhas, com caixas e marcas. */
function TilePreview({ body, q }: { body: string; q: string }) {
  const { theme } = useTheme();
  const lines = body.split('\n').filter((l) => l.trim()).slice(0, 6);
  return (
    <View style={{ gap: 4 }}>
      {lines.map((raw, i) => {
        const check = /^\s*(?:- )?\[( |x|X)\] ?(.*)$/.exec(raw);
        const bullet = /^\s*(?:[-*]|\d+\.) (.*)$/.exec(raw);
        const h = /^#{1,3} (.*)$/.exec(raw);
        const text = (check?.[2] ?? bullet?.[1] ?? h?.[1] ?? raw).replace(/\*\*/g, '');
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            {check && <View style={{ width: 11, height: 11, borderRadius: 6, marginTop: 4, borderWidth: check[1] === ' ' ? 1 : 0, borderColor: theme.muted, backgroundColor: check[1] === ' ' ? 'transparent' : theme.accent }} />}
            {bullet && !check && <View style={{ width: 4, height: 4, borderRadius: 2, marginTop: 8, backgroundColor: theme.muted }} />}
            <View style={{ flex: 1 }}><HL text={text} q={q} size={13} muted={!h} weight={h ? '600' : undefined} lines={3} /></View>
          </View>
        );
      })}
    </View>
  );
}

function NoteTile({ n, q, folders, onOpen, onMenu }: { n: Note; q: string; folders: Folder[]; onOpen: () => void; onMenu: () => void }) {
  const { theme } = useTheme();
  const color = useColor();
  const c = checklistCount(n.body);
  const folder = n.folderId ? folders.find((f) => f.id === n.folderId) : undefined;
  return (
    <Pressable onPress={() => { tap(); onOpen(); }} onLongPress={() => { tap('warn'); onMenu(); }} accessibilityRole="button" accessibilityLabel={`${titleOf(n)}${n.pinned ? ', fixada' : ''}`} accessibilityHint="Mantenha premido para mais opções"
      style={({ pressed }) => ({ borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: n.color === 'none' ? theme.line : color(n.color), backgroundColor: theme.card, padding: 16, gap: 8, marginBottom: 12, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {(n.title || n.pinned || n.color !== 'none') && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          {n.title ? <View style={{ flex: 1 }}><HL text={n.title} q={q} size={16} weight="600" lines={3} /></View> : <View style={{ flex: 1 }} />}
          {n.pinned && <Glyph name="pin" size={14} color={theme.accent} />}
          {!n.pinned && n.color !== 'none' && <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: color(n.color) }} />}
        </View>
      )}
      {q && !matches(n.title, q) && matches(n.body, q) ? <HL text={snippet(n.body, q, 120)} q={q} size={13} muted lines={5} /> : <TilePreview body={n.body} q={q} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {c.total > 0 && <T size={11} weight="600" style={{ color: c.done === c.total ? theme.accent : theme.muted }}>{`${c.done}/${c.total}`}</T>}
        {folder && <T size={11} muted numberOfLines={1}>{folder.name}</T>}
        <T size={11} muted>{fmtDateTime(n.updatedAt)}</T>
      </View>
    </Pressable>
  );
}

function NoteLine({ n, q, folders, last, onOpen, onMenu, onPin, onDelete }: { n: Note; q: string; folders: Folder[]; last: boolean; onOpen: () => void; onMenu: () => void; onPin: () => void; onDelete: () => void }) {
  const { theme } = useTheme();
  const color = useColor();
  const c = checklistCount(n.body);
  const folder = n.folderId ? folders.find((f) => f.id === n.folderId) : undefined;
  const sub = q && matches(n.body, q) ? snippet(n.body, q, 90) : preview(n.body) !== n.title ? preview(n.body) : '';
  return (
    <SwipeRow onRight={onPin} rightLabel={n.pinned ? 'Desafixar' : 'Fixar'} onLeft={onDelete}>
      <Pressable onPress={() => { tap(); onOpen(); }} onLongPress={() => { tap('warn'); onMenu(); }} accessibilityRole="button" accessibilityLabel={titleOf(n)} accessibilityHint="Arraste para a direita para fixar e para a esquerda para apagar"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 16, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: n.color === 'none' ? theme.line : color(n.color) }} />
        <View style={{ flex: 1, gap: 2 }}>
          <HL text={titleOf(n)} q={q} size={16} weight="600" lines={2} />
          {!!sub && <HL text={sub} q={q} size={14} muted lines={2} />}
          <T size={12} muted>{[c.total ? `${c.done} de ${c.total} feitos` : '', folder?.name, fmtDateTime(n.updatedAt)].filter(Boolean).join(', ')}</T>
        </View>
        {n.pinned && <View style={{ paddingTop: 4 }}><Glyph name="pin" size={14} color={theme.accent} /></View>}
      </Pressable>
    </SwipeRow>
  );
}

/** Acções de uma nota: fixar, cor, pasta, partilhar, exportar, apagar. */
function NoteSheet({ note, folders, onClose, onDelete }: { note: Note | null; folders: Folder[]; onClose: () => void; onDelete: (n: Note) => void }) {
  const { theme } = useTheme();
  const color = useColor();
  const { go } = useNav();
  return (
    <Sheet visible={!!note} onClose={onClose}>
      {note && (
        <>
          <Dot size={22} numberOfLines={2}>{titleOf(note)}</Dot>
          <T size={13} muted>{`Editada ${fmtDateTime(note.updatedAt)}, ${wordCount(note.body)} palavras`}</T>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 4 }}>
            {(Object.keys(COLOR_LABEL) as NoteColor[]).map((c) => (
              <Pressable key={c} onPress={() => { tap('select'); upsertNote({ ...note, color: c, updatedAt: Date.now() }); onClose(); }} accessibilityRole="button" accessibilityLabel={`Cor: ${COLOR_LABEL[c]}`} accessibilityState={{ selected: note.color === c }}
                style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: note.color === c ? 1.5 : StyleSheet.hairlineWidth, borderColor: note.color === c ? theme.ink : theme.line }}>
                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: color(c), borderWidth: c === 'none' ? 1 : 0, borderColor: theme.muted }} />
              </Pressable>
            ))}
          </View>
          {folders.length > 0 && (
            <Chips>
              <Chip label="Sem pasta" active={!note.folderId} onPress={() => { upsertNote({ ...note, folderId: null, updatedAt: Date.now() }); onClose(); }} />
              {folders.map((f) => <Chip key={f.id} label={f.name} active={note.folderId === f.id} onPress={() => { upsertNote({ ...note, folderId: f.id, updatedAt: Date.now() }); onClose(); }} />)}
            </Chips>
          )}
          <Button label={note.pinned ? 'Desafixar' : 'Fixar no topo'} onPress={() => { upsertNote({ ...note, pinned: !note.pinned }); onClose(); }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="ghost" label="Partilhar" onPress={() => { shareNote(note); onClose(); }} style={{ flex: 1 }} />
            <Button kind="ghost" label="Exportar PDF" onPress={() => { exportNote(note); onClose(); }} style={{ flex: 1 }} />
          </View>
          <Button kind="ghost" label="Duplicar" onPress={() => { onClose(); duplicar(note); }} />
          {folders.length === 0 && <Button kind="ghost" label="Criar uma pasta" onPress={() => { onClose(); go('notes', 'pastas'); }} />}
          <Button kind="danger" label="Mover para o Lixo" onPress={() => { onClose(); onDelete(note); }} />
        </>
      )}
    </Sheet>
  );
}

function NotesHome() {
  usePdfViewerLink();
  const { theme } = useTheme();
  const { go } = useNav();
  const { width } = useWindowDimensions();
  const { notes, folders, ready } = useNotes();
  const [q, setQ] = useRouteState('q', '');
  const [folder, setFolder] = useRouteState('folder', '');
  const [tag, setTag] = useRouteState('tag', '');
  const [grid, setGrid] = useState(true);
  const [ordem, setOrdem] = useState<Ordem>('editada');
  const [ordemAberta, setOrdemAberta] = useState(false);
  const [sel, setSel] = useState<Note | null>(null);
  const lixo = useLixo();
  const snack = useSnack();
  notasAgora = notes;
  useEffect(() => {
    load<boolean>('notes:grid', true).then((v) => setGrid(v !== false));
    load<Ordem>('notes:ordem', 'editada').then((v) => { if (v === 'criada' || v === 'titulo' || v === 'editada') setOrdem(v); });
  }, []);
  const toggleView = () => { const v = !grid; setGrid(v); save('notes:grid', v); };
  const escolherOrdem = (o: Ordem) => { tap('select'); setOrdem(o); save('notes:ordem', o); setOrdemAberta(false); };

  const tags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags))].sort(), [notes]);
  const list = useMemo(() => notes
    .filter((n) => (!folder || n.folderId === folder) && (!tag || n.tags.includes(tag)) && (!q || matches(`${n.title}\n${n.body}\n${n.tags.join(' ')}`, q))), [notes, folder, tag, q]);
  const ordenada = useMemo(() => ordenarNotas(list, ordem), [list, ordem]);
  const pinned = ordenada.filter((n) => n.pinned);
  const rest = ordenada.filter((n) => !n.pinned);
  const cols = width >= 700 ? 3 : 2;

  const del = async (n: Note) => {
    const removed = await apagarParaLixo(n.id);
    if (removed) snack.show('Nota no Lixo.', { label: 'Desfazer', run: () => desfazerApagar(removed) });
  };
  const pin = (n: Note) => { upsertNote({ ...n, pinned: !n.pinned }); snack.show(n.pinned ? 'Nota desafixada.' : 'Nota fixada no topo.'); };
  const open = (n: Note) => go('notes', 'ver', { id: n.id });

  const block = (items: Note[]) => grid ? (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      {masonry(items, (n) => noteWeight(n.title, n.body), cols).map((col, ci) => (
        <View key={ci} style={{ flex: 1 }}>
          {col.map((n) => <NoteTile key={n.id} n={n} q={q} folders={folders} onOpen={() => open(n)} onMenu={() => setSel(n)} />)}
        </View>
      ))}
    </View>
  ) : (
    <Group>
      {items.map((n, i) => <NoteLine key={n.id} n={n} q={q} folders={folders} last={i === items.length - 1} onOpen={() => open(n)} onMenu={() => setSel(n)} onPin={() => pin(n)} onDelete={() => del(n)} />)}
    </Group>
  );
  const label = (t: string, count: number, ordenar?: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
      <T size={13} weight="700" muted style={{ flex: 1 }} accessibilityRole="header">{`${t}  ${count}`}</T>
      {ordenar && (
        <Pressable onPress={() => { tap('select'); setOrdemAberta(true); }} accessibilityRole="button" accessibilityLabel={`Ordem: ${ORDEM_NOME[ordem]}. Mudar a ordem`} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T size={13} weight="600">{ordem === 'titulo' ? 'A a Z' : ordem === 'criada' ? 'Criadas' : 'Editadas'}</T>
        </Pressable>
      )}
    </View>
  );

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1 }}>
        {/* Mesmo cabeçalho das outras apps: voltar e acções em cima, título grande por baixo. */}
        <ScreenBar right={<AccoesTopo>
          <AccaoTopo icon={grid ? 'list' : 'grid'} label={grid ? 'Ver em lista' : 'Ver em grelha'} onPress={toggleView} />
          <AccaoTopo icon="folder" label="Gerir pastas" onPress={() => go('notes', 'pastas')} />
        </AccoesTopo>} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120, gap: 12 }}>
          <BigTitle title="Notas" moduleId="notes" subtitle={notes.length ? `${notes.length} ${notes.length === 1 ? 'nota' : 'notas'}, guardadas só no telefone` : 'Guardadas só no telefone'} />
          {notes.length > 0 && <SearchField placeholder="Procurar nas notas" value={q} onChangeText={setQ} onSubmit={setQ} />}
          {folders.length > 0 && (
            <Chips>
              <Chip label="Todas" active={!folder} onPress={() => setFolder('')} />
              {folders.map((f) => <Chip key={f.id} label={f.name} count={notes.filter((n) => n.folderId === f.id).length} active={folder === f.id} onPress={() => setFolder(folder === f.id ? '' : f.id)} />)}
            </Chips>
          )}
          {tags.length > 0 && <Chips>{tags.map((x) => <Chip key={x} label={`#${x}`} active={tag === x} onPress={() => setTag(tag === x ? '' : x)} />)}</Chips>}
          {!ready && <Loading />}
          {ready && !notes.length && <EmptyState title="Ainda sem notas" hint="Ideias, listas de compras, apontamentos de reuniões. Ficam guardados só no telefone." action={{ label: 'Escrever a primeira', onPress: () => go('notes', 'editar', {}) }} />}
          {ready && notes.length > 0 && !list.length && <EmptyState title="Nenhuma nota encontrada" hint="Experimente outra palavra ou retire o filtro." action={{ label: 'Limpar filtros', onPress: () => { setQ(''); setFolder(''); setTag(''); } }} />}
          {pinned.length > 0 && label('Fixadas', pinned.length, true)}
          {pinned.length > 0 && block(pinned)}
          {rest.length > 0 && label(q ? 'Resultados' : pinned.length ? 'Outras' : 'Notas', rest.length, !pinned.length)}
          {rest.length > 0 && block(rest)}
          {list.length > 0 && <T size={12} muted style={{ paddingEnd: 72 }}>{grid ? 'Mantenha uma nota premida para a fixar, mudar a cor ou apagar.' : 'Arraste para a direita para fixar e para a esquerda para apagar.'}</T>}
          {lixo.length > 0 && (
            <Card>
              <Row title="Lixo" subtitle={`${lixo.length} ${lixo.length === 1 ? 'nota' : 'notas'}, 30 dias para restaurar`} onPress={() => go('notes', 'lixo')} />
            </Card>
          )}
        </ScrollView>
        <Fab label="Nova nota" onPress={() => go('notes', 'editar', { folderId: folder || null })} />
        {snack.node}
      </View>
      <NoteSheet note={sel} folders={folders} onClose={() => setSel(null)} onDelete={del} />
      <Sheet visible={ordemAberta} onClose={() => setOrdemAberta(false)} title="Ordenar as notas">
        {(Object.keys(ORDEM_NOME) as Ordem[]).map((o) => (
          <Row key={o} title={ORDEM_NOME[o]} value={ordem === o ? 'Escolhida' : undefined} onPress={() => escolherOrdem(o)} />
        ))}
      </Sheet>
    </Screen>
  );
}

/** Lixo: notas apagadas nos últimos 30 dias, para restaurar ou apagar de vez. */
function LixoScreen() {
  const lixo = useLixo();
  const { go } = useNav();
  const agora = Date.now();
  const restaurar = async (id: string) => {
    const n = await restaurarDoLixo(id);
    if (n) { tap('success'); aviso('Nota restaurada', { label: 'Abrir', run: () => go('notes', 'ver', { id: n.id }) }); }
  };
  const deVez = (id: string, titulo: string) => alerta('Apagar de vez?', `${titulo}. Não pode ser desfeito.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => apagarDeVez(id) },
  ]);
  const esvaziar = () => alerta('Esvaziar o Lixo?', `${lixo.length} ${lixo.length === 1 ? 'nota sai' : 'notas saem'} de vez. Não pode ser desfeito.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Esvaziar', style: 'destructive', onPress: esvaziarLixo },
  ]);
  return (
    <Screen title="Lixo" subtitle="As notas apagadas ficam aqui 30 dias">
      {lixo.length === 0 ? <EmptyState title="O Lixo está vazio" hint="Quando apagar uma nota, fica aqui 30 dias antes de sair de vez." /> : (
        <>
          <Card>
            {lixo.map((e) => (
              <Row key={e.nota.id} title={titleOf(e.nota)} subtitle={prazoLixo(e.apagadaEm, agora)} onPress={() => restaurar(e.nota.id)} onLongPress={() => deVez(e.nota.id, titleOf(e.nota))}
                accessibilityHint="Toque para restaurar. Mantenha premido para apagar de vez." right={<T size={13} weight="600">Restaurar</T>} />
            ))}
          </Card>
          <T size={12} muted>Toque numa nota para a restaurar. Mantenha premida para a apagar de vez.</T>
          <Button kind="danger" label="Esvaziar o Lixo" onPress={esvaziar} />
        </>
      )}
    </Screen>
  );
}

/** Nota: leitura (com caixas que se marcam) e edição no mesmo ecrã, com gravação automática. */
function NoteScreen({ params }: ScreenProps) {
  const { ready } = useNotes();
  const { back } = useNav();
  // A nota nova mantém o mesmo id entre desenhos (o editor não recomeça a meio da escrita).
  const fresh = useRef<Note | null>(null);
  if (!ready) return <Screen title=""><Loading /></Screen>;
  const existing = params.id ? findNote(String(params.id)) : undefined;
  if (params.id && !existing && fresh.current?.id !== params.id) return <Screen title="Nota"><EmptyState title="Nota não encontrada" hint="Pode ter sido apagada." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  if (!fresh.current) fresh.current = newNote({ folderId: typeof params.folderId === 'string' ? params.folderId : null });
  const initial = existing ?? fresh.current;
  return <NoteEditor key={initial.id} initial={initial} isNew={!existing} startEditing={!existing || params.mode === 'editar'} />;
}

const TOOLS: [Format, GlyphName, string][] = [['bold', 'bold', 'Negrito'], ['list', 'bullets', 'Lista'], ['check', 'checkbox', 'Caixa de verificação'], ['title', 'heading', 'Título']];

/** Copia a fotografia da câmara para a pasta das Notas (a cache pode ser limpa pelo Android). */
async function keepPhoto(uri: string, noteId: string): Promise<string> {
  const base = FileSystem.documentDirectory;
  if (!base) return uri;
  const dir = `${base}notas-fotos/`;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const to = `${dir}${noteId}-${Date.now()}.jpg`;
    await FileSystem.copyAsync({ from: uri, to });
    return to;
  } catch {
    return uri;
  }
}

function NoteEditor({ initial, isNew, startEditing }: { initial: Note; isNew: boolean; startEditing: boolean }) {
  usePdfViewerLink();
  const { theme } = useTheme();
  const { back, setParams } = useNav();
  const color = useColor();
  const { folders } = useNotes();
  const [n, setN] = useState<Note>(initial);
  const [editing, setEditing] = useState(startEditing);
  const [menu, setMenu] = useState(false);
  const [tagsText, setTagsText] = useState(initial.tags.join(', '));
  const [forced, setForced] = useState<Sel | undefined>(undefined);
  const sel = useRef<Sel>({ start: initial.body.length, end: initial.body.length });
  const body = useRef<TextInputInstance | null>(null);
  const latest = useRef(n);
  latest.current = n;
  const created = useRef(!isNew);

  function persist(cur: Note) {
    if (!cur.title.trim() && !cur.body.trim() && !cleanPhotos(cur.photos).length) return;
    const prev = findNote(cur.id);
    if (prev && prev.title === cur.title && prev.body === cur.body && prev.color === cur.color && prev.folderId === cur.folderId && prev.pinned === cur.pinned && prev.tags.join() === cur.tags.join() && cleanPhotos(prev.photos).join() === cleanPhotos(cur.photos).join()) return;
    upsertNote({ ...cur, updatedAt: Date.now() });
    if (!created.current) { created.current = true; setParams({ id: cur.id }); }
  }
  // Gravação automática: meio segundo depois de parar de escrever, quando a app vai para segundo plano e ao sair.
  useEffect(() => { const t = setTimeout(() => persist(latest.current), 500); return () => clearTimeout(t); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') persist(latest.current); });
    return () => {
      sub.remove();
      const cur = latest.current;
      if (!cur.title.trim() && !cur.body.trim() && !cleanPhotos(cur.photos).length) { if (created.current) removeNote(cur.id); return; }
      persist(cur);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useBackIntercept(() => {
    if (menu) { setMenu(false); return true; }
    return false;
  });

  const set = (p: Partial<Note>) => setN((cur) => ({ ...cur, ...p }));
  const onBody = (v: string) => {
    const c = continueList(latest.current.body, v);
    if (c) { set({ body: c.text }); sel.current = c.sel; setForced(c.sel); return; }
    set({ body: v });
  };
  const format = (k: Format) => {
    tap('select');
    const r = applyFormat(latest.current.body, sel.current, k);
    set({ body: r.text });
    sel.current = r.sel;
    setForced(r.sel);
    body.current?.focus();
  };
  const startEdit = () => { setEditing(true); setTimeout(() => body.current?.focus(), 60); };
  const finishEdit = () => { Keyboard.dismiss(); persist(latest.current); setEditing(false); };
  const del = async () => {
    persist(latest.current);
    const removida = await apagarParaLixo(n.id);
    latest.current = { ...latest.current, title: '', body: '', photos: [] };
    created.current = false;
    back();
    if (removida) aviso('Nota no Lixo', { label: 'Desfazer', run: () => desfazerApagar(removida) });
  };
  const folder = n.folderId ? folders.find((f) => f.id === n.folderId) : undefined;
  const meta = [folder?.name, created.current ? `editada ${fmtDateTime(findNote(n.id)?.updatedAt ?? n.updatedAt)}` : 'nova', `${wordCount(n.body)} palavras`, n.tags.map((t) => `#${t}`).join(' ')].filter(Boolean).join(', ');
  const c = checklistCount(n.body);
  const photos = cleanPhotos(n.photos);
  const shoot = async () => {
    setMenu(false);
    const r = await takePhoto({ maxSide: 2000, quality: 85 });
    if (!r.ok) { if (r.reason !== 'cancelada') alerta('Sem câmara', PHOTO_ERROR[r.reason]); return; }
    const kept = await keepPhoto(r.photo.uri, n.id);
    tap('success');
    setN((cur) => ({ ...cur, photos: cleanPhotos([...(cur.photos ?? []), kept]) }));
  };
  const dropPhoto = (uri: string) => alerta('Tirar a fotografia da nota?', undefined, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Tirar', style: 'destructive', onPress: () => { setN((cur) => ({ ...cur, photos: cleanPhotos(cur.photos).filter((x) => x !== uri) })); if (uri.startsWith('file://')) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {}); } },
  ]);

  const right = (
    <AccoesTopo>
      <AccaoTopo icon="pin" label={n.pinned ? 'Desafixar' : 'Fixar no topo'} active={n.pinned} onPress={() => set({ pinned: !n.pinned })} />
      {editing ? <AccaoTopo icon="done" label="Terminar edição" onPress={finishEdit} /> : null}
      <AccaoTopo icon="more" label="Mais opções da nota" onPress={() => { Keyboard.dismiss(); setMenu(true); }} />
    </AccoesTopo>
  );

  return (
    <Screen title="" scroll={false} right={right}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {n.color !== 'none' && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color(n.color) }} />}
          {editing ? (
            <TextInput value={n.title} onChangeText={(v) => set({ title: v.replace(/\n/g, ' ') })} placeholder="Título" placeholderTextColor={theme.muted} multiline returnKeyType="next" blurOnSubmit autoFocus={isNew}
              onSubmitEditing={() => body.current?.focus()} selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Título da nota"
              style={{ flex: 1, fontFamily: theme.dot, fontSize: 32, lineHeight: 38, color: theme.ink, paddingVertical: 4 }} />
          ) : (
            <Pressable onPress={startEdit} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Título: ${n.title || 'sem título'}. Toque para editar`}>
              <Dot size={32} style={{ lineHeight: 38 }} accessibilityRole="header">{n.title || 'Nota sem título'}</Dot>
            </Pressable>
          )}
        </View>
        <T size={13} muted>{meta}{c.total ? `, ${c.done} de ${c.total} feitos` : ''}</T>
        {photos.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {photos.map((p) => (
              <Pressable key={p} onLongPress={() => dropPhoto(p)} accessibilityRole="image" accessibilityLabel="Fotografia da nota" accessibilityHint="Mantenha premido para a tirar">
                <Image source={{ uri: p }} style={{ width: 112, height: 112, borderRadius: 14, backgroundColor: theme.card }} resizeMode="cover" resizeMethod="resize" />
              </Pressable>
            ))}
          </ScrollView>
        )}
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.line, marginVertical: 4 }} />
        {editing ? (
          <TextInput ref={body} value={n.body} onChangeText={onBody} multiline scrollEnabled={false} textAlignVertical="top" autoFocus={isNew && !!initial.title}
            selection={forced} onSelectionChange={(e) => { sel.current = e.nativeEvent.selection; if (forced) setForced(undefined); }}
            placeholder={'Escreva aqui.\nUse a barra em baixo para negrito, listas, caixas e títulos.'} placeholderTextColor={theme.muted}
            selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Texto da nota"
            style={{ minHeight: 320, fontSize: 17, lineHeight: 27, color: theme.ink, paddingVertical: 4 }} />
        ) : (
          <Pressable onPress={startEdit} accessibilityHint="Toque para editar" style={{ minHeight: 200 }}>
            {n.body.trim() ? <Rich body={n.body} onToggle={(line) => set({ body: toggleCheckLine(n.body, line) })} /> : <T muted>Nota vazia. Toque para escrever.</T>}
          </Pressable>
        )}
      </ScrollView>
      {editing && (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }} accessibilityRole="toolbar">
          {TOOLS.map(([k, g, l]) => <GlyphButton key={k} name={g} label={l} onPress={() => format(k)} />)}
          <View style={{ flex: 1 }} />
          <GlyphButton name="down" label="Esconder o teclado" onPress={() => Keyboard.dismiss()} />
        </View>
      )}
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <Dot size={22} numberOfLines={2}>{titleOf(n)}</Dot>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          {(Object.keys(COLOR_LABEL) as NoteColor[]).map((k) => (
            <Pressable key={k} onPress={() => { tap('select'); set({ color: k }); }} accessibilityRole="button" accessibilityLabel={`Cor: ${COLOR_LABEL[k]}`} accessibilityState={{ selected: n.color === k }}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: n.color === k ? 1.5 : StyleSheet.hairlineWidth, borderColor: n.color === k ? theme.ink : theme.line }}>
              <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: color(k), borderWidth: k === 'none' ? 1 : 0, borderColor: theme.muted }} />
            </Pressable>
          ))}
        </View>
        <Chips>
          <Chip label="Sem pasta" active={!n.folderId} onPress={() => set({ folderId: null })} />
          {folders.map((f) => <Chip key={f.id} label={f.name} active={n.folderId === f.id} onPress={() => set({ folderId: f.id })} />)}
        </Chips>
        <Field label="Etiquetas" value={tagsText} placeholder="ideias, casa" autoCapitalize="none"
          onChangeText={(v) => { setTagsText(v); set({ tags: [...new Set(v.split(/[,;]/).map((x) => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))] }); }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label="Partilhar" onPress={() => { setMenu(false); shareNote(n); }} style={{ flex: 1 }} />
          <Button kind="ghost" label="Exportar PDF" disabled={!n.title.trim() && !n.body.trim()} onPress={() => { setMenu(false); persist(latest.current); exportNote(n); }} style={{ flex: 1 }} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label="Fotografar" onPress={shoot} style={{ flex: 1 }} />
          <Button kind="ghost" label="Duplicar" disabled={!n.title.trim() && !n.body.trim()} onPress={() => { setMenu(false); persist(latest.current); duplicar(n); }} style={{ flex: 1 }} />
        </View>
        <Button kind="danger" label="Mover para o Lixo" onPress={() => { setMenu(false); del(); }} />
      </Sheet>
    </Screen>
  );
}

function FoldersScreen() {
  const { theme } = useTheme();
  const { folders, notes } = useNotes();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const add = () => {
    const v = name.trim();
    if (!v) return;
    if (folders.some((f) => f.name.toLowerCase() === v.toLowerCase())) { alerta('Essa pasta já existe', 'Escolha outro nome.'); return; }
    saveFolders([...folders, { id: uid(), name: v }]);
    setName('');
  };
  const remove = (f: Folder) => alerta(`Apagar a pasta ${f.name}?`, 'As notas desta pasta ficam sem pasta. Não são apagadas.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar pasta', style: 'destructive', onPress: () => saveFolders(folders.filter((x) => x.id !== f.id)) },
  ]);
  return (
    <Screen title="Pastas" scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Field value={name} onChangeText={setName} placeholder="Nova pasta, por exemplo Receitas" onSubmitEditing={add} returnKeyType="done" accessibilityLabel="Nome da nova pasta" style={{ flex: 1 }} />
          <Button label="Criar" disabled={!name.trim()} onPress={add} />
        </View>
        {!folders.length && <EmptyState title="Sem pastas" hint="As pastas ajudam a separar notas de trabalho, casa e estudo." />}
        {folders.length > 0 && (
          <Group>
            {folders.map((f, i) => editing === f.id ? (
              <View key={f.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: i === folders.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                <Field value={editName} onChangeText={setEditName} autoFocus accessibilityLabel="Novo nome da pasta" />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="ghost" label="Cancelar" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                  <Button label="Guardar" disabled={!editName.trim()} onPress={() => { saveFolders(folders.map((x) => (x.id === f.id ? { ...x, name: editName.trim() } : x))); setEditing(null); }} style={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <Line key={f.id} last={i === folders.length - 1} title={f.name} subtitle={`${notes.filter((x) => x.folderId === f.id).length} notas`}
                left={<Glyph name="folder" size={18} color={theme.muted} />}
                onPress={() => { setEditing(f.id); setEditName(f.name); }} onLongPress={() => remove(f)}
                right={<GlyphButton name="close" size={14} color={theme.muted} label={`Apagar a pasta ${f.name}`} onPress={() => remove(f)} />} />
            ))}
          </Group>
        )}
        {folders.length > 0 && <T size={12} muted>Toque numa pasta para mudar o nome.</T>}
      </ScrollView>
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
      <Dot size={22} numberOfLines={1} style={{ marginTop: 4 }}>{top ? titleOf(top) : 'Escrever uma nota'}</Dot>
      {top && <T size={14} muted numberOfLines={2} style={{ marginTop: 4 }}>{preview(top.body)}</T>}
    </Card>
  );
}

registerModule({
  id: 'notes',
  en: { title: "Notes", tagline: "Notes, lists and folders" },
  title: 'Notas',
  glyph: 'N',
  tagline: 'Apontamentos, listas e pastas',
  order: 16,
  screens: { index: NotesHome, ver: NoteScreen, editar: NoteScreen, pastas: FoldersScreen, lixo: LixoScreen },
  HomeCard: NotesCard,
  search: async (q) => {
    const { notes } = await getNotes();
    return notes.filter((x) => matches(`${x.title}\n${x.body}\n${x.tags.join(' ')}`, q)).slice(0, 8)
      .map((x) => ({ id: x.id, moduleId: 'notes', title: titleOf(x), subtitle: snippet(x.body, q, 80) || 'Nota', screen: 'ver', params: { id: x.id } }));
  },
  sources: [],
});
