/**
 * Solo a través de la web (docs/SEGURIDAD.md): con EDGE_SECRET configurado,
 * la API rechaza lo que no llega por sonora.kikisait0.me. La web (Vercel)
 * añade la cabecera x-sonora-edge con el secreto al reenviar /api/*; quien
 * llame a la dirección directa de Railway no la tiene. Así nadie se salta los
 * límites de Vercel ni inventa la cabecera de la IP real.
 *
 * Excepciones:
 * - /api/health: lo usa Railway por la red interna.
 * - Preflight OPTIONS (no llevan cabeceras propias).
 * - Subidas multipart (fotos y vídeos): la web las reenvía por el camino de
 *   siempre, sin la cabecera, para no depender del límite de tamaño del
 *   middleware. Siguen protegidas por sesión, origen, tamaño y frecuencia.
 * Sin EDGE_SECRET no se comprueba nada (desarrollo local y transición).
 */
export const EDGE_HEADER = "x-sonora-edge";

/** Comparación en tiempo constante (no revela cuántos caracteres coinciden). */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function edgeAllowed(
  req: { method: string; path: string; headers: Headers },
  secret: string | undefined = process.env.EDGE_SECRET,
): boolean {
  if (!secret) return true;
  if (req.path === "/api/health" || req.method === "OPTIONS") return true;
  const type = req.headers.get("content-type") ?? "";
  if (req.method === "POST" && type.toLowerCase().startsWith("multipart/form-data")) return true;
  return sameSecret(req.headers.get(EDGE_HEADER) ?? "", secret);
}
