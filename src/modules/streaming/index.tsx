import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { registerModule, type ScreenProps } from '../../core/registry';
import { getJson, qs } from '../../core/http';
import { useResource, type ResourceState } from '../../core/useResource';
import { useNav, useRouteState } from '../../core/nav';
import { load, save } from '../../core/storage';
import { usePlayer } from '../../core/player';
import { chat, useLlm } from '../../core/llm';
import { TV_CHANNELS } from '../../data/offline';
import { Attribution, Button, Chip, Chips, Dot, EmptyState, ErrorState, Loading, Screen, SearchField, SectionTitle, SourceNote, T } from '../../ui/kit';
import { useExternalApp } from '../../ui/ExternalAppSheet';
import { Cover, fmt, fmtLong, Hero, MediaRow } from '../audio/ui';
import { channels, COUNTRIES, listUrl, type Channel } from './iptv';

/*
 * Filmes e séries: filmes de domínio público do Internet Archive, informação de séries do TVmaze
 * e canais de TV em directo das listas públicas do iptv-org. Tudo legal e sem chave.
 */

// ---- Filmes: Internet Archive, só itens marcados como domínio público ou Creative Commons

const IA = 'https://archive.org';
const COLLECTIONS = 'feature_films OR Film_Noir OR SciFi_Horror OR silent_films OR Comedy_Films';
type IADoc = { identifier: string; title: string; year?: string; licenseurl?: string; subject?: string | string[] };

const FILM_GENRES: { id: string; label: string }[] = [
  { id: '', label: 'Todos' },
  { id: 'comedy', label: 'Comédia' },
  { id: 'horror', label: 'Terror' },
  { id: 'science fiction', label: 'Ficção científica' },
  { id: 'film noir', label: 'Film noir' },
  { id: 'western', label: 'Western' },
  { id: 'drama', label: 'Drama' },
  { id: 'mystery', label: 'Mistério' },
  { id: 'war', label: 'Guerra' },
  { id: 'animation', label: 'Animação' },
  { id: 'silent', label: 'Cinema mudo' },
];

const SUBJECT: Record<string, string> = {
  comedy: 'Comédia', horror: 'Terror', drama: 'Drama', western: 'Western', 'film noir': 'Film noir', noir: 'Film noir', 'science fiction': 'Ficção científica',
  'sci-fi': 'Ficção científica', scifi: 'Ficção científica', mystery: 'Mistério', crime: 'Crime', war: 'Guerra', romance: 'Romance', adventure: 'Aventura',
  animation: 'Animação', cartoon: 'Animação', cartoons: 'Animação', silent: 'Cinema mudo', 'silent film': 'Cinema mudo', thriller: 'Suspense', musical: 'Musical',
  documentary: 'Documentário', action: 'Acção', family: 'Família', fantasy: 'Fantasia', 'martial arts': 'Artes marciais', biography: 'Biografia', history: 'História',
};
const subjects = (s?: string | string[]) => {
  const list = (Array.isArray(s) ? s : s ? s.split(/[;,]/) : []).map((x) => SUBJECT[x.trim().toLowerCase()]).filter((x): x is string => !!x);
  return [...new Set(list)];
};
const licenceLabel = (url?: string) => (/publicdomain/i.test(url ?? '') ? 'Domínio público' : /creativecommons/i.test(url ?? '') ? 'Creative Commons' : '');
const thumb = (id: string) => `${IA}/services/img/${encodeURIComponent(id)}`;

const filmsUrl = (term = '', genre = '') =>
  `${IA}/advancedsearch.php?${qs({
    q: `collection:(${COLLECTIONS}) AND mediatype:(movies) AND (licenseurl:*publicdomain* OR licenseurl:*creativecommons*)${genre ? ` AND subject:("${genre}")` : ''}${term ? ` AND title:(${term.replace(/[()":]/g, ' ')})` : ''}`,
    'fl[]': 'identifier', rows: 40, output: 'json', 'sort[]': 'downloads desc',
  })}&fl[]=title&fl[]=year&fl[]=licenseurl&fl[]=subject`;

