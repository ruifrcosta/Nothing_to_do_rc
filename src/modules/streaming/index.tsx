import { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { useResource, type ResourceState } from '../../core/useResource';
import { useNav, useRouteState } from '../../core/nav';
import { load, save } from '../../core/storage';
import { usePlayer } from '../../core/player';
import { useTheme } from '../../core/theme';
import { chat, useLlm } from '../../core/llm';
import { TV_CHANNELS, TV_GROUPS, type TvChannel } from '../../data/offline';
import { Attribution, Button, Chip, Chips, Dot, EmptyState, ErrorState, Field, IconButton, Loading, Screen, SearchField, SectionTitle, SourceNote, T } from '../../ui/kit';
import { useExternalApp, useOpenInside } from '../../ui/ExternalAppSheet';
import { Cover, fmt, fmtLong, Hero, MediaRow } from '../audio/ui';
import { VideoPlayerView, type VideoHandle } from './player';
import { FloatingVideo, floatAvailable, openFloat, closeFloat } from './float';
import {
  airingToday, BLENDER_FILMS, commonsUrl, filmSource, filmsUrl, FILM_GENRES, findBlenderFile, getTmdbKey, IA_ORDERS, iaPage, looksEnglish, nasaUrl,
  providerSite, scheduleKey, searchCommons, searchFilms, searchNasa, searchShows, setTmdbKey, showGenres, showsUrl, stripHtml, testTmdbKey, tmdbDetail,
  tmdbNew, tmdbSearch, tmdbTrending, type FilmData, type IAOrder, type Show, type TmdbItem, type VideoItem, type VideoSourceId,
} from './sources';

export { FloatingVideo };

/*
 * Filmes e séries: filmes livres do Internet Archive, vídeos do Wikimedia Commons e da NASA,
 * filmes abertos da Blender, séries do TVmaze, canais de TV nos sites oficiais das emissoras
 * e, com a chave gratuita do utilizador, novidades do TMDB com "Onde ver" para Angola e Portugal.
 */

// ---- partes comuns

/** Texto descritivo; se vier em inglês, diz-o e oferece tradução no telefone quando o modelo do FDAIE está pronto. */
function Description({ text, english }: { text: string; english: boolean }) {
  const llm = useLlm();
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!text) return null;
  const translate = async () => {
    setBusy(true); setErr(null); setOut('');
    try {
      const r = await chat([
        { role: 'system', content: 'Traduz o texto do utilizador para português europeu, com a ortografia anterior ao Acordo Ortográfico de 1990. Mantém nomes próprios e títulos. Responde só com a tradução.' },
        { role: 'user', content: text },
      ], setOut);
      setOut(r);
    } catch {
      setOut(null);
      setErr('Não foi possível traduzir agora. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 8 }}>
      {out ? (
        <>
          <T style={{ lineHeight: 26 }}>{out}</T>
          {!busy && <T size={13} muted>Tradução automática feita no telefone.</T>}
        </>
      ) : english ? (
        <T size={14} muted>{llm.status === 'ready' ? 'A descrição original está em inglês. Pode traduzi-la no telefone.' : 'A descrição original está em inglês. Descarregue o modelo do FDAIE para a traduzir no telefone.'}</T>
      ) : (
        <T style={{ lineHeight: 26 }}>{text}</T>
      )}
      {!!err && <T size={13} muted>{err}</T>}
      {english && llm.status === 'ready' && !out && <Button kind="ghost" label={busy ? 'A traduzir' : 'Traduzir'} disabled={busy} onPress={translate} style={{ alignSelf: 'flex-start' }} />}
      {english && !!out && !busy && <Button kind="ghost" label="Esconder a tradução" onPress={() => setOut(null)} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

function Status<T>({ r, label }: { r: ResourceState<T>; label: string }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={label} />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? 'A fonte não respondeu.'} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
    </>
  );
}

/** Ao abrir um vídeo, a música pára para não tocar por cima. */
function usePauseAudio() {
  const audio = usePlayer();
  useEffect(() => { if (audio.playing) audio.toggle(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Chave do TMDB guardada no telefone; volta a ler sempre que o ecrã é montado. */
function useTmdbKey() {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => { getTmdbKey().then(setKey); }, []);
  return key;
}

function GearGlyph() {
  const { theme } = useTheme();
  return (
    <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.ink }} />
    </View>
  );
}

const yearOf = (d?: string) => (d ? d.slice(0, 4) : '');

function VideoList({ items, empty }: { items: VideoItem[]; empty?: React.ReactNode }) {
  const { go } = useNav();
  if (!items.length) return <>{empty}</>;
  return (
    <View>
      {items.map((f, i) => (
        <MediaRow key={`${f.src}:${f.id}`} title={f.title} subtitle={[f.year, f.tags?.[0], f.licence].filter(Boolean).join(', ')} last={i === items.length - 1}
          left={<Cover uri={f.thumb} seed={f.title} width={f.src === 'ia' ? 52 : 72} ratio={f.src === 'ia' ? 3 / 4 : 16 / 9} radius={12} />}
          onPress={() => go('streaming', 'film', { src: f.src, id: f.id, title: f.title })} />
      ))}
    </View>
  );
}

function TmdbList({ items }: { items: TmdbItem[] }) {
  const { go } = useNav();
  return (
    <View>
      {items.map((x, i) => (
        <MediaRow key={`${x.type}-${x.id}`} title={x.title || x.original} subtitle={[yearOf(x.date), x.type === 'tv' ? 'Série' : 'Filme', x.rating ? `Nota ${x.rating.toFixed(1).replace('.', ',')}` : ''].filter(Boolean).join(', ')}
          last={i === items.length - 1} left={<Cover uri={x.poster} seed={x.title} width={48} ratio={2 / 3} radius={12} />}
          onPress={() => go('streaming', 'tmdb', { type: x.type, id: x.id, title: x.title })} />
      ))}
    </View>
  );
}

/** Convite para ligar o TMDB quando não há chave. */
function TmdbInvite({ what }: { what: string }) {
  const { go } = useNav();
  return (
    <MediaRow title={`${what} e onde ver`} subtitle="Opcional: escreva a sua chave gratuita do TMDB nas definições" last onPress={() => go('streaming', 'definicoes')} />
  );
}

// ---- Filmes

type FilmSource = 'arquivo' | 'blender' | 'nasa' | 'commons' | 'tmdb' | 'servicos';

/** Serviços oficiais com filmes gratuitos e legais, para ver no próprio serviço. */
const FREE_SERVICES: { name: string; url: string; note: string }[] = [
  { name: 'RTP Play', url: 'https://www.rtp.pt/play', note: 'Filmes, séries e programas da RTP, gratuitos' },
  { name: 'RTP Arquivos', url: 'https://arquivos.rtp.pt', note: 'Arquivo histórico da televisão pública portuguesa' },
  { name: 'Pluto TV', url: 'https://pluto.tv', note: 'Gratuito com anúncios; o catálogo depende do país' },
  { name: 'Plex', url: 'https://watch.plex.tv', note: 'Filmes gratuitos com anúncios; o catálogo depende do país' },
  { name: 'Blender Studio', url: 'https://studio.blender.org/films/', note: 'Página oficial dos filmes abertos da Blender' },
];

function Arquivo() {
  const [term, setTerm] = useRouteState<string>('filmTerm', '');
  const [genre, setGenre] = useRouteState<string>('filmGenre', '');
  const [order, setOrder] = useRouteState<IAOrder>('filmOrder', 'recentes');
  const [q, setQ] = useState(term);
  const films = useResource({ load: () => searchFilms(term, genre, order), cacheUrl: filmsUrl(term, genre, order), deps: [term, genre, order] });
  return (
    <>
      <SearchField placeholder="Procurar filme livre" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>{IA_ORDERS.map((o) => <Chip key={o.id} label={o.label} active={order === o.id} onPress={() => setOrder(o.id)} />)}</Chips>
      <Chips>{FILM_GENRES.map((g) => <Chip key={g.id || 'all'} label={g.label} active={genre === g.id} onPress={() => setGenre(g.id)} />)}</Chips>
      <SectionTitle>{term ? `Resultados para "${term}"` : IA_ORDERS.find((o) => o.id === order)?.label ?? 'Filmes'}</SectionTitle>
      <Status r={films} label="A abrir o arquivo" />
      {films.data && (
        <VideoList items={films.data} empty={(
          <EmptyState title="Nenhum filme encontrado" hint={term ? `Não há filmes livres com "${term}" no título. Os títulos estão sobretudo na língua original.` : 'Não há filmes livres com estes filtros. Escolha outro género.'}
            action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : { label: 'Ver todos', onPress: () => setGenre('') }} />
        )} />
      )}
      <Attribution>Filmes: Internet Archive, apenas itens com licença de domínio público ou Creative Commons.</Attribution>
    </>
  );
}

function Blender() {
  const { go } = useNav();
  return (
    <>
      <SectionTitle>Filmes abertos da Blender</SectionTitle>
      <View>
        {BLENDER_FILMS.map((f, i) => (
          <MediaRow key={f.title} title={f.title} subtitle={`${f.year}, animação, Creative Commons`} last={i === BLENDER_FILMS.length - 1}
            left={<Cover seed={f.title} width={72} ratio={16 / 9} radius={12} />}
            onPress={() => go('streaming', 'film', { src: 'commons', blender: f.title, page: f.page, title: f.title })} />
        ))}
      </View>
      <Attribution>Filmes da Blender Foundation com licença Creative Commons. O ficheiro de vídeo vem do Wikimedia Commons.</Attribution>
    </>
  );
}

function Nasa() {
  const [term, setTerm] = useRouteState<string>('nasaTerm', '');
  const [q, setQ] = useState(term);
  const r = useResource({ load: () => searchNasa(term), cacheUrl: nasaUrl(term), deps: [term] });
  return (
    <>
      <SearchField placeholder="Procurar na NASA (em inglês, por exemplo Mars)" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <SectionTitle>{term ? `Resultados para "${term}"` : 'Vídeos recentes da NASA'}</SectionTitle>
      <Status r={r} label="A abrir a biblioteca da NASA" />
      {r.data && <VideoList items={r.data} empty={<EmptyState title="Sem vídeos" hint="A NASA não devolveu vídeos para esta pesquisa. Experimente outra palavra em inglês." action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : undefined} />} />}
      <Attribution>NASA Image and Video Library. Conteúdo da NASA em domínio público.</Attribution>
    </>
  );
}

function Commons() {
  const [term, setTerm] = useRouteState<string>('commonsTerm', '');
  const [q, setQ] = useState(term);
  const r = useResource({ load: () => searchCommons(term), cacheUrl: commonsUrl(term), deps: [term] });
  return (
    <>
      <SearchField placeholder="Procurar vídeos livres" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <SectionTitle>{term ? `Resultados para "${term}"` : 'Acabados de publicar no Commons'}</SectionTitle>
      <Status r={r} label="A abrir o Wikimedia Commons" />
      {r.data && <VideoList items={r.data} empty={<EmptyState title="Sem vídeos" hint="O Commons não tem vídeos para esta pesquisa." action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : undefined} />} />}
      <Attribution>Vídeos do Wikimedia Commons com licenças livres. A licença de cada vídeo aparece na sua ficha.</Attribution>
    </>
  );
}

function TmdbFilms() {
  const [term, setTerm] = useRouteState<string>('tmdbTerm', '');
  const [q, setQ] = useState(term);
  const trending = useResource({ load: () => tmdbTrending('movie'), deps: [], enabled: !term });
  const fresh = useResource({ load: () => tmdbNew('movie'), deps: [], enabled: !term });
  const found = useResource({ load: () => tmdbSearch('movie', term), deps: [term], enabled: !!term });
  return (
    <>
      <SearchField placeholder="Procurar filme no TMDB" value={q} onChangeText={setQ} onSubmit={setTerm} />
      {term ? (
        <>
          <SectionTitle>{`Resultados para "${term}"`}</SectionTitle>
          <Status r={found} label="A procurar no TMDB" />
          {found.data && (found.data.length ? <TmdbList items={found.data} /> : <EmptyState title="Nenhum filme encontrado" hint="Experimente outro título." action={{ label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } }} />)}
        </>
      ) : (
        <>
          <SectionTitle>Em alta esta semana</SectionTitle>
          <Status r={trending} label="A carregar o TMDB" />
          {!!trending.data?.length && <TmdbList items={trending.data.slice(0, 15)} />}
          <SectionTitle>Nos cinemas e estreias</SectionTitle>
          <Status r={fresh} label="A carregar as estreias" />
          {!!fresh.data?.length && <TmdbList items={fresh.data.slice(0, 15)} />}
        </>
      )}
      <Attribution>Este produto usa a API do TMDB mas não é endossado nem certificado pelo TMDB.</Attribution>
    </>
  );
}

