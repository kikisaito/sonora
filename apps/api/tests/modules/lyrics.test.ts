/**
 * Letras sincronizadas (LRCLIB): solo el fragmento de cada publicación,
 * caché por canción, fallos del servicio y entradas hostiles.
 * Deezer y LRCLIB se simulan: las pruebas nunca dependen de la red.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetBreakers } from "@/server/core/http-client";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { resetEnvCache } from "@/server/core/env";
import { clipLines, lyricsForPicker, lyricsForPost, parseLrc } from "@/server/modules/lyrics";
import { editPost } from "@/server/modules/posts";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser, follow } from "../helpers/factories";
import { dzTrack, mockFetch } from "../helpers/fetch";
import { publish } from "../helpers/posts";

// Una línea cada 5 s durante 3 minutos
const LRC = Array.from({ length: 36 }, (_, i) => `[${String(Math.floor((i * 5) / 60)).padStart(2, "0")}:${String((i * 5) % 60).padStart(2, "0")}.00] línea ${i}`).join("\n");

/** Deezer y LRCLIB a la vez. `lrclib` decide la respuesta de LRCLIB. */
function mockAll(lrclib: (u: URL) => unknown = () => ({ syncedLyrics: LRC, duration: 200 })) {
  return mockFetch(
    (u) => {
      const m = u.hostname === "api.deezer.com" && u.pathname.match(/^\/track\/(\d+)$/);
      return m ? dzTrack(Number(m[1]), { isrc: `ISRC${m[1]}` }) : undefined;
    },
    (u) => (u.hostname === "api.deezer.com" && u.pathname.startsWith("/album/") ? { genres: { data: [{ name: "Pop" }] } } : undefined),
    (u) => (u.hostname === "lrclib.net" ? lrclib(u) : undefined),
  );
}

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  resetBreakers();
});
afterEach(() => vi.unstubAllGlobals());

describe("formato LRC", () => {
  it("lee varias marcas por línea, ordena y limpia el texto", () => {
    const lines = parseLrc("[ti:Algo]\n[00:10.50]hola ‮mundo\n[00:01.00][00:20.00]coro\nbasura sin marca\n[99:99.99]x");
    // [99:99.99] pasa de una hora: se descarta
    expect(lines.map((l) => [l.t, l.text])).toEqual([
      [1000, "coro"],
      [10500, "hola mundo"],
      [20000, "coro"],
    ]);
    expect(parseLrc(null)).toEqual([]);
    expect(parseLrc("x".repeat(300_000))).toEqual([]);
    // Como mucho 400 líneas, aunque el archivo traiga miles
    expect(parseLrc(Array.from({ length: 1500 }, (_, i) => `[00:${String(i % 60).padStart(2, "0")}.00]l${i}`).join("\n")).length).toBeLessThanOrEqual(400);
  });

  it("el fragmento: la línea que ya sonaba al empezar y las de los 30 s siguientes", () => {
    const all = parseLrc(LRC);
    const clip = clipLines(all, 62_000); // el fragmento empieza en el 1:02
    expect(clip[0]).toEqual({ t: 0, text: "línea 12" }); // la del 1:00 ya sonaba
    expect(clip.at(-1)!.t).toBeLessThanOrEqual(30_000);
    expect(clip.length).toBe(7);
  });
});

