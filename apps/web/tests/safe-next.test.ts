import { describe, expect, it } from "vitest";
import { safeNext } from "../src/lib/api";

describe("safeNext (redirección tras entrar)", () => {
  it("deja pasar rutas internas con su consulta", () => {
    expect(safeNext("/u/ana?tab=space#x")).toBe("/u/ana?tab=space#x");
    expect(safeNext("/")).toBe("/");
  });

  it("bloquea destinos externos y rutas raras", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "evil.com", "", null, undefined, "/\t/evil.com"]) {
      const out = safeNext(bad);
      expect(out.startsWith("/")).toBe(true);
      expect(new URL(out, "https://sonora.test").origin).toBe("https://sonora.test");
    }
  });
});
