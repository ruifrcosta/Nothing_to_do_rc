import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useResource, type ResourceState } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, DotArt, EmptyState, ErrorState, IconButton, Loading, Screen, SearchField, SectionTitle, Segmented, SourceNote, T, tap } from '@nothing/ui/componentes';
import {
  alSchedule, alSearch, currentSeason, detail, mdOfficialFor, search, SEASON_PT, seasonal, shiftSeason, topList, trending,
  type Airing, type Kind, type LinkItem, type Media, type Season,
} from './api';
import { addReminder, cancelReminder, LIST_IDS, listLabel, refreshEntry, removeEntry, setList, setProgress, useEntries, type Entry, type ListId } from './lists';
import { cached, hhmm, weekday } from '@nothing/services/net/net';
import { openOfficial, OriginalText } from '@nothing/services/net/translateUi';
import { FreeTab, MangaOfficial, OfficialEpisodes } from './official';
import { archiveYears, characters, officialStreaming, schedule, searchPage, seasonPage, todayWeekday, WEEKDAY_PT, WEEKDAYS, type Character, type JkPage, type Weekday } from './jikan';
import './tools';

/*
 * Anime e manga: temporada, em alta, calendário de estreias, tops, pesquisa e fichas.
 * Metadados do AniList, Jikan, Kitsu e MangaDex. Episódios grátis só dos canais oficiais de licenciadores no YouTube,
 * no leitor incorporado oficial dentro do FDAIE. Manga: as edições oficiais abrem no navegador interno.
 */

const H = 3600000;
type Tab = 'temporada' | 'gratis' | 'alta' | 'calendario' | 'top' | 'listas';
const TABS: Record<Kind, { id: Tab; label: string }[]> = {
  anime: [{ id: 'temporada', label: 'Temporada' }, { id: 'gratis', label: 'Grátis e oficial' }, { id: 'alta', label: 'Em alta' }, { id: 'calendario', label: 'Calendário' }, { id: 'top', label: 'Melhores' }, { id: 'listas', label: 'As minhas listas' }],
  manga: [{ id: 'alta', label: 'Em alta' }, { id: 'top', label: 'Melhores' }, { id: 'listas', label: 'As minhas listas' }],
};

const ATTRIB: Record<string, string> = {
  al: 'Dados: AniList.', mal: 'Dados: MyAnimeList, através da Jikan.', kt: 'Dados: Kitsu.', md: 'Dados: MangaDex. Os capítulos lêem-se só nas edições oficiais.',
};

/** "daqui a 3 h", "daqui a 2 dias". */
function until(at: number) {
  const m = Math.round((at - Date.now()) / 60000);
  if (m <= 0) return 'a estrear agora';
  if (m < 60) return `daqui a ${m} min`;
  if (m < 48 * 60) return `daqui a ${Math.round(m / 60)} h`;
  return `daqui a ${Math.round(m / 1440)} dias`;
}
const whenLabel = (at: number) => {
  const d = new Date(at), today = new Date();
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  const day = days === 0 ? 'hoje' : days === 1 ? 'amanhã' : weekday(d);
  return `${day} às ${hhmm(d)}`;
};
const scoreLabel = (s?: number) => (s ? `${(s / 10).toFixed(1).replace('.', ',')} em 10` : '');
const metaLine = (m: Media) => [m.format, m.season && m.year ? `${m.season} ${m.year}` : m.year ? String(m.year) : '', scoreLabel(m.score)].filter(Boolean).join(', ');

// ---- peças visuais

function Poster({ uri, seed, width, radius = 14 }: { uri?: string; seed: string; width: number; radius?: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  const height = Math.round(width * 1.42);
  if (!uri || failed) {
    return (
      <View style={{ width, height, borderRadius: radius, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <DotArt seed={seed} size={width} dots={width > 80 ? 7 : 5} />
      </View>
    );
  }
  return <Image source={{ uri }} onError={() => setFailed(true)} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width, height, borderRadius: radius, backgroundColor: theme.card }} />;
}

/** Linha de lista com capa, separador fino em baixo e sem caixa. */
function MediaLine({ m, subtitle, right, last, onPress }: { m: { title: string; cover?: string }; subtitle?: string; right?: React.ReactNode; last?: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={[m.title, subtitle].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12, minHeight: 64, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <Poster uri={m.cover} seed={m.title} width={48} radius={10} />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16} weight="600" numberOfLines={2}>{m.title}</T>
        {!!subtitle && <T size={13} muted numberOfLines={2}>{subtitle}</T>}
      </View>
      {right}
    </Pressable>
  );
}

function ListMark({ entry }: { entry?: Entry }) {
  const { theme } = useTheme();
  if (!entry) return null;
  return <View accessibilityElementsHidden style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: entry.list === 'vistos' ? theme.muted : theme.accent }} />;
}

