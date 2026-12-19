"use client";

/** Error de la API con el código y el mensaje (en español) que devuelve el servidor. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface Options {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

/**
 * Dirección de la API. Se fija al compilar la web.
 * - Absoluta (p. ej. https://api.musica.kikisait0.me): otro origen, CORS con credenciales.
 * - Vacía: mismo origen; la web reenvía /api/* a la API (API_PROXY_URL en next.config).
 *   Es el modo para dominios sin sitio común, como *.vercel.app + *.up.railway.app.
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

/** Dirección absoluta de una pantalla de la web, para los retornos de la API (correos, Google). */
export function webUrl(path: string): string {
  return new URL(path, window.location.origin).href;
}

/**
 * Llama a la API de Sonora. Es otro origen: el navegador envía la cookie de
 * sesión (credentials: "include") y el Origin; la API solo acepta el de la web.
 */
/** Tiempo máximo de una petición: sin él, una API colgada dejaba la ruedita girando para siempre. */
const TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 120_000; // fotos y vídeos de hasta 20 MB con conexiones lentas

/**
 * Señal que se cancela al pasar `ms` o cuando la cancela quien llama. Hecha a
 * mano (sin AbortSignal.any ni .timeout): en iOS anteriores a 17.4 no existen y
 * romperían todas las peticiones.
 */
function withTimeout(outer: AbortSignal | undefined, ms: number) {
  const ctrl = new AbortController();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    ctrl.abort();
  }, ms);
  const forward = () => ctrl.abort();
  if (outer?.aborted) ctrl.abort();
  else outer?.addEventListener("abort", forward, { once: true });
  return {
    signal: ctrl.signal,
    timedOut: () => expired && !outer?.aborted,
    done: () => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", forward);
    },
  };
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const { signal, timedOut, done } = withTimeout(opts.signal, opts.form ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS);
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? "GET",
      credentials: "include",
      signal,
      headers: opts.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
    text = await res.text();
  } catch (e) {
    // Se agotó el tiempo (y no lo canceló quien llamó): un aviso claro, no silencio
    if (timedOut()) throw new ApiError(0, "TIMEOUT", "La conexión está tardando demasiado. Inténtalo de nuevo.");
    throw e;
  } finally {
    done();
  }
  let data: { error?: string; message?: string } | null = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Un proxy intermedio respondió con HTML (p. ej. una página de error 502)
    throw new ApiError(res.status, "INTERNAL", "El servidor no respondió bien. Inténtalo de nuevo en un momento.");
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? "INTERNAL", data?.message ?? "Algo salió mal. Inténtalo de nuevo.");
  }
  return data as T;
}

/** Mensaje para mostrar al usuario a partir de cualquier error. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error && e.name === "AbortError") return "";
  return "No se pudo conectar. Revisa tu conexión.";
}

/**
 * Ruta interna a la que volver tras entrar (?next=). Solo rutas del propio
 * sitio: "//otro.com", "/\otro.com" o "https://…" llevarían fuera (redirección
 * abierta, OWASP A01), así que en esos casos se vuelve al inicio.
 */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  try {
    const base = "https://sonora.invalid";
    const u = new URL(value, base);
    return u.origin === base ? `${u.pathname}${u.search}${u.hash}` : "/";
  } catch {
    return "/";
  }
}
