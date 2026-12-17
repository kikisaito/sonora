/**
 * Estrés por módulo (v3.6): concurrencia y escenarios no previstos en los
 * módulos que aún no tenían pruebas de estrés (carrusel, «Solo yo», Space,
 * moderación, avisos, búsqueda, insignias, grupos, @usuario, borrado de
 * archivos, paginación y saturación de la BD).
 *
 * Regla común: cualquier fallo es un AppError con un código conocido; nunca un
 * error crudo (500) ni un estado incoherente en la BD.
 */
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { awardBadges } from "@/server/modules/badges";
import { explore } from "@/server/modules/feed";
import { like } from "@/server/modules/interactions";
import { processStorageDeletions } from "@/server/modules/media";
import { hidePost, report } from "@/server/modules/moderation";
import { listNotifications, markAllRead, unreadCount } from "@/server/modules/notifications";
import { createPost, editPost, getPost, purgeOrphanPostMedia, uploadPostMedia } from "@/server/modules/posts";
import { search } from "@/server/modules/search";
import { addGroupMember, createGroup } from "@/server/modules/social";
import { getSpace, saveSpace } from "@/server/modules/space";
import { changeUsername } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";
import { testImage } from "../helpers/images";

/** Cualquier fallo debe ser un AppError con código permitido, nunca un error crudo. */
function settledOk(results: PromiseSettledResult<unknown>[], allowed: string[]) {
  for (const r of results) {
    if (r.status === "rejected") {
      expect(r.reason, String(r.reason)).toBeInstanceOf(AppError);
      expect(allowed, `código ${(r.reason as AppError).code}: ${(r.reason as Error).message}`).toContain((r.reason as AppError).code);
    }
  }
}
const ok = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === "fulfilled").length;

let seq = 900_000;
const nuevaCancion = () => ({ provider: "deezer" as const, providerTrackId: String(seq++) });

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  mockDeezerCatalog();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("carrusel bajo concurrencia", () => {
  it("dos publicaciones a la vez con las mismas fotos → solo una se las queda", async () => {
    const ana = await createUser();
    const fotos = await Promise.all([1, 2, 3].map(async () => uploadPostMedia(ana, await testImage(200, 200))));
    const media = fotos.map((f) => ({ type: "upload" as const, id: f.id }));
    const r = await Promise.allSettled([createPost(ana, { ...nuevaCancion(), media }), createPost(ana, { ...nuevaCancion(), media })]);
    settledOk(r, ["VALIDATION", "CONFLICT"]);
    expect(ok(r)).toBe(1);
    const filas = await db().selectFrom("post_media").select(["post_id"]).where("user_id", "=", ana.id).execute();
    expect(new Set(filas.map((f) => f.post_id)).size).toBe(1);
    expect(await db().selectFrom("posts").select("id").where("author_id", "=", ana.id).execute()).toHaveLength(1);
  });

  it("40 subidas simultáneas → nunca más de 30 pendientes", async () => {
    const ana = await createUser();
    const img = await testImage(60, 60);
    const r = await Promise.allSettled(Array.from({ length: 40 }, () => uploadPostMedia(ana, img)));
    settledOk(r, ["RATE_LIMITED", "UNAVAILABLE", "VALIDATION"]);
    const n = await db().selectFrom("post_media").select((eb) => eb.fn.countAll<string>().as("n")).where("user_id", "=", ana.id).executeTakeFirstOrThrow();
    expect(Number(n.n)).toBeLessThanOrEqual(30);
  });

  it("publicar mientras la purga borra subidas viejas → o queda en el post o se rechaza; nada a medias", async () => {
    const ana = await createUser();
    const f = await uploadPostMedia(ana, await testImage(100, 100));
    await db().updateTable("post_media").set({ created_at: new Date(Date.now() - 25 * 3600_000) }).where("id", "=", f.id).execute();
    const r = await Promise.allSettled([createPost(ana, { ...nuevaCancion(), media: [{ type: "upload", id: f.id }] }), purgeOrphanPostMedia()]);
    settledOk(r, ["VALIDATION"]);
    const fila = await db().selectFrom("post_media").select(["post_id"]).where("id", "=", f.id).executeTakeFirst();
    const post = await db().selectFrom("posts").select("id").where("author_id", "=", ana.id).executeTakeFirst();
    // Si el post existe, la foto está en él; si no, la foto ya no existe
    if (post) expect(fila?.post_id).toBe(post.id);
    else expect(fila).toBeUndefined();
  });
});