function Servicos() {
  const openExternal = useExternalApp();
  return (
    <>
      <SectionTitle>Ver no serviço oficial</SectionTitle>
      <View>
        {FREE_SERVICES.map((s, i) => (
          <MediaRow key={s.name} title={s.name} subtitle={s.note} last={i === FREE_SERVICES.length - 1} left={<Cover seed={s.name} width={48} radius={12} />}
            onPress={() => openExternal({ appId: 'none', webUrl: s.url })} />
        ))}
      </View>
      <Attribution>Serviços gratuitos e legais. Cada um abre no seu próprio site.</Attribution>
    </>
  );
}

function Filmes({ tmdbKey }: { tmdbKey: string | null }) {
  const { go } = useNav();
  const [source, setSource] = useRouteState<FilmSource>('filmSource', 'arquivo');
  const sources: { id: FilmSource; label: string }[] = [
    { id: 'arquivo', label: 'Arquivo livre' },
    { id: 'blender', label: 'Animação aberta' },
    { id: 'nasa', label: 'NASA' },
    { id: 'commons', label: 'Commons' },
    ...(tmdbKey ? [{ id: 'tmdb' as const, label: 'Em alta' }] : []),
    { id: 'servicos', label: 'Serviços oficiais' },
  ];
  const active = source === 'tmdb' && !tmdbKey ? 'arquivo' : source;
  const hero = useResource({ load: () => searchFilms('', '', 'recentes'), cacheUrl: filmsUrl('', '', 'recentes'), enabled: active === 'arquivo' });
  const top = active === 'arquivo' ? hero.data?.[0] : undefined;
  return (
    <>
      {top && (
        <Hero label="Filme livre recente" title={top.title} subtitle={[top.year, top.tags?.[0], top.licence].filter(Boolean).join(', ')}
          art={<Cover uri={top.thumb} seed={top.title} width={104} ratio={3 / 4} radius={16} />} onPress={() => go('streaming', 'film', { src: 'ia', id: top.id, title: top.title })}>
          <Button kind="accent" label="Ver filme" onPress={() => go('streaming', 'film', { src: 'ia', id: top.id, title: top.title })} />
        </Hero>
      )}
      <Chips>{sources.map((s) => <Chip key={s.id} label={s.label} active={active === s.id} onPress={() => setSource(s.id)} />)}</Chips>
      {active === 'arquivo' && <Arquivo />}
      {active === 'blender' && <Blender />}
      {active === 'nasa' && <Nasa />}
      {active === 'commons' && <Commons />}
      {active === 'tmdb' && <TmdbFilms />}
      {active === 'servicos' && <Servicos />}
      {!tmdbKey && <TmdbInvite what="Filmes em alta" />}
    </>
  );
}

