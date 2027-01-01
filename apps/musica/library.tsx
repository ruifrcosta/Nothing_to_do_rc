import { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { useResource } from '@nothing/core/useResource';
import { useTheme } from '@nothing/core/theme';
import { getListenHistory, usePlayer, usePlayerState, type Track } from '@nothing/core/player';
import { Attribution, Button, Chip, Chips, Dot, EmptyState, ErrorState, Field, IconButton, Loading, Screen, SectionTitle, Sheet, SourceNote, T } from '@nothing/ui/componentes';
import { useExternalApp } from '@nothing/services/ExternalAppSheet';
import { LastfmKeyCard } from './mbScreens';
import { Cover, fmt, Hero, MediaRow, NowDot, PlayButton } from '@nothing/services/media/audioUi';
import { download, exportToMusic, removeDownload, useDownloads, withLocal } from './downloads';
import { canDownload, distinctRecent } from '@nothing/core/playerLogic';
import { deezerAlbum, deezerArtist, deezerChart, deezerChartKey, fullTrackQuery, getJamendoKey, jamendo, SAMPLE_LABEL, savedJamendoKey, setJamendoKey, type DzCard } from './sources';
import { tMusica } from './i18n';

/*
 * A minha música: favoritas, listas próprias e ouvidas recentemente, tudo guardado no telefone.
 * Também os ecrãs dos tops do Deezer (amostras de 30 segundos) e as definições da Música.
 */

export type Playlist = { id: string; name: string; tracks: Track[]; at: number };
type Library = { favs: Track[]; lists: Playlist[]; ready: boolean };

let lib: Library = { favs: [], lists: [], ready: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let loading: Promise<void> | null = null;
function ensure() {
  if (!loading) {
    loading = Promise.all([load<Track[]>('audio:favs', []), load<Playlist[]>('audio:playlists', [])]).then(([favs, lists]) => {
      lib = { favs: Array.isArray(favs) ? favs : [], lists: Array.isArray(lists) ? lists : [], ready: true };
      emit();
    }).catch(() => { lib = { ...lib, ready: true }; emit(); });
  }
}
const set = (next: Partial<Library>) => {
  lib = { ...lib, ...next };
  if (next.favs) save('audio:favs', lib.favs);
  if (next.lists) save('audio:playlists', lib.lists);
  emit();
};

export function useLibrary() {
  useEffect(ensure, []);
  const state = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => lib, () => lib);
  return {
    ...state,
    isFav: (id: string) => state.favs.some((t) => t.id === id),
    toggleFav: (t: Track) => set({ favs: state.favs.some((x) => x.id === t.id) ? state.favs.filter((x) => x.id !== t.id) : [t, ...state.favs].slice(0, 500) }),
    createList: (name: string, first?: Track): Playlist => {
      const p: Playlist = { id: `pl${Date.now()}`, name: name.trim() || 'Lista nova', tracks: first ? [first] : [], at: Date.now() };
      set({ lists: [p, ...lib.lists] });
      return p;
    },
    addTo: (listId: string, t: Track) => set({ lists: lib.lists.map((p) => (p.id === listId && !p.tracks.some((x) => x.id === t.id) ? { ...p, tracks: [...p.tracks, t], at: Date.now() } : p)) }),
    removeFrom: (listId: string, trackId: string) => set({ lists: lib.lists.map((p) => (p.id === listId ? { ...p, tracks: p.tracks.filter((x) => x.id !== trackId) } : p)) }),
    renameList: (listId: string, name: string) => set({ lists: lib.lists.map((p) => (p.id === listId ? { ...p, name: name.trim() || p.name } : p)) }),
    deleteList: (listId: string) => set({ lists: lib.lists.filter((p) => p.id !== listId) }),
  };
}

function DotsGlyph() {
  const { theme } = useTheme();
  return <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.ink }} />)}</View>;
}

/** Rádio a partir de uma faixa; catalogo.tsx regista a função (evita importações circulares). */
type Radio = (player: ReturnType<typeof usePlayerState>, t: Track) => void;
let radioFrom: Radio | null = null;
export function setRadioStarter(fn: Radio) { radioFrom = fn; }

