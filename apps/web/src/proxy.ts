import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "./lib/csp";

/**
 * Proxy de la web: CSP con un nonce nuevo por petición. Next lo lee de la
 * cabecera de la petición y se lo pone a sus propios <script>
 * (node_modules/next/dist/docs/app/guides/content-security-policy.md).
 * La web no tiene datos ni rutas /api: los límites anti-DoS y CORS viven en la API.
 */
export function proxy(request: NextRequest): NextResponse {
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
  // /api/* no es de la web: en modo mismo origen se reenvía a la API
  matcher: ["/((?!api/|_next/static|_next/image|icon.svg).*)"],
};