function MediaList({ items, entries, extra }: { items: Media[]; entries: Record<string, Entry>; extra?: (m: Media) => string | undefined }) {
  const { go } = useNav();
  return (
    <View>
      {items.map((m, i) => (
        <MediaLine key={m.id} m={m} last={i === items.length - 1} subtitle={extra?.(m) ?? (metaLine(m) || m.genres.slice(0, 3).join(', '))}
          right={<ListMark entry={entries[m.id]} />} onPress={() => go('anime', 'ficha', { id: m.id, title: m.title })} />
      ))}
    </View>
  );
}

function Status<T>({ r, label, empty }: { r: ResourceState<T[]>; label: string; empty: { title: string; hint: string } }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={label} />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? 'A fonte não respondeu.'} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
      {r.status === 'ready' && r.data && r.data.length === 0 && <EmptyState title={empty.title} hint={empty.hint} action={{ label: 'Tentar de novo', onPress: r.reload }} />}
    </>
  );
}

// ---- separadores

function SeasonTab({ entries }: { entries: Record<string, Entry> }) {
  const { go } = useNav();
  const now = currentSeason();
  const options = [shiftSeason(now, -1), now, shiftSeason(now, 1)];
  const [pick, setPick] = useRouteState<number>('season', 1);
  const s = options[pick] ?? now;
  const key = `anime:season:${s.season}:${s.year}`;
  const r = useResource({ load: () => cached(key, 6 * H, () => seasonal(s.season, s.year)), cacheUrl: key, deps: [key] });
  return (
    <>
      <Chips>{options.map((o, i) => <Chip key={`${o.season}${o.year}`} label={`${SEASON_PT[o.season]} ${o.year}`} active={i === pick} onPress={() => setPick(i)} />)}</Chips>
      <T size={13} muted>As temporadas seguem o calendário de estreias do Japão.</T>
      <Button kind="ghost" label="Arquivo de temporadas, desde 1990" onPress={() => go('anime', 'temporadas')} />
      <SectionTitle>{`${SEASON_PT[s.season]} ${s.year}, as mais populares`}</SectionTitle>
      <Status r={r} label="A abrir a temporada" empty={{ title: 'Sem séries anunciadas', hint: 'Esta temporada ainda não tem séries anunciadas. Escolha outra.' }} />
      {!!r.data?.length && <MediaList items={r.data} entries={entries} />}
    </>
  );
}

function SortedTab({ kind, which, entries }: { kind: Kind; which: 'alta' | 'top'; entries: Record<string, Entry> }) {
  const key = `anime:${which}:${kind}`;
  const r = useResource({ load: () => cached(key, which === 'alta' ? 2 * H : 12 * H, () => (which === 'alta' ? trending(kind) : topList(kind))), cacheUrl: key, deps: [key] });
  return (
    <>
      <SectionTitle>{which === 'alta' ? (kind === 'anime' ? 'Anime em alta esta semana' : 'Manga em alta esta semana') : (kind === 'anime' ? 'Anime mais bem avaliados' : 'Manga mais bem avaliados')}</SectionTitle>
      <Status r={r} label="A carregar a lista" empty={{ title: 'Lista vazia', hint: 'A fonte não devolveu títulos. Puxe para actualizar.' }} />
      {!!r.data?.length && <MediaList items={r.data} entries={entries} />}
    </>
  );
}

