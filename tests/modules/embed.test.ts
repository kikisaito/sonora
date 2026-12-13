/**
 * Reproductores oficiales (PLAYER_MODE=embed, docs/PROVEEDORES.md opción B).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSearchCache, searchTracks } from "@/server/modules/catalog/service";
import { embedUrl, playerMode } from "@/server/modules/catalog/embed";
import { contentSecurityPolicy } from "@/server/http/csp";
import { getPlayable } from "@/server/modules/playback";
import { getPost } from "@/server/modules/posts";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { dzTrack, mockFetch } from "../helpers/fetch";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  clearSearchCache();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("embedUrl", () => {
  it("Deezer: widget oficial con el id numérico", () => {
    expect(embedUrl("deezer", "3135556", null)).toBe("https://widget.deezer.com/widget/dark/track/3135556?autoplay=false");
  });

  it("Apple: país, álbum y pista sacados de la URL de la canción", () => {
    expect(embedUrl("itunes", "697195462", "https://music.apple.com/us/album/around-the-world/697194953?i=697195462&uo=4")).toBe(
      "https://embed.music.apple.com/us/album/697194953?i=697195462",
    );
  });

  it.each([
    ["deezer", "123/../../evil", null],
    ["deezer", "javascript:alert(1)", null],
    ["itunes", "1", "https://evil.example/us/album/x/2?i=1"],
    ["itunes", "1", "http://music.apple.com/us/album/x/2?i=1"],
    ["itunes", "1", "https://music.apple.com.evil.example/us/album/x/2?i=1"],
    ["itunes", "1", "https://music.apple.com/us/album/x/2?i=999"],
    ["itunes", "1", "https://music.apple.com/us/playlist/x/2?i=1"],
    ["itunes", "1", "https://music.apple.com/../album/x/2?i=1"],
    ["itunes", "1", "https://music.apple.com/us/album/x/2%22onload=x?i=1"],
    ["itunes", "1", "no es una url"],
  ] as const)("rechaza datos manipulados: %s %s %s", (provider, id, url) => {
    expect(embedUrl(provider, id, url)).toBeNull();
  });
});

describe("modo preview (por defecto)", () => {
  // Fija el modo: la prueba no debe depender del .env local
  beforeEach(() => vi.stubEnv("PLAYER_MODE", "preview"));

  it("sin PLAYER_MODE: preview, sin iframes en la CSP", () => {
    vi.stubEnv("PLAYER_MODE", "");
    expect(playerMode()).toBe("preview");
    expect(contentSecurityPolicy("n")).toContain("frame-src 'none'");
  });

  it("la búsqueda trae la preview y también el reproductor oficial", async () => {
    mockFetch((u) => (u.pathname === "/search" ? { data: [dzTrack(7)] } : undefined));
    const [r] = await searchTracks("daft punk");
    expect(r!.previewUrl).toContain("dzcdn.net");
    expect(r!.embedUrl).toBe("https://widget.deezer.com/widget/dark/track/7?autoplay=false");
  });
});

describe("modo embed", () => {
  beforeEach(() => vi.stubEnv("PLAYER_MODE", "embed"));

  it("la CSP solo permite los iframes de los dos proveedores", () => {
    const frame = contentSecurityPolicy("n").split("; ").find((d) => d.startsWith("frame-src"));
    expect(frame).toBe("frame-src https://widget.deezer.com https://embed.music.apple.com");
  });

  it("la búsqueda ya no entrega URLs de previews", async () => {
    mockFetch((u) => (u.pathname === "/search" ? { data: [dzTrack(7)] } : undefined));
    const [r] = await searchTracks("daft punk");
    expect(r!.previewUrl).toBeNull();
    expect(r!.embedUrl).toBe("https://widget.deezer.com/widget/dark/track/7?autoplay=false");
  });

  it("los posts traen el reproductor oficial y la preview queda cerrada", async () => {
    mockDeezerCatalog();
    const u = await createUser();
    const post = await publish(u, { providerTrackId: "4242" });
    const view = await getPost(u, post.id);
    expect(view.source).toMatchObject({ provider: "deezer", embedUrl: "https://widget.deezer.com/widget/dark/track/4242?autoplay=false" });
    await expectAppError(getPlayable(u, post.id), ["FORBIDDEN"]);
  });
});
