/**
 * Fotos, GIFs y vídeos del Space; fichas con ancho, alto y color (módulos media y space).
 */
import { beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { sql } from "kysely";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { mp4DurationSeconds, processImage, publicUrl, scrubMp4Metadata, sniffVideoType, uploadVideo } from "@/server/modules/media";
import { getSpace, MAX_MEDIA, purgeOrphanMedia, saveSpace, uploadSpaceMedia } from "@/server/modules/space";
import { ownerQuery, resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { testGif, testImage, testMp4, urlExists } from "../helpers/images";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
});

describe("imágenes animadas", () => {
  it("un GIF se convierte en WebP animado en publicaciones y Space", async () => {
    const out = await processImage(await testGif(4), "space");
    expect(out.animated).toBe(true);
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.pages).toBe(4);
  });

  it("en el avatar solo se queda el primer fotograma", async () => {
    const out = await processImage(await testGif(4), "avatar");
    expect(out.animated).toBe(false);
    expect((await sharp(out.data).metadata()).pages ?? 1).toBe(1);
  });
});

describe("vídeo", () => {
  it("reconoce MP4, MOV y WebM por su contenido", () => {
    expect(sniffVideoType(testMp4(5))).toBe("mp4");
    expect(sniffVideoType(testMp4(5, "qt  "))).toBe("mov");
    expect(sniffVideoType(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(40)]))).toBe("webm");
    expect(sniffVideoType(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    // Una marca desconocida pasa la detección (v3.6.2: hay muchas marcas válidas de
    // teléfonos y apps), pero sin estructura de vídeo no tiene duración y se rechaza
    const evil = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from("ftypevil"), Buffer.alloc(20)]);
    expect(sniffVideoType(evil)).toBe("mp4");
    expect(mp4DurationSeconds(evil)).toBeNull();
  });

  it("lee la duración de la caja mvhd", () => {
    expect(mp4DurationSeconds(testMp4(12.5))).toBeCloseTo(12.5);
    expect(mp4DurationSeconds(Buffer.concat([Buffer.from([0, 0, 0, 12]), Buffer.from("ftypisom"), Buffer.alloc(4)]))).toBeNull();
  });

  it("borra la ubicación y demás metadatos sin romper el archivo", () => {
    const box = (type: string, body: Buffer) => {
      const h = Buffer.alloc(8);
      h.writeUInt32BE(8 + body.length, 0);
      h.write(type, 4, "latin1");
      return Buffer.concat([h, body]);
    };
    const base = testMp4(5);
    // moov con una caja udta que lleva la ubicación (como graba el iPhone) y una pista con su propio udta
    const gps = box("udta", box("\u00a9xyz", Buffer.from("+19.4326-099.1332/")));
    const trak = box("trak", Buffer.concat([box("tkhd", Buffer.alloc(20)), box("udta", Buffer.from("iPhone 15 Pro"))]));
    const moovAt = base.indexOf("moov") - 4;
    const moovBody = Buffer.concat([base.subarray(moovAt + 8), gps, trak]);
    const video = Buffer.concat([base.subarray(0, moovAt), box("moov", moovBody)]);
    const before = video.length;

    expect(scrubMp4Metadata(video)).toBe(2);
    expect(video.length).toBe(before);
    expect(video.includes(Buffer.from("+19.4326"))).toBe(false);
    expect(video.includes(Buffer.from("iPhone"))).toBe(false);
    expect(mp4DurationSeconds(video)).toBeCloseTo(5);
  });

  it("rechaza vídeos de más de 60 s, dañados o de otro formato", async () => {
    const u = await createUser();
    await expectAppError(uploadVideo(u.id, testMp4(61)), ["VALIDATION"]);
    await expectAppError(uploadVideo(u.id, testMp4(5).subarray(0, 60)), ["VALIDATION"]);
    await expectAppError(uploadVideo(u.id, Buffer.alloc(100, 1)), ["VALIDATION"]);
  });
});

