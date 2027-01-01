import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import type { ScreenProps } from '@nothing/core/registry';
import { useResource } from '@nothing/core/useResource';
import { useNav } from '@nothing/core/nav';
import { Attribution, Button, Card, Chip, Chips, EmptyState, ErrorState, Field, Loading, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { isoLabel } from '@nothing/services/net/net';
import { Cover, fmt, Hero, MediaRow } from '@nothing/services/media/audioUi';
import {
  album, artist, checkLastfmKey, discography, findAlbum, findArtist, getLastfmKey, groupTypePt, lastfmSimilar, rgCover, secondaryPt, setLastfmKey, topRecordings,
  type MbGroup,
} from './musicbrainz';
import { tMusica } from './i18n';

/*
 * Páginas de artista e de álbum com dados do MusicBrainz: discografia completa, datas,
 * lista de faixas e artistas relacionados. Só informação: para ouvir, a página procura nas fontes livres da Música.
 */

/** Páginas oficiais dos artistas e do MusicBrainz abrem dentro do FDAIE. */
const open = (url: string) => { openInside(url); };
const year = (d?: string) => (d ? d.slice(0, 4) : '');
const listens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} M audições` : n >= 1e3 ? `${Math.round(n / 1e3)} mil audições` : `${n} audições`);

function GroupRows({ items, onOpen }: { items: MbGroup[]; onOpen: (g: MbGroup) => void }) {
  return (
    <View>
      {items.map((g, i) => (
        <MediaRow key={g.id} title={g.title} subtitle={[year(g.date), ...g.secondary.map(secondaryPt)].filter(Boolean).join(', ') || tMusica('mbscreens.sem_data')} last={i === items.length - 1}
          left={<Cover uri={rgCover(g.id)} seed={g.title} width={48} radius={12} />} onPress={() => onOpen(g)} />
      ))}
    </View>
  );
}

export function MbArtistScreen({ params }: ScreenProps) {
  const { go, replace } = useNav();
  const name = String(params.name ?? '');
  const [mbid, setMbid] = useState<string>(String(params.mbid ?? ''));
  const [filter, setFilter] = useState<'Album' | 'EP' | 'Single' | 'extra'>('Album');
  const [lfKey, setLfKey] = useState('');
  useEffect(() => { getLastfmKey().then(setLfKey); }, []);

  const found = useResource({ load: async () => { const a = await findArtist(name); if (!a) throw new Error(`O MusicBrainz não tem nenhum artista com o nome ${name}.`); return a; }, deps: [name], enabled: !mbid && !!name });
  useEffect(() => { if (found.data?.id) setMbid(found.data.id); }, [found.data?.id]);

  const info = useResource({ load: () => artist(mbid), deps: [mbid], enabled: !!mbid });
  const disc = useResource({ load: () => discography(mbid), deps: [mbid], enabled: !!mbid });
  const top = useResource({ load: () => topRecordings(mbid), deps: [mbid], enabled: !!mbid });
  const similar = useResource({ load: () => lastfmSimilar(info.data?.name ?? name, mbid, lfKey), deps: [mbid, lfKey], enabled: !!mbid && !!lfKey });

  const a = info.data;
  const groups = disc.data ?? [];
  const plain = (t: string) => groups.filter((g) => g.type === t && !g.secondary.length);
  const extra = groups.filter((g) => g.secondary.length > 0);
  const counts = { Album: plain('Album').length, EP: plain('EP').length, Single: plain('Single').length, extra: extra.length };
  const shown = filter === 'extra' ? extra : plain(filter);
  const reload = () => { info.reload(); disc.reload(); top.reload(); };
  const openArtist = (id: string, n: string) => replace('audio', 'mbartist', { mbid: id, name: n });
  const listen = (q: string) => go('audio', 'index', { tab: 'musica', musicaTerm: q });

  return (
    <Screen title={tMusica('mbscreens.artista')} onRefresh={reload} refreshing={info.status === 'loading' && !!a}>
      {!mbid && found.status === 'loading' && <Loading label={tMusica('mbscreens.procurar_artista_musicbrainz')} />}
      {!mbid && found.status === 'error' && <ErrorState message={tMusica('mbscreens.tente_novo', { v: found.error ?? tMusica('mbscreens.musicbrainz_nao_respondeu') })} onRetry={found.reload} />}
      {!!mbid && info.status === 'loading' && !a && <Loading label={tMusica('mbscreens.abrir_ficha_artista')} />}
      {info.status === 'error' && <ErrorState message={tMusica('mbscreens.tente_novo_daqui_pouco', { v: info.error ?? tMusica('mbscreens.musicbrainz_nao_respondeu') })} onRetry={info.reload} />}
      {a && (
        <>
          <Hero label={[a.type, a.area ?? a.country].filter(Boolean).join(', ') || tMusica('mbscreens.artista')} title={a.name}
            subtitle={[a.begin ? `Desde ${year(a.begin)}` : '', a.ended && a.end ? `até ${year(a.end)}` : '', a.genres.join(', ')].filter(Boolean).join(', ') || a.disambiguation}
            art={<Cover uri={groups[0] ? rgCover(plain('Album')[0]?.id ?? groups[0].id, 500) : undefined} seed={a.name} width={104} radius={52} />}>
            <Button label={tMusica('mbscreens.ouvir_nas_fontes_livres')} onPress={() => listen(a.name)} />
          </Hero>

          <SectionTitle>{tMusica('mbscreens.mais_ouvidas_listenbrainz')}</SectionTitle>
          {top.status === 'loading' && !top.data && <Loading label={tMusica('mbscreens.contar_audicoes')} />}
          {top.status === 'error' && <T size={14} muted>{tMusica('mbscreens.estatisticas_listenbrainz_nao_responderam')}</T>}
          {top.data && !top.data.length && <T size={14} muted>{tMusica('mbscreens.ainda_nao_ha_audicoes')}</T>}
          {!!top.data?.length && (
            <View>
              {top.data.map((t, i, arr) => (
                <MediaRow key={t.id} title={`${i + 1}. ${t.title}`} subtitle={[t.release, listens(t.listens), t.length ? fmt(t.length / 1000) : ''].filter(Boolean).join(', ')} last={i === arr.length - 1}
                  accessibilityLabel={tMusica('mbscreens.procurar_ouvir_nas_fontes', { tTitle: t.title })} onPress={() => listen(`${a.name} ${t.title}`)} />
              ))}
            </View>
          )}

          <SectionTitle>{tMusica('mbscreens.discografia')}</SectionTitle>
          {disc.status === 'loading' && !disc.data && <Loading label={tMusica('mbscreens.ler_discografia')} />}
          {disc.status === 'error' && <ErrorState message={tMusica('mbscreens.tente_novo', { v: disc.error ?? tMusica('mbscreens.musicbrainz_nao_respondeu') })} onRetry={disc.reload} />}
          {disc.data && (
            <>
              <Chips>
                {(['Album', 'EP', 'Single'] as const).map((t) => <Chip key={t} label={`${groupTypePt[t]} (${counts[t]})`} active={filter === t} onPress={() => setFilter(t)} />)}
                <Chip label={tMusica('mbscreens.ao_vivo_colectaneas', { extra: counts.extra })} active={filter === 'extra'} onPress={() => setFilter('extra')} />
              </Chips>
              {shown.length ? <GroupRows items={shown} onOpen={(g) => go('audio', 'mbalbum', { id: g.id, title: g.title })} />
                : <EmptyState title={tMusica('mbscreens.nada_nesta_categoria')} hint={tMusica('mbscreens.escolha_outra_categoria_discografia')} />}
            </>
          )}

          {a.related.length > 0 && (
            <>
              <SectionTitle>{tMusica('mbscreens.artistas_relacionados')}</SectionTitle>
              <View>
                {a.related.slice(0, 12).map((r, i, arr) => (
                  <MediaRow key={r.id} title={r.name} subtitle={r.relation} last={i === arr.length - 1} left={<Cover seed={r.name} width={40} radius={20} />} onPress={() => openArtist(r.id, r.name)} />
                ))}
              </View>
            </>
          )}

          {!!lfKey && (
            <>
              <SectionTitle>{tMusica('mbscreens.semelhantes_segundo_last_fm')}</SectionTitle>
              {similar.status === 'loading' && !similar.data && <Loading label={tMusica('mbscreens.procurar_semelhantes')} />}
              {similar.status === 'error' && <T size={14} muted>{similar.error ?? tMusica('mbscreens.last_fm_nao_respondeu')}</T>}
              {!!similar.data?.length && (
                <View>
                  {similar.data.map((s, i, arr) => (
                    <MediaRow key={s.mbid ?? s.name} title={s.name} last={i === arr.length - 1} left={<Cover seed={s.name} width={40} radius={20} />}
                      onPress={() => (s.mbid ? openArtist(s.mbid, s.name) : replace('audio', 'mbartist', { name: s.name }))} />
                  ))}
                </View>
              )}
            </>
          )}

          {a.links.length > 0 && (
            <>
              <SectionTitle>{tMusica('mbscreens.ligacoes_oficiais')}</SectionTitle>
              <View>{a.links.map((l, i, arr) => <MediaRow key={l.url} title={l.site} subtitle={l.url.replace(/^https:\/\/(www\.)?/, '').split('/')[0]} last={i === arr.length - 1} onPress={() => open(l.url)} />)}</View>
            </>
          )}

          <Button kind="ghost" label={tMusica('mbscreens.ver_musicbrainz')} onPress={() => open(`https://musicbrainz.org/artist/${a.id}`)} />
          <Attribution>{tMusica('mbscreens.dados_musicbrainz_cc0_capas', { v: lfKey ? tMusica('mbscreens.semelhantes_last_fm') : '' })}</Attribution>
        </>
      )}
    </Screen>
  );
}

