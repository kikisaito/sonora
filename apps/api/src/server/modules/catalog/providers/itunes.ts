import { AppError } from "../../../core/errors";
import { fetchJson, sanitizeTrack, type MusicProvider, type ProviderTrack } from "./types";

const API = "https://itunes.apple.com";
/** Tienda usada para la disponibilidad de previews. */
const COUNTRY = "MX";
/** iTunes permite unas 20 peticiones por minuto; dejamos margen. */
const MAX_PER_MINUTE = 18;

interface ItTrack {
  wrapperType?: string;
  kind?: string;
  trackId: number;
  trackName: string;
  artistId: number;
  artistName: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
}

const calls: number[] = [];

/** Limitador en memoria (por proceso) para no superar el límite de iTunes. */
function takeSlot(): void {
  const now = Date.now();
  while (calls.length && now - calls[0]! > 60_000) calls.shift();
  if (calls.length >= MAX_PER_MINUTE) {
    throw new AppError("UPSTREAM", "Demasiadas búsquedas seguidas; inténtalo en unos segundos");
  }
  calls.push(now);
}

/** Solo para pruebas. */
export function resetItunesLimiter(): void {
  calls.length = 0;
}

function toTrack(t: ItTrack): ProviderTrack {
  return {
    provider: "itunes",
    providerTrackId: String(t.trackId),
    isrc: null, // la API pública de iTunes no da ISRC
    title: t.trackName,
    albumTitle: t.collectionName ?? null,
    coverUrl: t.artworkUrl100?.replace(/\d+x\d+bb/, "600x600bb") ?? null,
    durationMs: t.trackTimeMillis ?? null,
    previewUrl: t.previewUrl ?? null,
    previewExpiresAt: null,
    providerUrl: t.trackViewUrl ?? null,
    artists: [{ providerArtistId: String(t.artistId), name: t.artistName, imageUrl: null, isMain: true }],
    genres: t.primaryGenreName ? [t.primaryGenreName] : [],
  };
}

const isSong = (t: ItTrack) => t.wrapperType === "track" && t.kind === "song";

export const itunes: MusicProvider = {
  name: "itunes",

  async search(query, limit) {
    takeSlot();
    const url = `${API}/search?term=${encodeURIComponent(query)}&entity=song&limit=${limit}&country=${COUNTRY}`;
    const body = await fetchJson<{ results?: ItTrack[] }>(url, "itunes");
    return (body.results ?? []).filter(isSong).map((t) => sanitizeTrack(toTrack(t)));
  },

  async getTrack(id) {
    takeSlot();
    const url = `${API}/lookup?id=${encodeURIComponent(id)}&entity=song&country=${COUNTRY}`;
    const body = await fetchJson<{ results?: ItTrack[] }>(url, "itunes");
    const t = body.results?.find(isSong);
    const track = t ? sanitizeTrack(toTrack(t)) : null;
    return track?.previewUrl ? track : null; // sin preview segura = no disponible
  },
};
