/**
 * Llamadas a la API desde el SERVIDOR de la web (metadatos y vista previa de
 * los enlaces). Van directas a la API (API_PROXY_URL) con la cabecera secreta
 * del borde si existe; sin proxy, a NEXT_PUBLIC_API_URL. Nunca desde el navegador.
 */
import { cacheLife } from "next/cache";
import { EDGE_HEADER } from "./edge";

/** Dirección pública de la web (para las URLs absolutas de las vistas previas). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.NODE_ENV === "production" ? "https://sonora.kikisait0.me" : "http://localhost:3000")).replace(/\/$/, "");

export async function serverApi(path: string): Promise<Response> {
  // api.ts es de cliente: aquí se lee la variable directamente
  const base = (process.env.API_PROXY_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "");
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.EDGE_SECRET) headers[EDGE_HEADER] = process.env.EDGE_SECRET;
  return fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(4000) });
}

export interface PublicCard {
  username: string;
  displayName: string;
  hasAvatar: boolean;
}

/**
 * Tarjeta pública de un perfil, o null (privado, inexistente o la API no
 * responde). En caché unos minutos ('use cache'): la piden los metadatos y la
 * imagen de vista previa, y cada red social la pide por su cuenta.
 */
export async function publicCard(username: string): Promise<PublicCard | null> {
  "use cache";
  cacheLife("minutes");
  if (!/^[a-z0-9_.]{3,30}$/i.test(username)) return null;
  try {
    const res = await serverApi(`/api/public/card/${encodeURIComponent(username)}`);
    return res.ok ? ((await res.json()) as PublicCard) : null;
  } catch {
    return null;
  }
}