async function searchFilms(term = '', genre = ''): Promise<IADoc[]> {
  const res = await getJson<{ response?: { docs?: IADoc[] } }>(filmsUrl(term, genre), { ttlMs: 60 * 60000 });
  return (res.response?.docs ?? []).filter((d) => d?.identifier).map((d) => ({ ...d, title: String(d.title ?? d.identifier) }));
}

type FilmData = { uri: string; title: string; description: string; licence: string; year: string; duration: number; english: boolean; subjects: string[] };

/** "1:23:45", "83 min" ou segundos: devolve segundos. */
function seconds(v?: string | number): number {
  if (v == null) return 0;
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?/);
  if (parts) return parts[3] != null ? Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) : Number(parts[1]) * 60 + Number(parts[2]);
  const min = s.match(/(\d+)\s*min/i);
  return min ? Number(min[1]) * 60 : 0;
}

/** Verifica se um texto parece estar em inglês (palavras frequentes de cada língua). */
function looksEnglish(text: string) {
  const en = (text.match(/\b(the|and|of|with|is|his|her|in|to|from|who|this)\b/gi) ?? []).length;
  const pt = (text.match(/\b(o|os|as|de|do|da|que|com|não|uma|um|para|em)\b/gi) ?? []).length;
  return en >= 3 && en > pt;
}

async function filmSource(id: string): Promise<FilmData> {
  const meta = await getJson<{ files?: { name: string; format?: string; length?: string }[]; metadata?: any }>(`${IA}/metadata/${encodeURIComponent(id)}`, { ttlMs: 24 * 3600000 });
  const files = meta.files ?? [];
  const md = meta.metadata ?? {};
  const file = files.find((f) => /h\.264|mpeg4/i.test(f.format ?? '') && /\.mp4$/i.test(f.name)) ?? files.find((f) => /\.mp4$/i.test(f.name));
  if (!file) throw new Error('Este filme não tem versão MP4 para reproduzir aqui.');
  const desc = String(Array.isArray(md.description) ? md.description[0] : md.description ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);
  const language = String(Array.isArray(md.language) ? md.language[0] : md.language ?? '').toLowerCase();
  return {
    uri: `${IA}/download/${encodeURIComponent(id)}/${encodeURIComponent(file.name)}`,
    title: String(md.title ?? id),
    description: desc,
    licence: licenceLabel(md.licenseurl) || 'Ver a página do item',
    year: String(md.year ?? md.date ?? '').slice(0, 4),
    duration: seconds(md.runtime) || seconds(file.length),
    english: !!desc && (/^(en|eng|english)/.test(language) || (!/^(pt|por|portug)/.test(language) && looksEnglish(desc))),
    subjects: subjects(md.subject),
  };
}

// ---- Séries: TVmaze, licença CC BY-SA

type Show = { id: number; name: string; genres: string[]; premiered?: string; ended?: string; summary?: string; image?: { medium: string; original?: string }; officialSite?: string; url: string; network?: { name: string }; webChannel?: { name: string }; rating?: { average?: number } };
const showsUrl = (q: string) => `https://api.tvmaze.com/search/shows?${qs({ q })}`;
const strip = (h?: string) => (h ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const SHOW_GENRE: Record<string, string> = {
  Drama: 'Drama', Comedy: 'Comédia', Action: 'Acção', Adventure: 'Aventura', Crime: 'Crime', Thriller: 'Suspense', Horror: 'Terror', Romance: 'Romance',
  'Science-Fiction': 'Ficção científica', Fantasy: 'Fantasia', Mystery: 'Mistério', Family: 'Família', Children: 'Infantil', Anime: 'Anime', History: 'História',
  War: 'Guerra', Western: 'Western', Music: 'Música', Sports: 'Desporto', Medical: 'Medicina', Legal: 'Justiça', Supernatural: 'Sobrenatural', Espionage: 'Espionagem',
  Food: 'Culinária', Travel: 'Viagens', Nature: 'Natureza', DIY: 'Faça você mesmo',
};
const showGenres = (g: string[] = []) => g.map((x) => SHOW_GENRE[x]).filter(Boolean) as string[];
const SHOW_TOPICS = ['drama', 'comedy', 'crime', 'history', 'family'];
const SHOW_TOPIC_LABEL: Record<string, string> = { drama: 'Drama', comedy: 'Comédia', crime: 'Crime', history: 'História', family: 'Família' };

async function searchShows(q: string): Promise<Show[]> {
  const r = await getJson<{ show?: Show }[]>(showsUrl(q), { ttlMs: 60 * 60000 });
  return (Array.isArray(r) ? r : []).map((x) => x.show).filter((s): s is Show => !!s?.id).map((s) => ({ ...s, genres: s.genres ?? [] }));
}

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
      ) : (
        <>
          <T style={{ lineHeight: 26 }}>{text}</T>
          {english && <T size={13} muted>Descrição original em inglês.</T>}
        </>
      )}
      {!!err && <T size={13} muted>{err}</T>}
      {english && llm.status === 'ready' && !out && <Button kind="ghost" label={busy ? 'A traduzir' : 'Traduzir'} disabled={busy} onPress={translate} style={{ alignSelf: 'flex-start' }} />}
      {english && !!out && !busy && <Button kind="ghost" label="Ver o original" onPress={() => setOut(null)} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

function Status<T>({ r, label }: { r: ResourceState<T>; label: string }) {
  return (
    <>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !r.data && <Loading label={label} />}
      {r.status === 'error' && <ErrorState message={`${r.error ?? ''} Verifique a ligação e tente de novo.`} onRetry={r.reload} />}
    </>
  );
}