// ---- Séries

const SHOW_TOPICS = [
  { id: 'drama', label: 'Drama' }, { id: 'comedy', label: 'Comédia' }, { id: 'crime', label: 'Crime' }, { id: 'history', label: 'História' },
  { id: 'family', label: 'Família' }, { id: 'anime', label: 'Anime' }, { id: 'documentary', label: 'Documentário' }, { id: 'novela', label: 'Novelas' },
];

function ShowRows({ shows }: { shows: Show[] }) {
  const { go } = useNav();
  return (
    <View>
      {shows.map((s, i) => (
        <MediaRow key={s.id} title={s.name} subtitle={[s.premiered?.slice(0, 4), s.status === 'Running' ? 'Em exibição' : '', showGenres(s.genres).slice(0, 2).join(', '), s.network?.name ?? s.webChannel?.name].filter(Boolean).join(', ')}
          last={i === shows.length - 1} left={<Cover uri={s.image?.medium} seed={s.name} width={48} ratio={2 / 3} radius={12} />} onPress={() => go('streaming', 'show', { show: s })} />
      ))}
    </View>
  );
}

function Series({ tmdbKey }: { tmdbKey: string | null }) {
  const { go } = useNav();
  const [term, setTerm] = useRouteState<string>('showTerm', '');
  const [topic, setTopic] = useRouteState<string>('showTopic', '');
  const [q, setQ] = useState(term);
  const query = term || topic;
  const today = useResource({ load: airingToday, cacheUrl: scheduleKey(), enabled: !query });
  const shows = useResource({ load: () => searchShows(query, !term), cacheUrl: showsUrl(query), deps: [query, term], enabled: !!query });
  const tmdb = useResource({ load: () => tmdbTrending('tv'), enabled: !!tmdbKey && !query, deps: [tmdbKey] });
  const top = query ? shows.data?.[0] : today.data?.[0];
  const clear = () => { setQ(''); setTerm(''); setTopic(''); };
  return (
    <>
      {top && (
        <Hero label={query ? 'Melhor resultado' : 'Hoje na televisão'} title={top.name} subtitle={[top.premiered?.slice(0, 4), showGenres(top.genres).slice(0, 2).join(', '), top.network?.name ?? top.webChannel?.name].filter(Boolean).join(', ')}
          art={<Cover uri={top.image?.medium} seed={top.name} width={96} ratio={2 / 3} radius={16} />} onPress={() => go('streaming', 'show', { show: top })}>
          <Button kind="ghost" label="Ver detalhes" onPress={() => go('streaming', 'show', { show: top })} />
        </Hero>
      )}
      <SearchField placeholder="Procurar série" value={q} onChangeText={setQ} onSubmit={(v) => { setTopic(''); setTerm(v); }} />
      <Chips>
        <Chip label="Hoje" active={!query} onPress={clear} />
        {SHOW_TOPICS.map((t) => <Chip key={t.id} label={t.label} active={!term && topic === t.id} onPress={() => { setQ(''); setTerm(''); setTopic(t.id); }} />)}
      </Chips>
      {query ? (
        <>
          <SectionTitle>{term ? `Resultados para "${term}"` : `${SHOW_TOPICS.find((t) => t.id === topic)?.label ?? 'Séries'}, as mais recentes primeiro`}</SectionTitle>
          <Status r={shows} label="A procurar séries" />
          {!!shows.data?.length && <ShowRows shows={shows.data.slice(1)} />}
          {shows.data && !shows.data.length && (
            <EmptyState title="Nenhuma série encontrada" hint={`O TVmaze não tem séries para "${query}". Experimente outro nome.`} action={{ label: 'Ver as de hoje', onPress: clear }} />
          )}
        </>
      ) : (
        <>
          {!!tmdbKey && (
            <>
              <SectionTitle>Em alta esta semana</SectionTitle>
              <Status r={tmdb} label="A carregar o TMDB" />
              {!!tmdb.data?.length && <TmdbList items={tmdb.data.slice(0, 10)} />}
            </>
          )}
          <SectionTitle>No ar hoje em Portugal, no Brasil e em streaming</SectionTitle>
          <Status r={today} label="A ver a programação de hoje" />
          {!!today.data?.length && <ShowRows shows={today.data.slice(1, 40)} />}
          {today.data && !today.data.length && <EmptyState title="Sem programação" hint="O TVmaze não tem episódios marcados para hoje." action={{ label: 'Tentar de novo', onPress: today.reload }} />}
          {!tmdbKey && <TmdbInvite what="Séries em alta" />}
        </>
      )}
      <Attribution>Informação de séries: TVmaze, licença CC BY-SA. O NOTHING mostra onde a série passa e abre o serviço oficial.</Attribution>
    </>
  );
}

