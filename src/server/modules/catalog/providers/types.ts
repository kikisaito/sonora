import { AppError } from "../../../core/errors";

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
