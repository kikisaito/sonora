import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBreakers } from "@/server/core/http-client";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { discoverTracks, resetChartCache } from "@/server/modules/catalog";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { dzTrack, mockFetch } from "../helpers/fetch";

beforeEach(async () => {
  await resetDb();
  resetChartCache();
  resetBreakers();
  resetLocalRateLimits();
});
afterEach(() => vi.unstubAllGlobals());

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
