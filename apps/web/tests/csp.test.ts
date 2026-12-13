/**
 * CSP de la web: nonce por petición, scripts sin 'unsafe-inline', y solo la
 * API y los proveedores conocidos como destinos externos.
 */
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "@/lib/csp";
import { proxy } from "@/proxy";

const ENV = { NODE_ENV: "production", NEXT_PUBLIC_API_URL: "https://api.musica.kikisait0.me", MEDIA_ORIGIN: "https://media.musica.kikisait0.me" };
const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(name + " "))!;

describe("CSP de la web", () => {
  it("scripts solo con el nonce: sin 'unsafe-inline' ni 'unsafe-eval' en producción", () => {
    const s = directive(contentSecurityPolicy("abc123", ENV), "script-src");
    expect(s).toContain("'nonce-abc123'");
    expect(s).toContain("'strict-dynamic'");
    expect(s).not.toContain("unsafe-inline");
    expect(s).not.toContain("unsafe-eval");
  });

  it("solo puede hablar con la propia web y con la API", () => {
    expect(directive(contentSecurityPolicy("n", ENV), "connect-src")).toBe("connect-src 'self' https://api.musica.kikisait0.me");
  });

  it("imágenes del almacenamiento y de los proveedores; iframes solo de los reproductores oficiales", () => {
    const csp = contentSecurityPolicy("n", ENV);
    expect(directive(csp, "img-src")).toContain("https://media.musica.kikisait0.me");
    expect(directive(csp, "media-src")).toContain("https://media.musica.kikisait0.me");
    expect(directive(csp, "frame-src")).toBe("frame-src https://widget.deezer.com https://embed.music.apple.com");
    for (const d of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "upgrade-insecure-requests"]) expect(csp).toContain(d);
  });

  it("cada petición recibe un nonce distinto, el mismo en la petición y en la respuesta", () => {
    const nonceOf = (csp: string | null) => csp?.match(/'nonce-([^']+)'/)?.[1];
    const a = proxy(new NextRequest("http://localhost:3000/terminos"));
    const b = proxy(new NextRequest("http://localhost:3000/terminos"));
    const na = nonceOf(a.headers.get("content-security-policy"));
    expect(na).toBeTruthy();
    expect(na).not.toBe(nonceOf(b.headers.get("content-security-policy")));
    expect(a.headers.get("x-middleware-request-content-security-policy")).toContain(`'nonce-${na}'`);
  });
});
