/**
 * API HTTP de punta a punta: sesión real de Better Auth, cabecera Origin,
 * JSON y multipart, códigos de estado y formato de los errores.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as health from "@/app/api/health/route";
import * as genres from "@/app/api/genres/route";
import * as me from "@/app/api/me/route";
import * as session from "@/app/api/session/route";
import * as posts from "@/app/api/posts/route";
import * as post from "@/app/api/posts/[id]/route";
import * as likeRoute from "@/app/api/posts/[id]/like/route";
import * as play from "@/app/api/posts/[id]/play/route";
import * as explore from "@/app/api/feed/explore/route";
import * as forYou from "@/app/api/feed/for-you/route";
import * as searchRoute from "@/app/api/search/route";
import * as profile from "@/app/api/users/[username]/route";
import * as followRoute from "@/app/api/users/[username]/follow/route";
import * as reports from "@/app/api/reports/route";
import * as staffReports from "@/app/api/staff/reports/route";
import * as staffActions from "@/app/api/staff/actions/route";
import * as groups from "@/app/api/me/groups/route";
import * as profilePrivacy from "@/app/api/me/privacy/route";
import * as consents from "@/app/api/me/consents/route";
import * as exportRoute from "@/app/api/me/export/route";
import * as arco from "@/app/api/me/arco/route";
import * as staffArco from "@/app/api/staff/arco/route";
import { resetDb } from "../helpers/db";
import { apiUser, call } from "../helpers/http";
import { testImage } from "../helpers/images";
import { mockDeezerCatalog } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
});
afterEach(() => vi.unstubAllGlobals());

async function publishVia(user: Awaited<ReturnType<typeof apiUser>>, data: Record<string, unknown>, image?: Buffer) {
  const form = new FormData();
  form.set("data", JSON.stringify({ provider: "deezer", providerTrackId: "123", ...data }));
  if (image) form.set("image", new Blob([new Uint8Array(image)], { type: "image/png" }), "foto.png");
  return call(posts.POST, { method: "POST", path: "/api/posts", user, form });
}

describe("acceso", () => {
  it("salud y géneros son públicos", async () => {
    expect((await call(health.GET, { path: "/api/health" })).body).toMatchObject({ status: "ok" });
    expect((await call(genres.GET, { path: "/api/genres" })).body.genres.length).toBeGreaterThan(20);
  });

  it("/api/session responde 200 con o sin sesión (sin 401 en la consola del navegador)", async () => {
    const anon = await call(session.GET, {});
    expect(anon.status).toBe(200);
    expect(anon.body).toEqual({ account: null });
    const ana = await apiUser();
    expect((await call(session.GET, { user: ana })).body.account).toMatchObject({ username: ana.username });
  });

  it("sin sesión: 401 con mensaje en español y sin caché", async () => {
    const r = await call(explore.GET, { path: "/api/feed/explore" });
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: "UNAUTHENTICATED", message: "Inicia sesión para continuar" });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("onboarding pendiente: /api/me responde, el resto 403", async () => {
    const u = await apiUser();
    const { db } = await import("@/server/core/db");
    await db().updateTable("users").set({ onboarding_completed_at: null }).where("id", "=", u.id).execute();
    expect((await call(me.GET, { path: "/api/me", user: u })).body).toMatchObject({ onboarded: false });
    expect((await call(explore.GET, { path: "/api/feed/explore", user: u })).status).toBe(403);
  });

  it("rutas de staff: 403 para usuarios y para staff sin MFA", async () => {
    const [user, adminSinMfa, admin] = await Promise.all([apiUser(), apiUser({ role: "admin", mfa: false }), apiUser({ role: "admin" })]);
    expect((await call(staffReports.GET, { user })).status).toBe(403);
    const r = await call(staffReports.GET, { user: adminSinMfa });
    expect(r.status).toBe(403);
    expect(r.body.message).toMatch(/dos pasos/);
    expect((await call(staffReports.GET, { user: admin })).status).toBe(200);
  });
});

describe("CSRF: las peticiones que cambian datos exigen el Origin de la app", () => {
  it("sin Origin o con otro Origin → 403; con el de la app → OK", async () => {
    const u = await apiUser();
    const noOrigin = await call(groups.POST, { method: "POST", user: u, body: { name: "A" }, origin: null });
    expect(noOrigin.status).toBe(403);
    const evil = await call(groups.POST, { method: "POST", user: u, body: { name: "A" }, origin: "https://evil.example.com" });
    expect(evil.status).toBe(403);
    expect((await call(groups.POST, { method: "POST", user: u, body: { name: "A" } })).status).toBe(201);
  });
});

describe("flujo completo", () => {
  it("publicar (multipart con foto), verlo en Explorar, me gusta, reproducir, buscar y seguir", async () => {
    mockDeezerCatalog();
    const [ana, beto] = await Promise.all([apiUser(), apiUser()]);

    const created = await publishVia(ana, { description: "Para el camino #viaje" }, await testImage());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ description: "Para el camino #viaje", hashtags: ["viaje"] });
    expect(created.body.imageUrl).toContain("X-Amz-Signature");
    const id = created.body.id as string;

    const feed = await call(explore.GET, { path: "/api/feed/explore", user: beto });
    expect(feed.body.items.map((p: { id: string }) => p.id)).toEqual([id]);

    expect((await call(likeRoute.POST, { method: "POST", user: beto, params: { id } })).status).toBe(201);
    expect((await call(post.GET, { user: ana, params: { id } })).body.stats.likes).toBe(1);

    const playable = await call(play.GET, { user: beto, params: { id } });
    expect(playable.body.playable.url).toContain("dzcdn.net");
    expect((await call(play.POST, { method: "POST", user: beto, params: { id }, body: { listenedMs: 9000 } })).body).toEqual({ counted: true });

    const found = await call(searchRoute.GET, { path: "/api/search?q=camino", user: beto });
    expect(found.body.posts).toHaveLength(1);

    expect((await call(followRoute.POST, { method: "POST", user: beto, params: { username: ana.username } })).body).toEqual({ status: "accepted" });
    expect((await call(profile.GET, { user: beto, params: { username: ana.username } })).body.relation.following).toBe("accepted");

    const fy = await call(forYou.GET, { path: "/api/feed/for-you", user: beto });
    expect(fy.body.sessionId).toBeTruthy();
  });

  it("reportar y que el staff oculte el post", async () => {
    mockDeezerCatalog();
    const [ana, beto, admin] = await Promise.all([apiUser(), apiUser(), apiUser({ role: "admin" })]);
    const id = (await publishVia(ana, {})).body.id as string;
    expect((await call(reports.POST, { method: "POST", user: beto, body: { postId: id, reason: "spam" } })).status).toBe(201);
    const pending = await call(staffReports.GET, { user: admin });
    const reportId = pending.body.items[0].id as string;
    const act = await call(staffActions.POST, { method: "POST", user: admin, body: { action: "hide_post", postId: id, reportId, note: "spam" } });
    expect(act.status).toBe(201);
    expect((await call(post.GET, { user: beto, params: { id } })).status).toBe(404);
  });
});

describe("privacidad (LFPDPPP) por HTTP", () => {
  it("perfil privado y consentimientos son rutas distintas y las dos funcionan", async () => {
    const ana = await apiUser();
    expect((await call(profilePrivacy.PUT, { method: "PUT", user: ana, body: { isPrivate: true } })).status).toBe(200);
    expect((await call(me.GET, { user: ana })).body).toMatchObject({ isPrivate: true });
    const c = await call(consents.PUT, { method: "PUT", user: ana, body: { secondaryEmail: true } });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ secondaryEmail: true, personalization: true });
    expect((await call(consents.GET, { user: ana })).body.consents[0]).toMatchObject({ purpose: "secondary_email", granted: true });
  });

  it("exportar mis datos descarga un JSON adjunto y sin caché", async () => {
    const ana = await apiUser();
    const r = await call(exportRoute.GET, { user: ana });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="sonora-mis-datos-/);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.body.account.username).toBe(ana.username);
    expect(JSON.stringify(r.body)).not.toMatch(/password/i);
  });

  it("solicitud ARCO: la crea el usuario, la ve el staff con MFA, no un usuario normal", async () => {
    const [ana, admin] = await Promise.all([apiUser(), apiUser({ role: "admin" })]);
    const r = await call(arco.POST, { method: "POST", user: ana, body: { right: "access", details: "Quiero saber qué datos tienen" } });
    expect(r.status).toBe(201);
    expect((await call(staffArco.GET, { user: ana })).status).toBe(403);
    expect((await call(staffArco.GET, { user: admin })).body.items.map((i: { id: string }) => i.id)).toContain(r.body.id);
  });
});

describe("errores seguros", () => {
  it("JSON inválido → 422; id inexistente → 404; nunca detalles internos", async () => {
    const u = await apiUser();
    const bad = await call(groups.POST, { method: "POST", user: u, body: "{no es json" });
    expect(bad.status).toBe(422);
    const missing = await call(post.GET, { user: u, params: { id: "' OR 1=1 --" } });
    expect(missing.status).toBe(404);
    expect(JSON.stringify(missing.body)).not.toMatch(/uuid|postgres|stack|\.ts/i);
  });

  it("acción de staff con datos inválidos → 422", async () => {
    const admin = await apiUser({ role: "admin" });
    const r = await call(staffActions.POST, { method: "POST", user: admin, body: { action: "drop_database" } });
    expect(r.status).toBe(422);
  });

  it("límite de frecuencia → 429 con Retry-After", async () => {
    const u = await apiUser();
    let last = await call(searchRoute.GET, { path: "/api/search?q=algo", user: u });
    for (let i = 0; i < 70 && last.status !== 429; i++) last = await call(searchRoute.GET, { path: "/api/search?q=algo", user: u });
    expect(last.status).toBe(429);
    expect(last.headers.get("retry-after")).toBeTruthy();
  });
});

describe("formularios con archivo mal enviados (barrido HTTP v3.6)", () => {
  it("un cuerpo que no es multipart da 422, no 500, en las 5 rutas con archivo", async () => {
    const user = await apiUser();
    const rutas = await Promise.all([
      import("@/app/api/me/avatar/route"),
      import("@/app/api/me/banner/route"),
      import("@/app/api/me/space/media/route"),
      import("@/app/api/posts/media/route"),
      import("@/app/api/posts/route"),
    ]);
    for (const r of rutas) {
      for (const body of ["{", '{"a":1}', "texto"]) {
        const res = await call(r.POST as never, { method: "POST", user, body });
        expect(res.status, `cuerpo ${body}`).toBe(422);
        expect(res.body.error).toBe("VALIDATION");
      }
    }
  });
});