/** Ao abrir um vídeo, a música pára para não tocar por cima. */
function usePauseAudio() {
  const audio = usePlayer();
  useEffect(() => { if (audio.playing) audio.toggle(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---- ecrã principal

const TABS = ['Filmes', 'Séries', 'Canais de TV'] as const;
type TabId = (typeof TABS)[number];

function Filmes() {
  const { go } = useNav();
  const [term, setTerm] = useRouteState<string>('filmTerm', '');
  const [genre, setGenre] = useRouteState<string>('filmGenre', '');
  const [q, setQ] = useState(term);
  const films = useResource({ load: () => searchFilms(term, genre), cacheUrl: filmsUrl(term, genre), deps: [term, genre] });
  const top = films.data?.[0];
  const rest = films.data?.slice(term ? 0 : 1) ?? [];
  return (
    <>
      {top && !term && (
        <Hero label="Em destaque" title={top.title} subtitle={[top.year, subjects(top.subject)[0], licenceLabel(top.licenseurl)].filter(Boolean).join(', ')}
          art={<Cover uri={thumb(top.identifier)} seed={top.title} width={104} ratio={3 / 4} radius={16} />} onPress={() => go('streaming', 'film', { id: top.identifier })}>
          <Button kind="accent" label="Ver filme" onPress={() => go('streaming', 'film', { id: top.identifier })} />
        </Hero>
      )}
      <SearchField placeholder="Procurar filme clássico" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>{FILM_GENRES.map((g) => <Chip key={g.id || 'all'} label={g.label} active={genre === g.id} onPress={() => setGenre(g.id)} />)}</Chips>
      <SectionTitle>{term ? `Resultados para "${term}"` : 'Mais vistos'}</SectionTitle>
      <Status r={films} label="A abrir o arquivo" />
      <View>
        {rest.map((f, i) => (
          <MediaRow key={f.identifier} title={f.title} subtitle={[f.year, subjects(f.subject)[0], licenceLabel(f.licenseurl)].filter(Boolean).join(', ')} last={i === rest.length - 1}
            left={<Cover uri={thumb(f.identifier)} seed={f.title} width={52} ratio={3 / 4} radius={12} />} onPress={() => go('streaming', 'film', { id: f.identifier })} />
        ))}
      </View>
      {films.data && !films.data.length && (
        <EmptyState title="Nenhum filme encontrado" hint={term ? `Não há filmes livres com "${term}" no título. Os títulos estão sobretudo em inglês: experimente o título original.` : 'Não há filmes livres neste género. Escolha outro.'}
          action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : { label: 'Ver todos', onPress: () => setGenre('') }} />
      )}
      <Attribution>Filmes: Internet Archive, apenas itens com licença de domínio público ou Creative Commons.</Attribution>
    </>
  );
}

function Series() {
  const { go } = useNav();
  const [term, setTerm] = useRouteState<string>('showTerm', '');
  const [q, setQ] = useState(term);
  const query = term || 'drama';
  const shows = useResource({ load: () => searchShows(query), cacheUrl: showsUrl(query), deps: [query] });
  const top = shows.data?.[0];
  return (
    <>
      {top && (
        <Hero label={term ? 'Melhor resultado' : 'Em destaque'} title={top.name} subtitle={[top.premiered?.slice(0, 4), showGenres(top.genres).slice(0, 2).join(', '), top.network?.name ?? top.webChannel?.name].filter(Boolean).join(', ')}
          art={<Cover uri={top.image?.medium} seed={top.name} width={96} ratio={2 / 3} radius={16} />} onPress={() => go('streaming', 'show', { show: top })}>
          <Button kind="ghost" label="Ver detalhes" onPress={() => go('streaming', 'show', { show: top })} />
        </Hero>
      )}
      <SearchField placeholder="Procurar série" value={q} onChangeText={setQ} onSubmit={setTerm} />
      <Chips>{SHOW_TOPICS.map((t) => <Chip key={t} label={SHOW_TOPIC_LABEL[t]} active={query === t} onPress={() => { setQ(''); setTerm(t === 'drama' ? '' : t); }} />)}</Chips>
      <Status r={shows} label="A procurar séries" />
      <View>
        {shows.data?.slice(1).map((s, i, arr) => (
          <MediaRow key={s.id} title={s.name} subtitle={[s.premiered?.slice(0, 4), showGenres(s.genres).slice(0, 2).join(', '), s.network?.name ?? s.webChannel?.name].filter(Boolean).join(', ')} last={i === arr.length - 1}
            left={<Cover uri={s.image?.medium} seed={s.name} width={48} ratio={2 / 3} radius={12} />} onPress={() => go('streaming', 'show', { show: s })} />
        ))}
      </View>
      {shows.data && !shows.data.length && (
        <EmptyState title="Nenhuma série encontrada" hint={term ? `O TVmaze não tem séries com "${term}". Experimente outro nome.` : 'O TVmaze não devolveu séries. Tente de novo.'}
          action={term ? { label: 'Limpar pesquisa', onPress: () => { setQ(''); setTerm(''); } } : { label: 'Tentar de novo', onPress: shows.reload }} />
      )}
      <Attribution>Informação de séries: TVmaze, licença CC BY-SA. O NOTHING mostra onde a série passa e abre o serviço oficial.</Attribution>
    </>
  );
}

function ChannelList({ list }: { list: Channel[] }) {
  const { go } = useNav();
  return (
    <View>
      {list.map((c, i) => (
        <MediaRow key={c.id} title={c.name} subtitle={[c.categories.slice(0, 2).join(', '), c.quality, ...c.notes].filter(Boolean).join(', ') || 'Em directo'} last={i === list.length - 1}
          left={<Cover uri={c.logo} seed={c.name} width={48} radius={12} />} onPress={() => go('streaming', 'channel', { channel: c })} />
      ))}
    </View>
  );
}

function CountryChannels({ code, label, filter, limit }: { code: string; label: string; filter: string; limit?: number }) {
  const r = useResource({ load: () => channels(code), cacheUrl: listUrl(code), deps: [code] });
  const f = filter.toLowerCase();
  const list = (r.data ?? []).filter((c) => !f || c.name.toLowerCase().includes(f));
  return (
    <>
      <SectionTitle>{label}</SectionTitle>
      <Status r={r} label="A carregar os canais" />
      {list.length > 0 && <ChannelList list={limit ? list.slice(0, limit) : list} />}
      {r.data && !list.length && <T size={14} muted>{f ? `Sem canais com "${filter}".` : 'Sem canais com sinal público de momento.'}</T>}
    </>
  );
}

function Canais() {
  const openExternal = useExternalApp();
  const [country, setCountry] = useRouteState<string>('tvCountry', '');
  const [filter, setFilter] = useState('');
  const others = COUNTRIES.filter((c) => c.code !== 'ao' && c.code !== 'pt');
  return (
    <>
      <SearchField placeholder="Filtrar canais pelo nome" value={filter} onChangeText={setFilter} onSubmit={setFilter} />
      <Chips>
        <Chip label="Angola e Portugal" active={!country} onPress={() => setCountry('')} />
        {others.map((c) => <Chip key={c.code} label={c.label} active={country === c.code} onPress={() => setCountry(c.code)} />)}
      </Chips>
      {country ? (
        <CountryChannels code={country} label={COUNTRIES.find((c) => c.code === country)?.label ?? ''} filter={filter} />
      ) : (
        <>
          <CountryChannels code="ao" label="Angola" filter={filter} />
          <CountryChannels code="pt" label="Portugal" filter={filter} />
          <SectionTitle>Noutros serviços</SectionTitle>
          <View>
            {TV_CHANNELS.map((c, i) => (
              <MediaRow key={c.id} title={c.name} subtitle={`Directo no site oficial, ${c.lang}`} last={i === TV_CHANNELS.length - 1} left={<Cover seed={c.name} width={48} radius={12} />}
                onPress={() => c.youtube
                  ? openExternal({ appId: 'youtube', deepLink: `youtube://www.youtube.com/${c.youtube}/live`, androidDeepLink: `https://www.youtube.com/${c.youtube}/live`, webUrl: c.web, alternative: { label: 'Abrir no YouTube pelo navegador', run: () => openExternal({ appId: 'none', webUrl: `https://www.youtube.com/${c.youtube}/live` }) } })
                  : openExternal({ appId: 'none', webUrl: c.web })} />
            ))}
          </View>
        </>
      )}
      <Attribution>Lista de canais: iptv-org, domínio público. O sinal é publicado por cada canal; alguns podem estar fora do ar.</Attribution>
    </>
  );
}

function StreamingHome() {
  const [tab, setTab] = useRouteState<TabId>('tab', 'Filmes');
  // Puxar para actualizar volta a montar o separador, que pede a lista de novo.
  const [round, setRound] = useState(0);
  return (
    <Screen title="Filmes e séries" onRefresh={() => setRound((n) => n + 1)} refreshing={false}>
      <Chips>{TABS.map((t) => <Chip key={t} label={t} active={t === tab} onPress={() => setTab(t)} />)}</Chips>
      {tab === 'Filmes' && <Filmes key={round} />}
      {tab === 'Séries' && <Series key={round} />}
      {tab === 'Canais de TV' && <Canais key={round} />}
    </Screen>
  );
}

// ---- filme

type FilmPositions = Record<string, number>;
const MAX_FILM_POSITIONS = 100;

async function writeFilmPosition(id: string, pos: number | null) {
  const all = await load<FilmPositions>('streaming:pos', {});
  delete all[id];
  if (pos != null) all[id] = Math.floor(pos);
  const keys = Object.keys(all);
  if (keys.length > MAX_FILM_POSITIONS) keys.slice(0, keys.length - MAX_FILM_POSITIONS).forEach((k) => delete all[k]);
  await save('streaming:pos', all);
}

function FilmScreen({ params }: ScreenProps) {
  const id = String(params.id ?? '');
  const r = useResource({ load: () => filmSource(id), deps: [id], enabled: !!id });
  const openExternal = useExternalApp();
  if (!id) return <Screen title="Filme"><EmptyState title="Filme não encontrado" hint="Volte à lista e escolha outro filme." /></Screen>;
  return (
    <Screen title="Filme">
      {r.status === 'loading' && <Loading label="A preparar o filme" />}
      {r.status === 'error' && (
        <ErrorState message={`${r.error ?? ''} Tente de novo ou abra a página do filme.`} onRetry={r.reload}>
          <Button kind="ghost" label="Abrir no Internet Archive" onPress={() => openExternal({ appId: 'none', webUrl: `${IA}/details/${id}` })} />
        </ErrorState>
      )}
      {r.data && <Film data={r.data} id={id} />}
    </Screen>
  );
}

function Film({ data, id }: { data: FilmData; id: string }) {
  const player = useVideoPlayer(data.uri);
  const openExternal = useExternalApp();
  const [resumedAt, setResumedAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const last = useRef({ pos: 0, dur: 0 });
  usePauseAudio();

  // Retoma quando o vídeo fica pronto; regista falhas de reprodução.
  useEffect(() => {
    let saved = 0;
    let ready = false;
    let done = false;
    const apply = () => {
      if (done || !ready || saved < 10) return;
      done = true;
      try {
        if (!player.duration || saved < player.duration - 30) { player.currentTime = saved; setResumedAt(saved); }
      } catch {}
    };
    load<FilmPositions>('streaming:pos', {}).then((all) => { saved = all[id] ?? 0; apply(); });
    try { ready = player.status === 'readyToPlay'; } catch {}
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') { ready = true; setFailed(false); apply(); }
      if (status === 'error') setFailed(true);
    });
    return () => sub.remove();
  }, [player, id]);

  // Lê a posição a cada 5 s e grava a cada 15 s e ao sair do ecrã.
  useEffect(() => {
    let ticks = 0;
    const persist = () => {
      const { pos, dur } = last.current;
      if (pos < 10) return;
      writeFilmPosition(id, dur > 0 && pos >= dur - 30 ? null : pos);
    };
    const t = setInterval(() => {
      try { last.current = { pos: player.currentTime, dur: player.duration }; } catch { return; }
      if (++ticks % 3 === 0) persist();
    }, 5000);
    return () => { clearInterval(t); persist(); };
  }, [player, id]);

  return (
    <>
      <View style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: '#000', aspectRatio: 16 / 9 }}>
        <VideoView player={player} style={{ flex: 1 }} nativeControls allowsPictureInPicture />
      </View>
      {failed && (
        <ErrorState message="O vídeo não abriu. O servidor do arquivo pode estar lento. Tente de novo ou abra a página do filme." onRetry={() => { setFailed(false); try { player.replace(data.uri); player.play(); } catch {} }}>
          <Button kind="ghost" label="Abrir no Internet Archive" onPress={() => openExternal({ appId: 'none', webUrl: `${IA}/details/${id}` })} />
        </ErrorState>
      )}
      {resumedAt != null && <T size={13} muted>{`Retomado em ${fmt(resumedAt)}, onde tinha ficado.`}</T>}
      <View style={{ gap: 6 }}>
        <Dot size={30} accessibilityRole="header" style={{ letterSpacing: 0 }}>{data.title}</Dot>
        <T size={14} muted>{[data.year, fmtLong(data.duration), data.subjects.slice(0, 2).join(', ')].filter(Boolean).join(', ')}</T>
      </View>
      <Description text={data.description} english={data.english} />
      <T size={13} muted>{`Licença: ${data.licence}`}</T>
      <Button kind="ghost" label="Página do filme no Internet Archive" onPress={() => openExternal({ appId: 'none', webUrl: `${IA}/details/${id}` })} />
      <Attribution>Filme: Internet Archive.</Attribution>
    </>
  );
}