// ---- Canais de TV

/**
 * TV em directo: só as emissões que cada canal publica no seu próprio site ou canal oficial.
 * O NOTHING não junta nem reproduz sinais de listas de terceiros.
 */
function Canais() {
  const openInside = useOpenInside();
  const [group, setGroup] = useRouteState<string>('tvGroup', '');
  const groups = TV_GROUPS.filter((g) => !group || g === group);
  // Tudo dentro do NOTHING: emissão do canal oficial no leitor incorporado do YouTube (com o id do canal),
  // a página do canal no visualizador interno (só com o nome @), ou o site da emissora.
  const open = (c: TvChannel) => openInside(
    c.youtubeId ? `https://www.youtube.com/channel/${c.youtubeId}/live` : c.youtube ? `https://www.youtube.com/${c.youtube}/live` : c.web,
    { title: c.name },
  );
  return (
    <>
      <Chips>
        <Chip label="Todos" active={!group} onPress={() => setGroup('')} />
        {TV_GROUPS.map((g) => <Chip key={g} label={g} active={group === g} onPress={() => setGroup(g)} />)}
      </Chips>
      {groups.map((g) => {
        const list = TV_CHANNELS.filter((c) => c.group === g);
        if (!list.length) return null;
        return (
          <View key={g}>
            <SectionTitle>{g}</SectionTitle>
            {list.map((c, i) => (
              <MediaRow key={c.id} title={c.name} subtitle={c.note ?? (c.youtubeId ? 'Em directo no canal oficial, dentro do NOTHING' : c.youtube ? 'Canal oficial no YouTube' : 'Site oficial da emissora')} last={i === list.length - 1}
                left={<Cover seed={c.name} width={48} radius={12} />} onPress={() => open(c)} />
            ))}
          </View>
        );
      })}
      <Attribution>Cada emissão abre dentro do NOTHING, no leitor oficial do YouTube ou no site da própria emissora. Algumas emissoras limitam a emissão ao seu país.</Attribution>
    </>
  );
}

