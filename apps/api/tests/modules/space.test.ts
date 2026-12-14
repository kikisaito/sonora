/**
 * Space del perfil y estado (módulo space).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { clearStatus, getSpace, MAX_TILES, saveSpace, setStatus } from "@/server/modules/space";
import { ownerQuery, resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createSong, createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  vi.unstubAllGlobals();
});

async function artist(name: string, songId: string) {
  const a = await db().insertInto("artists").values({ name, normalized_name: name.toLowerCase() }).returning("id").executeTakeFirstOrThrow();
  await db().insertInto("song_artists").values({ song_id: songId, artist_id: a.id, is_main: true, position: 0 }).execute();
  return a.id;
}

describe("Space del perfil", () => {
  it("guarda y devuelve las fichas en orden, con sus datos", async () => {
    const ana = await createUser();
    const { songId } = await createSong("Clair de Lune");
    const artistId = await artist("Debussy", songId);
    const space = await saveSpace(ana, {
      tiles: [
        { kind: "header", text: "Lo que me define" },
        { kind: "song", songId, cols: 2, theme: "glass", color: "#FF5500" },
        { kind: "artist", artistId },
        { kind: "album", songId, theme: "light" },
        { kind: "note", text: "Para escuchar de noche." },
      ],
    });
    expect(space.tiles.map((t) => t.kind)).toEqual(["header", "song", "artist", "album", "note"]);
    expect(space.tiles[1]).toMatchObject({ cols: 2, rows: 1, theme: "glass", color: "#ff5500", song: { id: songId, title: "Clair de Lune", artists: ["Debussy"] } });
    expect(space.tiles[2]!.artist).toMatchObject({ id: artistId, name: "Debussy" });
    expect(space.tiles[0]).toMatchObject({ text: "Lo que me define", cols: 1, rows: 1, theme: "cover", color: null, media: null });
    // Otra persona lo ve igual
    const beto = await createUser();
    expect((await getSpace(beto, ana.username)).tiles).toHaveLength(5);
  });

  it("resuelve canciones y artistas nuevos contra el proveedor", async () => {
    mockDeezerCatalog();
    const ana = await createUser();
    const space = await saveSpace(ana, {
      tiles: [
        { kind: "song", track: { provider: "deezer", providerTrackId: "501" } },
        { kind: "artist", track: { provider: "deezer", providerTrackId: "501" } },
      ],
    });
    expect(space.tiles[0]!.song?.title).toBe("Track 501");
    expect(space.tiles[1]!.artist?.name).toBe("Daft Punk");
  });

  it("guardar reemplaza el Space anterior", async () => {
    const ana = await createUser();
    await saveSpace(ana, { tiles: [{ kind: "note", text: "uno" }, { kind: "note", text: "dos" }] });
    const space = await saveSpace(ana, { tiles: [{ kind: "header", text: "solo esto" }] });
    expect(space.tiles.map((t) => t.text)).toEqual(["solo esto"]);
  });

  it("un perfil privado no enseña su Space a quien no lo sigue", async () => {
    const ana = await createUser({ isPrivate: true });
    await saveSpace(ana, { tiles: [{ kind: "note", text: "privado" }] });
    const extraño = await createUser();
    expect((await getSpace(extraño, ana.username)).tiles).toHaveLength(0);
    const amiga = await createUser();
    await follow(amiga, ana);
    expect((await getSpace(amiga, ana.username)).tiles).toHaveLength(1);
  });

  it("valida: máximo de fichas, textos y referencias que no existen", async () => {
    const ana = await createUser();
    const many = Array.from({ length: MAX_TILES + 1 }, () => ({ kind: "note" as const, text: "x" }));
    await expectAppError(saveSpace(ana, { tiles: many }), ["VALIDATION"]);
    await expectAppError(saveSpace(ana, { tiles: [{ kind: "header", text: "a".repeat(41) }] }), ["VALIDATION"]);
    await expectAppError(saveSpace(ana, { tiles: [{ kind: "song", songId: "01a26c29-0000-7000-8000-000000000000" }] }), ["NOT_FOUND"]);
    await expectAppError(saveSpace(ana, { tiles: [{ kind: "song" } as never] }), ["VALIDATION"]);
    await expectAppError(saveSpace(ana, { tiles: [{ kind: "nope", text: "x" } as never] }), ["VALIDATION"]);
  });

  it("limpia caracteres invisibles y de control en los textos", async () => {
    const ana = await createUser();
    const space = await saveSpace(ana, { tiles: [{ kind: "note", text: "hola​‮ mundo" }] });
    expect(space.tiles[0]!.text).toBe("hola mundo");
  });

  it("una cuenta suspendida no puede guardar su Space (la BD lo impide)", async () => {
    const ana = await createUser();
    await ownerQuery(`update users set status = 'suspended', suspended_at = now() where id = '${ana.id}'`);
    await expect(saveSpace(ana, { tiles: [{ kind: "note", text: "x" }] })).rejects.toThrow();
  });

  it("perfil inexistente o @usuario no válido: NOT_FOUND", async () => {
    const ana = await createUser();
    await expectAppError(getSpace(ana, "nadie_por_aqui"), ["NOT_FOUND"]);
    await expectAppError(getSpace(ana, "'; drop table users; --"), ["NOT_FOUND"]);
  });
});

describe("Estado", () => {
  it("se publica, se ve en el Space y se puede quitar", async () => {
    const ana = await createUser();
    await setStatus(ana, { text: "Estudiando con lo-fi" });
    expect((await getSpace(ana, ana.username)).status?.text).toBe("Estudiando con lo-fi");
    await clearStatus(ana);
    expect((await getSpace(ana, ana.username)).status).toBeNull();
  });

  it("caduca a las 24 horas", async () => {
    const ana = await createUser();
    await setStatus(ana, { text: "Ayer" });
    await ownerQuery(`update profile_status set set_at = now() - interval '25 hours' where user_id = '${ana.id}'`);
    expect((await getSpace(ana, ana.username)).status).toBeNull();
  });

  it("puede llevar la canción que suena", async () => {
    mockDeezerCatalog();
    const ana = await createUser();
    await setStatus(ana, { text: "En bucle", track: { provider: "deezer", providerTrackId: "777" } });
    expect((await getSpace(ana, ana.username)).status?.song?.title).toBe("Track 777");
  });

  it("puede ser solo la canción, sin texto", async () => {
    mockDeezerCatalog();
    const ana = await createUser();
    await setStatus(ana, { text: "", track: { provider: "deezer", providerTrackId: "778" } });
    const status = (await getSpace(ana, ana.username)).status;
    expect(status?.text).toBeNull();
    expect(status?.song?.title).toBe("Track 778");
  });

  it("valida la longitud y exige texto o canción", async () => {
    const ana = await createUser();
    await expectAppError(setStatus(ana, { text: "" }), ["VALIDATION"]);
    await expectAppError(setStatus(ana, { text: "   " }), ["VALIDATION"]);
    await expectAppError(setStatus(ana, {}), ["VALIDATION"]);
    await expectAppError(setStatus(ana, { text: "x".repeat(81) }), ["VALIDATION"]);
  });

  it("la BD también exige texto o canción", async () => {
    const ana = await createUser();
    await expect(ownerQuery(`insert into profile_status (user_id, text, song_id) values ('${ana.id}', null, null)`)).rejects.toThrow();
  });
});
