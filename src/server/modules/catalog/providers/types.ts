import { AppError } from "../../../core/errors";
import { cleanText, truncate } from "../../../core/text";

export type ProviderName = "deezer" | "itunes";

export interface ProviderArtist {
  providerArtistId: string;
  name: string;
  imageUrl: string | null;
  isMain: boolean;
}

/** Una pista tal como la describe un proveedor, ya normalizada. */
export interface ProviderTrack {
  provider: ProviderName;
  providerTrackId: string;
  isrc: string | null;
  title: string;
  albumTitle: string | null;
  coverUrl: string | null;
  durationMs: number | null;
  previewUrl: string | null;
  /** Cuándo caduca la URL de preview (Deezer la firma; iTunes no caduca). */
  previewExpiresAt: Date | null;
  providerUrl: string | null;
  artists: ProviderArtist[];
  /** Nombres de género del proveedor (sin traducir). */
  genres: string[];
}

/**
 * Contrato que cumple cada proveedor de música. El resto de la app solo
 * habla con proveedores a través de esta interfaz.
 */
export interface MusicProvider {
  readonly name: ProviderName;
  /** Búsqueda rápida; puede devolver datos incompletos (sin géneros). */
  search(query: string, limit: number): Promise<ProviderTrack[]>;
  /** Detalle completo. `null` si la pista no existe o ya no está disponible. */
  getTrack(providerTrackId: string): Promise<ProviderTrack | null>;
}

const TIMEOUT_MS = 6000;

/** GET JSON con tiempo límite. Los fallos de red se convierten en AppError UPSTREAM. */
export async function fetchJson<T>(url: string, provider: ProviderName): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  } catch {
    throw new AppError("UPSTREAM", `No se pudo contactar con ${provider}`);
  }
  if (!res.ok) throw new AppError("UPSTREAM", `${provider} respondió ${res.status}`);
  return (await res.json()) as T;
}

/** Dominios de los que aceptamos URLs del proveedor (previews, portadas y enlaces). */
const ALLOWED_HOSTS = /(^|\.)(dzcdn\.net|deezer\.com|apple\.com|mzstatic\.com)$/i;

/** URL del proveedor solo si es https y de un dominio conocido (A08/A10). */
export function safeProviderUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && ALLOWED_HOSTS.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Texto del proveedor: limpio y con longitud acotada. */
export function safeProviderText(raw: unknown, max: number): string {
  return truncate(cleanText(typeof raw === "string" ? raw : String(raw ?? "")), max);
}

/** Todo lo que llega de un proveedor pasa por aquí antes de usarse. */
export function sanitizeTrack(t: ProviderTrack): ProviderTrack {
  return {
    ...t,
    providerTrackId: safeProviderText(t.providerTrackId, 64),
    isrc: t.isrc && /^[A-Z0-9]{3,15}$/i.test(t.isrc) ? t.isrc.toUpperCase() : null,
    title: safeProviderText(t.title, 300) || "Sin título",
    albumTitle: t.albumTitle ? safeProviderText(t.albumTitle, 300) || null : null,
    coverUrl: safeProviderUrl(t.coverUrl),
    durationMs: Number.isFinite(t.durationMs) && t.durationMs! > 0 && t.durationMs! < 86_400_000 ? Math.round(t.durationMs!) : null,
    previewUrl: safeProviderUrl(t.previewUrl),
    providerUrl: safeProviderUrl(t.providerUrl),
    artists: t.artists.slice(0, 10).map((a) => ({
      ...a,
      providerArtistId: safeProviderText(a.providerArtistId, 64),
      name: safeProviderText(a.name, 200) || "Artista desconocido",
      imageUrl: safeProviderUrl(a.imageUrl),
    })),
    genres: t.genres.slice(0, 5).map((g) => safeProviderText(g, 60)).filter(Boolean),
  };
}