// ---- ecrã principal

const TABS = ['Filmes', 'Séries', 'Canais de TV'] as const;
type TabId = (typeof TABS)[number];

function StreamingHome() {
  const { go } = useNav();
  const [tab, setTab] = useRouteState<TabId>('tab', 'Filmes');
  const tmdbKey = useTmdbKey();
  // Puxar para actualizar volta a montar o separador, que pede a lista de novo.
  const [round, setRound] = useState(0);
  return (
    <Screen title="Filmes e séries" onRefresh={() => setRound((n) => n + 1)} refreshing={false}
      right={<IconButton label="Definições dos Filmes e séries" onPress={() => go('streaming', 'definicoes')}><GearGlyph /></IconButton>}>
      <Chips>{TABS.map((t) => <Chip key={t} label={t} active={t === tab} onPress={() => setTab(t)} />)}</Chips>
      {tab === 'Filmes' && <Filmes key={`f${round}`} tmdbKey={tmdbKey} />}
      {tab === 'Séries' && <Series key={`s${round}`} tmdbKey={tmdbKey} />}
      {tab === 'Canais de TV' && <Canais key={`c${round}`} />}
    </Screen>
  );
}

// ---- definições

function SettingsScreen() {
  const openExternal = useExternalApp();
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; msg?: string }>({ kind: 'idle' });
  const [autoFloat, setAutoFloat] = useState(true);
  useEffect(() => {
    getTmdbKey().then((k) => { setKey(k); setSaved(k); });
    load<boolean>('streaming:autoFloat', true).then(setAutoFloat);
  }, []);
  const check = async () => {
    const k = key.trim();
    if (!k) return;
    setState({ kind: 'busy' });
    try {
      await testTmdbKey(k);
      await setTmdbKey(k);
      setSaved(k);
      setState({ kind: 'ok', msg: 'Chave válida e guardada. As novidades e o "Onde ver" já aparecem nos Filmes e séries.' });
    } catch (e: any) {
      setState({ kind: 'error', msg: `${e?.message ?? 'Não foi possível confirmar a chave.'} Confirme que copiou a chave de API (v3) ou o token de leitura.` });
    }
  };
  const remove = async () => { await setTmdbKey(''); setKey(''); setSaved(''); setState({ kind: 'ok', msg: 'Chave apagada do telefone.' }); };
  const toggleFloat = (v: boolean) => { setAutoFloat(v); save('streaming:autoFloat', v); };
  return (
    <Screen title="Definições" subtitle="Filmes e séries">
      <SectionTitle>TMDB, opcional</SectionTitle>
      <T size={14} muted>Com uma chave gratuita do TMDB, o NOTHING mostra filmes e séries em alta, com títulos e sinopses em português, e onde ver cada um em Angola e Portugal. A chave fica só neste telefone. Sem ela, a app continua a funcionar.</T>
      <Field value={key} onChangeText={setKey} placeholder="Cole aqui a chave do TMDB" autoCapitalize="none" autoCorrect={false} secureTextEntry={!!saved && key === saved} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={state.kind === 'busy' ? 'A confirmar' : 'Confirmar e guardar'} disabled={!key.trim() || state.kind === 'busy'} onPress={check} />
        {!!saved && <Button kind="ghost" label="Apagar a chave" onPress={remove} />}
        <Button kind="ghost" label="Pedir uma chave no TMDB" onPress={() => openExternal({ appId: 'none', webUrl: 'https://www.themoviedb.org/settings/api' })} />
      </View>
      {!!state.msg && <T size={14} muted>{state.msg}</T>}

      <SectionTitle>Vídeo</SectionTitle>
      <T size={14} muted>Ao sair de um filme a tocar, o vídeo continua numa janela pequena que pode arrastar.</T>
      <Chips>
        <Chip label="Janela pequena ligada" active={autoFloat} onPress={() => toggleFloat(true)} />
        <Chip label="Desligada" active={!autoFloat} onPress={() => toggleFloat(false)} />
      </Chips>
      <Attribution>Este produto usa a API do TMDB mas não é endossado nem certificado pelo TMDB. Dados de onde ver: JustWatch.</Attribution>
    </Screen>
  );
}

