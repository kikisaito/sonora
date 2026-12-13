import { EMBED_ORIGINS, playerMode } from "../modules/catalog/embed";

/**
 * Content-Security-Policy de las páginas (OWASP A05/A03).
 * - Scripts: solo los que llevan el nonce de esta petición ('strict-dynamic'
 *   deja que esos scripts carguen los suyos). Sin 'unsafe-inline'.
 * - Estilos: 'unsafe-inline' (concesión: las librerías de UI inyectan estilos
 *   en tiempo de ejecución; inyectar CSS es mucho menos grave que inyectar JS).
 * - Imágenes y audio: solo nuestro almacenamiento y los proveedores conocidos.
 * - Iframes: ninguno, salvo los reproductores oficiales en PLAYER_MODE=embed.
 * - Sin plugins ni envío de formularios a terceros (salvo Google).
 */

export function contentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  let s3 = "";
  try {
    s3 = new URL(process.env.S3_ENDPOINT ?? "").origin;
  } catch {
    // sin S3 configurado
  }
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${s3} https://*.dzcdn.net https://*.mzstatic.com https://*.googleusercontent.com`.replace(/\s+/g, " ").trim(),
    "media-src 'self' https://*.dzcdn.net https://*.apple.com",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    "frame-ancestors 'none'",
    playerMode() === "embed" ? `frame-src ${EMBED_ORIGINS.join(" ")}` : "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
