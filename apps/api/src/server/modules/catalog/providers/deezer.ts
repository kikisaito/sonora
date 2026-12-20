import { fetchJson, sanitizeTrack, type MusicProvider, type ProviderTrack } from "./types";

const API = "https://api.deezer.com";

interface DzArtist { id: number; name: string; picture_medium?: string; role?: string }
interface DzTrack {
  id: number;
  title: string;
  isrc?: string;
  link?: string;
  duration?: number;
  preview?: string;
  readable?: boolean;
  artist: DzArtist;
  contributors?: DzArtist[];
  album?: { id: number; title?: string; cover_xl?: string; cover_big?: string };
}
interface DzError { error?: { code: number; message: string } }

/** Las previews de Deezer van firmadas: `...?hdnea=exp=1797096170~...` */
export function deezerPreviewExpiry(url: string | undefined): Date | null {
  const m = url?.match(/exp=(\d+)/);
  return m ? new Date(Number(m[1]) * 1000) : null;
}

function toTrack(t: DzTrack, genres: string[] = []): ProviderTrack {
  const people = t.contributors?.length ? t.contributors : [t.artist];
  return {
    provider: "deezer",
    providerTrackId: String(t.id),
    isrc: t.isrc || null,
    title: t.title,
    albumTitle: t.album?.title ?? null,
    coverUrl: t.album?.cover_xl ?? t.album?.cover_big ?? null,
    durationMs: t.duration ? t.duration * 1000 : null,
    previewUrl: t.preview || null,
    previewExpiresAt: deezerPreviewExpiry(t.preview),
    providerUrl: t.link ?? null,
    artists: people.map((a, i) => ({
      providerArtistId: String(a.id),
      name: a.name,
      imageUrl: a.picture_medium ?? null,
      isMain: a.role ? a.role === "Main" : i === 0,
    })),
    genres,
  };
}

export const deezer: MusicProvider = {
  name: "deezer",

  async search(query, limit) {
    const url = `${API}/search?q=${encodeURIComponent(query)}&limit=${limit}`;
    const body = await fetchJson<{ data?: DzTrack[] } & DzError>(url, "deezer");
    return (body.data ?? []).filter((t) => t.readable !== false).map((t) => sanitizeTrack(toTrack(t)));
  },

  /** Lista pública de éxitos de Deezer (sin clave): rellena Explorar cuando hay poco publicado. */
  async chart(limit) {
    const body = await fetchJson<{ data?: DzTrack[] } & DzError>(`${API}/chart/0/tracks?limit=${Math.min(Math.max(limit, 1), 100)}`, "deezer");
    return (body.data ?? []).filter((t) => t.readable !== false).map((t) => sanitizeTrack(toTrack(t)));
  },

  async getTrack(id) {
    const t = await fetchJson<DzTrack & DzError>(`${API}/track/${encodeURIComponent(id)}`, "deezer");
    if (t.error || t.readable === false || !t.preview) return null;
    let genres: string[] = [];
    if (t.album?.id) {
      const album = await fetchJson<{ genres?: { data?: { name: string }[] } } & DzError>(
        `${API}/album/${t.album.id}`,
        "deezer",
      ).catch(() => null);
      genres = album?.genres?.data?.map((g) => g.name) ?? [];
    }
    const track = sanitizeTrack(toTrack(t, genres));
    return track.previewUrl ? track : null; // sin preview segura = no disponible
  },
};
