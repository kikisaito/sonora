import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, withTx } from "@/server/core/db";
import { getPlayable, getSong, mergeArtists, resolveTrack, searchTracks } from "@/server/modules/catalog";
import { clearSearchCache } from "@/server/modules/catalog/service";
import { resetItunesLimiter } from "@/server/modules/catalog/providers/itunes";
import { resetDb } from "../helpers/db";
import { dzTrack, itTrack, mockFetch } from "../helpers/fetch";

const deezerAlbum = (genre: string) => (u: URL) =>
  u.hostname === "api.deezer.com" && u.pathname.startsWith("/album/") ? { genres: { data: [{ name: genre }] } } : undefined;

beforeEach(async () => {
  await resetDb();
  clearSearchCache();
  resetItunesLimiter();
});
afterEach(() => vi.unstubAllGlobals());

describe("searchTracks", () => {
  it("busca en Deezer y no guarda nada", async () => {
    mockFetch((u) => (u.pathname === "/search" ? { data: [dzTrack(1), dzTrack(2)] } : undefined));
    const r = await searchTracks("daft punk");
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ provider: "deezer", providerTrackId: "1", artistNames: ["Daft Punk"] });
    expect(await db().selectFrom("songs").select("id").execute()).toHaveLength(0);
  });

  it("si Deezer falla, usa iTunes", async () => {
    mockFetch((u) => (u.hostname === "itunes.apple.com" ? { results: [itTrack(9)] } : undefined));
    const r = await searchTracks("daft punk");
    expect(r[0]).toMatchObject({ provider: "itunes", providerTrackId: "9" });
    expect(r[0]!.coverUrl).toContain("600x600bb");
  });

  it("usa la caché en la segunda búsqueda", async () => {
    const calls = mockFetch((u) => (u.pathname === "/search" ? { data: [dzTrack(1)] } : undefined));
    await searchTracks("daft punk");
    await searchTracks("Daft Punk");
    expect(calls).toHaveLength(1);
  });

  it("valida la longitud", async () => {
    await expect(searchTracks("a")).rejects.toThrow(/entre 2 y 100/);
  });
});

describe("resolveTrack", () => {
  it("crea canción, versión, artista y género traducido", async () => {
    mockFetch((u) => (u.pathname === "/track/10" ? dzTrack(10, { isrc: "ISRC10" }) : undefined), deezerAlbum("Electro"));
    const { songId } = await resolveTrack("deezer", "10");
    const song = await getSong(songId);
    expect(song.title).toBe("Track 10");
    expect(song.artists.map((a) => a.name)).toEqual(["Daft Punk"]);
    expect(song.genres.map((g) => g.slug)).toEqual(["electronica"]);
  });

  it("es idempotente", async () => {
    const calls = mockFetch((u) => (u.pathname === "/track/10" ? dzTrack(10) : undefined), deezerAlbum("Pop"));
    const a = await resolveTrack("deezer", "10");
    const b = await resolveTrack("deezer", "10");
    expect(a).toEqual(b);
    expect(calls.filter((c) => c.includes("/track/10"))).toHaveLength(1);
  });

  it("la misma grabación (mismo ISRC) en otra versión es la misma canción", async () => {
    mockFetch(
      (u) => (u.pathname === "/track/10" ? dzTrack(10, { isrc: "SAME" }) : undefined),
      (u) => (u.pathname === "/track/11" ? dzTrack(11, { isrc: "SAME", title: "Single" }) : undefined),
      deezerAlbum("Pop"),
    );
    const a = await resolveTrack("deezer", "10");
    const b = await resolveTrack("deezer", "11");
    expect(b.songId).toBe(a.songId);
    expect(b.trackId).not.toBe(a.trackId);
    expect(await db().selectFrom("artists").select("id").execute()).toHaveLength(1);
  });

  it("reutiliza el artista con el mismo nombre entre proveedores", async () => {
    mockFetch(
      (u) => (u.pathname === "/track/10" ? dzTrack(10, { artist: [27, "Beyoncé"] }) : undefined),
      deezerAlbum("Pop"),
      (u) => (u.pathname === "/lookup" ? { results: [itTrack(77, { artist: [5, "Beyonce"], genre: "Pop" })] } : undefined),
    );
    await resolveTrack("deezer", "10");
    await resolveTrack("itunes", "77");
    expect(await db().selectFrom("artists").select("id").execute()).toHaveLength(1);
    expect(await db().selectFrom("artist_aliases").select("provider").execute()).toHaveLength(2);
  });

  it("crea un género canónico si el proveedor trae uno desconocido", async () => {
    mockFetch((u) => (u.pathname === "/track/10" ? dzTrack(10) : undefined), deezerAlbum("Vaporwave"));
    const { songId } = await resolveTrack("deezer", "10");
    expect((await getSong(songId)).genres[0]).toMatchObject({ name: "Vaporwave", slug: "vaporwave" });
  });

  it("NOT_FOUND si la pista no existe", async () => {
    mockFetch((u) => (u.pathname === "/track/404" ? { error: { code: 800, message: "no data" } } : undefined));
    await expect(resolveTrack("deezer", "404")).rejects.toThrow(/ya no está disponible/);
  });
});