describe("archivos del Space", () => {
  it("sube una foto y un vídeo, los usa en fichas y los devuelve con URL firmada", async () => {
    const u = await createUser();
    const photo = await uploadSpaceMedia(u, await testImage(900, 600));
    const gif = await uploadSpaceMedia(u, await testGif(3));
    const video = await uploadSpaceMedia(u, testMp4(8));
    expect(photo.kind).toBe("image");
    expect(gif.kind).toBe("animated");
    expect(video.kind).toBe("video");
    expect(await urlExists(photo.url!)).toBe(true);

    const space = await saveSpace(u, {
      tiles: [
        { kind: "photo", mediaId: photo.id, cols: 2, rows: 2, text: "Concierto" },
        { kind: "photo", mediaId: gif.id, cols: 1, rows: 1 },
        { kind: "video", mediaId: video.id, cols: 4, rows: 1, color: "#101010" },
      ],
    });
    expect(space.tiles.map((t) => [t.kind, t.cols, t.rows, t.media?.kind])).toEqual([
      ["photo", 2, 2, "image"],
      ["photo", 1, 1, "animated"],
      ["video", 4, 1, "video"],
    ]);
    expect(space.tiles[0]!.text).toBe("Concierto");
    expect(space.tiles[2]!.media!.url).toContain(".mp4");
    expect((await getSpace(u, u.username)).tiles).toHaveLength(3);
  });

  it("no deja usar archivos de otra persona ni mezclar foto y vídeo", async () => {
    const [a, b] = [await createUser(), await createUser()];
    const ajeno = await uploadSpaceMedia(b, await testImage());
    await expectAppError(saveSpace(a, { tiles: [{ kind: "photo", mediaId: ajeno.id }] }), ["NOT_FOUND"]);
    const foto = await uploadSpaceMedia(a, await testImage());
    await expectAppError(saveSpace(a, { tiles: [{ kind: "video", mediaId: foto.id }] }), ["VALIDATION"]);
    // Aunque se saltara la API, la BD lo impide
    await expect(
      ownerQuery(`insert into profile_tiles (user_id, position, kind, media_id) values ('${a.id}', 0, 'photo', '${ajeno.id}')`),
    ).rejects.toThrow(/Archivo no encontrado/);
  });

  it("valida ancho, alto y color", async () => {
    const u = await createUser();
    await expectAppError(saveSpace(u, { tiles: [{ kind: "header", text: "Hola", cols: 5 }] }), ["VALIDATION"]);
    await expectAppError(saveSpace(u, { tiles: [{ kind: "header", text: "Hola", rows: 0 }] }), ["VALIDATION"]);
    await expectAppError(saveSpace(u, { tiles: [{ kind: "header", text: "Hola", color: "red; background:url(x)" }] }), ["VALIDATION"]);
  });

  it("rechaza archivos que no son imagen ni vídeo y limita cuántos se guardan", async () => {
    const u = await createUser();
    await expectAppError(uploadSpaceMedia(u, Buffer.from("<svg onload=alert(1)></svg>".padEnd(64))), ["VALIDATION"]);
    await db()
      .insertInto("space_media")
      .values(Array.from({ length: MAX_MEDIA }, (_, i) => ({ user_id: u.id, kind: "image" as const, path: `space/${u.id}/00000000-0000-4000-8000-${String(i).padStart(12, "0")}.webp`, mime: "image/webp", bytes: 10 })))
      .execute();
    await expectAppError(uploadSpaceMedia(u, await testImage()), ["VALIDATION"]);
  });

  it("borra los archivos huérfanos de más de 24 h y encola su borrado del bucket", async () => {
    const u = await createUser();
    const usado = await uploadSpaceMedia(u, await testImage());
    const huerfano = await uploadSpaceMedia(u, await testImage());
    const reciente = await uploadSpaceMedia(u, await testImage());
    await saveSpace(u, { tiles: [{ kind: "photo", mediaId: usado.id }] });
    await db().updateTable("space_media").set({ created_at: sql`now() - interval '2 days'` }).where("id", "in", [usado.id, huerfano.id]).execute();

    expect(await purgeOrphanMedia()).toBe(1);
    const left = await db().selectFrom("space_media").select("id").where("user_id", "=", u.id).execute();
    expect(left.map((r) => r.id).sort()).toEqual([usado.id, reciente.id].sort());
    expect(await db().selectFrom("storage_deletions").select("path").where("path", "like", `space/${u.id}/%`).execute()).toHaveLength(1);
  });

  it("solo firma rutas del bucket con forma conocida", async () => {
    const id = "0190f0a0-0000-7000-8000-000000000001";
    expect(await publicUrl(`space/${id}/${id}.mp4`)).toContain(".mp4");
    expect(await publicUrl(`space/${id}/${id}.html`)).toBeNull();
    expect(await publicUrl(`space/../../secret.webp`)).toBeNull();
  });
});