describe("letras de una publicación", () => {
  it("solo el fragmento, solo si se puede ver el post y solo si se marcó el inicio", async () => {
    mockAll();
    const [ana, beto, intruso] = await Promise.all([createUser({ isPrivate: true }), createUser(), createUser()]);
    await follow(beto, ana);
    await db().updateTable("follows").set({ status: "accepted", accepted_at: new Date() }).where("follower_id", "=", beto.id).execute();
    const post = await publish(ana, { visibility: "followers", previewStartSec: 2, lyricsOffsetMs: 60_000 });
    expect(post.hasLyrics).toBe(true);
    const l = (await lyricsForPost(beto, post.id))!;
    expect(l.source).toBe("LRCLIB");
    expect(l.lines.length).toBeLessThanOrEqual(8);
    expect(l.lines[0]).toEqual({ t: 0, text: "línea 12" });
    await expectAppError(lyricsForPost(intruso, post.id), ["NOT_FOUND"]);
    await expectAppError(lyricsForPost(beto, "no-es-uuid"), ["NOT_FOUND"]);
    // Sin marcar el inicio no hay letra
    const sin = await publish(ana);
    expect(sin.hasLyrics).toBe(false);
    expect(await lyricsForPost(ana, sin.id)).toBeNull();
    // Se puede marcar o quitar al editar
    expect((await editPost(ana, sin.id, { lyricsOffsetMs: 5000 })).hasLyrics).toBe(true);
    expect((await editPost(ana, sin.id, { lyricsOffsetMs: null })).hasLyrics).toBe(false);
    await expectAppError(editPost(ana, sin.id, { lyricsOffsetMs: 99_999_999 }), ["VALIDATION"]);
  });

  it("se guarda por canción: 20 personas a la vez hacen una sola búsqueda en LRCLIB", async () => {
    const calls = mockAll();
    const ana = await createUser();
    const post = await publish(ana, { lyricsOffsetMs: 0 });
    const people = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    await Promise.all(people.map((p) => lyricsForPost(p, post.id)));
    await lyricsForPost(ana, post.id);
    expect(calls.filter((c) => c.includes("lrclib.net"))).toHaveLength(1);
  });

  it("si LRCLIB falla no se rompe nada ni se guarda «sin letra»; si no la tiene, no se vuelve a pedir", async () => {
    let down = true;
    // Caído: el simulador responde 500. Después: responde, pero no tiene la letra
    const calls = mockAll((u) => (down ? undefined : u.pathname === "/api/search" ? [] : {}));
    const ana = await createUser();
    const post = await publish(ana, { lyricsOffsetMs: 0 });
    expect(await lyricsForPost(ana, post.id)).toBeNull(); // LRCLIB responde 500
    expect(await db().selectFrom("song_lyrics").selectAll().execute()).toHaveLength(0);
    down = false; // ahora responde, pero no la tiene
    expect(await lyricsForPost(ana, post.id)).toBeNull();
    const before = calls.filter((c) => c.includes("lrclib.net")).length;
    expect(await lyricsForPost(ana, post.id)).toBeNull();
    expect(calls.filter((c) => c.includes("lrclib.net")).length).toBe(before);
  });

  it("canciones instrumentales y resultados con otra duración no cuentan", async () => {
    mockAll((u) => (u.pathname === "/api/get" ? { instrumental: true, syncedLyrics: LRC } : [{ duration: 999, syncedLyrics: LRC }]));
    const ana = await createUser();
    const post = await publish(ana, { lyricsOffsetMs: 0 });
    expect(await lyricsForPost(ana, post.id)).toBeNull();
  });
});

describe("elegir el inicio al publicar", () => {
  it("devuelve la letra completa con tiempos; valida lo que llega", async () => {
    mockAll();
    const ana = await createUser();
    const l = (await lyricsForPicker(ana, { provider: "deezer", trackId: "555" }))!;
    expect(l.lines).toHaveLength(36);
    await expectAppError(lyricsForPicker(ana, { provider: "spotify", trackId: "1" }), ["VALIDATION"]);
    await expectAppError(lyricsForPicker(ana, { provider: "deezer", trackId: "1; drop table" }), ["VALIDATION"]);
    await expectAppError(lyricsForPicker(ana, { songId: "../../x" }), ["NOT_FOUND"]);
  });
});

describe("interruptor LYRICS_ENABLED", () => {
  it("con las letras apagadas no se sirve ninguna, ni al publicar ni en el post", async () => {
    mockAll();
    const ana = await createUser();
    const post = await publish(ana, { lyricsOffsetMs: 0 });
    expect(await lyricsForPost(ana, post.id)).not.toBeNull();
    vi.stubEnv("LYRICS_ENABLED", "false");
    resetEnvCache();
    try {
      expect(await lyricsForPost(ana, post.id)).toBeNull();
      expect(await lyricsForPicker(ana, { songId: post.song.id })).toBeNull();
    } finally {
      vi.unstubAllEnvs();
      resetEnvCache();
    }
  });
});

