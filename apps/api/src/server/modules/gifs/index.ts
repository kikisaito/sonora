/**
 * Módulo gifs: buscador de GIF de GIPHY. No tiene tablas: los GIF elegidos se
 * guardan (id y URL de la CDN de GIPHY) en la tabla del módulo que los usa
 * (posts, comments, profile_tiles), siempre resueltos aquí a partir del id.
 *
 * - La clave de GIPHY vive solo en el servidor; el navegador nunca la ve.
 * - Nunca se acepta una URL del cliente: solo un id, que se consulta a GIPHY.
 * - Los GIF no se descargan ni se alojan aquí: se muestran desde GIPHY y se
 *   indica «Powered by GIPHY» (condiciones de GIPHY, docs/PROVEEDORES.md).
 */
import { env } from "../../core/env";
import { AppError } from "../../core/errors";
import { fetchJson } from "../../core/http-client";
import { rateLimit } from "../../core/rate-limit";
import { cleanText, truncate } from "../../core/text";
import type { Viewer } from "../../core/viewer";

export interface GifView {
  id: string;
  title: string;
  /** Versión ligera para la cuadrícula del buscador. */
  previewUrl: string;
  /** Versión que se guarda y se muestra. */
  url: string;
  width: number;
  height: number;
}

export interface GifPage {
  items: GifView[];
  /** Posición para pedir más resultados, o null si no hay más. */
  next: number | null;
}

/** Lo que se guarda de un GIF en posts, comments y profile_tiles. */
export interface StoredGif {
  gif_id: string;
  gif_url: string;
  gif_width: number;
  gif_height: number;
}

const API = "https://api.giphy.com/v1/gifs";
const PAGE = 24;
const MAX_OFFSET = 240;
/** Clasificación máxima del contenido (sin desnudos ni violencia explícita). */
const RATING = "pg-13";
export const GIF_ID_RE = /^[A-Za-z0-9]{1,40}$/;
const CDN = /^media[0-9]?\.giphy\.com$/i;

export function gifsEnabled(): boolean {
  return Boolean(env().GIPHY_API_KEY);
}

function key(): string {
  const k = env().GIPHY_API_KEY;
  if (!k)
    throw new AppError("UNAVAILABLE", "El buscador de GIF no está disponible");
  return k;
}

/** URL de la CDN de GIPHY, solo https y de su dominio (A08/A10). */
function cdnUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && CDN.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

type Rendition = {
  url?: string;
  webp?: string;
  width?: string;
  height?: string;
};
type GiphyGif = {
  id?: unknown;
  title?: unknown;
  images?: Record<string, Rendition | undefined>;
};

function toView(g: GiphyGif): GifView | null {
  if (typeof g.id !== "string" || !GIF_ID_RE.test(g.id)) return null;
  const imgs = g.images ?? {};
  const main = imgs.downsized_medium ?? imgs.original;
  const small = imgs.fixed_width ?? main;
  const url = cdnUrl(main?.webp) ?? cdnUrl(main?.url);
  const previewUrl = cdnUrl(small?.webp) ?? cdnUrl(small?.url) ?? url;
  const width = Number(main?.width);
  const height = Number(main?.height);
  if (
    !url ||
    !previewUrl ||
    !(width >= 1 && width <= 4000) ||
    !(height >= 1 && height <= 4000)
  )
    return null;
  // Texto del proveedor: sin controles, bidi ni invisibles (como el resto de textos)
  const title =
    typeof g.title === "string" ? truncate(cleanText(g.title), 120) : "";
  return { id: g.id, title, previewUrl, url, width, height };
}

// Caché en memoria: la misma búsqueda en 10 min no vuelve a llamar a GIPHY
const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 500;
const cache = new Map<string, { at: number; value: unknown }>();
// La misma búsqueda pedida a la vez por muchas personas llama a GIPHY una sola vez
const inflight = new Map<string, Promise<unknown>>();
async function cached<T>(k: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;
  const pending = inflight.get(k);
  if (pending) return pending as Promise<T>;
  const p = load()
    .then((value) => {
      cache.delete(k);
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      cache.set(k, { at: Date.now(), value });
      return value;
    })
    .finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

/** Solo para pruebas. */
export function clearGifCache(): void {
  cache.clear();
  inflight.clear();
}

function toPage(
  data: GiphyGif[] | undefined,
  offset: number,
  total: number | undefined,
): GifPage {
  const items = (data ?? []).flatMap((g) => toView(g) ?? []);
  const next = offset + PAGE;
  return { items, next: next < Math.min(total ?? 0, MAX_OFFSET) ? next : null };
}

type GiphyList = { data?: GiphyGif[]; pagination?: { total_count?: number } };

/** Busca GIF; sin texto, los más populares del momento. */
export async function searchGifs(
  viewer: Viewer,
  q: string | null | undefined,
  offset = 0,
): Promise<GifPage> {
  await rateLimit("gif.search", viewer.id);
  await rateLimit("gif.search.hour", viewer.id);
  const text = String(q ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50)
    .toLowerCase();
  const off = Math.max(
    0,
    Math.min(MAX_OFFSET, Math.floor(Number(offset) || 0)),
  );
  return cached(`s:${text}:${off}`, async () => {
    const params = new URLSearchParams({
      api_key: key(),
      limit: String(PAGE),
      offset: String(off),
      rating: RATING,
      bundle: "messaging_non_clips",
    });
    if (text) {
      params.set("q", text);
      params.set("lang", "es");
    }
    const res = await fetchJson<GiphyList>(
      `${API}/${text ? "search" : "trending"}?${params}`,
      "giphy",
    );
    return toPage(res.data, off, res.pagination?.total_count);
  });
}

/**
 * Resuelve el GIF elegido a partir de su id, preguntando a GIPHY. Es lo único
 * que se guarda: así nadie puede colar otra URL haciéndola pasar por un GIF.
 */
export async function resolveGif(id: string): Promise<StoredGif> {
  if (!GIF_ID_RE.test(String(id)))
    throw new AppError("VALIDATION", "GIF no válido");
  const view = await cached(`g:${id}`, async () => {
    const res = await fetchJson<{ data?: GiphyGif }>(
      `${API}/${encodeURIComponent(id)}?${new URLSearchParams({ api_key: key() })}`,
      "giphy",
    );
    return res.data ? toView(res.data) : null;
  });
  if (!view) throw new AppError("NOT_FOUND", "Ese GIF ya no está disponible");
  return {
    gif_id: view.id,
    gif_url: view.url,
    gif_width: view.width,
    gif_height: view.height,
  };
}

/** Forma pública de un GIF guardado (para PostView, CommentView y el Space). */
export function storedGifView(r: {
  gif_id: string | null;
  gif_url: string | null;
  gif_width: number | null;
  gif_height: number | null;
}): { id: string; url: string; width: number; height: number } | null {
  if (!r.gif_id || !r.gif_url || !cdnUrl(r.gif_url)) return null;
  return {
    id: r.gif_id,
    url: r.gif_url,
    width: r.gif_width ?? 1,
    height: r.gif_height ?? 1,
  };
}