// ---- série

function ShowScreen({ params }: ScreenProps) {
  const s = params.show as Show | undefined;
  const openExternal = useExternalApp();
  if (!s?.id) return <Screen title="Série"><EmptyState title="Série não encontrada" hint="Volte à lista e escolha outra série." /></Screen>;
  const where = s.webChannel?.name ?? s.network?.name;
  const years = [s.premiered?.slice(0, 4), s.ended?.slice(0, 4)].filter(Boolean).join(' a ');
  const summary = strip(s.summary);
  return (
    <Screen title="Série">
      <Hero label={where ? `Em ${where}` : 'Série'} title={s.name} subtitle={[years, showGenres(s.genres).join(', '), s.rating?.average ? `Nota ${String(s.rating.average).replace('.', ',')}` : ''].filter(Boolean).join(', ')}
        art={<Cover uri={s.image?.medium} seed={s.name} width={104} ratio={2 / 3} radius={16} />}>
        {!!s.officialSite && <Button kind="accent" label="Ver no site oficial" onPress={() => openExternal({ appId: 'none', webUrl: s.officialSite! })} />}
      </Hero>
      {!!summary && <SectionTitle>Sinopse</SectionTitle>}
      <Description text={summary} english={looksEnglish(summary)} />
      <Button kind="ghost" label="Ficha no TVmaze" onPress={() => openExternal({ appId: 'none', webUrl: s.url })} />
      <Attribution>Dados: TVmaze, CC BY-SA.</Attribution>
    </Screen>
  );
}