/** Folha de acções de uma faixa: favorita, juntar a uma lista, procurar a faixa completa (amostras). */
export function TrackActions({ track, onClose, listId, inQueue }: { track: Track | null; onClose: () => void; listId?: string; inQueue?: boolean }) {
  const L = useLibrary();
  const D = useDownloads();
  const player = usePlayer();
  const { go } = useNav();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const t = track;
  const close = () => { setNaming(false); setName(''); setMsg(''); onClose(); };
  const isCurrent = !!t && player.track?.id === t.id;
  const fetchIt = (x: Track) => {
    setMsg('A transferir. Pode fechar esta folha.');
    download(x).then(() => setMsg('')).catch((e: any) => setMsg(e?.message ?? 'A transferência falhou. Tente de novo.'));
  };
  return (
    <Sheet visible={!!t} onClose={close}>
      {!!t && (
        <>
          <Dot size={22} numberOfLines={2}>{t.title}</Dot>
          <T size={14} muted numberOfLines={2}>{t.subtitle}</T>
          <View>
            <MediaRow title={L.isFav(t.id) ? tMusica('library.tirar_favoritas') : tMusica('library.guardar_nas_favoritas')} onPress={() => { L.toggleFav(t); close(); }} />
            {!isCurrent && !inQueue && <MediaRow title={tMusica('library.tocar_seguir')} subtitle={player.track ? tMusica('library.depois_faixa_esta_tocar') : undefined} onPress={() => { player.playNext(withLocal([t])[0]); close(); }} />}
            {!isCurrent && !inQueue && !!player.track && <MediaRow title={tMusica('library.juntar_ao_fim_fila')} onPress={() => { player.addToQueue(withLocal([t])[0]); close(); }} />}
            {!!radioFrom && !t.id.startsWith('dz:') && t.kind === 'track' && <MediaRow title={tMusica('library.radio_partir_desta_faixa')} subtitle={tMusica('library.mais_mesmo_artista_mesmo')} onPress={() => { close(); radioFrom?.(player, t); go('audio', 'player'); }} />}
            {D.has(t.id) ? (
              <>
                <MediaRow title={tMusica('library.exportar_pasta_musica')} subtitle={tMusica('library.copia_numa_pasta_telefone')} onPress={() => { setMsg('A exportar.'); exportToMusic(t.id).then(() => setMsg('Cópia guardada na pasta escolhida.')).catch((e: any) => setMsg(e?.message ?? 'Não foi possível exportar.')); }} />
                <MediaRow title={tMusica('library.apagar_telefone')} subtitle={tMusica('library.tira_faixa_transferida')} onPress={() => { removeDownload(t.id); close(); }} />
              </>
            ) : canDownload(t) ? <MediaRow title={D.progress(t.id) !== undefined ? tMusica('library.transferir', { D: D.progress(t.id) }) : tMusica('library.transferir_ouvir_sem_rede')} subtitle={t.licence ? tMusica('library.pode_guardar_telefone', { licence: t.licence }) : tMusica('library.licenca_livre_pode_guardar')} onPress={() => fetchIt(t)} />
              : !!t.licence && <MediaRow title={tMusica('library.so_ouvir')} subtitle={tMusica('library.licenca_nao_deixa_guardar', { licence: t.licence })} />}
            {!!t.attribution && <T size={13} muted>{t.attribution}</T>}
            {t.id.startsWith('au:') && !!t.artistId && <MediaRow title={tMusica('library.ver', { subtitle: t.subtitle })} subtitle={tMusica('library.faixas_artista_audius')} onPress={() => { close(); go('audio', 'artist', { id: t.artistId, name: t.subtitle }); }} />}
            {t.id.startsWith('dz:') && (
              <MediaRow title={tMusica('library.procurar_faixa_completa_numa')} subtitle={tMusica('library.audius_jamendo_musica_publicada')} onPress={() => { close(); go('audio', 'index', { tab: 'musica', musicaTerm: fullTrackQuery(t) }); }} />
            )}
            {!!listId && <MediaRow title={tMusica('library.tirar_desta_lista')} onPress={() => { L.removeFrom(listId, t.id); close(); }} />}
            <MediaRow title={tMusica('library.juntar_lista_nova')} onPress={() => setNaming(true)} last={!L.lists.length} />
            {L.lists.filter((p) => p.id !== listId).map((p, i, arr) => (
              <MediaRow key={p.id} title={tMusica('library.juntar', { pName: p.name })} subtitle={`${p.tracks.length} faixas`} last={i === arr.length - 1} onPress={() => { L.addTo(p.id, t); close(); }} />
            ))}
          </View>
          {!!msg && <T size={14} muted>{msg}</T>}
          {naming && (
            <View style={{ gap: 8 }}>
              <Field value={name} onChangeText={setName} placeholder={tMusica('library.nome_lista')} autoFocus onSubmitEditing={() => { L.createList(name, t); close(); }} />
              <Button kind="accent" label={tMusica('library.criar_lista')} onPress={() => { L.createList(name, t); close(); }} />
            </View>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Artista, licença e estado no telefone, numa linha. */
function rowSubtitle(t: Track, saved: boolean, progress?: number) {
  const parts = [t.subtitle];
  if (t.licence && !/creative commons|domínio público|amostra/i.test(t.subtitle)) parts.push(t.licence);
  if (saved) parts.push('no telefone');
  else if (progress !== undefined) parts.push(`a transferir ${progress}%`);
  return parts.join(', ');
}

/** Lista de faixas com capa, artista e duração; toque longo ou o botão de três pontos abre as acções. */
export function TrackRows({ tracks, numbered, listId }: { tracks: Track[]; numbered?: boolean; listId?: string }) {
  const player = usePlayerState();
  const D = useDownloads();
  const [menu, setMenu] = useState<Track | null>(null);
  return (
    <View>
      {tracks.map((t, i) => {
        const now = player.track?.id === t.id;
        const dur = (t as { duration?: number }).duration;
        const saved = D.has(t.id);
        return (
          <MediaRow key={`${t.id}-${i}`} title={t.title} subtitle={rowSubtitle(t, saved, D.progress(t.id))} active={now} last={i === tracks.length - 1}
            left={(
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {numbered && <T size={13} muted style={{ width: 20, textAlign: 'right' }}>{`${i + 1}`}</T>}
                <Cover uri={t.artwork} seed={t.title} width={48} radius={12} />
              </View>
            )}
            right={(
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {now ? <NowDot /> : dur ? <T size={13} muted>{fmt(dur)}</T> : null}
                <IconButton label={tMusica('library.mais_opcoes', { tTitle: t.title })} onPress={() => setMenu(t)} size={40}><DotsGlyph /></IconButton>
              </View>
            )}
            onPress={() => player.playQueue(withLocal(tracks), i)} onLongPress={() => setMenu(t)} />
        );
      })}
      <TrackActions track={menu} onClose={() => setMenu(null)} listId={listId} />
    </View>
  );
}

function CardRows({ items, onOpen }: { items: DzCard[]; onOpen: (c: DzCard) => void }) {
  return (
    <View>
      {items.map((c, i) => (
        <MediaRow key={c.id} title={c.title} subtitle={c.subtitle} last={i === items.length - 1} left={<Cover uri={c.artwork} seed={c.title} width={48} radius={12} />} onPress={() => onOpen(c)} />
      ))}
    </View>
  );
}

// ---- Biblioteca

type LibTab = 'favoritas' | 'listas' | 'transferidas' | 'historico';
const LIB_TABS: { id: LibTab; label: string }[] = [
  { id: 'favoritas', get label() { return tMusica('library.favoritas'); } }, { id: 'listas', get label() { return tMusica('library.listas'); } }, { id: 'transferidas', get label() { return tMusica('library.telefone_2'); } }, { id: 'historico', get label() { return tMusica('library.historico'); } },
];
const mb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

/** Conteúdo da Biblioteca: favoritas, listas próprias, faixas transferidas e histórico. Tudo fica no telefone. */
export function LibraryBody() {
  const L = useLibrary();
  const D = useDownloads();
  const { go } = useNav();
  const player = usePlayerState();
  const [tab, setTab] = useRouteState<LibTab>('libTab', 'favoritas');
  const [recent, setRecent] = useState<Track[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  useEffect(() => { getListenHistory().then((h) => setRecent(distinctRecent(h, 'track', 50))).catch(() => {}); }, [player.track?.id]);
  const create = () => { const p = L.createList(name); setNaming(false); setName(''); go('audio', 'lista', { id: p.id }); };
  const counts: Record<LibTab, number> = { favoritas: L.favs.length, listas: L.lists.length, transferidas: D.items.length, historico: recent.length };
  return (
    <>
      <Chips>{LIB_TABS.map((x) => <Chip key={x.id} label={counts[x.id] ? `${x.label} ${counts[x.id]}` : x.label} active={tab === x.id} onPress={() => setTab(x.id)} />)}</Chips>
      {!L.ready && <Loading />}
      {L.ready && tab === 'favoritas' && (L.favs.length ? (
        <>
          <SectionTitle action={<Button kind="ghost" label={tMusica('library.tocar_tudo')} onPress={() => { player.playQueue(withLocal(L.favs), 0); go('audio', 'player'); }} />}>{tMusica('library.favoritas')}</SectionTitle>
          <TrackRows tracks={L.favs} />
        </>
      ) : <EmptyState title={tMusica('library.ainda_sem_favoritas')} hint={tMusica('library.leitor_toque_circulo_ao')} />)}
      {L.ready && tab === 'listas' && (
        <>
          <SectionTitle action={<Button kind="ghost" label={tMusica('library.lista_nova')} onPress={() => setNaming(true)} />}>{tMusica('library.suas_listas')}</SectionTitle>
          {naming && (
            <View style={{ gap: 8 }}>
              <Field value={name} onChangeText={setName} placeholder={tMusica('library.nome_lista')} autoFocus onSubmitEditing={create} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button kind="accent" label={tMusica('library.criar')} onPress={create} />
                <Button kind="ghost" label={tMusica('library.cancelar')} onPress={() => { setNaming(false); setName(''); }} />
              </View>
            </View>
          )}
          {L.lists.length ? (
            <View>
              {L.lists.map((p, i) => (
                <MediaRow key={p.id} title={p.name} subtitle={`${p.tracks.length} faixas`} last={i === L.lists.length - 1}
                  left={<Cover uri={p.tracks[0]?.artwork} seed={p.name} width={48} radius={12} />} onPress={() => go('audio', 'lista', { id: p.id })} />
              ))}
            </View>
          ) : !naming && <EmptyState title={tMusica('library.ainda_sem_listas')} hint={tMusica('library.crie_lista_junte_faixas')} action={{ get label() { return tMusica('library.criar_lista'); }, onPress: () => setNaming(true) }} />}
        </>
      )}
      {L.ready && tab === 'transferidas' && (D.items.length ? (
        <>
          <SectionTitle action={<Button kind="ghost" label={tMusica('library.tocar_tudo')} onPress={() => { player.playQueue(withLocal(D.items.map((d) => d.track)), 0); go('audio', 'player'); }} />}>
            {D.totalBytes ? tMusica('library.telefone', { v: mb(D.totalBytes) }) : tMusica('library.telefone_2')}
          </SectionTitle>
          <Button kind="ghost" label={tMusica('library.gerir_transferencias_espaco')} onPress={() => go('audio', 'transferencias')} />
          <TrackRows tracks={D.items.map((d) => d.track)} />
        </>
      ) : <EmptyState title={tMusica('library.nada_transferido')} hint={tMusica('library.faixas_licenca_livre_creative')} action={{ get label() { return tMusica('library.abrir_transferencias'); }, onPress: () => go('audio', 'transferencias') }} />)}
      {L.ready && tab === 'historico' && (recent.length ? (
        <>
          <SectionTitle>{tMusica('library.ouvidas_recentemente')}</SectionTitle>
          <TrackRows tracks={recent} />
        </>
      ) : <EmptyState title={tMusica('library.nada_ouvido_ainda')} hint={tMusica('library.faixas_ouvir_aparecem_aqui')} />)}
      <Attribution>{tMusica('library.guardado_apenas_neste_telefone')}</Attribution>
    </>
  );
}

export function LibraryScreen() {
  return <Screen title={tMusica('library.biblioteca')}><LibraryBody /></Screen>;
}

export function PlaylistLocalScreen({ params }: ScreenProps) {
  const L = useLibrary();
  const { back, go } = useNav();
  const player = usePlayer();
  const p = L.lists.find((x) => x.id === params.id);
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState('');
  if (!L.ready) return <Screen title={tMusica('library.lista')}><Loading /></Screen>;
  if (!p) return <Screen title={tMusica('library.lista')}><EmptyState title={tMusica('library.lista_nao_encontrada')} hint={tMusica('library.esta_lista_foi_apagada')} action={{ get label() { return tMusica('library.voltar'); }, onPress: back }} /></Screen>;
  return (
    <Screen title={tMusica('library.lista')}>
      <Hero label={`${p.tracks.length} faixas`} title={p.name} art={<Cover uri={p.tracks[0]?.artwork} seed={p.name} width={112} radius={20} />}>
        {p.tracks.length > 0 && <PlayButton playing={false} label={tMusica('library.tocar_lista')} onPress={() => { player.playQueue(withLocal(p.tracks), 0); go('audio', 'player'); }} />}
        <Button kind="ghost" label={tMusica('library.mudar_nome')} onPress={() => { setName(p.name); setRenaming(true); }} />
        {confirm ? <Button kind="accent" label={tMusica('library.confirmar_apagar')} onPress={() => { L.deleteList(p.id); back(); }} />
          : <Button kind="ghost" label={tMusica('library.apagar_lista')} onPress={() => setConfirm(true)} />}
      </Hero>
      {renaming && (
        <View style={{ gap: 8 }}>
          <Field value={name} onChangeText={setName} placeholder={tMusica('library.nome_lista')} autoFocus />
          <Button kind="accent" label={tMusica('library.guardar_nome')} onPress={() => { L.renameList(p.id, name); setRenaming(false); }} />
        </View>
      )}
      {p.tracks.length ? <TrackRows tracks={p.tracks} numbered listId={p.id} /> : <EmptyState title={tMusica('library.lista_vazia')} hint={tMusica('library.junte_faixas_partir_tres')} />}
    </Screen>
  );
}

// ---- Deezer

export function TopsScreen() {
  const { go } = useNav();
  const r = useResource({ load: deezerChart, cacheUrl: deezerChartKey });
  return (
    <Screen title={tMusica('library.tops_momento')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      <T size={14} muted>{tMusica('library.faixas_deezer_tocam_como', { SAMPLE_LABEL: SAMPLE_LABEL().toLowerCase() })}</T>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={tMusica('library.carregar_tops')} />}
      {r.status === 'error' && <ErrorState message={tMusica('library.tente_novo', { v: r.error ?? tMusica('library.deezer_nao_respondeu') })} onRetry={r.reload} />}
      {r.data && (
        <>
          <SectionTitle>{tMusica('library.faixas')}</SectionTitle>
          {r.data.tracks.length ? <TrackRows tracks={r.data.tracks} numbered /> : <T size={14} muted>{tMusica('library.sem_faixas_momento')}</T>}
          <SectionTitle>{tMusica('library.albuns')}</SectionTitle>
          <CardRows items={r.data.albums} onOpen={(c) => go('audio', 'dzalbum', { id: c.id, title: c.title })} />
          <SectionTitle>{tMusica('library.artistas')}</SectionTitle>
          <CardRows items={r.data.artists} onOpen={(c) => go('audio', 'dzartist', { id: c.id, name: c.title })} />
        </>
      )}
      <Attribution>{tMusica('library.dados_amostras_deezer')}</Attribution>
    </Screen>
  );
}

export function DzArtistScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const id = String(params.id ?? '');
  const r = useResource({ load: () => deezerArtist(id), deps: [id], enabled: !!id });
  return (
    <Screen title={tMusica('library.artista')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {r.status === 'loading' && !r.data && <Loading label={tMusica('library.abrir_artista')} />}
      {r.status === 'error' && <ErrorState message={tMusica('library.tente_novo', { v: r.error ?? tMusica('library.deezer_nao_respondeu') })} onRetry={r.reload} />}
      {r.data && (
        <>
          <Hero label={tMusica('library.artista')} title={r.data.name} subtitle={SAMPLE_LABEL()} art={<Cover uri={r.data.artwork} seed={r.data.name} width={112} radius={56} />}>
            <Button kind="ghost" label={tMusica('library.procurar_fontes_livres')} onPress={() => go('audio', 'index', { tab: 'musica', musicaTerm: r.data!.name })} />
            <Button kind="ghost" label={tMusica('library.discografia_completa')} onPress={() => go('audio', 'mbartist', { name: r.data!.name })} />
            {!!r.data.link && <Button kind="ghost" label={tMusica('library.ver_pagina_deezer')} onPress={() => openExternal({ appId: 'none', webUrl: r.data!.link! })} />}
          </Hero>
          <SectionTitle>{tMusica('library.mais_ouvidas')}</SectionTitle>
          {r.data.top.length ? <TrackRows tracks={r.data.top} numbered /> : <T size={14} muted>{tMusica('library.sem_amostras_disponiveis')}</T>}
          {r.data.albums.length > 0 && (
            <>
              <SectionTitle>{tMusica('library.albuns_mais_recentes_primeiro')}</SectionTitle>
              <CardRows items={r.data.albums} onOpen={(c) => go('audio', 'dzalbum', { id: c.id, title: c.title })} />
            </>
          )}
          <Attribution>{tMusica('library.dados_amostras_deezer')}</Attribution>
        </>
      )}
    </Screen>
  );
}

export function DzAlbumScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const id = String(params.id ?? '');
  const r = useResource({ load: () => deezerAlbum(id), deps: [id], enabled: !!id });
  return (
    <Screen title={tMusica('library.album')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {r.status === 'loading' && !r.data && <Loading label={tMusica('library.abrir_album')} />}
      {r.status === 'error' && <ErrorState message={tMusica('library.tente_novo', { v: r.error ?? tMusica('library.deezer_nao_respondeu') })} onRetry={r.reload} />}
      {r.data && (
        <>
          <Hero label={[r.data.year, SAMPLE_LABEL()].filter(Boolean).join(', ')} title={r.data.title} subtitle={r.data.artist} art={<Cover uri={r.data.artwork} seed={r.data.title} width={112} radius={20} />}>
            <Button kind="ghost" label={tMusica('library.ficha_completa')} onPress={() => go('audio', 'mbalbum', { title: r.data!.title, artist: r.data!.artist })} />
            {!!r.data.link && <Button kind="ghost" label={tMusica('library.ver_pagina_deezer')} onPress={() => openExternal({ appId: 'none', webUrl: r.data!.link! })} />}
          </Hero>
          {r.data.tracks.length ? <TrackRows tracks={r.data.tracks} numbered /> : <EmptyState title={tMusica('library.sem_amostras')} hint={tMusica('library.este_album_nao_tem')} />}
          <Attribution>{tMusica('library.dados_amostras_deezer')}</Attribution>
        </>
      )}
    </Screen>
  );
}

// ---- definições

export function AudioSettingsScreen() {
  const openExternal = useExternalApp();
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { savedJamendoKey().then((k) => { setKey(k); setSaved(k); }); }, []);
  const check = async () => {
    setBusy(true); setMsg('');
    try {
      await jamendo({}, key.trim());
      await setJamendoKey(key);
      setSaved(key.trim());
      setMsg('Chave válida e guardada. O Jamendo já aparece na Música.');
    } catch (e: any) {
      setMsg(`${e?.message ?? 'Não foi possível confirmar a chave.'} Confirme que copiou o identificador de cliente (client_id).`);
    } finally { setBusy(false); }
  };
  const remove = async () => { await setJamendoKey(''); setKey(''); setSaved(''); setMsg(await getJamendoKey() ? 'Chave apagada. Fica a chave da própria app.' : 'Chave apagada do telefone.'); };
  return (
    <Screen title={tMusica('library.definicoes')} subtitle={tMusica('library.musica')}>
      <SectionTitle>{tMusica('library.jamendo_opcional')}</SectionTitle>
      <T size={14} muted>{tMusica('library.jamendo_tem_musica_completa')}</T>
      <Field value={key} onChangeText={setKey} placeholder={tMusica('library.identificador_cliente_jamendo')} autoCapitalize="none" autoCorrect={false} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={busy ? tMusica('library.confirmar') : tMusica('library.confirmar_guardar')} disabled={!key.trim() || busy} onPress={check} />
        {!!saved && <Button kind="ghost" label={tMusica('library.apagar_chave')} onPress={remove} />}
        <Button kind="ghost" label={tMusica('library.pedir_chave_jamendo')} onPress={() => openExternal({ appId: 'none', webUrl: 'https://devportal.jamendo.com/' })} />
      </View>
      {!!msg && <T size={14} muted>{msg}</T>}
      <LastfmKeyCard />
    </Screen>
  );
}
