import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "@/server/http/csp";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";

describe("CSP con nonce (OWASP A03/A05)", () => {
  it("los scripts solo se permiten con el nonce: sin 'unsafe-inline'", () => {
    const csp = contentSecurityPolicy("abc123");
    const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(scriptSrc).toContain("'nonce-abc123'");
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("unsafe-inline");
    for (const d of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) expect(csp).toContain(d);
  });

  it("cada petición de página recibe un nonce distinto, el mismo en la petición y en la respuesta", () => {
    const get = () => proxy(new NextRequest("http://localhost:3000/terminos", { headers: { "x-forwarded-for": "198.51.100.7" } }))!;
    const a = get();
    const b = get();
    const nonceOf = (csp: string | null) => csp?.match(/'nonce-([^']+)'/)?.[1];
    const na = nonceOf(a.headers.get("content-security-policy"));
    const nb = nonceOf(b.headers.get("content-security-policy"));
    expect(na).toBeTruthy();
    expect(na).not.toBe(nb);
    // Next lee el nonce de la cabecera de la PETICIÓN reescrita
    expect(a.headers.get("x-middleware-request-content-security-policy")).toContain(`'nonce-${na}'`);
  });

  it("la API no recibe la CSP de páginas (no sirve HTML)", () => {
    const res = proxy(new NextRequest("http://localhost:3000/api/health", { headers: { "x-forwarded-for": "198.51.100.8" } }));
    expect(res).toBeUndefined();
  });
});
