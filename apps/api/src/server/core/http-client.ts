/**
 * Llamadas a servicios de terceros (Deezer, iTunes, GIPHY): GET JSON con tiempo
 * límite, tamaño máximo de respuesta y cortacircuitos por servicio (A10 y anti-DoS).
 * Ninguna otra parte del código llama a terceros con fetch directamente.
 */
import { AppError } from "./errors";

const TIMEOUT_MS = 4000;
/** Respuestas de más de 2 MB no son normales en estas APIs: se cortan. */
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

/**
 * Cortacircuitos por proveedor (anti-DoS): tras 5 fallos seguidos se deja de
 * llamar durante 30 s y se falla al instante. Así, si Deezer se cae, nuestras
 * peticiones no se quedan esperando el tiempo límite una tras otra.
 */
const FAILURE_THRESHOLD = 5;
const OPEN_MS = 30_000;
const breakers = new Map<string, { failures: number; openUntil: number }>();

function breaker(p: string) {
  let b = breakers.get(p);
  if (!b) breakers.set(p, (b = { failures: 0, openUntil: 0 }));
  return b;
}

/** Solo para pruebas. */
export function resetBreakers(): void {
  breakers.clear();
}

/** GET JSON con tiempo límite, tamaño máximo y cortacircuitos. Los fallos se convierten en AppError UPSTREAM. */
export async function fetchJson<T>(url: string, provider: string): Promise<T> {
  const b = breaker(provider);
  if (Date.now() < b.openUntil)
    throw new AppError(
      "UPSTREAM",
      `${provider} no está disponible en este momento`,
    );
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
    if (res.status >= 500 || res.status === 429)
      throw new Error(`HTTP ${res.status}`);
    if (!res.ok)
      throw new AppError("UPSTREAM", `${provider} respondió ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_RESPONSE_BYTES)
      throw new Error("respuesta demasiado grande");
    const text = await res.text();
    if (text.length > MAX_RESPONSE_BYTES)
      throw new Error("respuesta demasiado grande");
    b.failures = 0;
    return JSON.parse(text) as T;
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (++b.failures >= FAILURE_THRESHOLD) {
      b.openUntil = Date.now() + OPEN_MS;
      b.failures = 0;
    }
    throw new AppError(
      "UPSTREAM",
      `No se pudo contactar con ${provider}`,
      undefined,
      { cause: e },
    );
  }
}

/**
 * GET de una imagen (bytes) con las mismas protecciones: tiempo límite, tamaño
 * máximo (3 MB), sin seguir redirecciones (no se puede desviar a otra dirección)
 * y cortacircuitos. Solo para URLs que el llamador ya validó (lista blanca).
 */
export async function fetchImage(url: string, provider: string): Promise<Buffer> {
  const MAX = 3 * 1024 * 1024;
  const b = breaker(provider);
  if (Date.now() < b.openUntil) throw new AppError("UPSTREAM", `${provider} no está disponible en este momento`);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error", headers: { accept: "image/*" } });
    if (res.status >= 500 || res.status === 429) throw new Error(`HTTP ${res.status}`);
    if (!res.ok) throw new AppError("UPSTREAM", `${provider} respondió ${res.status}`);
    if (!/^image\//i.test(res.headers.get("content-type") ?? "")) throw new AppError("UPSTREAM", `${provider} no devolvió una imagen`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX) throw new Error("imagen demasiado grande");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX) throw new Error("imagen demasiado grande");
    b.failures = 0;
    return buf;
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (++b.failures >= FAILURE_THRESHOLD) {
      b.openUntil = Date.now() + OPEN_MS;
      b.failures = 0;
    }
    throw new AppError("UPSTREAM", `No se pudo contactar con ${provider}`, undefined, { cause: e });
  }
}