function CalendarTab({ entries }: { entries: Record<string, Entry> }) {
  const { go } = useNav();
  const day0 = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }, []);
  const key = `anime:calendar:${day0}`;
  const r = useResource({ load: () => cached(key, H, () => alSchedule(Math.floor(day0 / 1000), Math.floor((day0 + 7 * 86400000) / 1000))), cacheUrl: key, deps: [key] });
  const [day, setDay] = useRouteState<number>('day', 0);
  const [mine, setMine] = useRouteState<boolean>('mine', false);
  const from = day0 + day * 86400000;
  const list = (r.data ?? []).filter((a) => a.at >= from && a.at < from + 86400000 && (!mine || entries[a.media.id]));
  const label = (i: number) => (i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : weekday(new Date(day0 + i * 86400000)).replace(/^./, (c) => c.toUpperCase()).replace('-feira', ''));
  return (
    <>
      <Chips>{Array.from({ length: 7 }, (_, i) => <Chip key={i} label={label(i)} active={i === day} onPress={() => setDay(i)} />)}</Chips>
      <Chips>
        <Chip label="Todas as séries" active={!mine} onPress={() => setMine(false)} />
        <Chip label="Só as minhas" active={mine} onPress={() => setMine(true)} />
      </Chips>
      <Button kind="ghost" label="Horário por dia da semana" onPress={() => go('anime', 'horario')} />
      <SectionTitle>{`Estreias de ${label(day).toLowerCase()}, na hora do telefone`}</SectionTitle>
      <Status r={r as ResourceState<Airing[]>} label="A abrir o calendário" empty={{ title: 'Sem estreias', hint: 'O AniList não tem episódios marcados para esta semana.' }} />
      {r.data && !!r.data.length && !list.length && (
        <EmptyState title={mine ? 'Nenhuma série sua estreia neste dia' : 'Sem estreias neste dia'} hint={mine ? 'Junte séries às suas listas para as ver aqui.' : 'Escolha outro dia.'} />
      )}
      {list.map((a, i) => (
        <MediaLine key={a.id} m={a.media} last={i === list.length - 1} subtitle={`${hhmm(new Date(a.at))}, episódio ${a.episode}${a.media.episodes ? ` de ${a.media.episodes}` : ''}`}
          right={<ListMark entry={entries[a.media.id]} />} onPress={() => go('anime', 'ficha', { id: a.media.id, title: a.media.title })} />
      ))}
    </>
  );
}

function ListsTab({ kind, entries, ready }: { kind: Kind; entries: Record<string, Entry>; ready: boolean }) {
  const { go } = useNav();
  const [list, setListTab] = useRouteState<ListId>('list', 'aver');
  const all = Object.values(entries).filter((e) => e.kind === kind);
  const items = all.filter((e) => e.list === list).sort((a, b) => b.updatedAt - a.updatedAt);
  const unit = kind === 'anime' ? 'Episódio' : 'Capítulo';
  return (
    <>
      <Chips>{LIST_IDS.map((l) => <Chip key={l} label={`${listLabel(l, kind)} (${all.filter((e) => e.list === l).length})`} active={l === list} onPress={() => setListTab(l)} />)}</Chips>
      {!ready && <Loading label="A abrir as suas listas" />}
      {ready && !items.length && (
        <EmptyState title={`Nada em ${listLabel(list, kind)}`} hint={`Abra a ficha de um ${kind === 'anime' ? 'anime' : 'manga'} e escolha uma lista. Fica guardada só neste telefone.`} />
      )}
      {items.map((e, i) => (
        <MediaLine key={e.id} m={e} last={i === items.length - 1}
          subtitle={[e.progress ? `${unit} ${e.progress}${e.total ? ` de ${e.total}` : ''}` : e.total ? `${e.total} ${kind === 'anime' ? 'episódios' : 'capítulos'}` : '', e.next && e.next.at > Date.now() ? `próximo ${whenLabel(e.next.at)}` : ''].filter(Boolean).join(', ')}
          onPress={() => go('anime', 'ficha', { id: e.id, title: e.title })} />
      ))}
    </>
  );
}

function SearchResults({ kind, term, entries, clear }: { kind: Kind; term: string; entries: Record<string, Entry>; clear: () => void }) {
  const { go } = useNav();
  const key = `anime:search:${kind}:${term.toLowerCase()}`;
  const r = useResource({ load: () => cached(key, 6 * H, () => search(kind, term)), cacheUrl: key, deps: [key] });
  return (
    <>
      <SectionTitle>{`Resultados para "${term}"`}</SectionTitle>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label="A procurar" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? 'Nenhuma fonte respondeu.'} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
      {r.data && !r.data.length && <EmptyState title="Nada encontrado" hint="Experimente o título em japonês romanizado ou em inglês." action={{ label: 'Limpar pesquisa', onPress: clear }} />}
      {!!r.data?.length && <MediaList items={r.data} entries={entries} />}
      {!!r.data?.length && <Button kind="ghost" label="Todos os resultados" onPress={() => go('anime', 'pesquisa', { kind, term })} />}
    </>
  );
}

