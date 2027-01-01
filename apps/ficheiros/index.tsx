import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { hasModule, registerModule, type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { usePlayer } from '@nothing/core/player';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SearchField, SectionTitle, Sheet, T, Tabs, tap, alerta, aviso, MEDIA } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import { GlyphButton } from '@nothing/services/productivity/taskUi';
import { NothingFicheiros, type Album, type DocEntry, type FolderGrant, type MediaItem, type MediaKind } from '@nothing/native/ficheiros';
import {
  SORT_LABEL, TABS, alternar, dayTitle, fmtDuration, fmtSize, folderName, groupByDay, itemLine, maiores, mediaSort, openTarget, rows, somaTamanho, sortEntries, tipoDe, type SortKey, type Tab,
} from './logic';
import { NO_NATIVE, filesNative, hasMediaAccess, listMedia, requestMediaAccess, setViewerList, thumbOf } from './media';
import { InfoSheet, PdfFileViewer, PhotoViewer, VideoViewer } from './viewer';
import './tools';
import { SoNaApp } from '@nothing/services/ui-apps/estados';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';

/*
 * Ficheiros e Galeria do NOTHING: fotografias, vídeos, áudio, documentos e transferências pelo MediaStore do Android,
 * pastas escolhidas pela pessoa pelo seletor de pastas do Android, sem acesso a todos os ficheiros. Abre tudo dentro
 * do NOTHING: fotografias com ampliação, vídeos no leitor interno, PDF na app PDF do NOTHING (ou no leitor nativo),
 * áudio na Música do NOTHING. Partilhar usa a folha de partilha do Android, onde a pessoa escolhe o destino.
 */

const PAGE = 120;

/** Abre um ficheiro no sítio certo do NOTHING. */
function useOpenFile() {
  const { go } = useNav();
  const player = usePlayer();
  return useCallback((it: { uri: string; name: string; mime: string }, list?: MediaItem[]) => {
    const t = openTarget(it, hasModule);
    if (t === 'imagem') { setViewerList(list?.filter((x) => openTarget(x, hasModule) === 'imagem') ?? [it as MediaItem]); go('files', 'foto', { uri: it.uri }); return; }
    if (t === 'video') { go('files', 'video', { uri: it.uri, title: it.name }); return; }
    if (t === 'pdf-app' && hasModule('pdf')) { go('pdf', 'ver', { uri: it.uri, title: it.name.replace(/\.pdf$/i, '') }); return; }
    if (t === 'pdf-interno') { go('files', 'pdf', { uri: it.uri, title: it.name.replace(/\.pdf$/i, '') }); return; }
    const track = { id: `ficheiro:${it.uri}`, title: it.name.replace(/\.[^.]+$/, ''), subtitle: 'Ficheiro do telefone', uri: it.uri, kind: 'track' as const };
    if (t === 'musica' && hasModule('audio')) { go('audio', 'player', { track }); return; }
    if (t === 'audio-interno') { player.play(track); return; }
    if (!NothingFicheiros?.share([it.uri], it.name)) alerta('Não abriu', 'O FDAIE ainda não abre este tipo de ficheiro.');
  }, [go, player]);
}

/** Miniatura: fotografias directas; vídeos e áudio pela miniatura do Android. */
function Thumb({ item, size }: { item: MediaItem; size: number }) {
  const { theme } = useTheme();
  const [uri, setUri] = useState<string | null>(item.kind === 'images' ? item.uri : null);
  useEffect(() => {
    let live = true;
    if (item.kind !== 'images') thumbOf(item.uri, 256).then((u) => { if (live) setUri(u); });
    return () => { live = false; };
  }, [item.uri, item.kind]);
  return (
    <View style={{ width: size, height: size, backgroundColor: theme.card }}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: size }} resizeMode="cover" resizeMethod="resize" fadeDuration={0} /> : null}
      {item.kind === 'videos' && (
        <View style={{ position: 'absolute', right: 4, bottom: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.6)' }}>
          <T size={11} style={{ color: MEDIA.texto, fontVariant: ['tabular-nums'] }}>{fmtDuration(item.duration)}</T>
        </View>
      )}
    </View>
  );
}

