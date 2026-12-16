import { describe, expect, it } from "vitest";
import { edgeTarget } from "@/lib/edge";

const ENV = { API_PROXY_URL: "https://sonora-api-production.up.railway.app/", EDGE_SECRET: "x".repeat(40) };
const u = (p: string) => new URL(`https://sonora.kikisait0.me${p}`);

describe("reenvío a la API con la cabecera secreta", () => {
  it("cambia solo el origen y conserva la ruta y la consulta", () => {
    expect(edgeTarget(u("/api/feed/explore?limit=5"), "GET", null, ENV)?.href).toBe("https://sonora-api-production.up.railway.app/api/feed/explore?limit=5");
  });
  it("las subidas multipart siguen por el rewrite de siempre", () => {
    expect(edgeTarget(u("/api/posts"), "POST", "multipart/form-data; boundary=a", ENV)).toBeNull();
    expect(edgeTarget(u("/api/posts/1/comments"), "POST", "application/json", ENV)).not.toBeNull();
  });
  it("sin configuración o fuera de /api no hace nada; no se puede desviar a otro sitio", () => {
    expect(edgeTarget(u("/api/me"), "GET", null, { API_PROXY_URL: ENV.API_PROXY_URL })).toBeNull();
    expect(edgeTarget(u("/explorar"), "GET", null, ENV)).toBeNull();
    expect(edgeTarget(u("/api/me"), "GET", null, { ...ENV, API_PROXY_URL: "no es url" })).toBeNull();
    // Una ruta con // no cambia el destino
    expect(edgeTarget(new URL("https://sonora.kikisait0.me/api//evil.com/x"), "GET", null, ENV)?.origin).toBe("https://sonora-api-production.up.railway.app");
  });
});