// ---- ecrã principal

function NextHero({ entries }: { entries: Record<string, Entry> }) {
  const { go } = useNav();
  const { theme } = useTheme();
  const next = Object.values(entries).filter((e) => e.kind === 'anime' && e.list !== 'vistos' && e.next && e.next.at > Date.now()).sort((a, b) => a.next!.at - b.next!.at)[0];
  const cont = Object.values(entries).filter((e) => e.list === 'aver').sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const e = next ?? cont;
  if (!e) return null;
  return (
    <Card onPress={() => go('anime', 'ficha', { id: e.id, title: e.title })} accessibilityLabel={`${e.title}. Abrir a ficha`}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <Poster uri={e.cover} seed={e.title} width={88} radius={16} />
        <View style={{ flex: 1, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
            <T size={13} muted weight="600">{next ? 'Próximo episódio' : e.kind === 'anime' ? 'Continuar a ver' : 'Continuar a ler'}</T>
          </View>
          <Dot size={26} numberOfLines={2} style={{ letterSpacing: 0 }}>{e.title}</Dot>
          <T size={14} muted numberOfLines={2}>
            {next && e.next ? `Episódio ${e.next.episode}, ${whenLabel(e.next.at)} (${until(e.next.at)})` : `${e.kind === 'anime' ? 'Episódio' : 'Capítulo'} ${e.progress}${e.total ? ` de ${e.total}` : ''}`}
          </T>
        </View>
      </View>
    </Card>
  );
}

function AnimeHome() {
  const { entries, ready } = useEntries();
  const [kind, setKind] = useRouteState<Kind>('kind', 'anime');
  const [tab, setTab] = useRouteState<Tab>('tab', 'temporada');
  const [term, setTerm] = useRouteState<string>('term', '');
  const [q, setQ] = useState(term);
  const [nonce, setNonce] = useState(0);
  const tabs = TABS[kind];
  const active = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;
  const clear = () => { setQ(''); setTerm(''); };

  return (
    <Screen title="Anime e manga" onRefresh={() => setNonce((n) => n + 1)} refreshing={false}>
      <NextHero entries={entries} />
      <SearchField placeholder={kind === 'anime' ? 'Procurar anime' : 'Procurar manga'} value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Segmented label="Tipo" options={[['anime', 'Anime'], ['manga', 'Manga']]} value={kind} onChange={(k) => setKind(k)} />
      {!term && <Chips>{tabs.map((t) => <Chip key={t.id} label={t.label} active={t.id === active} onPress={() => setTab(t.id)} />)}</Chips>}

      <View key={nonce}>
        {term ? <SearchResults kind={kind} term={term} entries={entries} clear={clear} />
          : active === 'temporada' ? <SeasonTab entries={entries} />
            : active === 'gratis' ? <FreeTab />
            : active === 'calendario' ? <CalendarTab entries={entries} />
              : active === 'listas' ? <ListsTab kind={kind} entries={entries} ready={ready} />
                : <SortedTab kind={kind} which={active === 'top' ? 'top' : 'alta'} entries={entries} />}
      </View>

      <Attribution>Dados: AniList, MyAnimeList (através da Jikan), Kitsu e MangaDex. Episódios grátis só de canais oficiais de licenciadores no YouTube. Manga só nas edições oficiais.</Attribution>
    </Screen>
  );
}


// ---- páginas da Jikan: arquivo de temporadas, horário da semana e pesquisa completa

/** Lista com páginas da Jikan: junta as páginas sem repetir e pede a seguinte com "Mostrar mais". */
function useJkPages(load: (page: number) => Promise<JkPage>, deps: unknown[]) {
  const [items, setItems] = useState<Media[]>([]);
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState<number | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const fetchPage = useCallback(async (n: number) => {
    const id = n === 1 ? ++run.current : run.current;
    setStatus('loading'); setError(null);
    try {
      const r = await load(n);
      if (id !== run.current) return;
      setItems((cur) => { const base = n === 1 ? [] : cur; const seen = new Set(base.map((x) => x.id)); return [...base, ...r.items.filter((x) => !seen.has(x.id))]; });
      setPage(r.page); setHasNext(r.hasNext); setTotal(r.total); setStatus('ready');
    } catch (e: any) {
      if (id !== run.current) return;
      setError(e?.message ?? 'A Jikan não respondeu.'); setStatus('error');
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setItems([]); fetchPage(1); }, [fetchPage]);
  return { items, status, error, hasNext, total, more: () => { if (hasNext && status !== 'loading') fetchPage(page + 1); }, reload: () => fetchPage(1) };
}

function PagesFooter({ p, empty }: { p: ReturnType<typeof useJkPages>; empty: { title: string; hint: string } }) {
  if (p.status === 'loading') return <Loading label={p.items.length ? 'A carregar mais' : 'A carregar'} />;
  if (p.status === 'error') return <ErrorState message={`${p.error ?? ''} A Jikan aceita poucos pedidos por minuto. Espere um pouco e tente de novo.`} onRetry={p.items.length ? p.more : p.reload} />;
  if (!p.items.length) return <EmptyState title={empty.title} hint={empty.hint} action={{ label: 'Tentar de novo', onPress: p.reload }} />;
  if (p.hasNext) return <Button kind="ghost" label={p.total ? `Mostrar mais, ${p.items.length} de ${p.total}` : 'Mostrar mais'} onPress={p.more} />;
  return <T size={13} muted style={{ textAlign: 'center' }}>{`Fim da lista, ${p.items.length} títulos.`}</T>;
}

const SEASONS: Season[] = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];

function ArchiveScreen() {
  const { entries } = useEntries();
  const now = currentSeason();
  const [year, setYear] = useRouteState<number>('year', now.year);
  const [season, setSeason] = useRouteState<Season>('season', now.season);
  const p = useJkPages((n) => seasonPage(year, season, n), [year, season]);
  return (
    <Screen title="Temporadas" onRefresh={p.reload} refreshing={false}>
      <Chips>{archiveYears(now.year).map((y) => <Chip key={y} label={String(y)} active={y === year} onPress={() => setYear(y)} />)}</Chips>
      <Chips>{SEASONS.map((x) => <Chip key={x} label={SEASON_PT[x]} active={x === season} onPress={() => setSeason(x)} />)}</Chips>
      <SectionTitle>{`${SEASON_PT[season]} ${year}`}</SectionTitle>
      {!!p.items.length && <MediaList items={p.items} entries={entries} />}
      <PagesFooter p={p} empty={{ title: 'Sem séries nesta temporada', hint: 'A Jikan não tem séries para esta temporada. Escolha outra.' }} />
      <Attribution>Dados: MyAnimeList, através da Jikan.</Attribution>
    </Screen>
  );
}

function WeekScreen() {
  const { entries } = useEntries();
  const [day, setDay] = useRouteState<Weekday>('day', todayWeekday());
  const p = useJkPages((n) => schedule(day, n), [day]);
  return (
    <Screen title="Horário da semana" onRefresh={p.reload} refreshing={false}>
      <Chips>{WEEKDAYS.map((d) => <Chip key={d} label={WEEKDAY_PT[d]} active={d === day} onPress={() => setDay(d)} />)}</Chips>
      <T size={13} muted>Séries em exibição no Japão neste dia da semana. A hora exacta de cada episódio está no Calendário.</T>
      {!!p.items.length && <MediaList items={p.items} entries={entries} />}
      <PagesFooter p={p} empty={{ title: 'Sem séries neste dia', hint: 'Escolha outro dia da semana.' }} />
      <Attribution>Dados: MyAnimeList, através da Jikan.</Attribution>
    </Screen>
  );
}

function FullSearchScreen({ params }: ScreenProps) {
  const { entries } = useEntries();
  const kind: Kind = params.kind === 'manga' ? 'manga' : 'anime';
  const term = String(params.term ?? '');
  const p = useJkPages((n) => searchPage(kind, term, n), [kind, term]);
  return (
    <Screen title={`"${term}"`} onRefresh={p.reload} refreshing={false}>
      {!!p.items.length && <MediaList items={p.items} entries={entries} />}
      <PagesFooter p={p} empty={{ title: 'Nada encontrado', hint: 'Experimente o título em japonês romanizado ou em inglês.' }} />
      <Attribution>Dados: MyAnimeList, através da Jikan.</Attribution>
    </Screen>
  );
}

/** Personagens principais e secundárias, com a voz japonesa original. */
function CharacterShelf({ list }: { list: Character[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {list.map((c) => (
        <View key={c.id} style={{ width: 96, gap: 4 }} accessible accessibilityLabel={[c.name, c.role, c.voice ? `voz de ${c.voice}` : ''].filter(Boolean).join(', ')}>
          <Poster uri={c.image} seed={c.name} width={96} radius={12} />
          <T size={13} weight="600" numberOfLines={2}>{c.name}</T>
          <T size={12} muted numberOfLines={2}>{c.voice ? `${c.role}, voz de ${c.voice}` : c.role}</T>
        </View>
      ))}
    </View>
  );
}

// ---- ficha

function LinkRows({ items, empty }: { items: LinkItem[]; empty: string }) {
  const { theme } = useTheme();
  if (!items.length) return <T size={14} muted>{empty}</T>;
  return (
    <View>
      {items.map((l, i) => (
        <Pressable key={`${l.site}${l.url}`} onPress={() => { tap(); openOfficial(l.url); }} accessibilityRole="link" accessibilityLabel={`Abrir ${l.site}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 12, borderBottomWidth: i === items.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
          <View style={{ flex: 1 }}>
            <T size={16} weight="600">{l.site}</T>
            {!!l.lang && <T size={13} muted>{`Em ${l.lang}`}</T>}
          </View>
          <T size={13} muted>Abrir</T>
        </Pressable>
      ))}
    </View>
  );
}

function EpisodeGrid({ total, done, onPick }: { total: number; done: number; onPick: (n: number) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
        const on = n <= done;
        return (
          <Pressable key={n} onPress={() => { tap('select'); onPick(on && n === done ? n - 1 : n); }} accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityLabel={on ? `Episódio ${n} visto. Tocar para desmarcar` : `Marcar até ao episódio ${n}`}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? theme.invert : 'transparent', borderWidth: on ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <T size={14} weight="600" style={{ color: on ? theme.onInvert : theme.ink }}>{String(n)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

function Minus({ color }: { color: string }) { return <View style={{ width: 14, height: 2, borderRadius: 1, backgroundColor: color }} />; }
function Plus({ color }: { color: string }) {
  return <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}><Minus color={color} /><View style={{ position: 'absolute', width: 2, height: 14, borderRadius: 1, backgroundColor: color }} /></View>;
}

function Detail({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back } = useNav();
  const id = String(params.id ?? '');
  const { entries } = useEntries();
  const r = useResource({ load: () => detail(id), deps: [id], enabled: !!id });
  const m = r.data;
  const entry = entries[id];
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const official = useResource({ load: () => (m ? mdOfficialFor(m) : Promise.resolve([] as LinkItem[])), deps: [m?.id], enabled: !!m && m.kind === 'manga' && m.src === 'al' });
  const malId = m?.idMal;
  const jkStream = useResource({ load: () => (malId ? officialStreaming(malId) : Promise.resolve([] as LinkItem[])), deps: [malId], enabled: !!malId && m?.kind === 'anime' });
  const cast = useResource({ load: () => (malId ? characters(malId) : Promise.resolve([] as Character[])), deps: [malId], enabled: !!malId && m?.kind === 'anime' });

  useEffect(() => { if (m) refreshEntry(m); }, [m]);

  if (!id) {
    return <Screen title="Ficha"><EmptyState title="Ficha não encontrada" hint="Volte e escolha outro título." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  }

  const total = m ? (m.kind === 'anime' ? m.episodes : m.chapters) : undefined;
  const unit = m?.kind === 'manga' ? 'Capítulo' : 'Episódio';
  const remind = async () => {
    if (!m) return;
    setBusy(true); setMsg('');
    const err = entry?.reminder ? (await cancelReminder(m.id), null) : await addReminder(m);
    setBusy(false);
    setMsg(err ?? (entry?.reminder ? 'Lembrete retirado do calendário.' : 'Lembrete marcado no calendário do telefone.'));
  };
  const extra = [...(official.data ?? []), ...(jkStream.data ?? [])];
  const streaming = m ? [...m.streaming, ...extra.filter((x, i) => !m.streaming.some((s) => s.url === x.url) && extra.findIndex((y) => y.url === x.url) === i)] : [];

  return (
    <Screen title={m?.kind === 'manga' ? 'Manga' : 'Anime'} onRefresh={r.reload} refreshing={r.status === 'loading' && !!m}>
      {r.status === 'loading' && !m && <Loading label="A abrir a ficha" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? 'A fonte não respondeu.'} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
      {m && (
        <>
          <Card>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <Poster uri={m.cover} seed={m.title} width={116} radius={18} />
              <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
                <Dot size={28} numberOfLines={4} style={{ letterSpacing: 0 }}>{m.title}</Dot>
                {!!m.native && m.native !== m.title && <T size={14} muted numberOfLines={2}>{m.native}</T>}
                <T size={14} muted>{[m.format, m.season && m.year ? `${m.season} ${m.year}` : m.year ? String(m.year) : '', m.status].filter(Boolean).join(', ')}</T>
                {!!m.score && <T size={14} weight="600">{`Nota média: ${scoreLabel(m.score)}`}</T>}
              </View>
            </View>
          </Card>

          <SectionTitle>A minha lista</SectionTitle>
          <Chips>
            {LIST_IDS.map((l) => <Chip key={l} label={listLabel(l, m.kind)} active={entry?.list === l} onPress={() => setList(m, l)} />)}
            {!!entry && <Chip label="Retirar" onPress={() => removeEntry(m.id)} />}
          </Chips>

          {!!entry && (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <IconButton label={`Desmarcar o ${unit.toLowerCase()} ${entry.progress}`} onPress={() => setProgress(m, entry.progress - 1)}><Minus color={theme.ink} /></IconButton>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Dot size={24}>{String(entry.progress)}</Dot>
                  <T size={13} muted>{total ? `${unit === 'Episódio' ? 'episódios vistos' : 'capítulos lidos'} de ${total}` : unit === 'Episódio' ? 'episódios vistos' : 'capítulos lidos'}</T>
                </View>
                <IconButton label={`Marcar o ${unit.toLowerCase()} ${entry.progress + 1}`} onPress={() => setProgress(m, entry.progress + 1)}><Plus color={theme.ink} /></IconButton>
              </View>
              {m.kind === 'anime' && !!total && total <= 60 && <EpisodeGrid total={total} done={entry.progress} onPick={(n) => setProgress(m, n)} />}
            </View>
          )}

          {m.next && m.next.at > Date.now() && (
            <>
              <SectionTitle>Próximo episódio</SectionTitle>
              <T>{`Episódio ${m.next.episode}, ${whenLabel(m.next.at)} (${until(m.next.at)}).`}</T>
              <Button kind={entry?.reminder ? 'ghost' : 'solid'} disabled={busy}
                label={entry?.reminder ? 'Tirar o lembrete do calendário' : 'Lembrar no calendário'} onPress={remind} />
              {!!msg && <T size={13} muted>{msg}</T>}
            </>
          )}

          <SectionTitle>{m.kind === 'anime' ? 'Onde ver' : 'Onde ler oficialmente'}</SectionTitle>
          {m.kind === 'manga' && official.status === 'loading' && !streaming.length ? <Loading label="A procurar as edições oficiais" /> : (
            <LinkRows items={streaming} empty={m.kind === 'anime'
              ? 'A fonte não indica serviços oficiais para esta série em Angola. Procure no serviço de vídeo que usa.'
              : 'A fonte não indica edições oficiais. Procure numa livraria ou no serviço da editora.'} />
          )}
          <T size={13} muted>{m.kind === 'anime' ? 'Abre o serviço oficial dentro do FDAIE. A disponibilidade depende do país e da subscrição.' : 'Ler na fonte oficial: a edição abre no navegador interno do FDAIE.'}</T>
          {m.kind === 'anime' && <OfficialEpisodes m={m} />}
          {m.kind === 'manga' && (
            <>
              <SectionTitle>Capítulos grátis nas plataformas oficiais</SectionTitle>
              <MangaOfficial />
              <T size={13} muted>O catálogo varia por editora e por país. O FDAIE não mostra traduções de fãs.</T>
            </>
          )}

          {!!cast.data?.length && (
            <>
              <SectionTitle>Personagens</SectionTitle>
              <CharacterShelf list={cast.data} />
            </>
          )}

          {!!m.synopsis && (
            <>
              <SectionTitle>Sinopse</SectionTitle>
              <OriginalText text={m.synopsis} cacheKey={`anime:${m.id}`} language={m.src === 'md' && /[ãçõáéíóú]/i.test(m.synopsis) ? 'português do Brasil' : 'inglês'} />
            </>
          )}

          <SectionTitle>Ficha</SectionTitle>
          <View>
            {[
              ['Géneros', m.genres.join(', ')],
              [m.kind === 'anime' ? 'Estúdios' : 'Autores', m.studios.join(', ')],
              [m.kind === 'anime' ? 'Episódios' : 'Capítulos', total ? String(total) : ''],
              ['Volumes', m.volumes ? String(m.volumes) : ''],
              ['Duração', m.duration ? `${m.duration} min por episódio` : ''],
              ['Estado', m.status ?? ''],
            ].filter(([, v]) => v).map(([k, v], i, arr) => (
              <View key={k} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: i === arr.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                <T size={14} muted style={{ width: 92 }}>{k}</T>
                <T size={15} style={{ flex: 1 }}>{v}</T>
              </View>
            ))}
          </View>

          {(m.links.length > 0 || !!m.site) && (
            <>
              <SectionTitle>Mais informação</SectionTitle>
              <LinkRows items={[...m.links, ...(m.site ? [{ site: m.src === 'al' ? 'Ficha no AniList' : m.src === 'mal' ? 'Ficha no MyAnimeList' : m.src === 'kt' ? 'Ficha no Kitsu' : 'Ficha no MangaDex', url: m.site }] : [])]} empty="" />
            </>
          )}

          <Attribution>{`${ATTRIB[m.src] ?? ''}${m.kind === 'manga' && m.src === 'al' ? ' Ligações para edições oficiais: MangaDex.' : ''} Episódios só dos canais oficiais, no leitor do YouTube.`}</Attribution>
        </>
      )}
    </Screen>
  );
}

// ---- cartão do ecrã inicial

function AnimeCard() {
  const { go } = useNav();
  const { entries } = useEntries();
  const next = Object.values(entries).filter((e) => e.kind === 'anime' && e.list !== 'vistos' && e.next && e.next.at > Date.now()).sort((a, b) => a.next!.at - b.next!.at).slice(0, 3);
  return (
    <Card onPress={() => go('anime')} accessibilityLabel="Abrir Anime e manga">
      <T size={13} muted weight="600">Próximos episódios</T>
      {next.length ? next.map((e) => (
        <T key={e.id} size={15} numberOfLines={1} style={{ marginTop: 8 }}>{`${e.title}: episódio ${e.next!.episode}, ${whenLabel(e.next!.at)}`}</T>
      )) : <T size={15} muted style={{ marginTop: 8 }}>Junte séries à lista A ver para saber quando estreiam.</T>}
    </Card>
  );
}

registerModule({
  id: 'anime',
  en: { title: "Anime and manga", tagline: "Free official episodes, the season, the schedule and your lists" },
  title: 'Anime e manga',
  glyph: 'A',
  tagline: 'Episódios grátis oficiais, temporada, calendário e as suas listas',
  order: 8,
  screens: { index: AnimeHome, ficha: Detail, temporadas: ArchiveScreen, horario: WeekScreen, pesquisa: FullSearchScreen },
  HomeCard: AnimeCard,
  search: async (q) => {
    const [a, mg] = await Promise.allSettled([alSearch('anime', q), alSearch('manga', q)]);
    return [
      ...(a.status === 'fulfilled' ? a.value.slice(0, 3) : []),
      ...(mg.status === 'fulfilled' ? mg.value.slice(0, 2) : []),
    ].map((m) => ({ id: m.id, moduleId: 'anime', title: m.title, subtitle: [m.kind === 'anime' ? 'Anime' : 'Manga', m.year].filter(Boolean).join(', '), screen: 'ficha', params: { id: m.id, title: m.title } }));
  },
  sources: [
    { name: 'AniList', url: 'https://docs.anilist.co/', licence: 'GraphQL sem chave; até 90 pedidos por minuto; só metadados; uso não comercial' },
    { name: 'Jikan (MyAnimeList)', url: 'https://docs.api.jikan.moe/', licence: 'Sem chave; 3 pedidos por segundo e 60 por minuto; tops, arquivo de temporadas, horário, personagens e serviços oficiais de streaming' },
    { name: 'Kitsu', url: 'https://kitsu.docs.apiary.io/', licence: 'Sem chave; recurso de pesquisa de anime' },
    { name: 'MangaDex', url: 'https://api.mangadex.org/docs/', licence: 'Sem chave; só fichas e ligações para edições oficiais; capítulos de fãs nunca se mostram' },
    { name: 'Canais oficiais de anime no YouTube', url: 'https://developers.google.com/youtube/player_parameters', licence: 'Muse Asia, Ani-One Asia e GUNDAM CHANNEL INTL; feed público e leitor incorporado oficial' },
  ],
});