describe("«Solo yo» bajo concurrencia", () => {
  it("50 lecturas de seguidores mientras la autora cambia la visibilidad → sin errores crudos ni fugas al final", async () => {
    const ana = await createUser();
    const fans = await Promise.all(Array.from({ length: 10 }, () => createUser()));
    for (const f of fans) await follow(f, ana);
    const p = await publish(ana);
    const ops: Promise<unknown>[] = [];
    for (let i = 0; i < 50; i++) ops.push(getPost(fans[i % fans.length]!, p.id));
    for (let i = 0; i < 6; i++) ops.push(editPost(ana, p.id, { visibility: i % 2 ? "public" : "private" }));
    ops.push(editPost(ana, p.id, { visibility: "private" }));
    settledOk(await Promise.allSettled(ops), ["NOT_FOUND", "RATE_LIMITED"]);
    // Estado final: privada; nadie más la ve
    await editPost(ana, p.id, { visibility: "private" });
    const r = await Promise.allSettled(fans.map((f) => getPost(f, p.id)));
    expect(ok(r)).toBe(0);
  });
});

describe("Space bajo concurrencia", () => {
  it("20 guardados simultáneos del mismo Space → queda uno de ellos completo, sin posiciones repetidas", async () => {
    const ana = await createUser();
    const versiones = Array.from({ length: 20 }, (_, v) => ({
      tiles: Array.from({ length: 1 + (v % 5) }, (_, i) => ({ kind: "note" as const, text: `v${v} nota ${i}` })),
    }));
    const r = await Promise.allSettled(versiones.map((s) => saveSpace(ana, s)));
    settledOk(r, ["RATE_LIMITED", "CONFLICT"]);
    const final = await getSpace(ana, ana.username);
    const textos = final.tiles.map((t) => t.text);
    expect(versiones.some((v) => JSON.stringify(v.tiles.map((t) => t.text)) === JSON.stringify(textos))).toBe(true);
    const pos = await db().selectFrom("profile_tiles").select("position").where("user_id", "=", ana.id).execute();
    expect(new Set(pos.map((p) => p.position)).size).toBe(pos.length);
  });
});

describe("moderación bajo concurrencia", () => {
  it("30 reportes del mismo post a la vez mientras el staff lo oculta → sin errores crudos y un solo reporte por persona", async () => {
    const autora = await createUser();
    const staff = await createUser({ role: "admin" });
    const p = await publish(autora);
    const gente = await Promise.all(Array.from({ length: 15 }, () => createUser()));
    const ops: Promise<unknown>[] = [];
    for (const g of gente) for (let k = 0; k < 2; k++) ops.push(report(g, { postId: p.id, reason: "spam" }));
    ops.push(hidePost(staff, p.id, { reason: "estrés" } as never));
    settledOk(await Promise.allSettled(ops), ["NOT_FOUND", "CONFLICT", "RATE_LIMITED", "VALIDATION"]);
    const dup = await sql<{ n: string }>`select count(*) as n from (select reporter_id from reports where target_post_id = ${p.id} group by reporter_id having count(*) > 1) x`.execute(db());
    expect(Number(dup.rows[0]!.n)).toBe(0);
  });
});

describe("avisos bajo concurrencia", () => {
  it("marcar todo como leído mientras llegan 40 me gusta → el contador cuadra con las filas", async () => {
    const ana = await createUser();
    const p = await publish(ana);
    const fans = await Promise.all(Array.from({ length: 40 }, () => createUser()));
    const ops: Promise<unknown>[] = fans.map((f) => like(f, p.id));
    for (let i = 0; i < 5; i++) ops.push(markAllRead(ana));
    settledOk(await Promise.allSettled(ops), ["RATE_LIMITED"]);
    const filas = await db().selectFrom("notifications").select((eb) => eb.fn.countAll<string>().as("n")).where("user_id", "=", ana.id).where("read_at", "is", null).executeTakeFirstOrThrow();
    expect((await unreadCount(ana)).unread).toBe(Number(filas.n));
    // La primera página no repite ni se rompe
    const page = await listNotifications(ana, null, 50);
    expect(new Set(page.items.map((n) => n.id)).size).toBe(page.items.length);
  });
});

describe("búsqueda con entradas no previstas", () => {
  const raras = [
    "%", "_", "\\", "%_%\\", "'; drop table posts; --", ".*+?^${}()|[]", "a".repeat(5000), "🎵🔥💀".repeat(50),
    "‮oculto‬", "\u0000nulo", "   ", "@", "#", "@@@###", "ñandú ÁÉÍÓÚ", "日本語の歌", "ǅ́́́́", "-- /* */",
  ];
  it("ninguna consulta rara rompe ni tarda más de 1,5 s", async () => {
    const ana = await createUser();
    await publish(ana, { description: "Atardecer #indie con @nadie" });
    for (const q of raras) {
      const t = performance.now();
      const r = await Promise.allSettled([search(ana, q)]);
      settledOk(r, ["VALIDATION", "RATE_LIMITED"]);
      expect(performance.now() - t, `«${q.slice(0, 20)}»`).toBeLessThan(1500);
      resetLocalRateLimits();
    }
  });
});

