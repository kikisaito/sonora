/**
 * CORS y frontera web/API (docs/ARQUITECTURA.md): solo la web de Sonora
 * puede leer respuestas de la API con la cookie de sesión.
 */
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

const WEB = process.env.WEB_URL!;
let ip = 10;
const req = (path: string, init: { method?: string; origin?: string } = {}) =>
  new NextRequest(`http://localhost:4000${path}`, {
    method: init.method ?? "GET",
    headers: { "x-forwarded-for": `198.51.100.${ip++}`, ...(init.origin ? { origin: init.origin } : {}) },
  });

describe("CORS de la API", () => {
  it("la web recibe permiso para leer la respuesta con credenciales", () => {
    const res = proxy(req("/api/genres", { origin: WEB }));
    expect(res.headers.get("access-control-allow-origin")).toBe(new URL(WEB).origin);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    expect(res.headers.get("vary")).toContain("Origin");
  });

  it("otra web no recibe cabeceras CORS (el navegador bloquea la lectura)", () => {
    const res = proxy(req("/api/me", { origin: "https://evil.example" }));
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("nunca responde con el comodín *", () => {
    for (const origin of [WEB, "https://evil.example", undefined]) {
      expect(proxy(req("/api/genres", { origin })).headers.get("access-control-allow-origin")).not.toBe("*");
    }
  });

  it("preflight OPTIONS: 204 con métodos y cabeceras permitidos solo para la web", () => {
    const ok = proxy(req("/api/posts", { method: "OPTIONS", origin: WEB }));
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-methods")).toContain("POST");
    expect(ok.headers.get("access-control-allow-headers")).toBe("content-type");
    const evil = proxy(req("/api/posts", { method: "OPTIONS", origin: "https://evil.example" }));
    expect(evil.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("la API no sirve pantallas: cualquier ruta fuera de /api es 404", () => {
    for (const p of ["/", "/login", "/u/ana"]) expect(proxy(req(p)).status).toBe(404);
  });
});
