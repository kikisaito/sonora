/**
 * Hardening de lo nuevo (vídeos, GIF, respuestas, insignias, métricas y 2FA
 * sin contraseña): escenarios no previstos, entradas hostiles y concurrencia.
 */
import { randomBytes } from "node:crypto";
import { isAPIError } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetEnvCache } from "@/server/core/env";
import { resetBreakers } from "@/server/core/http-client";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { auth } from "@/server/modules/auth";
import { isStale } from "@/server/modules/auth/two-factor-fresh";
import { awardBadges, badgesFor, setGrantedBadge } from "@/server/modules/badges";
import { addComment, deleteComment, listComments } from "@/server/modules/comments";
import { clearGifCache, resolveGif, searchGifs } from "@/server/modules/gifs";
import { mp4DurationSeconds, webmDurationSeconds } from "@/server/modules/media";
import { getMetrics } from "@/server/modules/metrics";
import { deletePost } from "@/server/modules/posts";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser, follow } from "../helpers/factories";
import { mockFetch } from "../helpers/fetch";
import { testMp4, testWebm } from "../helpers/images";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetEnvCache();
});

// ───────────────────────── Vídeos ─────────────────────────

describe("vídeos: duración real", () => {
  it("una cabecera mvhd que miente no cuela un vídeo largo (manda la pista más larga)", () => {
    expect(mp4DurationSeconds(testMp4(5, "isom", { trackSeconds: 600 }))).toBeCloseTo(600);
    expect(mp4DurationSeconds(testMp4(30, "isom", { trackSeconds: 29 }))).toBeCloseTo(30);
  });

  it("rechaza MP4 fragmentados y de duración cero", () => {
    expect(mp4DurationSeconds(testMp4(5, "isom", { fragmented: true }))).toBeNull();
    expect(mp4DurationSeconds(testMp4(0))).toBeNull();
  });

  it("lee la duración de un WebM; sin duración no se acepta", () => {
    expect(webmDurationSeconds(testWebm(42))).toBeCloseTo(42);
    expect(webmDurationSeconds(testWebm(600))).toBeCloseTo(600);
    expect(webmDurationSeconds(testWebm(null))).toBeNull();
  });

  it("archivos basura o mutados nunca cuelgan ni rompen el analizador", () => {
    const seeds = [testMp4(12), testMp4(5, "isom", { trackSeconds: 9 }), testWebm(20)];
    const t0 = Date.now();
    for (let i = 0; i < 3000; i++) {
      const buf = Buffer.from(seeds[i % seeds.length]!);
      // Muta unos bytes al azar (tamaños de caja, ids EBML, longitudes)
      for (let k = 0; k < 4; k++) buf[Math.floor(Math.random() * buf.length)] = Math.floor(Math.random() * 256);
      const r1 = mp4DurationSeconds(buf);
      const r2 = webmDurationSeconds(buf);
      for (const r of [r1, r2]) if (r !== null) expect(Number.isFinite(r) && r > 0).toBe(true);
    }
    for (let i = 0; i < 500; i++) {
      const junk = randomBytes(16 + Math.floor(Math.random() * 512));
      mp4DurationSeconds(junk);
      webmDurationSeconds(junk);
    }
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});

// ───────────────────────── GIF ─────────────────────────

describe("GIF: cuota de GIPHY", () => {
  function giphy() {
    return mockFetch((u) => {
      if (u.hostname !== "api.giphy.com") return undefined;
      if (u.pathname === "/v1/gifs/search" || u.pathname === "/v1/gifs/trending") {
        return { data: [{ id: "abc123", title: "x", images: { original: { url: "https://media1.giphy.com/a.gif", width: "10", height: "10" } } }], pagination: { total_count: 1 } };
      }
      const m = u.pathname.match(/^\/v1\/gifs\/([A-Za-z0-9]+)$/);
      return m ? { data: { id: m[1], title: "", images: { original: { url: "https://media2.giphy.com/b.gif", width: "10", height: "10" } } } } : undefined;
    });
  }
  beforeEach(() => {
    vi.stubEnv("GIPHY_API_KEY", "testgiphykey1234567890");
    resetEnvCache();
    clearGifCache();
    resetBreakers();
  });

  it("la misma búsqueda pedida a la vez por 25 personas llama a GIPHY una sola vez", async () => {
    const calls = giphy();
    const people = await Promise.all(Array.from({ length: 25 }, () => createUser()));
    const pages = await Promise.all(people.map((p) => searchGifs(p, "baile")));
    expect(pages.every((p) => p.items.length === 1)).toBe(true);
    expect(calls.filter((c) => c.includes("api.giphy.com"))).toHaveLength(1);
  });

  it("40 comentarios con el mismo GIF a la vez resuelven el id una sola vez", async () => {
    const calls = giphy();
    const ids = await Promise.all(Array.from({ length: 40 }, () => resolveGif("zzz999")));
    expect(new Set(ids.map((g) => g.gif_url)).size).toBe(1);
    expect(calls.filter((c) => c.includes("/v1/gifs/zzz999"))).toHaveLength(1);
  });

  it("una persona no puede agotar la cuota: tope por minuto y por hora", async () => {
    giphy();
    const ana = await createUser();
    let blocked = 0;
    for (let i = 0; i < 40; i++) {
      try {
        await searchGifs(ana, `q${i}`);
      } catch {
        blocked++;
      }
    }
    expect(blocked).toBe(10); // 30 por minuto
  });
});

// ───────────────────────── Respuestas ─────────────────────────

describe("respuestas: concurrencia y casos raros", () => {
  beforeEach(() => mockDeezerCatalog());

  it("responder mientras se borra el comentario: nunca queda una respuesta huérfana", async () => {
    const [ana, beto, carla] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await publish(ana);
    for (let round = 0; round < 5; round++) {
      const c = await addComment(beto, post.id, { body: `ronda ${round}` });
      const results = await Promise.allSettled([
        ...Array.from({ length: 6 }, (_, i) => addComment(carla, post.id, { body: `r${i}`, parentId: c.id })),
        deleteComment(beto, c.id),
      ]);
      expect(results.at(-1)!.status).toBe("fulfilled");
    }
    const orphans = await db()
      .selectFrom("comments as r")
      .leftJoin("comments as p", "p.id", "r.parent_id")
      .select("r.id")
      .where("r.parent_id", "is not", null)
      .where("p.id", "is", null)
      .execute();
    expect(orphans).toHaveLength(0);
    // El contador coincide con lo que hay de verdad
    const real = await db().selectFrom("comments").select((e) => e.fn.countAll<string>().as("n")).where("post_id", "=", post.id).executeTakeFirstOrThrow();
    const stat = await db().selectFrom("post_stats").select("comment_count").where("post_id", "=", post.id).executeTakeFirstOrThrow();
    expect(stat.comment_count).toBe(Number(real.n));
  });

  it("no se puede responder en un post privado que no ves, ni con un parentId de otro post o inventado", async () => {
    const [ana, beto, intruso] = await Promise.all([createUser({ isPrivate: true }), createUser(), createUser()]);
    await follow(beto, ana);
    await db().updateTable("follows").set({ status: "accepted" }).where("follower_id", "=", beto.id).execute();
    const post = await publish(ana, { visibility: "followers" });
    const c = await addComment(beto, post.id, { body: "solo amigos" });
    await expectAppError(addComment(intruso, post.id, { body: "hola", parentId: c.id }), ["NOT_FOUND", "FORBIDDEN"]);
    await expectAppError(addComment(beto, post.id, { body: "x", parentId: "00000000-0000-7000-8000-000000000000" }), ["NOT_FOUND", "VALIDATION"]);
    await expectAppError(addComment(beto, post.id, { body: "x", parentId: "no-es-un-uuid" }), ["VALIDATION"]);
    // El intruso no ve ni las respuestas
    await expectAppError(listComments(intruso, post.id), ["NOT_FOUND", "FORBIDDEN"]);
  });

  it("al borrar el post se van comentarios, respuestas y sus avisos sin errores", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    const c = await addComment(beto, post.id, { body: "uno" });
    await addComment(ana, post.id, { body: "dos", parentId: c.id });
    await deletePost(ana, post.id);
    await expectAppError(listComments(beto, post.id), ["NOT_FOUND"]);
  });

  it("50 comentarios y respuestas a la vez: el contador cuadra", async () => {
    const ana = await createUser();
    const people = await Promise.all(Array.from({ length: 10 }, () => createUser()));
    const post = await publish(ana);
    const first = await addComment(ana, post.id, { body: "hilo" });
    await Promise.all(
      people.flatMap((p, i) => Array.from({ length: 5 }, (_, k) => addComment(p, post.id, { body: `m${i}-${k}`, parentId: k % 2 ? first.id : null }))),
    );
    const stat = await db().selectFrom("post_stats").select("comment_count").where("post_id", "=", post.id).executeTakeFirstOrThrow();
    expect(stat.comment_count).toBe(51);
  });
});

// ───────────────────────── Insignias y métricas ─────────────────────────

describe("insignias y métricas", () => {
  it("dar la misma insignia 15 veces a la vez deja una sola", async () => {
    const [dev, ana] = await Promise.all([createUser({ role: "dev" }), createUser()]);
    await Promise.all(Array.from({ length: 15 }, () => setGrantedBadge(dev, { username: ana.username, badge: "socio", granted: true })));
    const rows = await db().selectFrom("user_badges").selectAll().where("user_id", "=", ana.id).execute();
    expect(rows).toHaveLength(1);
  });

  it("un Viewer falsificado no puede dar insignias; tampoco escribiendo directo en la tabla", async () => {
    const [user, ana] = await Promise.all([createUser(), createUser()]);
    await expectAppError(setGrantedBadge({ ...user, role: "dev", mfa: true }, { username: ana.username, badge: "socio", granted: true }), ["FORBIDDEN", "VALIDATION", "CONFLICT"]);
    await expect(db().insertInto("user_badges").values({ user_id: ana.id, badge: "socio", granted_by: user.id }).execute()).rejects.toThrow();
  });

  it("entradas raras en el panel: insignia inexistente, @usuario con inyección", async () => {
    const dev = await createUser({ role: "dev" });
    await expectAppError(setGrantedBadge(dev, { username: "ana", badge: "admin" as never, granted: true }), ["VALIDATION"]);
    await expectAppError(setGrantedBadge(dev, { username: "x' or 1=1 --", badge: "socio", granted: true }), ["VALIDATION"]);
  });

  it("una cuenta con muchos comentarios: el perfil sigue siendo barato y la insignia aparece", async () => {
    mockDeezerCatalog();
    const ana = await createUser();
    const post = await publish(ana);
    await db()
      .insertInto("comments")
      .values(Array.from({ length: 400 }, (_, i) => ({ post_id: post.id, author_id: ana.id, body: `c${i}` })))
      .execute();
    const t0 = Date.now();
    for (let i = 0; i < 20; i++) {
      await awardBadges(ana.id);
      await badgesFor(ana.id, true);
    }
    expect(Date.now() - t0).toBeLessThan(3000);
    expect((await badgesFor(ana.id, true)).map((b) => b.id)).toContain("conversador");
  });

  it("métricas pedidas 30 veces seguidas: a partir de 20 por minuto se frena", async () => {
    const dev = await createUser({ role: "dev" });
    const r = await Promise.allSettled(Array.from({ length: 30 }, () => getMetrics(dev)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(20);
  });
});

// ───────────────────────── 2FA sin contraseña ─────────────────────────

describe("2FA en cuentas sin contraseña", () => {
  const PASSWORD = "contraseña-segura-1";

  async function passwordlessSession(email: string): Promise<{ headers: Headers; userId: string }> {
    await auth().api.signUpEmail({ body: { email, password: PASSWORD, name: "Ana" } });
    await db().updateTable("users").set({ email_verified: true }).where("email", "=", email).execute();
    const res = await auth().api.signInEmail({ body: { email, password: PASSWORD }, asResponse: true });
    const headers = new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
    const u = await db().selectFrom("users").select("id").where("email", "=", email).executeTakeFirstOrThrow();
    // Como una cuenta de Google: sin contraseña
    await db().updateTable("user_identities").set({ password_hash: null }).where("user_id", "=", u.id).execute();
    return { headers, userId: u.id };
  }

  it("isStale: fechas viejas, futuras o inválidas", () => {
    const now = Date.now();
    expect(isStale(new Date(now - 60_000), now)).toBe(false);
    expect(isStale(new Date(now - 11 * 60_000), now)).toBe(true);
    expect(isStale("no es fecha", now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });

  it("con sesión reciente se puede activar; con una sesión vieja (robada) no se puede tocar", async () => {
    const { headers, userId } = await passwordlessSession("sinpass@test.local");
    const ok = await auth().api.enableTwoFactor({ headers, body: {} });
    expect("totpURI" in ok && ok.totpURI).toMatch(/^otpauth:/);
    await db().updateTable("sessions").set({ created_at: new Date(Date.now() - 60 * 60_000) }).where("user_id", "=", userId).execute();
    for (const call of [
      () => auth().api.disableTwoFactor({ headers, body: {} }),
      () => auth().api.enableTwoFactor({ headers, body: {} }),
      () => auth().api.generateBackupCodes({ headers, body: {} }),
    ]) {
      const err = await call().then(
        () => null,
        (e: unknown) => e,
      );
      expect(isAPIError(err)).toBe(true);
      expect((err as { status: string }).status).toBe("FORBIDDEN");
    }
  });
});
