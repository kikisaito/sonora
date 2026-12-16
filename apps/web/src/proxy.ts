import { NextResponse, type NextRequest } from "next/server";
import { canonicalRedirect } from "./lib/canonical";
import { contentSecurityPolicy } from "./lib/csp";
import { EDGE_HEADER, edgeTarget } from "./lib/edge";

/**
 * Proxy de la web: CSP con un nonce nuevo por petición. Next lo lee de la
 * cabecera de la petición y se lo pone a sus propios <script>
 * (node_modules/next/dist/docs/app/guides/content-security-policy.md).
 * La web no tiene datos ni rutas /api: los límites anti-DoS y CORS viven en la API.
 * Antes, quien entra por la dirección vieja de Vercel va a la propia (CANONICAL_URL).
 */
export function proxy(request: NextRequest): NextResponse {
  // /api/*: se reenvía a la API con la cabecera secreta (salvo subidas; ver lib/edge.ts)
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const target = edgeTarget(request.nextUrl, request.method, request.headers.get("content-type"));
    if (!target) return NextResponse.next();
    const headers = new Headers(request.headers);
    headers.set(EDGE_HEADER, process.env.EDGE_SECRET!);
    return NextResponse.rewrite(target, { request: { headers } });
  }
  const moved = canonicalRedirect(request.nextUrl);
  if (moved) return NextResponse.redirect(moved, 308);
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  // Portada: quien no tiene sesión ve la presentación de Sonora (misma dirección «/»).
  // Solo se mira si existe la cookie; no se toca la BD (eso lo decide la API).
  const response =
    request.nextUrl.pathname === "/" && !hasSessionCookie(request)
      ? NextResponse.rewrite(new URL("/bienvenida", request.url), { request: { headers: requestHeaders } })
      : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("content-security-policy", csp);
  return response;
}

/** Cookie de sesión de Better Auth (con el prefijo __Secure- cuando va por https). */
function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies.has("better-auth.session_token") || request.cookies.has("__Secure-better-auth.session_token");
}

export const config = {
  // /api/* también pasa por aquí: se reenvía a la API con la cabecera secreta
  matcher: ["/((?!_next/static|_next/image|icon.svg).*)"],
};