// ---- filme

type FilmPositions = Record<string, number>;
const MAX_FILM_POSITIONS = 100;
const posKey = (src: string, id: string) => (src === 'ia' ? id : `${src}:${id}`);

async function writeFilmPosition(key: string, pos: number | null) {
  const all = await load<FilmPositions>('streaming:pos', {});
  delete all[key];
  if (pos != null) all[key] = Math.floor(pos);
  const keys = Object.keys(all);
  if (keys.length > MAX_FILM_POSITIONS) keys.slice(0, keys.length - MAX_FILM_POSITIONS).forEach((k) => delete all[k]);
  await save('streaming:pos', all);
}

function FilmScreen({ params }: ScreenProps) {
  const src = (['ia', 'commons', 'nasa'].includes(String(params.src)) ? params.src : 'ia') as VideoSourceId;
  const blender = params.blender ? String(params.blender) : '';
  const [id, setId] = useState(String(params.id ?? ''));
  const r = useResource({
    load: async () => {
      let file = id;
      if (!file && blender) { file = await findBlenderFile(blender); setId(file); }
      return filmSource(src, file);
    },
    deps: [src, blender],
    enabled: !!id || !!blender,
  });
  const openExternal = useExternalApp();
  const page = r.data?.page ?? (params.page ? String(params.page) : src === 'ia' && id ? iaPage(id) : 'https://studio.blender.org/films/');
  // Ao abrir um filme, a janela pequena fecha para não haver dois vídeos.
  useEffect(() => { closeFloat(); }, []);
  if (!id && !blender) return <Screen title="Filme"><EmptyState title="Filme não encontrado" hint="Volte à lista e escolha outro filme." /></Screen>;
  return (
    <Screen title={String(params.title ?? 'Filme')}>
      {r.status === 'loading' && <Loading label="A preparar o filme" />}
      {r.status === 'error' && (
        <ErrorState message={`${r.error ?? 'O filme não abriu.'} Tente de novo ou abra a página oficial.`} onRetry={r.reload}>
          <Button kind="ghost" label="Abrir a página oficial" onPress={() => openExternal({ appId: 'none', webUrl: page })} />
        </ErrorState>
      )}
      {r.data && <Film data={r.data} src={src} id={id} startAt={Number(params.startAt) || 0} />}
    </Screen>
  );
}

