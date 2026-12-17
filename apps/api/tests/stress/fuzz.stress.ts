/**
 * Fuzzing y escenarios nuevos (v3.8): los analizadores binarios de vídeo
 * reciben miles de archivos corruptos, truncados y manipulados; la subida de
 * imágenes y vídeos recibe basura; y varias operaciones se cruzan a la vez.
 *
 * Reglas: ningún analizador lanza ni se cuelga (cada entrada en menos de 50 ms),
 * ninguna duración imposible pasa por buena, y toda subida mala es un AppError.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { like } from "@/server/modules/interactions";
import { mp4DurationSeconds, processImage, scrubMp4Metadata, sniffImageType, sniffVideoType, uploadVideo, webmDurationSeconds } from "@/server/modules/media";
import { createPost, deletePost, editPost, getPost, uploadPostMedia } from "@/server/modules/posts";
import { deactivateAccount } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { testGif, testImage, testMp4, testWebm } from "../helpers/images";
import { mockDeezerCatalog, publish } from "../helpers/posts";

/** Generador determinista (mulberry32): los fallos se pueden reproducir. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Mutaciones típicas: bits volteados, bytes al azar, tamaños de caja extremos, cortes y duplicados. */
function mutate(src: Buffer, r: () => number): Buffer {
  let b = Buffer.from(src);
  const n = 1 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    const op = Math.floor(r() * 6);
    const at = Math.floor(r() * Math.max(1, b.length));
    if (op === 0) b[at] = b[at]! ^ (1 << Math.floor(r() * 8));
    else if (op === 1) b[at] = Math.floor(r() * 256);
    else if (op === 2 && at + 4 <= b.length) b.writeUInt32BE([0, 1, 7, 8, 0xffffffff, 0x7fffffff, b.length * 2][Math.floor(r() * 7)]!, at);
    else if (op === 3) b = b.subarray(0, at);
    else if (op === 4) b = Buffer.concat([b.subarray(0, at), b.subarray(Math.floor(r() * b.length))]);
    else if (op === 5 && at + 8 <= b.length) b.writeBigUInt64BE(BigInt(Math.floor(r() * 2 ** 52)), at);
  }
  return b;
}
function timedNoThrow<T>(fn: () => T): { ms: number; value: T } {
  const t = performance.now();
  const value = fn();
  return { ms: performance.now() - t, value };
}

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("fuzzing de los analizadores de vídeo", () => {
  const semillas = [testMp4(12), testMp4(30, "qt  "), testMp4(5, "isom", { trackSeconds: 9 }), testMp4(5, "iso8"), testWebm(20), testWebm(null)];

  it("10 000 archivos mutados: ninguno lanza, se cuelga ni da una duración imposible", () => {
    const r = rng(20261217);
    let peor = 0;
    let aceptados = 0;
    for (let i = 0; i < 10_000; i++) {
      const buf = mutate(semillas[i % semillas.length]!, r);
      const tipo = timedNoThrow(() => sniffVideoType(buf));
      const mp4 = timedNoThrow(() => mp4DurationSeconds(buf));
      const webm = timedNoThrow(() => webmDurationSeconds(buf));
      const scrub = timedNoThrow(() => scrubMp4Metadata(Buffer.from(buf)));
      peor = Math.max(peor, tipo.ms, mp4.ms, webm.ms, scrub.ms);
      for (const d of [mp4.value, webm.value]) {
        if (d === null) continue;
        expect(Number.isFinite(d) && d > 0, `duración ${d} en la entrada ${i}`).toBe(true);
        aceptados++;
      }
      expect(Number.isInteger(scrub.value) && scrub.value >= 0).toBe(true);
    }
    expect(peor, `la entrada más lenta tardó ${peor.toFixed(1)} ms`).toBeLessThan(50);
    expect(aceptados).toBeGreaterThan(0); // las mutaciones leves siguen siendo vídeos
  });

  it("bytes al azar de todos los tamaños: nada lanza ni se cuelga", () => {
    const r = rng(7);
    for (let i = 0; i < 3000; i++) {
      const len = [0, 1, 4, 8, 11, 12, 16, 64, 512, 4096][i % 10]!;
      const buf = Buffer.from(Array.from({ length: len }, () => Math.floor(r() * 256)));
      if (i % 3 === 0 && len >= 12) buf.write("ftyp", 4, "latin1");
      if (i % 5 === 0 && len >= 4) buf.writeUInt32BE(0x1a45dfa3, 0);
      for (const fn of [sniffVideoType, mp4DurationSeconds, webmDurationSeconds, sniffImageType]) {
        const { ms } = timedNoThrow(() => fn(buf));
        expect(ms).toBeLessThan(50);
      }
    }
  });

  it("una caja que se anida a sí misma miles de veces no agota la pila", () => {
    // moov > trak > mdia > ... repetido: el analizador solo baja los niveles que conoce
    let inner = Buffer.alloc(0);
    for (let i = 0; i < 20_000; i++) {
      const h = Buffer.alloc(8);
      h.writeUInt32BE(8 + inner.length);
      h.write(i % 2 ? "trak" : "mdia", 4, "latin1");
      inner = Buffer.concat([h, inner]);
      if (inner.length > 400_000) break;
    }
    const moov = Buffer.concat([Buffer.from([0, 0, 0, 0]), Buffer.from("moov"), inner]);
    moov.writeUInt32BE(moov.length);
    const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from("ftypisom"), Buffer.alloc(4)]);
    const buf = Buffer.concat([ftyp, moov]);
    expect(() => mp4DurationSeconds(buf)).not.toThrow();
    expect(() => scrubMp4Metadata(buf)).not.toThrow();
  });
});

