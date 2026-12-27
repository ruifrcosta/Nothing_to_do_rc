import { getJson, HttpError, qs } from '@nothing/core/http';
import { secretLoad, secretSave } from '@nothing/core/security';
import { cached, cooldown, spacer } from '@nothing/services/net/net';

/*
 * Metadados de música para as páginas de artista e álbum. Nada aqui toca música.
 * MusicBrainz (CC0, sem chave, 1 pedido por segundo, User-Agent próprio obrigatório).
 * Cover Art Archive (capas, sem chave). ListenBrainz (estatísticas públicas de audições, sem chave).
 * Last.fm (artistas semelhantes) só com a chave gratuita que a pessoa escrever nas definições.
 */

const MB = 'https://musicbrainz.org/ws/2';
const UA = { 'User-Agent': 'NOTHING-launcher/1.0 (Android)' };
const mbSpace = spacer(1100);
const mbPause = cooldown('MusicBrainz');
const H = 3600000;

async function mb<T>(path: string, p: Record<string, string | number>, ttlMs = 24 * H): Promise<T> {
  const url = `${MB}${path}?${qs({ ...p, fmt: 'json' })}`;
  return cached(`mb:${url}`, ttlMs, async () => {
    mbPause.check();
    try {
      return await mbSpace(() => getJson<T>(url, { ttlMs: 0, timeoutMs: 20000, headers: UA, retries: 0 }));
    } catch (e) {
      // 503 é a resposta do MusicBrainz a quem passa de um pedido por segundo.
      if (e instanceof HttpError && e.status === 503) mbPause.hit(new HttpError('', 429), 5000);
      mbPause.hit(e, 30000);
      throw e;
    }
  });
}

/** Capa de um grupo de lançamentos (álbum, EP, single) no Cover Art Archive. Sem capa, a imagem falha e aparece arte em pontos. */
export const rgCover = (id: string, size: 250 | 500 = 250) => `https://coverartarchive.org/release-group/${id}/front-${size}`;

export type MbArtist = {
  id: string; name: string; type?: string; country?: string; area?: string; begin?: string; end?: string; ended?: boolean;
  disambiguation?: string; genres: string[];
  related: { id: string; name: string; relation: string }[];
  links: { site: string; url: string }[];
};
export type MbGroup = { id: string; title: string; date?: string; type: string; secondary: string[] };
export type MbTrack = { id: string; position: string; title: string; length?: number; artist?: string };
export type MbAlbum = {
  id: string; title: string; artist: string; artistId?: string; date?: string; type?: string; label?: string; country?: string;
  tracks: { disc: number; format?: string; items: MbTrack[] }[]; releaseId?: string;
};

const TYPE_PT: Record<string, string> = { Person: 'Artista', Group: 'Grupo', Orchestra: 'Orquestra', Choir: 'Coro', Character: 'Personagem', Other: 'Outro' };
export const groupTypePt: Record<string, string> = { Album: 'Álbuns', EP: 'EP', Single: 'Singles', Broadcast: 'Emissões', Other: 'Outros' };
const SECONDARY_PT: Record<string, string> = { Compilation: 'Colectânea', Live: 'Ao vivo', Remix: 'Remisturas', Soundtrack: 'Banda sonora', DJmix: 'Mistura de DJ', 'Mixtape/Street': 'Mixtape', Demo: 'Maqueta', Interview: 'Entrevista', Spokenword: 'Falado', Audiobook: 'Audiolivro', Audiodrama: 'Teatro radiofónico' };
export const secondaryPt = (s: string) => SECONDARY_PT[s] ?? s;
const REL_PT: Record<string, string> = {
  'member of band': 'Membro', collaboration: 'Colaboração', 'is person': 'Pseudónimo', 'subgroup': 'Subgrupo', 'supporting musician': 'Músico convidado',
  'vocal supporting musician': 'Voz convidada', 'instrumental supporting musician': 'Músico convidado', 'teacher': 'Professor', 'founder': 'Fundador',
  'tribute': 'Homenagem', 'sibling': 'Família', 'parent': 'Família', 'married': 'Família', 'voice actor': 'Dobragem', 'conductor position': 'Maestro',
};
const GENRE_PT: Record<string, string> = {
  'singer-songwriter': 'cantautor', 'hip hop': 'hip-hop', electronic: 'electrónica', classical: 'clássica', world: 'música do mundo', african: 'africana',
  'alternative rock': 'rock alternativo', 'pop rock': 'pop rock', dance: 'dança', latin: 'latina', 'contemporary r&b': 'R&B', 'r&b': 'R&B', soundtrack: 'banda sonora',
  instrumental: 'instrumental', 'hard rock': 'rock pesado', 'heavy metal': 'metal', experimental: 'experimental', ambient: 'ambiente', house: 'house', 'film score': 'banda sonora',
  'portuguese': 'portuguesa', 'brazilian': 'brasileira', 'angolan': 'angolana', 'traditional': 'tradicional', 'children\'s music': 'música infantil', christian: 'cristã',
};
const genrePt = (g: string) => GENRE_PT[g.toLowerCase()] ?? g;
const LINK_PT: Record<string, string> = {
  'official homepage': 'Página oficial', bandcamp: 'Bandcamp', soundcloud: 'SoundCloud', youtube: 'YouTube', 'free streaming': 'Ouvir grátis', streaming: 'Serviço de música',
  wikidata: 'Wikidata', wikipedia: 'Wikipédia', 'social network': 'Rede social', discogs: 'Discogs', allmusic: 'AllMusic', 'last.fm': 'Last.fm', 'purchase for download': 'Comprar',
};