// ---- canal de TV

function ChannelScreen({ params }: ScreenProps) {
  const c = params.channel as Channel | undefined;
  if (!c?.url) return <Screen title="Canal"><EmptyState title="Canal não encontrado" hint="Volte à lista e escolha outro canal." /></Screen>;
  return <Screen title="Em directo"><Live channel={c} /></Screen>;
}

function Live({ channel: c }: { channel: Channel }) {
  const source = useMemo<VideoSource>(() => ({ uri: c.url, headers: c.headers, contentType: /\.m3u8/i.test(c.url) ? 'hls' : 'auto' }), [c.url, c.headers]);
  const player = useVideoPlayer(source, (p) => { try { p.play(); } catch {} });
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  usePauseAudio();

  useEffect(() => {
    try { if (player.status === 'readyToPlay') setState('ready'); } catch {}
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') setState('ready');
      else if (status === 'error') setState('error');
    });
    // Sem resposta em 25 s, o sinal é dado como indisponível.
    const timer = setTimeout(() => setState((s) => (s === 'loading' ? 'error' : s)), 25000);
    return () => { sub.remove(); clearTimeout(timer); };
  }, [player, attempt]);

  const retry = () => {
    setState('loading');
    setAttempt((a) => a + 1);
    try { player.replace(source); player.play(); } catch { setState('error'); }
  };
  const country = COUNTRIES.find((x) => x.code === c.country)?.label;

  return (
    <>
      <View style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: '#000', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center' }}>
        {state !== 'error' && <VideoView player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} nativeControls allowsPictureInPicture />}
        {state === 'loading' && <T size={14} style={{ color: '#FFFFFF' }}>A ligar ao canal</T>}
        {state === 'error' && <T size={14} style={{ color: '#FFFFFF', textAlign: 'center', paddingHorizontal: 24 }}>Sem sinal</T>}
      </View>
      {state === 'error' && (
        <ErrorState message="Este canal não está a transmitir agora ou não permite ver o sinal a partir daqui. Tente de novo mais tarde ou escolha outro canal." onRetry={retry} />
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Cover uri={c.logo} seed={c.name} width={56} radius={14} />
        <View style={{ flex: 1, gap: 2 }}>
          <Dot size={26} numberOfLines={2} accessibilityRole="header" style={{ letterSpacing: 0 }}>{c.name}</Dot>
          <T size={14} muted>{[country, c.categories.join(', '), c.quality].filter(Boolean).join(', ')}</T>
        </View>
      </View>
      {c.notes.map((n) => <T key={n} size={13} muted>{`${n}.`}</T>)}
      <Attribution>Lista de canais: iptv-org, domínio público. O sinal é do próprio canal.</Attribution>
    </>
  );
}