export function MbAlbumScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const [id, setId] = useState(String(params.id ?? ''));
  const title = String(params.title ?? '');
  const by = params.artist ? String(params.artist) : undefined;
  const found = useResource({ load: async () => { const x = await findAlbum(title, by); if (!x) throw new Error(`O MusicBrainz não tem a ficha de ${title}.`); return x; }, deps: [title, by], enabled: !id && !!title });
  useEffect(() => { if (found.data) setId(found.data); }, [found.data]);
  const r = useResource({ load: () => album(id), deps: [id], enabled: !!id });
  const a = r.data;
  const totalMs = a?.tracks.reduce((n, d) => n + d.items.reduce((m, t) => m + (t.length ?? 0), 0), 0) ?? 0;

  return (
    <Screen title={tMusica('mbscreens.album')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!a}>
      {!id && found.status === 'loading' && <Loading label={tMusica('mbscreens.procurar_album_musicbrainz')} />}
      {!id && found.status === 'error' && <ErrorState message={tMusica('mbscreens.tente_novo', { v: found.error ?? tMusica('mbscreens.musicbrainz_nao_respondeu') })} onRetry={found.reload} />}
      {!!id && r.status === 'loading' && !a && <Loading label={tMusica('mbscreens.abrir_ficha_album')} />}
      {r.status === 'error' && <ErrorState message={tMusica('mbscreens.tente_novo_daqui_pouco', { v: r.error ?? tMusica('mbscreens.musicbrainz_nao_respondeu') })} onRetry={r.reload} />}
      {a && (
        <>
          <Hero label={[a.type ? groupTypePt[a.type]?.replace(/s$/, '') ?? a.type : 'Álbum', year(a.date)].filter(Boolean).join(', ')} title={a.title} subtitle={a.artist}
            art={<Cover uri={rgCover(a.id, 500)} seed={a.title} width={116} radius={20} />}>
            <Button label={tMusica('mbscreens.ouvir_nas_fontes_livres')} onPress={() => go('audio', 'index', { tab: 'musica', musicaTerm: `${a.artist} ${a.title}` })} />
            {!!a.artistId && <Button kind="ghost" label={tMusica('mbscreens.pagina_artista')} onPress={() => go('audio', 'mbartist', { mbid: a.artistId, name: a.artist })} />}
          </Hero>
          <Card>
            {[
              ['Lançamento', isoLabel(a.date)], ['Editora', a.label ?? ''],
              ['Faixas', String(a.tracks.reduce((n, d) => n + d.items.length, 0))], ['Duração total', totalMs ? fmt(totalMs / 1000) : ''],
            ].filter(([, v]) => v && v !== '0').map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8 }}>
                <T size={14} muted style={{ width: 110 }}>{k}</T>
                <T size={15} style={{ flex: 1 }}>{v}</T>
              </View>
            ))}
          </Card>
          {!a.tracks.length && <EmptyState title={tMusica('mbscreens.sem_lista_faixas')} hint={tMusica('mbscreens.musicbrainz_ainda_nao_tem')} />}
          {a.tracks.map((d) => (
            <View key={d.disc}>
              <SectionTitle>{a.tracks.length > 1 ? tMusica('mbscreens.disco', { disc: d.disc }) : tMusica('mbscreens.faixas')}</SectionTitle>
              {d.items.map((t, i) => (
                <MediaRow key={t.id} title={`${t.position}. ${t.title}`} subtitle={[t.artist && t.artist !== a.artist ? t.artist : '', t.length ? fmt(t.length / 1000) : ''].filter(Boolean).join(', ') || undefined}
                  last={i === d.items.length - 1} accessibilityLabel={tMusica('mbscreens.procurar_ouvir_nas_fontes', { tTitle: t.title })}
                  onPress={() => go('audio', 'index', { tab: 'musica', musicaTerm: `${a.artist} ${t.title}` })} />
              ))}
            </View>
          ))}
          <Button kind="ghost" label={tMusica('mbscreens.ver_musicbrainz')} onPress={() => open(`https://musicbrainz.org/release-group/${a.id}`)} />
          <Attribution>{tMusica('mbscreens.dados_musicbrainz_cc0_capa')}</Attribution>
        </>
      )}
    </Screen>
  );
}