type RawArtist = {
  id: string; name: string; type?: string; country?: string; area?: { name?: string }; disambiguation?: string;
  'life-span'?: { begin?: string; end?: string; ended?: boolean }; genres?: { name: string; count: number }[]; tags?: { name: string; count: number }[];
  relations?: { type: string; direction?: string; artist?: { id: string; name: string }; url?: { resource: string } }[];
};

/** Procura o artista pelo nome e devolve o identificador do mais provável. */
export async function findArtist(name: string): Promise<{ id: string; name: string } | null> {
  const r = await mb<{ artists?: { id: string; name: string; score?: number }[] }>('/artist', { query: `artist:"${name.replace(/"/g, '')}"`, limit: 5 }, 7 * 24 * H);
  const list = r.artists ?? [];
  const exact = list.find((a) => a.name.toLowerCase() === name.toLowerCase() && (a.score ?? 0) >= 90);
  const best = exact ?? list[0];
  return best ? { id: best.id, name: best.name } : null;
}

export async function artist(id: string): Promise<MbArtist> {
  const a = await mb<RawArtist>(`/artist/${encodeURIComponent(id)}`, { inc: 'artist-rels+url-rels+genres+tags' });
  const seen = new Set<string>();
  const related = (a.relations ?? []).filter((x) => x.artist && !seen.has(x.artist.id) && seen.add(x.artist.id))
    .map((x) => ({ id: x.artist!.id, name: x.artist!.name, relation: REL_PT[x.type] ?? 'Relacionado' }));
  const links = (a.relations ?? []).filter((x) => x.url?.resource?.startsWith('https://') && LINK_PT[x.type])
    .map((x) => ({ site: LINK_PT[x.type], url: x.url!.resource }))
    .filter((l, i, arr) => arr.findIndex((y) => y.url === l.url) === i).slice(0, 8);
  const genres = (a.genres?.length ? a.genres : a.tags ?? []).sort((x, y) => y.count - x.count).slice(0, 5).map((g) => genrePt(g.name));
  return {
    id: a.id, name: a.name, type: a.type ? TYPE_PT[a.type] ?? a.type : undefined, country: a.country, area: a.area?.name,
    begin: a['life-span']?.begin, end: a['life-span']?.end, ended: a['life-span']?.ended, disambiguation: a.disambiguation, genres, related, links,
  };
}