function Film({ data, src, id, startAt }: { data: FilmData; src: VideoSourceId; id: string; startAt: number }) {
  const openExternal = useExternalApp();
  const handle = useRef<VideoHandle>(null);
  const [resumeAt, setResumeAt] = useState<number | null>(startAt > 5 ? startAt : null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [mini, setMini] = useState(floatAvailable());
  const key = posKey(src, id);
  const autoFloat = useRef(true);
  const leaving = useRef(false);
  const { back } = useNav();
  usePauseAudio();

  useEffect(() => {
    setMini(floatAvailable());
    load<boolean>('streaming:autoFloat', true).then((v) => { autoFloat.current = v; });
    if (startAt > 5) return;
    load<FilmPositions>('streaming:pos', {}).then((all) => { const s = all[key] ?? 0; if (s >= 10) setResumeAt(s); });
  }, [key, startAt]);

  // Lê o estado a cada segundo (no fim do ecrã o leitor já pode ter sido libertado), grava a posição a cada 15 s
  // e, ao sair do ecrã, grava e passa o vídeo para a janela pequena se estiver a tocar.
  const snap = useRef({ pos: 0, dur: 0, playing: false });
  useEffect(() => {
    let ticks = 0;
    const persist = () => {
      const { pos, dur } = snap.current;
      if (pos < 10) return;
      writeFilmPosition(key, dur > 0 && pos >= dur - 30 ? null : pos);
    };
    const t = setInterval(() => {
      const h = handle.current;
      if (h) { try { snap.current = { pos: h.currentTime(), dur: h.player.duration, playing: h.playing() }; } catch {} }
      if (++ticks % 15 === 0) persist();
    }, 1000);
    return () => {
      clearInterval(t);
      persist();
      if ((leaving.current || (autoFloat.current && snap.current.playing)) && floatAvailable()) {
        openFloat({ uri: data.uri, title: data.title, src, id, position: snap.current.pos });
      }
    };
  }, [key, data.uri, data.title, src, id]);

  const toMini = () => {
    const h = handle.current;
    if (h) { try { snap.current = { pos: h.currentTime(), dur: h.player.duration, playing: true }; } catch {} }
    leaving.current = true;
    back();
  };

  return (
    <>
      <VideoPlayerView key={`${data.uri}-${round}`} ref={handle} uri={data.uri} title={data.title} startAt={resumeAt ?? 0}
        onError={() => setFailed(true)} onReady={() => setFailed(false)} onMini={mini ? toMini : undefined} />
      {failed && (
        <ErrorState message="O vídeo não abriu. O servidor da fonte pode estar lento. Tente de novo ou abra a página oficial." onRetry={() => { setFailed(false); setRound((n) => n + 1); }}>
          <Button kind="ghost" label="Abrir a página oficial" onPress={() => openExternal({ appId: 'none', webUrl: data.page })} />
        </ErrorState>
      )}
      {resumeAt != null && <T size={13} muted>{`Retomado em ${fmt(resumeAt)}, onde tinha ficado.`}</T>}
      <View style={{ gap: 6 }}>
        <Dot size={30} accessibilityRole="header" style={{ letterSpacing: 0 }}>{data.title}</Dot>
        <T size={14} muted>{[data.year, fmtLong(data.duration), data.subjects.slice(0, 2).join(', ')].filter(Boolean).join(', ')}</T>
      </View>
      <T size={13} muted>Dois toques à esquerda ou à direita do vídeo recuam ou avançam 10 segundos. O botão de imagem flutuante mantém o vídeo por cima das outras apps.</T>
      <Description text={data.description} english={data.english} />
      <T size={13} muted>{`Licença: ${data.licence}`}</T>
      <Button kind="ghost" label={`Página no ${data.sourceName}`} onPress={() => openExternal({ appId: 'none', webUrl: data.page })} />
      <Attribution>{`Vídeo: ${data.sourceName}.`}</Attribution>
    </>
  );
}

// ---- série

function ShowScreen({ params }: ScreenProps) {
  const s = params.show as Show | undefined;
  const { go } = useNav();
  const openExternal = useExternalApp();
  const tmdbKey = useTmdbKey();
  const match = useResource({ load: () => tmdbSearch('tv', s?.name ?? ''), enabled: !!tmdbKey && !!s?.name, deps: [tmdbKey, s?.id] });
  if (!s?.id) return <Screen title="Série"><EmptyState title="Série não encontrada" hint="Volte à lista e escolha outra série." /></Screen>;
  const where = s.webChannel?.name ?? s.network?.name;
  const years = [s.premiered?.slice(0, 4), s.ended?.slice(0, 4)].filter(Boolean).join(' a ');
  const summary = stripHtml(s.summary);
  const hit = match.data?.find((x) => yearOf(x.date) === s.premiered?.slice(0, 4)) ?? match.data?.[0];
  return (
    <Screen title="Série">
      <Hero label={where ? `Em ${where}` : 'Série'} title={s.name} subtitle={[years, s.status === 'Running' ? 'Em exibição' : '', showGenres(s.genres).join(', '), s.rating?.average ? `Nota ${String(s.rating.average).replace('.', ',')}` : ''].filter(Boolean).join(', ')}
        art={<Cover uri={s.image?.medium} seed={s.name} width={104} ratio={2 / 3} radius={16} />}>
        {!!s.officialSite && <Button kind="accent" label="Ver no serviço oficial" onPress={() => openExternal({ appId: 'none', webUrl: s.officialSite! })} />}
        {!!hit && <Button kind="ghost" label="Onde ver" onPress={() => go('streaming', 'tmdb', { type: 'tv', id: hit.id, title: hit.title })} />}
      </Hero>
      {!!hit?.overview && (
        <>
          <SectionTitle>Sinopse</SectionTitle>
          <T style={{ lineHeight: 26 }}>{hit.overview}</T>
        </>
      )}
      {!hit?.overview && !!summary && (
        <>
          <SectionTitle>Sinopse</SectionTitle>
          <Description text={summary} english={looksEnglish(summary)} />
        </>
      )}
      <Button kind="ghost" label="Ficha no TVmaze" onPress={() => openExternal({ appId: 'none', webUrl: s.url })} />
      <Attribution>{`Dados: TVmaze, CC BY-SA.${hit ? ' Sinopse: TMDB.' : ''}`}</Attribution>
    </Screen>
  );
}

// ---- TMDB: ficha com "Onde ver"

const REGION_LABEL: Record<'AO' | 'PT' | 'BR', string> = { AO: 'Onde ver em Angola', PT: 'Onde ver em Portugal', BR: 'Onde ver no Brasil' };

function TmdbScreen({ params }: ScreenProps) {
  const type = params.type === 'tv' ? 'tv' : 'movie';
  const id = Number(params.id);
  const openExternal = useExternalApp();
  const r = useResource({ load: () => tmdbDetail(type, id), deps: [type, id], enabled: !!id });
  if (!id) return <Screen title="Ficha"><EmptyState title="Ficha não encontrada" hint="Volte à lista e escolha outro título." /></Screen>;
  const d = r.data;
  const regions = d ? (['AO', 'PT', 'BR'] as const).filter((k) => d.regions[k].providers.length) : [];
  return (
    <Screen title={type === 'tv' ? 'Série' : 'Filme'} onRefresh={r.reload} refreshing={r.status === 'loading' && !!d}>
      {r.status === 'loading' && !d && <Loading label="A abrir a ficha" />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? 'O TMDB não respondeu.'} Tente de novo.`} onRetry={r.reload} />}
      {d && (
        <>
          <Hero label={type === 'tv' ? 'Série' : 'Filme'} title={d.title || d.original} subtitle={[yearOf(d.date), d.genres.slice(0, 2).join(', '), d.runtime ? fmtLong(d.runtime * 60) : '', d.seasons ? `${d.seasons} temporadas` : ''].filter(Boolean).join(', ')}
            art={<Cover uri={d.poster} seed={d.title} width={104} ratio={2 / 3} radius={16} />}>
            {!!d.homepage && <Button kind="accent" label="Site oficial" onPress={() => openExternal({ appId: 'none', webUrl: d.homepage! })} />}
          </Hero>
          {!!d.original && d.original !== d.title && <T size={13} muted>{`Título original: ${d.original}`}</T>}
          <SectionTitle>Sinopse</SectionTitle>
          <T style={{ lineHeight: 26 }}>{d.overview || 'Ainda não há sinopse em português para este título.'}</T>
          {regions.map((k) => (
            <View key={k}>
              <SectionTitle>{REGION_LABEL[k]}</SectionTitle>
              {d.regions[k].providers.map((p, i, arr) => {
                const site = providerSite(p.name) ?? d.regions[k].link;
                return (
                  <MediaRow key={`${k}-${p.name}`} title={p.name} subtitle={site ? `${p.kind}, abrir o serviço oficial` : p.kind} last={i === arr.length - 1}
                    left={p.logo ? <Image source={{ uri: p.logo }} style={{ width: 44, height: 44, borderRadius: 12 }} accessibilityIgnoresInvertColors /> : <Cover seed={p.name} width={44} radius={12} />}
                    onPress={site ? () => openExternal({ appId: 'none', webUrl: site }) : undefined} />
                );
              })}
            </View>
          ))}
          {!regions.length && <EmptyState title="Sem serviços conhecidos" hint="O TMDB não indica onde ver este título em Angola, Portugal ou no Brasil." />}
          <Attribution>Este produto usa a API do TMDB mas não é endossado nem certificado pelo TMDB. Dados de onde ver: JustWatch.</Attribution>
        </>
      )}
    </Screen>
  );
}

registerModule({
  id: 'streaming',
  title: 'Filmes e séries',
  glyph: 'F',
  tagline: 'Filmes livres, séries e TV em directo',
  order: 2,
  screens: { index: StreamingHome, film: FilmScreen, show: ShowScreen, tmdb: TmdbScreen, definicoes: SettingsScreen },
  search: async (q) => {
    const key = await getTmdbKey();
    const [shows, films, tm] = await Promise.allSettled([searchShows(q), searchFilms(q, '', 'vistos'), key ? tmdbSearch('movie', q) : Promise.resolve([] as TmdbItem[])]);
    return [
      ...(tm.status === 'fulfilled' ? tm.value.slice(0, 3).map((x) => ({ id: `tmdb-${x.id}`, moduleId: 'streaming', title: x.title, subtitle: ['Filme', yearOf(x.date)].filter(Boolean).join(', '), screen: 'tmdb', params: { type: 'movie', id: x.id, title: x.title } })) : []),
      ...(films.status === 'fulfilled' ? films.value.slice(0, 3).map((f) => ({ id: f.id, moduleId: 'streaming', title: f.title, subtitle: ['Filme livre', f.licence?.toLowerCase()].filter(Boolean).join(', '), screen: 'film', params: { src: 'ia', id: f.id, title: f.title } })) : []),
      ...(shows.status === 'fulfilled' ? shows.value.slice(0, 3).map((s) => ({ id: `show-${s.id}`, moduleId: 'streaming', title: s.name, subtitle: 'Série', screen: 'show', params: { show: s } })) : []),
    ];
  },
  sources: [
    { name: 'Internet Archive', url: 'https://archive.org/developers/', licence: 'Sem chave; filmes com licença de domínio público ou Creative Commons' },
    { name: 'Wikimedia Commons', url: 'https://commons.wikimedia.org/w/api.php', licence: 'Sem chave; vídeos com licenças livres, indicadas em cada ficha' },
    { name: 'NASA Image and Video Library', url: 'https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf', licence: 'Sem chave; domínio público' },
    { name: 'Blender Studio', url: 'https://studio.blender.org/films/', licence: 'Filmes abertos com licença Creative Commons' },
    { name: 'TVmaze', url: 'https://www.tvmaze.com/api', licence: 'Sem chave; CC BY-SA; pelo menos 20 pedidos por 10 s' },
    { name: 'TMDB', url: 'https://developer.themoviedb.org/docs', licence: 'Opcional; chave gratuita do utilizador guardada no telefone; onde ver: JustWatch' },
  ],
});
