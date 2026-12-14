import { describe, expect, it } from "vitest";
import { canonicalRedirect } from "@/lib/canonical";

const ENV = { CANONICAL_URL: "https://sonora.kikisait0.me" };

describe("dirección única de la web", () => {
  it("la dirección vieja de Vercel lleva a la propia, con ruta y consulta", () => {
    expect(
      canonicalRedirect(
        new URL("https://sonora-musica-amber.vercel.app/p/abc?x=1"),
        ENV,
      ),
    ).toBe("https://sonora.kikisait0.me/p/abc?x=1");
  });
  it("la dirección propia, localhost y sin CANONICAL_URL no redirigen", () => {
    expect(
      canonicalRedirect(new URL("https://sonora.kikisait0.me/login"), ENV),
    ).toBeNull();
    expect(
      canonicalRedirect(new URL("http://localhost:3000/"), ENV),
    ).toBeNull();
    expect(
      canonicalRedirect(new URL("https://sonora-musica-amber.vercel.app/"), {}),
    ).toBeNull();
  });
  it("no sirve para mandar a otro sitio: el destino sale solo de la configuración", () => {
    expect(
      canonicalRedirect(new URL("https://evil.vercel.app//evil.example/"), ENV),
    ).toBe("https://sonora.kikisait0.me/evil.example/");
  });
});
