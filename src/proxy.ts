import { NextResponse, type NextRequest } from "next/server";
import { clientIp, ipGuard } from "./server/core/ip-guard";
import { contentSecurityPolicy } from "./server/http/csp";

/**
 * Proxy de Next.js: se ejecuta antes de cada ruta (salvo archivos estáticos).
 * Primera barrera anti-DoS, solo en memoria (docs/SEGURIDAD.md §7):
 * - tamaño máximo del cuerpo antes de leerlo (413);
 * - límite por IP y global (429 / 503 con Retry-After).
 */

/** Rutas que aceptan subidas de imágenes (hasta 10 MB); el resto, 1 MB. */
const UPLOAD_PATHS = ["/api/media", "/api/posts"];
const MAX_BODY = 1 * 1024 * 1024;
const MAX_UPLOAD_BODY = 11 * 1024 * 1024;

function reject(status: number, message: string, retryAfterSec?: number): NextResponse {
  return NextResponse.json(
    { error: status === 413 ? "PAYLOAD_TOO_LARGE" : status === 503 ? "UNAVAILABLE" : "RATE_LIMITED", message },
    { status, headers: retryAfterSec ? { "retry-after": String(retryAfterSec) } : undefined },
  );
}

export function proxy(request: NextRequest): NextResponse | undefined {
  const path = request.nextUrl.pathname;

  const length = Number(request.headers.get("content-length") ?? 0);
  const max = UPLOAD_PATHS.some((p) => path.startsWith(p)) ? MAX_UPLOAD_BODY : MAX_BODY;
  if (length > max) return reject(413, "La petición es demasiado grande");

  const decision = ipGuard.check(clientIp(request.headers), path);
  if (!decision.ok) {
    return decision.status === 503
      ? reject(503, "El servicio está muy cargado; inténtalo en unos segundos", decision.retryAfterSec)
      : reject(429, "Demasiadas peticiones; espera un momento", decision.retryAfterSec);
  }
  if (path.startsWith("/api/")) return undefined; // la API no sirve HTML

  // Páginas: CSP con un nonce nuevo por petición. Next lo lee de la cabecera
  // de la petición y se lo pone a sus propios <script> (docs: guides/content-security-policy)
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  // Todo menos los archivos estáticos y la optimización de imágenes de Next
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