/** Acesso às fotografias, vídeos e áudio: explica e pede. */
function AccessCard({ onGranted }: { onGranted: () => void }) {
  const [blocked, setBlocked] = useState(false);
  return (
    <Card>
      <T size={15} weight="600">Acesso aos ficheiros</T>
      <T size={13} muted style={{ marginTop: 4, lineHeight: 20 }}>Para mostrar as fotografias, os vídeos e o áudio do telefone, o FDAIE precisa da sua autorização. Nada sai do telefone.</T>
      {blocked && <T size={13} style={{ marginTop: 8 }}>O Android já não pergunta. Abra as informações da app, Autorizações, e permita Fotografias e vídeos e Música e áudio.</T>}
      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        <Button kind="accent" label="Permitir" onPress={async () => { const r = await requestMediaAccess(); if (r === 'granted') onGranted(); else setBlocked(r === 'blocked'); }} />
      </View>
    </Card>
  );
}

type Sel = Set<string>;

/** Barra de acções da selecção: partilhar, mover para uma pasta do NOTHING e mandar para o lixo. */
function SelectionBar({ selected, items, onDone }: { selected: Sel; items: MediaItem[]; onDone: (changed: boolean) => void }) {
  const { theme } = useTheme();
  const [moving, setMoving] = useState(false);
  const [folder, setFolder] = useState('');
  const uris = items.filter((x) => selected.has(x.uri)).map((x) => x.uri);
  const remove = () => alerta(`Apagar ${uris.length} ${uris.length === 1 ? 'item' : 'itens'}?`, 'No Android 11 ou seguinte ficam 30 dias no lixo do Android. O Android confirma antes.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { try { const n = (await NothingFicheiros?.remove(uris, true)) ?? 0; if (n) tap('success'); onDone(n > 0); } catch { alerta('Não apagou', 'O Android não deixou apagar.'); } } },
  ]);
  const move = async () => {
    const name = folderName(folder);
    if (!name) { alerta('Nome inválido', 'Use letras, números e espaços.'); return; }
    try { const n = (await NothingFicheiros?.move(uris, name)) ?? 0; setMoving(false); setFolder(''); if (n) { tap('success'); alerta('Movidos', `${n} para a pasta NOTHING/${name}.`); } onDone(n > 0); } catch { alerta('Não moveu', 'O Android não deixou mover estes ficheiros.'); }
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card }}>
      <T size={14} weight="600" style={{ flex: 1, paddingLeft: 8 }}>{`${uris.length} ${uris.length === 1 ? 'escolhido' : 'escolhidos'}`}</T>
      <GlyphButton name="share" label="Partilhar" disabled={!uris.length} onPress={() => { NothingFicheiros?.share(uris, 'Partilhar'); }} />
      <GlyphButton name="folder" label="Mover para uma pasta do NOTHING" disabled={!uris.length || Platform.OS !== 'android'} onPress={() => setMoving(true)} />
      <GlyphButton name="close" label="Mandar para o lixo" color={theme.accent} disabled={!uris.length} onPress={remove} />
      <Button kind="ghost" label="Feito" onPress={() => onDone(false)} />
      <Sheet visible={moving} onClose={() => setMoving(false)}>
        <Dot size={22}>Mover para</Dot>
        <T size={13} muted>Os ficheiros vão para uma pasta NOTHING dentro de Imagens, Filmes, Música ou Documentos, conforme o tipo. O Android confirma antes.</T>
        <Field value={folder} onChangeText={setFolder} placeholder="Nome da pasta, por exemplo Viagem" returnKeyType="done" onSubmitEditing={move} />
        <Button kind="accent" label="Mover" disabled={!folder.trim()} onPress={move} />
      </Sheet>
    </View>
  );
}

