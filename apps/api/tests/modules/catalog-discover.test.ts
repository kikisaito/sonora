import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBreakers } from "@/server/core/http-client";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { discoverPreview, discoverTracks, resetChartCache } from "@/server/modules/catalog";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { dzTrack, mockFetch } from "../helpers/fetch";

beforeEach(async () => {
  await resetDb();
  resetChartCache();
  resetBreakers();
  resetLocalRateLimits();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const chart = (tracks: unknown[]) => (u: URL) => (u.hostname === "api.deezer.com" && u.pathname === "/chart/0/tracks" ? { data: tracks } : undefined);

describe("éxitos para Explorar (discoverTracks)", () => {
  it("devuelve los éxitos sin preview y con el enlace a la canción completa", async () => {
    const u = await createUser();
    mockFetch(chart([dzTrack(1, { title: "Uno" }), dzTrack(2, { title: "Dos" })]));
    const r = await discoverTracks(u);
    expect(r.map((t) => t.title)).toEqual(["Uno", "Dos"]);
    expect(r.every((t) => t.previewUrl === null)).toBe(true);
    expect(r[0]!.providerUrl).toBe("https://www.deezer.com/track/1");
  });

  it("se pide al proveedor una vez y se comparte (también entre personas)", async () => {
    const [a, b] = [await createUser(), await createUser()];
    const calls = mockFetch(chart([dzTrack(1)]));
    await Promise.all([discoverTracks(a), discoverTracks(a), discoverTracks(b)]);
    await discoverTracks(b);
    expect(calls.filter((c) => c.includes("/chart/"))).toHaveLength(1);
  });

  it("descarta repetidos, sin portada y URLs de dominios ajenos", async () => {
    const u = await createUser();
    const malo = { ...dzTrack(3), album: { id: 1, title: "x", cover_xl: "https://evil.example/c.jpg" }, link: "javascript:alert(1)" };
    mockFetch(chart([dzTrack(1), dzTrack(1), malo]));
    const r = await discoverTracks(u);
    expect(r.map((t) => t.providerTrackId)).toEqual(["1"]);
  });

  it("si el proveedor falla, devuelve una lista vacía y no la guarda", async () => {
    const u = await createUser();
    mockFetch(() => undefined); // todo responde 500
    expect(await discoverTracks(u)).toEqual([]);
    resetBreakers();
    mockFetch(chart([dzTrack(9)]));
    expect((await discoverTracks(u)).map((t) => t.providerTrackId)).toEqual(["9"]);
  });

  it("tiene su propio límite de peticiones", async () => {
    const u = await createUser();
    mockFetch(chart([dzTrack(1)]));
    for (let i = 0; i < 30; i++) await discoverTracks(u);
    await expect(discoverTracks(u)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});

describe("vista previa de un éxito (discoverPreview)", () => {
  const track = (u: URL) => {
    const m = /^\/track\/(\d+)$/.exec(u.pathname);
    return u.hostname === "api.deezer.com" && m ? dzTrack(Number(m[1])) : undefined;
  };
  const both = (tracks: unknown[]) => (u: URL) => chart(tracks)(u) ?? track(u) ?? (u.pathname.startsWith("/album/") ? { genres: { data: [] } } : undefined);

  it("da la preview de una canción de la lista, pedida al proveedor en ese momento", async () => {
    vi.stubEnv("PLAYER_MODE", "preview");
    const u = await createUser();
    mockFetch(both([dzTrack(1), dzTrack(2)]));
    const r = await discoverPreview(u, "2");
    expect(r.previewUrl).toMatch(/^https:\/\/cdnt-preview\.dzcdn\.net\/2\.mp3/);
  });

  it("no sirve para pedir cualquier canción: solo las de la lista de éxitos", async () => {
    const u = await createUser();
    const calls = mockFetch(both([dzTrack(1)]));
    await expect(discoverPreview(u, "999")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(calls.some((c) => c.includes("/track/999"))).toBe(false);
  });

  it("rechaza ids que no son de Deezer sin llamar a nadie", async () => {
    const u = await createUser();
    const calls = mockFetch(both([dzTrack(1)]));
    for (const id of ["", "abc", "1/../2", "1?x=1", "9".repeat(30), "-1"]) {
      await expect(discoverPreview(u, id)).rejects.toMatchObject({ code: "VALIDATION" });
    }
    expect(calls).toHaveLength(0);
  });

  it("en modo embed no hay previews (suena el reproductor oficial)", async () => {
    vi.stubEnv("PLAYER_MODE", "embed");
    const u = await createUser();
    const calls = mockFetch(both([dzTrack(1)]));
    expect(await discoverPreview(u, "1")).toEqual({ previewUrl: null });
    expect(calls).toHaveLength(0);
  });

  it("se guarda unos minutos: la segunda vez no llama al proveedor", async () => {
    vi.stubEnv("PLAYER_MODE", "preview");
    const u = await createUser();
    const calls = mockFetch(both([dzTrack(1)]));
    await discoverPreview(u, "1");
    await discoverPreview(u, "1");
    expect(calls.filter((c) => c.includes("/track/1"))).toHaveLength(1);
  });

  it("si el proveedor falla da null y no lo guarda", async () => {
    vi.stubEnv("PLAYER_MODE", "preview");
    const u = await createUser();
    mockFetch((x) => chart([dzTrack(1)])(x));
    expect(await discoverPreview(u, "1")).toEqual({ previewUrl: null });
    resetBreakers();
    mockFetch(both([dzTrack(1)]));
    expect((await discoverPreview(u, "1")).previewUrl).not.toBeNull();
  });

  it("tiene su propio límite de peticiones", async () => {
    vi.stubEnv("PLAYER_MODE", "preview");
    const u = await createUser();
    mockFetch(both([dzTrack(1)]));
    for (let i = 0; i < 30; i++) await discoverPreview(u, "1");
    await expect(discoverPreview(u, "1")).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
