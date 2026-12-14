/**
 * OWASP A02/A04/A05/A07/A08/A10: autenticación, abuso (límites de
 * frecuencia), configuración insegura, datos externos no confiables,
 * archivos subidos y fuga de errores.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { db } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import * as errors from "@/server/core/errors";
import { auth } from "@/server/modules/auth";
import { resolveTrack } from "@/server/modules/catalog";
import { processImage, publicUrl, uploadImage } from "@/server/modules/media";
import { report } from "@/server/modules/moderation";
import { search } from "@/server/modules/search";
import { follow } from "@/server/modules/social";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { dzTrack, mockFetch } from "../helpers/fetch";
import { testImage } from "../helpers/images";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(resetDb);
afterEach(() => vi.unstubAllGlobals());

describe("A07 · autenticación", () => {
  it("rechaza contraseñas cortas (ASVS 2.1.1: mínimo 12)", async () => {
    await expect(auth().api.signUpEmail({ body: { email: "a@test.local", password: "12345678", name: "A" } })).rejects.toThrow();
  });

  it("registrarse con un email ya usado no revela que existe", async () => {
    await auth().api.signUpEmail({ body: { email: "dup@test.local", password: "una-clave-muy-larga-1", name: "A" } });
    const second = await auth()
      .api.signUpEmail({ body: { email: "dup@test.local", password: "otra-clave-muy-larga-2", name: "B" }, asResponse: true });
    const fresh = await auth()
      .api.signUpEmail({ body: { email: "nuevo@test.local", password: "otra-clave-muy-larga-2", name: "B" }, asResponse: true });
    expect(second.status).toBe(fresh.status);
    // El cuerpo también es idéntico: antes el usuario falso llevaba un id con
    // otro formato que el de los reales y delataba que el correo existía
    expect(await second.json()).toEqual(await fresh.json());
  });

  it("limita los intentos de login por IP (fuerza bruta)", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 15; i++) {
      const res = await auth().handler(
        new Request("http://localhost:3000/api/auth/sign-in/email", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "203.0.113.7" },
          body: JSON.stringify({ email: "nadie@test.local", password: "incorrecta-1234" }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });
});

describe("A04 · abuso: límites de frecuencia en acciones de usuario", () => {
  it("publicar, seguir, reportar y buscar sin freno se limita", async () => {
    mockDeezerCatalog();
    const u = await createUser();
    const others = await Promise.all(Array.from({ length: 5 }, () => createUser()));
    const results = await Promise.allSettled(Array.from({ length: 40 }, () => publish(u)));
    const limited = results.filter((r) => r.status === "rejected" && (r.reason as AppError).code === ("RATE_LIMITED" as never));
    expect(limited.length, "publicar 40 veces seguidas debería limitarse").toBeGreaterThan(0);

    const searches = await Promise.allSettled(Array.from({ length: 120 }, () => search(u, "algo")));
    expect(searches.some((r) => r.status === "rejected" && (r.reason as AppError).code === ("RATE_LIMITED" as never))).toBe(true);
    expect(others.length).toBe(5);
    await follow(u, others[0]!.id);
    await report(u, { userId: others[1]!.id, reason: "spam" });
  });
});

describe("A08/A10 · datos del proveedor no confiables", () => {
  it("no guarda URLs de preview peligrosas (javascript:, http plano, otros dominios)", async () => {
    for (const [i, bad] of ["javascript:alert(1)", "http://cdnt-preview.dzcdn.net/x.mp3", "https://evil.example.com/x.mp3"].entries()) {
      const id = 500 + i;
      mockFetch(
        (u) => (u.pathname === `/track/${id}` ? { ...dzTrack(id), preview: bad } : undefined),
        (u) => (u.pathname.startsWith("/album/") ? { genres: { data: [] } } : undefined),
      );
      const r = await resolveTrack("deezer", String(id)).catch((e) => e);
      if (r instanceof Error) continue; // rechazar la pista también es correcto
      const row = await db().selectFrom("provider_tracks").select("preview_url").where("id", "=", r.trackId).executeTakeFirstOrThrow();
      expect(row.preview_url ?? "", `se guardó ${bad}`).not.toBe(bad);
    }
  });

  it("textos enormes del proveedor se recortan, no rompen la BD", async () => {
    mockFetch(
      (u) => (u.pathname === "/track/600" ? dzTrack(600, { title: "T".repeat(5000), artist: [1, "A".repeat(5000)] }) : undefined),
      (u) => (u.pathname.startsWith("/album/") ? { genres: { data: [{ name: "G".repeat(5000) }] } } : undefined),
    );
    const r = await resolveTrack("deezer", "600");
    const song = await db().selectFrom("songs").select("title").where("id", "=", r.songId).executeTakeFirstOrThrow();
    expect(song.title.length).toBeLessThanOrEqual(300);
  });
});

describe("Archivos subidos", () => {
  it("rechaza SVG (puede llevar scripts)", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
    await expectAppError(processImage(svg, "post"), ["VALIDATION"]);
  });

  it("rechaza una 'bomba de descompresión' (dimensiones gigantes)", async () => {
    const bomb = await sharp({ create: { width: 12000, height: 12000, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.byteLength).toBeLessThan(10 * 1024 * 1024);
    await expectAppError(processImage(bomb, "post"), ["VALIDATION"]);
  });

  it("rechaza archivos vacíos o disfrazados", async () => {
    await expectAppError(processImage(Buffer.alloc(0), "post"), ["VALIDATION"]);
    await expectAppError(processImage(Buffer.from("%PDF-1.7 no soy una imagen"), "post"), ["VALIDATION"]);
  });

  it("la imagen de un post no es accesible sin URL firmada (bucket privado)", async () => {
    const { path } = await uploadImage("post", "00000000-0000-0000-0000-000000000001", await testImage());
    const anonymous = `${process.env.S3_ENDPOINT}/${process.env.S3_BUCKET}/${path}`;
    expect((await fetch(anonymous)).ok, "el archivo se puede leer sin firma").toBe(false);
    const signed = await publicUrl(path);
    expect(signed).toBeTruthy();
    expect((await fetch(signed!)).ok, "la URL firmada debe funcionar").toBe(true);
  });
});

describe("A05/A02 · configuración y errores", () => {
  it("en producción rechaza secretos de ejemplo y URLs sin https", async () => {
    const { checkProductionEnv } = (await import("@/server/core/env")) as unknown as { checkProductionEnv?: (e: Record<string, string>) => string[] };
    expect(typeof checkProductionEnv).toBe("function");
    const problems = checkProductionEnv!({
      NODE_ENV: "production",
      API_URL: "http://api.musica.kikisait0.me",
      WEB_URL: "http://musica.kikisait0.me",
      BETTER_AUTH_SECRET: "cambia-esto-por-un-secreto-largo",
    });
    expect(problems.length).toBeGreaterThanOrEqual(3);
  });

  it("los errores inesperados no filtran detalles internos", async () => {
    const toHttpError = (errors as unknown as { toHttpError?: (e: unknown) => { status: number; body: { error: string; message: string } } }).toHttpError;
    expect(typeof toHttpError).toBe("function");
    const res = toHttpError!(new Error('relation "users" does not exist at /src/server/x.ts:12'));
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/relation|users|\.ts/);
    expect(toHttpError!(new AppError("NOT_FOUND", "No encontrada")).status).toBe(404);
  });

  it("next.config define cabeceras de seguridad", async () => {
    const config = (await import("../../next.config")).default as { headers?: () => Promise<{ headers: { key: string }[] }[]> };
    expect(typeof config.headers).toBe("function");
    const keys = (await config.headers!()).flatMap((h) => h.headers.map((x) => x.key.toLowerCase()));
    for (const k of ["content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy", "strict-transport-security", "permissions-policy"]) {
      expect(keys).toContain(k);
    }
  });
});