/** Discografia: álbuns, EP e singles do artista, os mais recentes primeiro. */
export async function discography(id: string): Promise<MbGroup[]> {
  const out: MbGroup[] = [];
  for (let offset = 0; offset < 300; offset += 100) {
    const r = await mb<{ 'release-groups'?: { id: string; title: string; 'first-release-date'?: string; 'primary-type'?: string; 'secondary-types'?: string[] }[]; 'release-group-count'?: number }>(
      '/release-group', { artist: id, type: 'album|ep|single', limit: 100, offset });
    for (const g of r['release-groups'] ?? []) out.push({ id: g.id, title: g.title, date: g['first-release-date'] || undefined, type: g['primary-type'] ?? 'Other', secondary: g['secondary-types'] ?? [] });
    if (out.length >= (r['release-group-count'] ?? 0) || !(r['release-groups'] ?? []).length) break;
  }
  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

type RawRelease = {
  id: string; title: string; date?: string; country?: string; status?: string;
  'artist-credit'?: { name: string; artist?: { id: string } }[]; 'label-info'?: { label?: { name: string } }[];
  'release-group'?: { id: string; 'primary-type'?: string; 'first-release-date'?: string; title?: string };
  media?: { position: number; format?: string; tracks?: { id: string; number: string; title: string; length?: number | null; 'artist-credit'?: { name: string }[] }[] }[];
};
const credit = (c?: { name: string; joinphrase?: string }[]) => (c ?? []).map((x) => x.name + (x.joinphrase ?? '')).join('').trim();

/** Ficha de um álbum: escolhe a edição oficial mais antiga e lê a lista de faixas. */
export async function album(groupId: string): Promise<MbAlbum> {
  const g = await mb<{ id: string; title: string; 'first-release-date'?: string; 'primary-type'?: string; 'artist-credit'?: { name: string; joinphrase?: string; artist?: { id: string } }[]; releases?: { id: string; date?: string; status?: string; country?: string }[] }>(
    `/release-group/${encodeURIComponent(groupId)}`, { inc: 'releases+artist-credits' });
  const releases = (g.releases ?? []).slice().sort((a, b) => Number(b.status === 'Official') - Number(a.status === 'Official') || (a.date || '9999').localeCompare(b.date || '9999'));
  const base: MbAlbum = {
    id: g.id, title: g.title, artist: credit(g['artist-credit']), artistId: g['artist-credit']?.[0]?.artist?.id, date: g['first-release-date'] || undefined,
    type: g['primary-type'], tracks: [],
  };
  const pick = releases[0];
  if (!pick) return base;
  const r = await mb<RawRelease>(`/release/${pick.id}`, { inc: 'recordings+artist-credits+labels' });
  return {
    ...base, releaseId: r.id, label: r['label-info']?.[0]?.label?.name, country: r.country,
    tracks: (r.media ?? []).map((md) => ({
      disc: md.position, format: md.format,
      items: (md.tracks ?? []).map((t) => ({ id: t.id, position: t.number, title: t.title, length: t.length ?? undefined, artist: credit(t['artist-credit']) || undefined })),
    })),
  };
}

/** Procura um álbum pelo título e pelo artista (vindo de outra fonte, como o Deezer). */
export async function findAlbum(title: string, artistName?: string): Promise<string | null> {
  const clean = (s: string) => s.replace(/["\\]/g, '').replace(/\s*[([].*?(deluxe|remaster|edition|edição|version|versão).*?[)\]]/gi, '').trim();
  const query = `releasegroup:"${clean(title)}"${artistName ? ` AND artist:"${clean(artistName)}"` : ''}`;
  const r = await mb<{ 'release-groups'?: { id: string; score?: number }[] }>('/release-group', { query, limit: 3 }, 7 * 24 * H);
  return r['release-groups']?.[0]?.id ?? null;
}

// ---- ListenBrainz: as mais ouvidas (estatísticas públicas)

export type LbTop = { id: string; title: string; release?: string; listens: number; length?: number };
export async function topRecordings(artistId: string): Promise<LbTop[]> {
  const url = `https://api.listenbrainz.org/1/popularity/top-recordings-for-artist/${encodeURIComponent(artistId)}`;
  const r = await cached(`lb:${url}`, 24 * H, () => getJson<{ recording_mbid: string; recording_name: string; release_name?: string; total_listen_count?: number; length?: number }[]>(url, { ttlMs: 0, timeoutMs: 15000, headers: UA }));
  return (Array.isArray(r) ? r : []).slice(0, 10).map((x) => ({ id: x.recording_mbid, title: x.recording_name, release: x.release_name, listens: x.total_listen_count ?? 0, length: x.length }));
}

// ---- Last.fm, opcional, com a chave da pessoa

const LF_KEY = 'audio:lastfmKey';
export const getLastfmKey = () => secretLoad(LF_KEY);
export const setLastfmKey = (k: string) => secretSave(LF_KEY, k.trim());

export async function lastfmSimilar(name: string, mbid: string | undefined, key: string): Promise<{ name: string; mbid?: string }[]> {
  if (!key) return [];
  const url = `https://ws.audioscrobbler.com/2.0/?${qs({ method: 'artist.getsimilar', ...(mbid ? { mbid } : { artist: name }), api_key: key, format: 'json', limit: 12, autocorrect: 1 })}`;
  const r = await cached(`lastfm:similar:${mbid ?? name}`, 24 * H, () => getJson<{ similarartists?: { artist?: { name: string; mbid?: string }[] }; error?: number; message?: string }>(url, { ttlMs: 0, timeoutMs: 15000 }));
  if (r.error) throw new HttpError(r.error === 10 ? 'A chave do Last.fm não é válida. Confirme-a nas definições da Música.' : 'O Last.fm não respondeu como esperado.');
  return (r.similarartists?.artist ?? []).map((a) => ({ name: a.name, mbid: a.mbid || undefined }));
}

/** Confirma a chave com um pedido simples antes de a guardar. */
export async function checkLastfmKey(key: string) {
  const url = `https://ws.audioscrobbler.com/2.0/?${qs({ method: 'artist.getinfo', artist: 'Bonga', api_key: key.trim(), format: 'json' })}`;
  const r = await getJson<{ error?: number }>(url, { ttlMs: 0, timeoutMs: 15000, retries: 0 });
  if (r.error) throw new HttpError('O Last.fm recusou esta chave.');
}
