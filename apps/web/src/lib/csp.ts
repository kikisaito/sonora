/**
 * Content-Security-Policy de la web (OWASP A05/A03). La calcula src/proxy.ts
 * con un nonce nuevo en cada petición.
 * - Scripts: solo los que llevan el nonce ('strict-dynamic' para los que
 *   ellos cargan). Sin 'unsafe-inline'.
 * - Estilos: 'unsafe-inline' (las librerías de UI inyectan estilos en tiempo
 *   de ejecución; inyectar CSS es mucho menos grave que inyectar JS).
 * - connect-src: la propia web y la API (NEXT_PUBLIC_API_URL). Nada más.
 * - Imágenes y vídeos: el almacenamiento de la API (MEDIA_ORIGIN), los proveedores
 *   de música y la CDN de GIPHY (los GIF se muestran desde allí, no se alojan aquí).
 * - Iframes: solo los reproductores oficiales (se muestran si la API está en
 *   PLAYER_MODE=embed; permitirlos siempre no abre nada más).
 */
export const EMBED_ORIGINS = ["https://widget.deezer.com", "https://embed.music.apple.com"] as const;

function origin(value: string | undefined): string {
  try {
    return value ? new URL(value).origin : "";
  } catch {
    return "";
  }
}

export function contentSecurityPolicy(nonce: string, env: Record<string, string | undefined> = process.env): string {
  const isDev = env.NODE_ENV === "development";
  const apiOrigin = origin(env.NEXT_PUBLIC_API_URL);
  const media = origin(env.MEDIA_ORIGIN);
  const list = (...xs: string[]) => xs.filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    list("script-src 'self'", `'nonce-${nonce}'`, "'strict-dynamic'", isDev ? "'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'",
    list("img-src 'self' data: blob:", media, "https://*.dzcdn.net https://*.mzstatic.com https://*.googleusercontent.com https://*.giphy.com"),
    // blob: para ver el vídeo elegido antes de publicarlo
    list("media-src 'self' blob:", media, "https://*.dzcdn.net https://*.apple.com"),
    "font-src 'self'",
    list("connect-src 'self'", apiOrigin, isDev ? "ws:" : ""),
    "frame-ancestors 'none'",
    `frame-src ${EMBED_ORIGINS.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