/** Campo opcional da chave do Last.fm, para as definições da Música. */
export function LastfmKeyCard() {
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { getLastfmKey().then((k) => { setKey(k); setSaved(k); }); }, []);
  const check = async () => {
    setBusy(true); setMsg('');
    try {
      if (key.trim()) await checkLastfmKey(key);
      await setLastfmKey(key);
      setSaved(key.trim());
      setMsg(key.trim() ? 'Chave válida e guardada. As páginas de artista já mostram artistas semelhantes.' : 'Chave apagada.');
    } catch (e: any) {
      setMsg(`${e?.message ?? 'Não foi possível confirmar a chave.'} Confirme que copiou a chave de API (API key) da sua conta.`);
    } finally { setBusy(false); }
  };
  return (
    <>
      <SectionTitle>{tMusica('mbscreens.last_fm_opcional')}</SectionTitle>
      <T size={14} muted>{tMusica('mbscreens.chave_gratuita_last_fm')}</T>
      <Field value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} placeholder={tMusica('mbscreens.chave_api_last_fm')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={busy ? tMusica('mbscreens.confirmar') : key.trim() ? tMusica('mbscreens.confirmar_guardar') : tMusica('mbscreens.apagar_chave')} disabled={busy || key.trim() === saved} onPress={check} />
        <Button kind="ghost" label={tMusica('mbscreens.pedir_chave_last_fm')} onPress={() => open('https://www.last.fm/api/account/create')} />
      </View>
      {!!msg && <T size={14} muted>{msg}</T>}
    </>
  );
}