describe("getPlayable", () => {
  it("refresca la preview caducada", async () => {
    mockFetch((u) => (u.pathname === "/track/10" ? dzTrack(10) : undefined), deezerAlbum("Pop"));
    const { songId, trackId } = await resolveTrack("deezer", "10");
    await db().updateTable("provider_tracks").set({ preview_expires_at: new Date(0) }).where("id", "=", trackId).execute();
    const p = await getPlayable(songId, trackId);
    expect(p?.url).toContain("/10.mp3");
    const tr = await db().selectFrom("provider_tracks").select("preview_expires_at").where("id", "=", trackId).executeTakeFirstOrThrow();
    expect(tr.preview_expires_at!.getTime()).toBeGreaterThan(Date.now());
  });

  it("si una versión ya no está, usa otra versión de la misma canción", async () => {
    let gone = false;
    mockFetch(
      (u) => (u.pathname === "/track/10" ? (gone ? { error: { code: 800 } } : dzTrack(10, { isrc: "SAME" })) : undefined),
      (u) => (u.pathname === "/track/11" ? dzTrack(11, { isrc: "SAME" }) : undefined),
      deezerAlbum("Pop"),
    );
    const a = await resolveTrack("deezer", "10");
    const b = await resolveTrack("deezer", "11");
    gone = true;
    await db().updateTable("provider_tracks").set({ preview_expires_at: new Date(0) }).execute();
    const p = await getPlayable(a.songId, a.trackId);
    expect(p?.trackId).toBe(b.trackId);
    const first = await db().selectFrom("provider_tracks").select("availability").where("id", "=", a.trackId).executeTakeFirstOrThrow();
    expect(first.availability).toBe("unavailable");
  });

  it("null si no queda ninguna versión", async () => {
    let gone = false;
    mockFetch((u) => (u.pathname === "/track/10" ? (gone ? { error: { code: 800 } } : dzTrack(10)) : undefined), deezerAlbum("Pop"));
    const { songId, trackId } = await resolveTrack("deezer", "10");
    gone = true;
    await db().updateTable("provider_tracks").set({ preview_expires_at: new Date(0) }).execute();
    expect(await getPlayable(songId, trackId)).toBeNull();
  });
});

describe("mergeArtists", () => {
  it("pasa alias y canciones al artista vigente", async () => {
    mockFetch(
      (u) => (u.pathname === "/track/10" ? dzTrack(10, { artist: [1, "Los Lunas"] }) : undefined),
      (u) => (u.pathname === "/track/11" ? dzTrack(11, { artist: [2, "Las Lunas"] }) : undefined),
      deezerAlbum("Pop"),
    );
    const a = await resolveTrack("deezer", "10");
    const b = await resolveTrack("deezer", "11");
    const [x, y] = await Promise.all([getSong(a.songId), getSong(b.songId)]);
    await withTx((tx) => mergeArtists(tx, y.artists[0]!.id, x.artists[0]!.id));
    expect((await getSong(b.songId)).artists[0]!.id).toBe(x.artists[0]!.id);
  });
});
