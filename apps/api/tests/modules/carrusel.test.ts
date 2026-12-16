/**
 * Carrusel de una publicación: hasta 10 archivos, como máximo 8 fotos o GIF y
 * 2 vídeos. Se suben antes de publicar y se asignan en orden.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { createPost, getPost, purgeOrphanPostMedia, uploadPostMedia } from "@/server/modules/posts";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { dzTrack, mockFetch } from "../helpers/fetch";
import { testImage, testMp4 } from "../helpers/images";

let seq = 5000;
function mockCatalogAndGiphy() {
  vi.stubEnv("GIPHY_API_KEY", "abcdefghijklmnop1234");
  mockFetch(
    (u) => {
      const m = u.hostname === "api.deezer.com" && u.pathname.match(/^\/track\/(\d+)$/);
      return m ? dzTrack(Number(m[1]), { isrc: `ISRC${m[1]}` }) : undefined;
    },
    (u) => (u.hostname === "api.deezer.com" && u.pathname.startsWith("/album/") ? { genres: { data: [{ name: "Pop" }] } } : undefined),
    (u) => {
      const m = u.hostname === "api.giphy.com" && u.pathname.match(/\/v1\/gifs\/([A-Za-z0-9]+)$/);
      return m
        ? { data: { id: m[1], title: "gif", images: { original: { url: `https://media.giphy.com/media/${m[1]}/giphy.gif`, width: "200", height: "150" }, fixed_width: { url: `https://media.giphy.com/media/${m[1]}/200w.gif`, width: "200", height: "150" } } } }
        : undefined;
    },
  );
}
const publish = (v: Parameters<typeof createPost>[0], media: NonNullable<Parameters<typeof createPost>[1]["media"]>) =>
  createPost(v, { provider: "deezer", providerTrackId: String(seq++), media });

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  mockCatalogAndGiphy();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("carrusel", () => {
  it("fotos, vídeo y GIF en el orden elegido; la portada es la primera foto", async () => {
    const ana = await createUser();
    const f1 = await uploadPostMedia(ana, await testImage(800, 600));
    const v1 = await uploadPostMedia(ana, testMp4(10));
    const f2 = await uploadPostMedia(ana, await testImage(600, 800));
    expect([f1.kind, v1.kind, f2.kind]).toEqual(["image", "video", "image"]);
    const p = await publish(ana, [
      { type: "upload", id: v1.id },
      { type: "upload", id: f1.id },
      { type: "gif", gifId: "abc123" },
      { type: "upload", id: f2.id },
    ]);
    expect(p.media.map((m) => m.kind)).toEqual(["video", "image", "gif", "image"]);
    expect(p.media.every((m) => m.url.startsWith("http"))).toBe(true);
    expect(p.imageUrl).toBe(p.media[1]!.url);
    expect((await getPost(ana, p.id)).media).toHaveLength(4);
  });

  it("de 1 a 10: con 8 fotos y 2 vídeos se puede; uno más, no", async () => {
    const ana = await createUser();
    const fotos = await Promise.all(Array.from({ length: 8 }, () => testImage(300, 300).then((b) => uploadPostMedia(ana, b))));
    const videos = [await uploadPostMedia(ana, testMp4(5)), await uploadPostMedia(ana, testMp4(6))];
    const p = await publish(ana, [...fotos, ...videos].map((m) => ({ type: "upload" as const, id: m.id })));
    expect(p.media).toHaveLength(10);
    // Una sola foto también vale
    const una = await uploadPostMedia(ana, await testImage());
    expect((await publish(ana, [{ type: "upload", id: una.id }])).media).toHaveLength(1);
  });

  it("más de 8 fotos o GIF, o más de 2 vídeos, se rechaza y no se publica nada", async () => {
    const ana = await createUser();
    const nueve = await Promise.all(Array.from({ length: 9 }, () => testImage(200, 200).then((b) => uploadPostMedia(ana, b))));
    await expectAppError(publish(ana, nueve.map((m) => ({ type: "upload" as const, id: m.id }))), ["VALIDATION"]);
    const tres = [await uploadPostMedia(ana, testMp4(3)), await uploadPostMedia(ana, testMp4(4)), await uploadPostMedia(ana, testMp4(5))];
    await expectAppError(publish(ana, tres.map((m) => ({ type: "upload" as const, id: m.id }))), ["VALIDATION"]);
    const fotos = nueve.slice(0, 7).map((m) => ({ type: "upload" as const, id: m.id }));
    await expectAppError(publish(ana, [...fotos, { type: "gif", gifId: "g1" }, { type: "gif", gifId: "g2" }]), ["VALIDATION"]);
    const posts = await db().selectFrom("posts").select("id").where("author_id", "=", ana.id).execute();
    expect(posts).toEqual([]);
    // Los archivos siguen libres para otro intento
    const libres = await db().selectFrom("post_media").select("id").where("user_id", "=", ana.id).where("post_id", "is", null).execute();
    expect(libres).toHaveLength(12);
  });

  it("no se puede usar el archivo de otra persona ni uno ya publicado", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const deBeto = await uploadPostMedia(beto, await testImage());
    await expectAppError(publish(ana, [{ type: "upload", id: deBeto.id }]), ["VALIDATION"]);
    const mio = await uploadPostMedia(ana, await testImage());
    await publish(ana, [{ type: "upload", id: mio.id }]);
    await expectAppError(publish(ana, [{ type: "upload", id: mio.id }]), ["VALIDATION"]);
    await expectAppError(publish(ana, [{ type: "upload", id: mio.id }, { type: "upload", id: mio.id }]), ["VALIDATION"]);
  });

  it("formatos raros, archivos vacíos y demasiadas subidas pendientes se rechazan", async () => {
    const ana = await createUser();
    await expectAppError(uploadPostMedia(ana, Buffer.from("no es una imagen")), ["VALIDATION"]);
    await expectAppError(uploadPostMedia(ana, testMp4(90)), ["VALIDATION"]);
    for (let i = 0; i < 30; i++) await uploadPostMedia(ana, await testImage(50, 50));
    await expectAppError(uploadPostMedia(ana, await testImage(50, 50)), ["RATE_LIMITED"]);
  });

  it("las subidas sin publicar se borran a las 24 h y sus archivos van a la cola de borrado", async () => {
    const ana = await createUser();
    const vieja = await uploadPostMedia(ana, await testImage());
    const nueva = await uploadPostMedia(ana, await testImage());
    await db().updateTable("post_media").set({ created_at: new Date(Date.now() - 25 * 3600_000) }).where("id", "=", vieja.id).execute();
    expect(await purgeOrphanPostMedia()).toBe(1);
    const quedan = await db().selectFrom("post_media").select("id").where("user_id", "=", ana.id).execute();
    expect(quedan.map((r) => r.id)).toEqual([nueva.id]);
    const cola = await db().selectFrom("storage_deletions").select("path").execute();
    expect(cola.some((c) => c.path.startsWith("posts/"))).toBe(true);
  });

  it("las publicaciones de antes (una sola foto) siguen igual", async () => {
    const ana = await createUser();
    const p = await createPost(ana, { provider: "deezer", providerTrackId: String(seq++) }, await testImage());
    expect(p.media).toEqual([]);
    expect(p.imageUrl).toMatch(/^http/);
  });
});
