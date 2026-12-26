import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { TV_CHANNELS } from '../../data/offline';
import { Attribution, Button, Card, Chip, Chips, DotArt, Dot, ErrorState, Field, Loading, Row, Screen, SourceNote, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';

// Filmes: Internet Archive, só itens marcados como domínio público ou Creative Commons.
const IA = 'https://archive.org';
type IADoc = { identifier: string; title: string; year?: string; licenseurl?: string };
const filmsUrl = (term = '') =>
  `${IA}/advancedsearch.php?${qs({
    q: `collection:(feature_films) AND mediatype:(movies) AND (licenseurl:*publicdomain* OR licenseurl:*creativecommons*)${term ? ` AND title:(${term.replace(/[()":]/g, ' ')})` : ''}`,
    'fl[]': 'identifier', rows: 30, output: 'json', 'sort[]': 'downloads desc',
  })}&fl[]=title&fl[]=year&fl[]=licenseurl`;

async function searchFilms(term = ''): Promise<IADoc[]> {
  const res = await getJson<{ response: { docs: IADoc[] } }>(filmsUrl(term), { ttlMs: 60 * 60000 });
  return res.response.docs.map((d) => ({ ...d, title: d.title ?? d.identifier }));
}

async function filmSource(id: string): Promise<{ uri: string; title: string; description: string; licence: string }> {
  const meta = await getJson<{ files: { name: string; format: string }[]; metadata: any }>(`${IA}/metadata/${encodeURIComponent(id)}`, { ttlMs: 24 * 3600000 });
  const file = meta.files.find((f) => /h\.264|mpeg4/i.test(f.format) && f.name.endsWith('.mp4')) ?? meta.files.find((f) => f.name.endsWith('.mp4'));
  if (!file) throw new Error('Este filme não tem versão MP4 para reproduzir aqui.');
  const desc = String(Array.isArray(meta.metadata.description) ? meta.metadata.description[0] : meta.metadata.description ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return { uri: `${IA}/download/${encodeURIComponent(id)}/${encodeURIComponent(file.name)}`, title: String(meta.metadata.title ?? id), description: desc.slice(0, 600), licence: String(meta.metadata.licenseurl ?? 'Ver página do item') };
}

// Séries: TVmaze, licença CC BY-SA, pelo menos 20 pedidos por 10 s.
type Show = { id: number; name: string; genres: string[]; premiered?: string; summary?: string; image?: { medium: string }; officialSite?: string; url: string; network?: { name: string }; webChannel?: { name: string } };
const showsUrl = (q: string) => `https://api.tvmaze.com/search/shows?${qs({ q })}`;
const strip = (h?: string) => (h ?? '').replace(/<[^>]+>/g, '').trim();

async function searchShows(q: string): Promise<Show[]> {
  return (await getJson<{ show: Show }[]>(showsUrl(q), { ttlMs: 60 * 60000 })).map((x) => x.show);
}

const TABS = ['Filmes', 'Séries', 'Canais de TV'] as const;

function StreamingHome() {
  const { go } = useNav();
  const openExternal = useExternalApp();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Filmes');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const films = useResource({ load: () => searchFilms(term), cacheUrl: filmsUrl(term), deps: [term], enabled: tab === 'Filmes' });
  const shows = useResource({ load: () => searchShows(term || 'drama'), cacheUrl: showsUrl(term || 'drama'), deps: [term], enabled: tab === 'Séries' });

  return (
    <Screen title="Streaming">
      <Chips>{TABS.map((t) => <Chip key={t} label={t} active={t === tab} onPress={() => setTab(t)} />)}</Chips>
      {tab !== 'Canais de TV' && (
        <Field placeholder={tab === 'Filmes' ? 'Procurar filme clássico' : 'Procurar série'} value={q} onChangeText={setQ} onSubmitEditing={() => setTerm(q.trim())} returnKeyType="search" />
      )}

      {tab === 'Filmes' && (
        <>
          <SourceNote source={films.source} error={films.error} onRetry={films.reload} />
          {films.status === 'loading' && <Loading label="A abrir o arquivo" />}
          {films.status === 'error' && <ErrorState message={films.error ?? ''} onRetry={films.reload} />}
          {films.data?.map((f) => (
            <Row key={f.identifier} left={<DotArt seed={f.title} size={48} />} title={f.title} subtitle={[f.year, /publicdomain/.test(f.licenseurl ?? '') ? 'Domínio público' : 'Creative Commons'].filter(Boolean).join(', ')}
              onPress={() => go('streaming', 'film', { id: f.identifier })} />
          ))}
          <Attribution>Filmes: Internet Archive, apenas itens com licença de domínio público ou Creative Commons.</Attribution>
        </>
      )}

      {tab === 'Séries' && (
        <>
          <SourceNote source={shows.source} error={shows.error} onRetry={shows.reload} />
          {shows.status === 'loading' && <Loading />}
          {shows.status === 'error' && <ErrorState message={shows.error ?? ''} onRetry={shows.reload} />}
          {shows.data?.map((s) => (
            <Row key={s.id} left={<Poster uri={s.image?.medium} seed={s.name} />} title={s.name} subtitle={[s.genres.slice(0, 2).join(', '), s.network?.name ?? s.webChannel?.name].filter(Boolean).join(', ')}
              onPress={() => go('streaming', 'show', { show: s })} />
          ))}
          <Attribution>Informação de séries: TVmaze, licença CC BY-SA. O NOTHING mostra onde a série passa e abre o serviço oficial.</Attribution>
        </>
      )}

      {tab === 'Canais de TV' && (
        <>
          <T size={14} muted>Canais que transmitem em directo de forma gratuita nos seus sites e canais oficiais.</T>
          {TV_CHANNELS.map((c) => (
            <Row key={c.id} left={<DotArt seed={c.name} size={44} dots={5} />} title={c.name} subtitle={`Directo, ${c.lang}`}
              right={<T size={13} weight="600">Ver</T>}
              onPress={() => c.youtube
                ? openExternal({ appId: 'youtube', deepLink: `youtube://www.youtube.com/${c.youtube}/live`, androidDeepLink: `https://www.youtube.com/${c.youtube}/live`, webUrl: c.web, alternative: { label: 'Abrir no YouTube pelo navegador', run: () => openExternal({ appId: 'none', webUrl: `https://www.youtube.com/${c.youtube}/live` }) } })
                : openExternal({ appId: 'none', webUrl: c.web })} />
          ))}
        </>
      )}
    </Screen>
  );
}

function Poster({ uri, seed }: { uri?: string; seed: string }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return <DotArt seed={seed} size={48} />;
  return <Image source={{ uri: uri.replace('http://', 'https://') }} onError={() => setFailed(true)} style={{ width: 48, height: 68, borderRadius: 10 }} accessibilityIgnoresInvertColors />;
}

function FilmScreen({ params }: ScreenProps) {
  const r = useResource({ load: () => filmSource(params.id), deps: [params.id] });
  const openExternal = useExternalApp();
  return (
    <Screen title="Filme">
      {r.status === 'loading' && <Loading label="A preparar o filme" />}
      {r.status === 'error' && (
        <ErrorState message={r.error ?? ''} onRetry={r.reload}>
          <Button kind="ghost" label="Abrir no Internet Archive" onPress={() => openExternal({ appId: 'none', webUrl: `${IA}/details/${params.id}` })} />
        </ErrorState>
      )}
      {r.data && <Film data={r.data} id={params.id} />}
    </Screen>
  );
}

function Film({ data, id }: { data: { uri: string; title: string; description: string; licence: string }; id: string }) {
  const player = useVideoPlayer(data.uri);
  const openExternal = useExternalApp();
  return (
    <>
      <View style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: '#000', aspectRatio: 16 / 9 }}>
        <VideoView player={player} style={{ flex: 1 }} nativeControls allowsPictureInPicture />
      </View>
      <Dot size={26}>{data.title}</Dot>
      {!!data.description && <T muted>{data.description}</T>}
      <T size={13} muted>Licença: {data.licence}</T>
      <Button kind="ghost" label="Página do filme no Internet Archive" onPress={() => openExternal({ appId: 'none', webUrl: `${IA}/details/${id}` })} />
    </>
  );
}

