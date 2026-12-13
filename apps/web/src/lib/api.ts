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
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? "GET",
    credentials: "include",
    signal: opts.signal,
    headers: opts.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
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
