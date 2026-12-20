/**
 * Módulo catalog: música de los proveedores (Deezer principal, iTunes respaldo),
 * canciones y artistas canónicos sin duplicados, géneros y previews.
 * Dueño de: genres, genre_aliases, artists, artist_aliases, songs,
 * provider_tracks, song_artists, song_genres.
 */
export {
  searchTracks,
  discoverTracks,
  discoverPreview,
  resetChartCache,
  resolveTrack,
  getPlayable,
  checkAvailability,
  getSong,
  getArtist,
  songIdsFor,
  listGenres,
  mergeSongs,
  mergeArtists,
  type TrackSearchResult,
  type DiscoverTrack,
  type ResolvedTrack,
  type Playable,
  type SongInfo,
  type ArtistInfo,
} from "./service";
export type { ProviderName } from "./providers/types";
export { embedUrl, playerMode, EMBED_ORIGINS, type PlayerMode } from "./embed";