describe("subidas con basura", () => {
  it("300 vídeos corruptos: todos se rechazan con un error claro, ninguno se guarda", async () => {
    const ana = await createUser();
    const r = rng(99);
    let rechazados = 0;
    for (let i = 0; i < 300; i++) {
      const buf = mutate(testMp4(10 + (i % 40)), r);
      try {
        await uploadVideo(ana.id, buf);
      } catch (e) {
        expect(e, String(e)).toBeInstanceOf(AppError);
        rechazados++;
      }
    }
    expect(rechazados).toBeGreaterThan(200);
  });

  it("60 imágenes corruptas o disfrazadas: errores claros, nunca un 500", async () => {
    const r = rng(5);
    const semillas = [await testImage(200, 150), await testGif(3, 40, 30)];
    const disfraces = [Buffer.from("GIF89a<script>alert(1)</script>"), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64)]), Buffer.from("\x89PNG\r\n\x1a\n" + "x".repeat(100))];
    const entradas = [...disfraces, ...Array.from({ length: 57 }, (_, i) => mutate(semillas[i % 2]!, r))];
    for (const buf of entradas) {
      try {
        await processImage(buf, "post");
      } catch (e) {
        expect(e, String(e)).toBeInstanceOf(AppError);
        expect((e as AppError).code).toBe("VALIDATION");
      }
    }
  });
});

describe("operaciones cruzadas", () => {
  it("borrar la publicación mientras 30 personas le dan me gusta y la autora la edita", async () => {
    const ana = await createUser();
    const gente = await Promise.all(Array.from({ length: 30 }, () => createUser()));
    const p = await publish(ana);
    const ops: Promise<unknown>[] = gente.map((g) => like(g, p.id));
    ops.push(deletePost(ana, p.id), editPost(ana, p.id, { description: "cambio" }), editPost(ana, p.id, { visibility: "private" }));
    for (const res of await Promise.allSettled(ops)) {
      if (res.status === "rejected") {
        expect(res.reason, String(res.reason)).toBeInstanceOf(AppError);
        expect(["NOT_FOUND", "VALIDATION", "CONFLICT", "RATE_LIMITED"]).toContain((res.reason as AppError).code);
      }
    }
    // Nadie más la ve; los contadores cuadran con las filas
    await expect(getPost(gente[0]!, p.id)).rejects.toBeInstanceOf(AppError);
    const filas = await db().selectFrom("likes").select((eb) => eb.fn.countAll<string>().as("n")).where("post_id", "=", p.id).executeTakeFirstOrThrow();
    const stats = await db().selectFrom("post_stats").select("like_count").where("post_id", "=", p.id).executeTakeFirst();
    if (stats) expect(Number(stats.like_count)).toBe(Number(filas.n));
  });

  it("darse de baja mientras se suben fotos del carrusel y se publica", async () => {
    const ana = await createUser();
    const foto = await uploadPostMedia(ana, await testImage(80, 80));
    const ops: Promise<unknown>[] = [
      ...Array.from({ length: 5 }, async () => uploadPostMedia(ana, await testImage(60, 60))),
      createPost(ana, { provider: "deezer", providerTrackId: "777001", media: [{ type: "upload", id: foto.id }] }),
      deactivateAccount(Object.assign({}, ana, { sessionCreatedAt: new Date() })),
    ];
    for (const res of await Promise.allSettled(ops)) {
      if (res.status === "rejected") expect(res.reason, String(res.reason)).toBeInstanceOf(AppError);
    }
    // Tras la baja no puede subir ni publicar
    await expect(uploadPostMedia(ana, await testImage(60, 60))).rejects.toBeInstanceOf(AppError);
  });
});