registerModule({
  id: 'streaming',
  title: 'Filmes e séries',
  glyph: 'F',
  tagline: 'Filmes livres, séries e TV em directo',
  order: 2,
  screens: { index: StreamingHome, film: FilmScreen, show: ShowScreen, channel: ChannelScreen },
  search: async (q) => {
    const [shows, films] = await Promise.allSettled([searchShows(q), searchFilms(q)]);
    return [
      ...(films.status === 'fulfilled' ? films.value.slice(0, 3).map((f) => ({ id: f.identifier, moduleId: 'streaming', title: f.title, subtitle: ['Filme', licenceLabel(f.licenseurl).toLowerCase()].filter(Boolean).join(', '), screen: 'film', params: { id: f.identifier } })) : []),
      ...(shows.status === 'fulfilled' ? shows.value.slice(0, 3).map((s) => ({ id: `show-${s.id}`, moduleId: 'streaming', title: s.name, subtitle: 'Série', screen: 'show', params: { show: s } })) : []),
    ];
  },
  sources: [
    { name: 'Internet Archive', url: 'https://archive.org/developers/', licence: 'Sem chave; filmes com licença de domínio público ou Creative Commons' },
    { name: 'TVmaze', url: 'https://www.tvmaze.com/api', licence: 'Sem chave; CC BY-SA; pelo menos 20 pedidos por 10 s' },
    { name: 'iptv-org', url: 'https://github.com/iptv-org/iptv', licence: 'Listas de canais em domínio público (Unlicense); o sinal é de cada canal' },
  ],
});