describe("insignias, grupos y @usuario bajo concurrencia", () => {
  it("20 cálculos de insignias a la vez → sin insignias repetidas", async () => {
    const ana = await createUser();
    await publish(ana);
    settledOk(await Promise.allSettled(Array.from({ length: 20 }, () => awardBadges(ana.id))), []);
    const dup = await sql<{ n: string }>`select count(*) as n from (select badge from user_badges where user_id = ${ana.id} group by badge having count(*) > 1) x`.execute(db());
    expect(Number(dup.rows[0]!.n)).toBe(0);
  });

  it("crear el mismo grupo y añadir a la misma persona 20 veces a la vez → una fila", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await follow(beto, ana);
    const g = await Promise.allSettled(Array.from({ length: 10 }, () => createGroup(ana, "Amigos")));
    settledOk(g, ["CONFLICT", "VALIDATION", "RATE_LIMITED"]);
    const grupo = (g.find((x) => x.status === "fulfilled") as PromiseFulfilledResult<{ id: string }>).value;
    settledOk(await Promise.allSettled(Array.from({ length: 20 }, () => addGroupMember(ana, grupo.id, beto.id))), ["CONFLICT", "RATE_LIMITED"]);
    const m = await db().selectFrom("audience_group_members").select("member_id").where("group_id", "=", grupo.id).execute();
    expect(m).toHaveLength(1);
  });

  it("10 cambios de @usuario a la vez de la misma persona → queda uno y los demás nombres quedan libres o reservados para ella", async () => {
    const ana = await createUser();
    const nombres = Array.from({ length: 10 }, (_, i) => `estres_${Date.now().toString(36)}_${i}`);
    settledOk(await Promise.allSettled(nombres.map((n) => changeUsername(ana, n))), ["CONFLICT", "RATE_LIMITED", "VALIDATION"]);
    const u = await db().selectFrom("users").select("username").where("id", "=", ana.id).executeTakeFirstOrThrow();
    expect([ana.username, ...nombres]).toContain(u.username);
    // Nadie más tiene ninguno de esos nombres
    const otros = await db().selectFrom("users").select("id").where("username", "in", nombres).where("id", "<>", ana.id).execute();
    expect(otros).toEqual([]);
  });
});

describe("borrado de archivos y paginación", () => {
  it("3 workers borrando la misma cola a la vez → cada archivo sale una vez y la cola queda vacía", async () => {
    const ana = await createUser();
    for (let i = 0; i < 12; i++) await uploadPostMedia(ana, await testImage(40, 40));
    await db().deleteFrom("post_media").where("user_id", "=", ana.id).execute();
    const r = await Promise.allSettled([processStorageDeletions(50), processStorageDeletions(50), processStorageDeletions(50)]);
    settledOk(r, []);
    const total = r.reduce((s, x) => s + (x.status === "fulfilled" ? (x.value as number) : 0), 0);
    expect(total).toBe(12);
    const pend = await db().selectFrom("storage_deletions").select("path").execute();
    expect(pend).toEqual([]);
  });

  it("cursores manipulados → error de validación, nunca un 500", async () => {
    const ana = await createUser();
    await publish(ana);
    const malos = ["x", "!!!", "eyJhIjoxfQ", "A".repeat(4000), Buffer.from('{"t":"2026-01-01","id":"no-uuid"}').toString("base64url"), Buffer.from('{"t":"nunca","id":"00000000-0000-0000-0000-000000000000"}').toString("base64url"), "%00", "../../etc/passwd"];
    for (const c of malos) {
      settledOk(await Promise.allSettled([explore(ana, { cursor: c }), listNotifications(ana, c)]), ["VALIDATION"]);
    }
  });
});

describe("saturación de la base de datos", () => {
  it("400 lecturas de un post a la vez → todas responden o se descartan con un error claro", async () => {
    const ana = await createUser();
    const lectores = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    const p = await publish(ana);
    const t = performance.now();
    const r = await Promise.allSettled(Array.from({ length: 400 }, (_, i) => getPost(lectores[i % lectores.length]!, p.id)));
    settledOk(r, ["UNAVAILABLE", "RATE_LIMITED"]);
    expect(ok(r)).toBeGreaterThan(200);
    expect(performance.now() - t).toBeLessThan(30_000);
  });
});
