/*
 * Géneros e estados de espírito do catálogo, com o termo que cada fonte aceita.
 * A lusofonia vem primeiro. Sem importações.
 */

export type Genre = {
  id: string;
  label: string;
  luso?: boolean;
  /** Audius: género oficial da API ou, sem ele, termo de pesquisa. */
  audius: { genre?: string; query?: string };
  jamendo: string;
  cc: string;
  /** Internet Archive: assunto (subject) nas colecções de música livre. */
  ia: string;
};

export const GENRES: Genre[] = [
  { id: 'kizomba', label: 'Kizomba', luso: true, audius: { query: 'kizomba' }, jamendo: 'kizomba', cc: 'african', ia: 'kizomba' },
  { id: 'semba', label: 'Semba', luso: true, audius: { query: 'semba' }, jamendo: 'african', cc: 'african', ia: 'semba' },
  { id: 'kuduro', label: 'Kuduro', luso: true, audius: { query: 'kuduro' }, jamendo: 'kuduro', cc: 'african', ia: 'kuduro' },
  { id: 'afrohouse', label: 'Afro house', luso: true, audius: { query: 'afro house' }, jamendo: 'afrohouse', cc: 'house', ia: 'afro house' },
  { id: 'fado', label: 'Fado', luso: true, audius: { query: 'fado' }, jamendo: 'fado', cc: 'portuguese', ia: 'fado' },
  { id: 'mpb', label: 'MPB e bossa nova', luso: true, audius: { query: 'bossa nova' }, jamendo: 'bossanova', cc: 'brazilian', ia: 'bossa nova' },
  { id: 'afrobeats', label: 'Afrobeats', luso: true, audius: { query: 'afrobeats' }, jamendo: 'afrobeat', cc: 'afrobeat', ia: 'afrobeat' },
  { id: 'gospel', label: 'Gospel', luso: true, audius: { genre: 'Devotional' }, jamendo: 'gospel', cc: 'gospel', ia: 'gospel' },
  { id: 'electronica', label: 'Electrónica', audius: { genre: 'Electronic' }, jamendo: 'electronic', cc: 'electronic', ia: 'electronic' },
  { id: 'hiphop', label: 'Hip-hop', audius: { genre: 'Hip-Hop/Rap' }, jamendo: 'hiphop', cc: 'hip_hop', ia: 'hip hop' },
  { id: 'pop', label: 'Pop', audius: { genre: 'Pop' }, jamendo: 'pop', cc: 'pop', ia: 'pop' },
  { id: 'rnb', label: 'R&B e soul', audius: { genre: 'R&B/Soul' }, jamendo: 'rnb', cc: 'soul', ia: 'soul' },
  { id: 'reggae', label: 'Reggae', audius: { genre: 'Reggae' }, jamendo: 'reggae', cc: 'reggae', ia: 'reggae' },
  { id: 'dancehall', label: 'Dancehall', audius: { genre: 'Dancehall' }, jamendo: 'dancehall', cc: 'dancehall', ia: 'dancehall' },
  { id: 'jazz', label: 'Jazz', audius: { genre: 'Jazz' }, jamendo: 'jazz', cc: 'jazz', ia: 'jazz' },
  { id: 'classica', label: 'Clássica', audius: { genre: 'Classical' }, jamendo: 'classical', cc: 'classical', ia: 'classical' },
  { id: 'rock', label: 'Rock', audius: { genre: 'Rock' }, jamendo: 'rock', cc: 'rock', ia: 'rock' },
  { id: 'house', label: 'House', audius: { genre: 'House' }, jamendo: 'house', cc: 'house', ia: 'house' },
  { id: 'lofi', label: 'Lo-fi', audius: { genre: 'Lo-Fi' }, jamendo: 'lofi', cc: 'lofi', ia: 'lo-fi' },
  { id: 'ambiente', label: 'Ambiente', audius: { genre: 'Ambient' }, jamendo: 'ambient', cc: 'ambient', ia: 'ambient' },
  { id: 'acustica', label: 'Acústica', audius: { genre: 'Acoustic' }, jamendo: 'acoustic', cc: 'acoustic', ia: 'acoustic' },
  { id: 'folk', label: 'Folk', audius: { genre: 'Folk' }, jamendo: 'folk', cc: 'folk', ia: 'folk' },
  { id: 'blues', label: 'Blues', audius: { genre: 'Blues' }, jamendo: 'blues', cc: 'blues', ia: 'blues' },
  { id: 'mundo', label: 'Músicas do mundo', audius: { genre: 'World' }, jamendo: 'world', cc: 'world', ia: 'world' },
];

export type Mood = { id: string; label: string; audius: string; jamendo: string; cc: string };

export const MOODS: Mood[] = [
  { id: 'calma', label: 'Calma', audius: 'Peaceful', jamendo: 'calm', cc: 'chill' },
  { id: 'energia', label: 'Energia', audius: 'Energizing', jamendo: 'energetic', cc: 'energetic' },
  { id: 'alegria', label: 'Alegria', audius: 'Upbeat', jamendo: 'happy', cc: 'happy' },
  { id: 'romance', label: 'Romance', audius: 'Romantic', jamendo: 'romantic', cc: 'romantic' },
  { id: 'concentracao', label: 'Concentração', audius: 'Sophisticated', jamendo: 'relaxing', cc: 'instrumental' },
  { id: 'melancolia', label: 'Melancolia', audius: 'Melancholy', jamendo: 'sad', cc: 'sad' },
  { id: 'festa', label: 'Festa', audius: 'Excited', jamendo: 'party', cc: 'dance' },
  { id: 'treino', label: 'Treino', audius: 'Empowering', jamendo: 'motivational', cc: 'beat' },
  { id: 'sono', label: 'Para dormir', audius: 'Tender', jamendo: 'sleep', cc: 'ambient' },
];

export const genreById = (id?: string | null) => GENRES.find((g) => g.id === id) ?? null;
export const moodById = (id?: string | null) => MOODS.find((m) => m.id === id) ?? null;

/** Colecções de música livre no Internet Archive, com o nome em português. */
export const IA_COLLECTIONS: { id: string; label: string; query: string; kind: 'track' | 'book' }[] = [
  { id: 'netlabels', label: 'Netlabels', query: 'collection:(netlabels)', kind: 'track' },
  { id: 'aovivo', label: 'Concertos ao vivo', query: 'collection:(etree) AND NOT collection:(stream_only)', kind: 'track' },
  { id: 'fma', label: 'Free Music Archive', query: 'collection:(freemusicarchive)', kind: 'track' },
  { id: 'classica', label: 'Clássica, Musopen', query: '(collection:(musopen) OR subject:(musopen))', kind: 'track' },
  { id: 'comunidade', label: 'Áudio da comunidade', query: 'collection:(opensource_audio)', kind: 'track' },
];
export const iaCollectionById = (id?: string | null) => IA_COLLECTIONS.find((c) => c.id === id) ?? null;
