/**
 * Reproductores oficiales de los proveedores (docs/PROVEEDORES.md, opción B).
 *
 * PLAYER_MODE:
 * - "preview" (por defecto): nuestro reproductor con las previews de 30 s.
 * - "embed": cada post usa el widget oficial (Deezer) o el embed de Apple
 *   Music. Las URLs de previews dejan de salir del servidor.
 *
 * La URL del iframe se construye SOLO con piezas validadas (ids numéricos y
 * país de dos letras) sobre un host fijo: nunca se copia una URL recibida.
 */
import type { ProviderName } from "./providers/types";

export type PlayerMode = "preview" | "embed";

/** Orígenes que pueden ir en un iframe (CSP frame-src y comprobación del cliente). */
export const EMBED_ORIGINS = ["https://widget.deezer.com", "https://embed.music.apple.com"] as const;

export function playerMode(): PlayerMode {
  return process.env.PLAYER_MODE === "embed" ? "embed" : "preview";
}

const ID = /^\d{1,20}$/;

/** URL del reproductor oficial de una pista, o null si no se puede construir con seguridad. */
export function embedUrl(provider: ProviderName, providerTrackId: string, providerUrl: string | null): string | null {
  if (provider === "deezer") {
    return ID.test(providerTrackId) ? `https://widget.deezer.com/widget/dark/track/${providerTrackId}?autoplay=false` : null;
  }
  // iTunes: el embed necesita país y álbum, que vienen en trackViewUrl:
  // https://music.apple.com/us/album/<slug>/<albumId>?i=<trackId>
  if (!providerUrl || !ID.test(providerTrackId)) return null;
  try {
    const u = new URL(providerUrl);
    if (u.protocol !== "https:" || !/^(music|itunes)\.apple\.com$/.test(u.hostname)) return null;
    const parts = u.pathname.split("/").filter(Boolean);
    const country = parts[0]?.toLowerCase();
    const albumId = parts.at(-1);
    if (!country || !/^[a-z]{2}$/.test(country) || parts[1] !== "album" || !albumId || !ID.test(albumId)) return null;
    if (u.searchParams.get("i") !== providerTrackId) return null;
    return `https://embed.music.apple.com/${country}/album/${albumId}?i=${providerTrackId}`;
  } catch {
    return null;
  }
}