/** Lista de uma colecção do MediaStore (grelha para fotografias e vídeos, linhas para o resto). */
function MediaTab({ kind, grid }: { kind: MediaKind; grid: boolean }) {
  const { theme } = useTheme();
  const open = useOpenFile();
  const { width } = useWindowDimensions();
  const [access, setAccess] = useState<boolean | null>(null);
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('data');
  const [asc, setAsc] = useState(false);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [album, setAlbum] = useState<string | null>(null);
  const [selected, setSelected] = useState<Sel>(new Set());
  const [info, setInfo] = useState<MediaItem | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const seq = useRef(0);
  const needsAccess = kind !== 'documents' && kind !== 'downloads';

  const load = useCallback(async (reset = true) => {
    const my = ++seq.current;
    if (needsAccess) {
      const ok = await hasMediaAccess();
      if (my !== seq.current) return;
      setAccess(ok);
      if (!ok) { setItems([]); return; }
    } else setAccess(true);
    const offset = reset ? 0 : (items?.length ?? 0);
    const r = await listMedia(kind, mediaSort(sort, asc), q, offset, PAGE, album);
    if (my !== seq.current) return;
    setError(r.error ?? null);
    setMore(r.more);
    setItems((prev) => (reset ? r.items : [...(prev ?? []), ...r.items]));
  }, [kind, sort, asc, q, album, items?.length, needsAccess]);

  useEffect(() => { load(true); }, [kind, sort, asc, q, album]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!grid || !NothingFicheiros) return;
    NothingFicheiros.albums(kind).then(setAlbums).catch(() => setAlbums([]));
  }, [kind, grid, access]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') load(true); });
    return () => sub.remove();
  }, [load]);

  if (!filesNative()) return Platform.OS === 'android' ? <Card><T size={14} style={{ lineHeight: 21 }}>{NO_NATIVE}</T></Card> : <SoNaApp hint="Fotografias, vídeos, áudio e documentos do telefone abrem na app instalada no Android." />;
  if (access === false) return <AccessCard onGranted={() => load(true)} />;
  if (items === null) return <Loading />;

  const toggle = (uri: string) => setSelected((s) => { const n = new Set(s); if (n.has(uri)) n.delete(uri); else n.add(uri); return n; });
  const selecting = selected.size > 0;
  const cols = width > 700 ? 6 : 4;
  const cell = Math.floor((width - 32 - (cols - 1) * 3) / cols);
  const now = Date.now();

  return (
    <View style={{ gap: 12 }}>
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar pelo nome" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button kind="ghost" label={`Ordenar: ${SORT_LABEL[sort]}`} onPress={() => setSortOpen(true)} />
        {kind === 'documents' || kind === 'downloads' ? (
          <Button kind="ghost" label="Abrir ficheiro" onPress={async () => {
            try {
              const got = (await NothingFicheiros?.pickFiles(kind === 'documents' ? ['application/pdf', 'text/plain', '*/*'] : ['*/*'], false)) ?? [];
              if (got[0]) open({ uri: got[0].uri, name: got[0].name, mime: got[0].mime });
            } catch {}
          }} />
        ) : null}
      </View>
      {grid && albums.length > 1 && (
        <Chips>
          <Chip label="Tudo" active={!album} onPress={() => setAlbum(null)} />
          {albums.slice(0, 30).map((a) => <Chip key={a.id} label={`${a.name} ${a.count}`} active={album === a.id} onPress={() => setAlbum(a.id)} />)}
        </Chips>
      )}
      {selecting && <SelectionBar selected={selected} items={items} onDone={(changed) => { setSelected(new Set()); if (changed) load(true); }} />}
      {!!error && <Card><T size={14}>{error}</T></Card>}
      {items.length === 0 && !error && (
        <EmptyState title={q ? 'Nada encontrado' : 'Vazio'}
          hint={kind === 'documents' ? 'O Android só deixa listar os documentos criados por esta app. Use Abrir ficheiro ou escolha uma pasta em Pastas.'
            : kind === 'downloads' ? 'O Android só deixa listar as transferências feitas por esta app. Use Abrir ficheiro para as outras.' : 'Nada para mostrar aqui.'} />
      )}
      {grid ? groupByDay(items, now).map((g) => (
        <View key={g.title} style={{ gap: 8 }}>
          <SectionTitle>{g.title}</SectionTitle>
          {rows(g.items, cols).map((r, ri) => (
            <View key={ri} style={{ flexDirection: 'row', gap: 4 }}>
              {r.map((it) => {
                const on = selected.has(it.uri);
                return (
                  <Pressable key={it.uri} onPress={() => (selecting ? toggle(it.uri) : open(it, items))} onLongPress={() => { tap('select'); toggle(it.uri); }}
                    accessibilityRole="imagebutton" accessibilityLabel={`${it.name}, ${dayTitle(it.taken || it.modified, now)}`} accessibilityState={{ selected: on }}
                    style={{ borderRadius: 6, overflow: 'hidden', opacity: selecting && !on ? 0.6 : 1 }}>
                    <Thumb item={it} size={cell} />
                    {on && <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: theme.accent, borderWidth: 2, borderColor: MEDIA.texto }} />}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )) : (
        !!items.length && (
          <Group>
            {items.map((it, i) => (
              <Line key={it.uri} last={i === items.length - 1} title={it.name} subtitle={itemLine(it, now)}
                onPress={() => (selecting ? toggle(it.uri) : open(it, items))}
                onLongPress={() => { tap('select'); toggle(it.uri); }}
                right={selected.has(it.uri) ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: theme.accent }} /> : <GlyphButton name="more" label={`Informação de ${it.name}`} onPress={() => setInfo(it)} />} />
            ))}
          </Group>
        )
      )}
      {more && <Button kind="ghost" label="Mostrar mais" onPress={() => load(false)} />}
      <Sheet visible={sortOpen} onClose={() => setSortOpen(false)}>
        <Dot size={22}>Ordenar</Dot>
        <Chips>{(Object.keys(SORT_LABEL) as SortKey[]).map((k) => <Chip key={k} label={SORT_LABEL[k]} active={sort === k} onPress={() => setSort(k)} />)}</Chips>
        <Chips>
          <Chip label={sort === 'nome' ? 'A a Z' : sort === 'tamanho' ? 'Mais pequenos' : 'Mais antigos'} active={asc} onPress={() => setAsc(true)} />
          <Chip label={sort === 'nome' ? 'Z a A' : sort === 'tamanho' ? 'Maiores' : 'Mais recentes'} active={!asc} onPress={() => setAsc(false)} />
        </Chips>
        <Button label="Feito" onPress={() => setSortOpen(false)} />
      </Sheet>
      <InfoSheet item={info} onClose={() => setInfo(null)} onRenamed={() => load(true)} />
    </View>
  );
}

/** Pastas que a pessoa escolheu pelo seletor de pastas do Android (acesso guardado). */
function FoldersTab() {
  const { go } = useNav();
  const [list, setList] = useState<FolderGrant[]>([]);
  const reload = useCallback(() => { try { setList(NothingFicheiros?.folders() ?? []); } catch { setList([]); } }, []);
  useEffect(() => { reload(); }, [reload]);
  if (!filesNative()) return <Card><T size={14} style={{ lineHeight: 21 }}>{NO_NATIVE}</T></Card>;
  return (
    <View style={{ gap: 12 }}>
      <T size={13} muted style={{ lineHeight: 20 }}>Escolha uma pasta do telefone ou do cartão de memória. O FDAIE só vê as pastas que escolher aqui.</T>
      {list.length > 0 && (
        <Group>
          {list.map((f, i) => (
            <Line key={f.uri} last={i === list.length - 1} title={f.name} subtitle={f.write ? 'Ler e escrever' : 'Só ler'}
              onPress={() => go('files', 'pasta', { tree: f.uri, name: f.name })}
              onLongPress={() => alerta('Esquecer a pasta?', `${f.name}. Os ficheiros ficam no telefone; o FDAIE deixa de os ver.`, [
                { text: 'Cancelar', style: 'cancel' }, { text: 'Esquecer', style: 'destructive', onPress: () => { NothingFicheiros?.forgetFolder(f.uri); reload(); } },
              ])} />
          ))}
        </Group>
      )}
      <Button kind="accent" label="Escolher pasta" onPress={async () => { try { const r = await NothingFicheiros?.pickFolder(); if (r) { tap('success'); reload(); go('files', 'pasta', { tree: r.uri, name: r.name }); } } catch {} }} />
      {list.length > 0 && <T size={12} muted>Mantenha premida uma pasta para a esquecer.</T>}
    </View>
  );
}

/** Conteúdo de uma pasta escolhida: navegar, abrir, mudar o nome e apagar. */
function FolderScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const open = useOpenFile();
  const tree = String(params.tree ?? '');
  const docId = typeof params.doc === 'string' ? params.doc : null;
  const title = String(params.name ?? 'Pasta');
  const [list, setList] = useState<DocEntry[] | null>(null);
  const [sort, setSort] = useState<SortKey>('nome');
  const [renaming, setRenaming] = useState<DocEntry | null>(null);
  const [name, setName] = useState('');
  const reload = useCallback(() => {
    NothingFicheiros?.listFolder(tree, docId, sort, sort === 'nome').then((l) => setList(sortEntries(l, sort, sort === 'nome'))).catch(() => setList([]));
  }, [tree, docId, sort]);
  useEffect(() => { reload(); }, [reload]);
  const now = Date.now();
  const act = (e: DocEntry) => {
    const opts: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (e.canRename) opts.push({ text: 'Mudar o nome', onPress: () => { setRenaming(e); setName(e.name); } });
    if (!e.dir) opts.push({ text: 'Partilhar', onPress: () => { NothingFicheiros?.share([e.uri], e.name); } });
    if (e.canDelete) opts.push({ text: 'Apagar', style: 'destructive', onPress: () => alerta('Apagar de vez?', `${e.name}. Nas pastas escolhidas não há lixo: não se pode desfazer.`, [
      { text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: async () => { if (await NothingFicheiros?.deleteDocument(e.uri)) { tap('success'); reload(); } else alerta('Não apagou', 'O Android não deixou apagar.'); } },
    ]) });
    opts.push({ text: 'Cancelar', style: 'cancel' });
    alerta(e.name, undefined, opts);
  };
  return (
    <Screen title={title}>
      <Chips>{(Object.keys(SORT_LABEL) as SortKey[]).map((k) => <Chip key={k} label={SORT_LABEL[k]} active={sort === k} onPress={() => setSort(k)} />)}</Chips>
      {list === null ? <Loading /> : list.length === 0 ? <EmptyState title="Pasta vazia" /> : (
        <Group>
          {list.map((e, i) => (
            <Line key={e.uri} last={i === list.length - 1} title={e.dir ? `${e.name}/` : e.name}
              subtitle={e.dir ? 'Pasta' : itemLine({ size: e.size, modified: e.modified, duration: 0, width: 0, height: 0, mime: e.mime }, now)}
              onPress={() => (e.dir ? go('files', 'pasta', { tree, doc: e.id, name: e.name }) : open({ uri: e.uri, name: e.name, mime: e.mime }))}
              onLongPress={() => act(e)} />
          ))}
        </Group>
      )}
      <Sheet visible={!!renaming} onClose={() => setRenaming(null)}>
        <Dot size={22}>Mudar o nome</Dot>
        <Field value={name} onChangeText={setName} autoFocus autoCapitalize="none" returnKeyType="done" />
        <Button kind="accent" label="Guardar" disabled={!name.trim()} onPress={async () => {
          const e = renaming;
          if (!e) return;
          const r = await NothingFicheiros?.renameDocument(e.uri, name).catch(() => null);
          setRenaming(null);
          if (r) { tap('success'); reload(); } else alerta('Nome não mudou', 'O nome não é válido ou o Android não deixou.');
        }} />
      </Sheet>
    </Screen>
  );
}

/** Lixo do Android (Android 11 ou seguinte): restaurar. */
function TrashScreen() {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const reload = useCallback(() => { NothingFicheiros?.trash('visual').then(setItems).catch(() => setItems([])); }, []);
  useEffect(() => { reload(); }, [reload]);
  const now = Date.now();
  return (
    <Screen title="Lixo">
      <T size={13} muted>O Android apaga de vez o que está no lixo ao fim de 30 dias.</T>
      {items === null ? <Loading /> : items.length === 0 ? <EmptyState title="Lixo vazio" /> : (
        <Group>
          {items.map((it, i) => (
            <Line key={it.uri} last={i === items.length - 1} title={it.name} subtitle={itemLine(it, now)}
              right={<Button kind="ghost" label="Restaurar" onPress={async () => { try { if (await NothingFicheiros?.restore([it.uri])) { tap('success'); reload(); } } catch {} }} />} />
          ))}
        </Group>
      )}
    </Screen>
  );
}

/** Libertar espaço: os ficheiros maiores do telefone, para escolher e mandar para o Lixo (ou apagar, sem lixo). */
function EspacoScreen() {
  const { theme } = useTheme();
  const open = useOpenFile();
  const [itens, setItens] = useState<MediaItem[] | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setItens(null); setErro(null);
    const kinds: MediaKind[] = ['videos', 'images', 'audio', 'documents', 'downloads'];
    const r = await Promise.all(kinds.map((k) => listMedia(k, mediaSort('tamanho', false), '', 0, 25)));
    const falha = r.find((x) => x.error);
    if (falha && r.every((x) => !x.items.length)) { setErro(falha.error ?? 'O telefone não respondeu.'); setItens([]); return; }
    setItens(maiores(r.map((x) => x.items), 40));
    setSel([]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const trashOk = (() => { try { return !!NothingFicheiros?.status().trash; } catch { return false; } })();
  const escolhidos = (itens ?? []).filter((i) => sel.includes(i.uri));
  const libertar = () => {
    const total = fmtSize(somaTamanho(escolhidos));
    alerta(trashOk ? `Mover ${escolhidos.length} para o Lixo?` : `Apagar ${escolhidos.length} ficheiros?`, trashOk ? `Liberta ${total} quando o Lixo esvaziar. Pode restaurar durante 30 dias.` : `Liberta ${total}. Não pode ser desfeito.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: trashOk ? 'Mover' : 'Apagar', style: 'destructive', onPress: async () => {
        try {
          const n = (await NothingFicheiros?.remove(escolhidos.map((i) => i.uri), trashOk)) ?? 0;
          if (n > 0) { tap('success'); aviso(trashOk ? `${n} no Lixo` : `${n} apagados`); }
        } catch { alerta('Não foi possível', 'O Android não deixou apagar estes ficheiros.'); }
        carregar();
      } },
    ]);
  };
  if (!filesNative()) return <Screen title="Libertar espaço"><SoNaApp hint="Fotografias, vídeos, áudio e documentos do telefone abrem na app instalada no Android." /></Screen>;
  const total = somaTamanho(itens ?? []);
  return (
    <Screen title="Libertar espaço" subtitle="Os ficheiros maiores do telefone" onRefresh={carregar}>
      {itens === null ? <Loading label="A medir os ficheiros" /> : erro ? <EmptyState title="Sem acesso" hint={erro} action={{ label: 'Tentar de novo', onPress: carregar }} /> : itens.length === 0 ? (
        <EmptyState title="Nada para mostrar" hint="Autorize o acesso às fotografias, vídeos e áudio para ver o que ocupa mais espaço." />
      ) : (
        <>
          <Card tone="invert">
            <Dot size={34} color={theme.accent}>{fmtSize(total)}</Dot>
            <T size={14} style={{ color: theme.onInvert, opacity: 0.8 }}>{`Nos ${itens.length} ficheiros maiores`}</T>
          </Card>
          <Card>
            {itens.map((it) => {
              const on = sel.includes(it.uri);
              return (
                <Row key={it.uri} title={it.name} subtitle={`${tipoDe(it.mime)}, ${fmtSize(it.size)}`} onPress={() => { tap('select'); setSel((c) => alternar(c, it.uri)); }} onLongPress={() => open(it, itens)}
                  accessibilityHint="Toque para escolher. Mantenha premido para abrir."
                  left={<View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 0 : 1.5, borderColor: theme.muted, backgroundColor: on ? theme.accent : 'transparent' }} />} />
              );
            })}
          </Card>
          <T size={12} muted>Toque para escolher. Mantenha premido para abrir antes de decidir.</T>
          <Button kind="danger" label={escolhidos.length ? `${trashOk ? 'Mover para o Lixo' : 'Apagar'} ${escolhidos.length}, ${fmtSize(somaTamanho(escolhidos))}` : 'Escolha ficheiros'} disabled={!escolhidos.length} onPress={libertar} />
        </>
      )}
    </Screen>
  );
}

function FilesHome({ params, initial }: ScreenProps & { initial: Tab }) {
  const { go } = useNav();
  const start = TABS.some((t) => t.id === params.tab) ? (params.tab as Tab) : initial;
  const [tab, setTab] = useState<Tab>(start);
  const def = TABS.find((t) => t.id === tab)!;
  const trashOk = !!NothingFicheiros && (() => { try { return NothingFicheiros!.status().trash; } catch { return false; } })();
  return (
    <Screen title={tab === 'galeria' || tab === 'videos' ? 'Galeria' : 'Ficheiros'} right={trashOk ? <AccaoTopo icon="apagar" label="Lixo" onPress={() => go('files', 'lixo')} /> : undefined}>
      <Tabs scroll tabs={TABS.map((t) => [t.id, t.label] as [Tab, string])} value={tab} onChange={setTab} />
      {def.kind ? <MediaTab key={def.id} kind={def.kind} grid={def.id === 'galeria' || def.id === 'videos'} /> : <FoldersTab />}
      {filesNative() && tab !== 'galeria' && tab !== 'videos' && <Card><Row title="Libertar espaço" subtitle="Ver os ficheiros maiores e mandar para o Lixo" onPress={() => go('files', 'espaco')} /></Card>}
    </Screen>
  );
}

const FilesIndex = (p: ScreenProps) => <FilesHome {...p} initial="documentos" />;
const GalleryIndex = (p: ScreenProps) => <FilesHome {...p} initial="galeria" />;

registerModule({
  id: 'files',
  en: { title: "Files", tagline: "Documents, audio, downloads and folders" },
  title: 'Ficheiros',
  glyph: 'F',
  tagline: 'Documentos, áudio, transferências e pastas',
  order: 21,
  screens: { index: FilesIndex, foto: PhotoViewer, video: VideoViewer, pdf: PdfFileViewer, pasta: FolderScreen, lixo: TrashScreen, espaco: EspacoScreen },
  search: async (q) => {
    if (!NothingFicheiros || q.trim().length < 2) return [];
    const r = await listMedia('documents', 'data', q, 0, 6).catch(() => ({ items: [] as MediaItem[] }));
    const d = await listMedia('downloads', 'data', q, 0, 4).catch(() => ({ items: [] as MediaItem[] }));
    return [...r.items, ...d.items].slice(0, 8).map((it) => ({
      id: it.uri, moduleId: 'files', title: it.name, subtitle: 'Ficheiro',
      screen: it.mime === 'application/pdf' ? 'pdf' : it.mime.startsWith('video/') ? 'video' : 'index',
      params: { uri: it.uri, title: it.name },
    }));
  },
  sources: [{ name: 'MediaStore e Storage Access Framework do Android', url: 'https://developer.android.com/training/data-storage/shared', licence: 'Apache-2.0' }],
});

registerModule({
  id: 'gallery',
  en: { title: "Gallery", tagline: "Photos and videos on your phone" },
  title: 'Galeria',
  glyph: 'G',
  tagline: 'Fotografias e vídeos do telefone',
  order: 22,
  screens: { index: GalleryIndex },
  sources: [{ name: 'MediaStore do Android', url: 'https://developer.android.com/training/data-storage/shared/media', licence: 'Apache-2.0' }],
});
