/*
 * Esquema único do catálogo de música aberta: faixas, álbuns, artistas e páginas.
 * A app e a função catalogo (db/neon/functions/catalogo) falam este mesmo formato.
 * Sem importações além das licenças, para correr nos dois lados.
 */
import type { Licence, SourceId } from './licencas';

export type CatKind = 'track' | 'podcast' | 'book' | 'story';

export type CatTrack = {
  /** Identificador com o prefixo da fonte (au:, jam-, ia:, cc:, lv:, pod:, dz:), igual ao do leitor. */
  id: string;
  source: SourceId;
  kind: CatKind;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  artwork?: string;
  /** Segundos; 0 quando a fonte não diz. */
  duration: number;
  /** Endereço para ouvir em directo. */
  streamUrl: string;
  /** Endereço do ficheiro para guardar, só quando a licença deixa. */
  downloadUrl?: string;
  /** A licença deixa guardar no telefone (licencas.downloadAllowed). */
  download: boolean;
  licence: Licence;
  /** Página da faixa na fonte, para a atribuição. */
  homepage?: string;
  genre?: string;
  plays?: number;
  /** Amostra curta (Deezer): nunca se transfere. */
  preview?: boolean;
};

export type CatAlbum = {
  id: string;
  source: SourceId;
  title: string;
  artist: string;
  artistId?: string;
  artwork?: string;
  year?: string;
  count?: number;
  licence?: Licence;
  homepage?: string;
};

export type CatArtist = {
  id: string;
  source: SourceId;
  name: string;
  artwork?: string;
  followers?: number;
  tracks?: number;
  homepage?: string;
};

export type CatPlaylist = {
  id: string;
  source: SourceId;
  name: string;
  by: string;
  artwork?: string;
  count: number;
};

/** Página de resultados. `next` é o cursor opaco para a página seguinte; sem ele, acabou. */
export type Page<T> = { items: T[]; next?: string; total?: number };

export type SearchResult = {
  tracks: Page<CatTrack>;
  albums: CatAlbum[];
  artists: CatArtist[];
  playlists: CatPlaylist[];
};

export type ArtistPage = { artist: CatArtist; tracks: Page<CatTrack>; albums: CatAlbum[] };
export type AlbumPage = { album: CatAlbum; tracks: CatTrack[] };

/** Página vazia. */
export const emptyPage = <T>(): Page<T> => ({ items: [] });

/** Faixa no formato do leitor do NOTHING (packages/core/player.tsx), com licença e transferência. */
export function toPlayerTrack(t: CatTrack) {
  return {
    id: t.id,
    title: t.title,
    subtitle: t.preview ? `${t.artist}, amostra de 30 segundos` : t.artist,
    uri: t.streamUrl,
    kind: t.kind,
    artwork: t.artwork,
    homepage: t.homepage,
    artistId: t.artistId,
    duration: t.duration,
    genre: t.genre,
    plays: t.plays,
    preview: t.preview,
    licence: t.licence.label,
    licenceUrl: t.licence.url,
    attribution: t.licence.attribution,
    download: t.download,
    downloadUrl: t.download ? t.downloadUrl ?? t.streamUrl : undefined,
    source: t.source,
  };
}
