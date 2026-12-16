import { describe, expect, it } from "vitest";
import { edgeAllowed } from "@/server/core/edge-guard";

const SECRET = "s3creto-de-prueba-con-longitud-suficiente";
const req = (path: string, headers: Record<string, string> = {}, method = "GET") => ({ method, path, headers: new Headers(headers) });

describe("solo a través de la web", () => {
  it("sin EDGE_SECRET no comprueba nada", () => {
    expect(edgeAllowed(req("/api/me"), "")).toBe(true);
    expect(edgeAllowed(req("/api/me"), undefined)).toBe(true);
  });

  it("con el secreto, sin la cabecera o con otra se rechaza", () => {
    expect(edgeAllowed(req("/api/me"), SECRET)).toBe(false);
    expect(edgeAllowed(req("/api/me", { "x-sonora-edge": "otro" }), SECRET)).toBe(false);
    expect(edgeAllowed(req("/api/me", { "x-sonora-edge": SECRET.slice(0, -1) }), SECRET)).toBe(false);
    expect(edgeAllowed(req("/api/me", { "x-sonora-edge": SECRET }), SECRET)).toBe(true);
  });

  it("excepciones: salud, preflight y subidas multipart", () => {
    expect(edgeAllowed(req("/api/health"), SECRET)).toBe(true);
    expect(edgeAllowed(req("/api/me", {}, "OPTIONS"), SECRET)).toBe(true);
    expect(edgeAllowed(req("/api/posts", { "content-type": "multipart/form-data; boundary=x" }, "POST"), SECRET)).toBe(true);
    // Un JSON por POST no es una subida
    expect(edgeAllowed(req("/api/posts/1/comments", { "content-type": "application/json" }, "POST"), SECRET)).toBe(false);
    // Un GET que dice ser multipart no pasa
    expect(edgeAllowed(req("/api/me", { "content-type": "multipart/form-data" }), SECRET)).toBe(false);
  });
});
