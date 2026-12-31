import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useResource } from '@nothing/core/useResource';
import { useTheme } from '@nothing/core/theme';
import { Button, EmptyState, ErrorState, Loading, SectionTitle, T, tap } from '@nothing/ui/componentes';
import { useOpenInside } from '@nothing/services/ExternalAppSheet';
import { Cover } from '@nothing/services/media/audioUi';
import { ANIME_CHANNELS, channelSearchPage, episodesFor, getYoutubeKey, manyChannels, matchesTitle, searchChannel, type YtHit, type YtVideo } from '@nothing/services/media/youtube';
import type { Media } from './api';
import { setList, setProgress, setWatchedVideo, useEntries, useWatchedVideos } from './lists';
import { viewerModule } from '@nothing/services/web/viewer';
import { hasModule } from '@nothing/core/registry';

/*
 * Episódios de anime grátis e legais, dentro do NOTHING: só canais oficiais de licenciadores no YouTube
 * (Muse Asia, Ani-One Asia, GUNDAM CHANNEL INTL), vistos no leitor incorporado oficial.
 * Manga: só as plataformas oficiais das editoras, abertas no navegador interno. Nada de traduções de fãs.
 */

/** Plataformas oficiais das editoras com capítulos grátis (o catálogo e o país variam). */
export const MANGA_OFFICIAL: { name: string; url: string; note: string }[] = [
  { name: 'MANGA Plus', url: 'https://mangaplus.shueisha.co.jp/updates', note: 'Shueisha: capítulos recentes grátis das séries da Shonen Jump' },
  { name: 'VIZ Shonen Jump', url: 'https://www.viz.com/shonenjump', note: 'VIZ Media: capítulos grátis em inglês' },
];

type Ep = YtVideo & { episode: number | null };

function Check({ on }: { on: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? theme.invert : 'transparent', borderWidth: on ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
      {on && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.onInvert }} />}
    </View>
  );
}

function EpisodeLine({ v, seen, last, onPlay, onToggle }: { v: { title: string; thumb: string; channel: string; episode?: number | null }; seen: boolean; last: boolean; onPlay: () => void; onToggle?: () => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <Pressable onPress={() => { tap(); onPlay(); }} accessibilityRole="button" accessibilityLabel={`Ver ${v.title}${seen ? ', já visto' : ''}`}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
        <Cover uri={v.thumb} seed={v.title} width={88} ratio={16 / 9} radius={12} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={15} weight="600" numberOfLines={2} style={seen ? { color: theme.muted } : undefined}>{v.title}</T>
          <T size={13} muted numberOfLines={1}>{[v.episode ? `Episódio ${v.episode}` : '', v.channel].filter(Boolean).join(', ')}</T>
        </View>
      </Pressable>
      {onToggle && (
        <Pressable onPress={() => { tap('select'); onToggle(); }} accessibilityRole="checkbox" accessibilityState={{ checked: seen }} accessibilityLabel={seen ? 'Desmarcar como visto' : 'Marcar como visto'} hitSlop={12}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Check on={seen} />
        </Pressable>
      )}
    </View>
  );
}

