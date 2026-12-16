import { NextResponse, type NextRequest } from "next/server";
import { edgeAllowed } from "./server/core/edge-guard";
import { clientIp, ipGuard } from "./server/core/ip-guard";

/**
 * Proxy de la API: se ejecuta antes de cada petición (docs/ARQUITECTURA.md).
 * - Solo existe /api/*: cualquier otra ruta es 404 (la API no sirve pantallas).
 * - CORS: solo la web de Sonora (WEB_URL) puede leer las respuestas y enviar
 *   la cookie de sesión. Las preflight OPTIONS se contestan aquí.
 * - Primera barrera anti-DoS, solo en memoria (docs/SEGURIDAD.md §7): tamaño
 *   máximo del cuerpo antes de leerlo (413) y límite por IP y global (429/503).
 */

const MB = 1024 * 1024;
/** Cuerpo máximo por ruta exacta: imágenes hasta 10 MB y vídeos (Space y publicaciones) hasta 20 MB (+ margen del multipart). El resto, 1 MB. */
const BODY_LIMITS: Record<string, number> = {
  "/api/posts": 21 * MB,
  "/api/posts/media": 21 * MB,
  "/api/me/avatar": 11 * MB,
  "/api/me/banner": 11 * MB,
  "/api/me/space/media": 21 * MB,
};
const MAX_BODY = 1 * MB;

function webOrigin(): string | null {
  try {
    return new URL(process.env.WEB_URL ?? "").origin;
  } catch {
    return null;
  }
}

/** Cabeceras CORS para un origen permitido (nunca "*": la API usa cookies). */
function corsHeaders(origin: string): Record<string, string> {
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "600",
    vary: "Origin",
  };
}

function reject(status: number, message: string, cors: Record<string, string>, retryAfterSec?: number): NextResponse {
  const error = status === 413 ? "PAYLOAD_TOO_LARGE" : status === 411 ? "LENGTH_REQUIRED" : status === 503 ? "UNAVAILABLE" : status === 404 ? "NOT_FOUND" : "RATE_LIMITED";
  return NextResponse.json(
    { error, message },
    { status, headers: { ...cors, ...(retryAfterSec ? { "retry-after": String(retryAfterSec) } : {}) } },
  );
}

export function proxy(request: NextRequest): NextResponse {
  const path = request.nextUrl.pathname;
  const origin = request.headers.get("origin");
  const allowed = webOrigin();
  const cors = origin && origin === allowed ? corsHeaders(origin) : {};

  if (!path.startsWith("/api/")) return reject(404, "No encontrado", {});

  // Preflight: responder sin tocar la ruta. Un origen ajeno no recibe cabeceras CORS
  // y el navegador bloquea la petición real.
  if (request.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: cors });

  // Solo a través de la web: la dirección directa de Railway no sirve (core/edge-guard.ts)
  if (!edgeAllowed({ method: request.method, path, headers: request.headers })) {
    return NextResponse.json({ error: "FORBIDDEN", message: "Usa Sonora desde https://sonora.kikisait0.me" }, { status: 403 });
  }

  // Sin Content-Length (cuerpo troceado) no se puede comprobar el tamaño antes de leerlo.
  // Con las dos cabeceras a la vez la petición es ambigua (contrabando de
  // peticiones): se rechaza aunque Node ya lo hace, como defensa en profundidad.
  if (request.headers.has("transfer-encoding")) {
    return reject(411, "Falta la longitud de la petición", cors);
  }
  const rawLength = request.headers.get("content-length");
  const length = rawLength === null ? 0 : /^\d{1,12}$/.test(rawLength.trim()) ? Number(rawLength) : NaN;
  const max = BODY_LIMITS[path.replace(/\/$/, "")] ?? MAX_BODY;
  if (!Number.isFinite(length) || length < 0 || length > max) return reject(413, "La petición es demasiado grande", cors);

  const decision = ipGuard.check(clientIp(request.headers), path);
  if (!decision.ok) {
    return decision.status === 503
      ? reject(503, "El servicio está muy cargado; inténtalo en unos segundos", cors, decision.retryAfterSec)
      : reject(429, "Demasiadas peticiones; espera un momento", cors, decision.retryAfterSec);
  }

  const response = NextResponse.next();
  for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
