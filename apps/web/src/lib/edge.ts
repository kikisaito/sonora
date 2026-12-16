/**
 * Reenvío de /api/* a la API con la cabecera secreta x-sonora-edge (la API
 * rechaza lo que no la trae: docs/SEGURIDAD.md). Las subidas multipart no
 * pasan por aquí: siguen el rewrite de next.config (sin límite de tamaño del
 * middleware). Sin API_PROXY_URL o sin EDGE_SECRET, null: todo sigue igual.
 */
export const EDGE_HEADER = "x-sonora-edge";

export function edgeTarget(
  url: URL,
  method: string,
  contentType: string | null,
  env: { API_PROXY_URL?: string; EDGE_SECRET?: string } = { API_PROXY_URL: process.env.API_PROXY_URL, EDGE_SECRET: process.env.EDGE_SECRET },
): URL | null {
  if (!url.pathname.startsWith("/api/")) return null;
  const base = env.API_PROXY_URL?.replace(/\/$/, "");
  if (!base || !env.EDGE_SECRET) return null;
  if (method === "POST" && (contentType ?? "").toLowerCase().startsWith("multipart/form-data")) return null;
  let target: URL;
  try {
    target = new URL(base);
  } catch {
    return null;
  }
  // Solo se cambia el origen: la ruta y la consulta son las mismas
  return new URL(url.pathname + url.search, target.origin);
}