function ShowScreen({ params }: ScreenProps) {
  const s: Show = params.show;
  const { theme } = useTheme();
  const openExternal = useExternalApp();
  const where = s.webChannel?.name ?? s.network?.name;
  return (
    <Screen title={s.name}>
      <Card>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Poster uri={s.image?.medium} seed={s.name} />
          <View style={{ flex: 1, gap: 4 }}>
            <Dot size={22}>{s.name}</Dot>
            <T size={13} muted>{[s.premiered?.slice(0, 4), s.genres.join(', ')].filter(Boolean).join(', ')}</T>
            {where && <T size={14} style={{ color: theme.accent }}>Disponível em {where}</T>}
          </View>
        </View>
        {!!strip(s.summary) && <T style={{ marginTop: 14 }}>{strip(s.summary)}</T>}
      </Card>
      {s.officialSite && <Button label={`Ver no site oficial${where ? ` (${where})` : ''}`} onPress={() => openExternal({ appId: 'none', webUrl: s.officialSite! })} />}
      <Button kind="ghost" label="Ficha no TVmaze" onPress={() => openExternal({ appId: 'none', webUrl: s.url })} />
      <Attribution>Dados: TVmaze, CC BY-SA.</Attribution>
    </Screen>
  );
}

registerModule({
  id: 'streaming',
  title: 'Streaming',
  glyph: 'S',
  tagline: 'Filmes livres, séries e TV em directo',
  order: 2,
  screens: { index: StreamingHome, film: FilmScreen, show: ShowScreen },
  search: async (q) => {
    const [shows, films] = await Promise.allSettled([searchShows(q), searchFilms(q)]);
    return [
      ...(films.status === 'fulfilled' ? films.value.slice(0, 3).map((f) => ({ id: f.identifier, moduleId: 'streaming', title: f.title, subtitle: 'Filme, domínio público', screen: 'film', params: { id: f.identifier } })) : []),
      ...(shows.status === 'fulfilled' ? shows.value.slice(0, 3).map((s) => ({ id: `show-${s.id}`, moduleId: 'streaming', title: s.name, subtitle: 'Série', screen: 'show', params: { show: s } })) : []),
    ];
  },
  sources: [
    { name: 'Internet Archive', url: 'https://archive.org/developers/', licence: 'Sem chave; filtro por domínio público e Creative Commons' },
    { name: 'TVmaze', url: 'https://www.tvmaze.com/api', licence: 'Sem chave; CC BY-SA; >= 20 pedidos/10 s' },
  ],
});