/** Na ficha de um anime: episódios grátis nos canais oficiais, com marca de visto guardada no telefone. */
export function OfficialEpisodes({ m }: { m: Media }) {
  const { go } = useNav();
  const inside = useOpenInside();
  const watched = useWatchedVideos();
  const { entries } = useEntries();
  const names = [m.title, ...(m.altTitles ?? []), m.native];
  const recent = useResource({ load: () => manyChannels(ANIME_CHANNELS), deps: [] });
  const deep = useResource({
    load: async (): Promise<YtHit[]> => {
      const key = await getYoutubeKey();
      if (!key) return [];
      const q = m.altTitles?.[0] ?? m.title;
      const parts = await Promise.allSettled(ANIME_CHANNELS.map((c) => searchChannel(c.id, q)));
      return parts.flatMap((p) => (p.status === 'fulfilled' ? p.value : [])).filter((h) => matchesTitle(h.title, names));
    },
    deps: [m.id],
  });
  const eps: Ep[] = episodesFor(recent.data ?? [], names);
  const seenIds = new Set(eps.map((e) => e.videoId));
  const extra = (deep.data ?? []).filter((h) => h.kind === 'video' && !seenIds.has(h.id));
  const lists = (deep.data ?? []).filter((h) => h.kind === 'playlist');

  const play = (videoId: string, title: string, channel: string, episode: number | null) => {
    setWatchedVideo(videoId, true).catch(() => {});
    if (episode) {
      if (!entries[m.id]) setList(m, 'aver');
      const cur = entries[m.id]?.progress ?? 0;
      if (episode > cur) setProgress(m, episode);
    }
    go(viewerModule(), 'video', { videoId, title, channel });
  };

  const loading = recent.status === 'loading' && !recent.data;
  const none = !loading && !eps.length && !extra.length && !lists.length;
  return (
    <>
      <SectionTitle>Ver grátis nos canais oficiais</SectionTitle>
      {loading && <Loading label="A procurar nos canais oficiais" />}
      {recent.status === 'error' && !recent.data && <ErrorState message="Os canais oficiais não responderam. Verifique a ligação e tente de novo." onRetry={recent.reload} />}
      {lists.map((h, i) => (
        <EpisodeLine key={h.id} v={{ title: h.title, thumb: h.thumb, channel: `Lista completa, ${h.channel}` }} seen={false} last={i === lists.length - 1 && !eps.length && !extra.length}
          onPlay={() => go(viewerModule(), 'video', { list: h.id, title: h.title })} />
      ))}
      {eps.map((v, i) => (
        <EpisodeLine key={v.videoId} v={v} seen={!!watched[v.videoId]} last={i === eps.length - 1 && !extra.length}
          onPlay={() => play(v.videoId, v.title, v.channel, v.episode)} onToggle={() => setWatchedVideo(v.videoId, !watched[v.videoId]).catch(() => {})} />
      ))}
      {extra.map((h, i) => (
        <EpisodeLine key={h.id} v={{ title: h.title, thumb: h.thumb, channel: h.channel }} seen={!!watched[h.id]} last={i === extra.length - 1}
          onPlay={() => play(h.id, h.title, h.channel, null)} onToggle={() => setWatchedVideo(h.id, !watched[h.id]).catch(() => {})} />
      ))}
      {none && recent.status !== 'error' && (
        <EmptyState title="Sem episódios recentes desta série" hint="Os canais oficiais não publicaram esta série nos últimos envios. Procure dentro de cada canal, aqui no NOTHING." />
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ANIME_CHANNELS.map((c) => (
          <Button key={c.id} kind="ghost" label={`Procurar em ${c.name}`} onPress={() => inside(channelSearchPage(c.id, m.altTitles?.[0] ?? m.title), { title: c.name })} />
        ))}
      </View>
      <T size={13} muted>Canais oficiais de licenciadores. Muitos episódios só estão disponíveis em certos países: se o leitor avisar, o canal não o mostra em Angola.</T>
    </>
  );
}

/** Separador da página inicial: os envios mais recentes dos canais oficiais de anime. */
export function FreeTab() {
  const { go } = useNav();
  const inside = useOpenInside();
  // No NOTHING o canal abre na app Filmes; na app autónoma Anime, abre a página do canal no visualizador da app.
  const openChannel = (c: { id: string; name: string }) => {
    if (hasModule('streaming')) go('streaming', 'canal', { id: c.id, title: c.name });
    else inside(`https://m.youtube.com/channel/${c.id}/videos`, { title: c.name });
  };
  const watched = useWatchedVideos();
  const r = useResource({ load: () => manyChannels(ANIME_CHANNELS), deps: [] });
  return (
    <>
      <SectionTitle>Episódios grátis e oficiais</SectionTitle>
      <T size={13} muted>Envios recentes de Muse Asia, Ani-One Asia e GUNDAM CHANNEL INTL. Tocam no leitor oficial do YouTube, dentro do NOTHING.</T>
      {r.status === 'loading' && !r.data && <Loading label="A abrir os canais oficiais" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? 'Os canais não responderam.'} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
      {r.data && !r.data.length && <EmptyState title="Sem envios recentes" hint="Os canais oficiais não publicaram episódios recentemente." action={{ label: 'Tentar de novo', onPress: r.reload }} />}
      {(r.data ?? []).map((v, i, arr) => (
        <EpisodeLine key={v.videoId} v={v} seen={!!watched[v.videoId]} last={i === arr.length - 1}
          onPlay={() => { setWatchedVideo(v.videoId, true).catch(() => {}); go(viewerModule(), 'video', { videoId: v.videoId, title: v.title, channel: v.channel }); }}
          onToggle={() => setWatchedVideo(v.videoId, !watched[v.videoId]).catch(() => {})} />
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ANIME_CHANNELS.map((c) => <Button key={c.id} kind="ghost" label={c.name} onPress={() => openChannel(c)} />)}
      </View>
    </>
  );
}

/** Na ficha de um manga: plataformas oficiais das editoras, no navegador interno. */
export function MangaOfficial() {
  const inside = useOpenInside();
  const { theme } = useTheme();
  return (
    <View>
      {MANGA_OFFICIAL.map((p, i) => (
        <Pressable key={p.name} onPress={() => { tap(); inside(p.url, { title: p.name }); }} accessibilityRole="link" accessibilityLabel={`Ler na fonte oficial: ${p.name}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 12, borderBottomWidth: i === MANGA_OFFICIAL.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
          <View style={{ flex: 1 }}>
            <T size={16} weight="600">{p.name}</T>
            <T size={13} muted>{p.note}</T>
          </View>
          <T size={13} muted>Ler</T>
        </Pressable>
      ))}
    </View>
  );
}
