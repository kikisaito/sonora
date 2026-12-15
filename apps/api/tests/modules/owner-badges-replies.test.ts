/**
 * Respuestas a comentarios, panel de métricas (solo la cuenta dueña) e insignias.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { awardBadges, awardRecentActivity, markBadgesSeen, myBadges, setBadgeArt, setGrantedBadge } from "@/server/modules/badges";
import { addComment, listComments } from "@/server/modules/comments";
import { getMetrics, listNewMembers } from "@/server/modules/metrics";
import { listNotifications } from "@/server/modules/notifications";
import { getProfileByUsername } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("respuestas a comentarios", () => {
  it("se responde a un comentario y su autor recibe «respondió a tu comentario»", async () => {
    const [ana, beto, carla] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await publish(ana);
    const c = await addComment(beto, post.id, { body: "¡temazo!" });
    const r = await addComment(carla, post.id, { body: "de acuerdo", parentId: c.id });
    expect(r.parentId).toBe(c.id);
    expect((await listComments(ana, post.id)).items.map((x) => [x.body, x.parentId])).toEqual([
      ["¡temazo!", null],
      ["de acuerdo", c.id],
    ]);
    // Beto: respuesta a su comentario. Ana (autora del post): dos comentarios en su publicación.
    expect((await listNotifications(beto)).items.map((n) => n.kind)).toEqual(["reply"]);
    // (ana también recibe «Primera canción» al publicar)
    expect((await listNotifications(ana)).items.map((n) => n.kind).filter((k) => k !== "badge")).toEqual(["comment", "comment"]);
  });

  it("si el autor del comentario es el del post, recibe un solo aviso", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    const c = await addComment(ana, post.id, { body: "dato curioso" });
    await addComment(beto, post.id, { body: "no sabía", parentId: c.id });
    expect((await listNotifications(ana)).items.map((n) => n.kind).filter((k) => k !== "badge")).toEqual(["reply"]);
  });

  it("un solo nivel, del mismo post; al borrar el comentario se van sus respuestas", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const [p1, p2] = [await publish(ana), await publish(ana)];
    const c = await addComment(beto, p1.id, { body: "uno" });
    const r = await addComment(ana, p1.id, { body: "dos", parentId: c.id });
    await expectAppError(addComment(beto, p1.id, { body: "tres", parentId: r.id }), ["VALIDATION"]);
    await expectAppError(addComment(beto, p2.id, { body: "otro post", parentId: c.id }), ["NOT_FOUND"]);
    await db().deleteFrom("comments").where("id", "=", c.id).execute();
    expect((await listComments(ana, p1.id)).items).toHaveLength(0);
    expect((await db().selectFrom("post_stats").select("comment_count").where("post_id", "=", p1.id).executeTakeFirstOrThrow()).comment_count).toBe(0);
  });
});

describe("panel de métricas", () => {
  it("solo la cuenta dueña (dev con MFA); moderación, usuarios y dev sin MFA no", async () => {
    const [dev, admin, user, devSinMfa] = await Promise.all([
      createUser({ role: "dev" }),
      createUser({ role: "admin" }),
      createUser(),
      createUser({ role: "dev", mfa: false }),
    ]);
    await expect(getMetrics(dev)).resolves.toBeTruthy();
    await expectAppError(getMetrics(admin), ["FORBIDDEN"]);
    await expectAppError(getMetrics(user), ["FORBIDDEN"]);
    await expectAppError(getMetrics(devSinMfa), ["FORBIDDEN"]);
    // Un Viewer falsificado (dice dev y MFA) no basta: la BD lo comprueba
    await expectAppError(getMetrics({ ...user, role: "dev", mfa: true }), ["FORBIDDEN"]);
  });

  it("cuenta lo que hay y no devuelve correos ni nada privado", async () => {
    const dev = await createUser({ role: "dev" });
    const [ana, beto] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await publish(ana);
    await publish(beto);
    const m = await getMetrics(dev);
    expect(m.totals.users).toBe(3);
    expect(m.totals.posts).toBe(2);
    expect(m.signupsByDay).toHaveLength(30);
    expect(m.signupsByDay.at(-1)!.count).toBe(3);
    // Las canciones del perfil privado no salen en el ranking
    expect(m.topSongs).toHaveLength(1);
    const members = await listNewMembers(dev);
    expect(members.items.map((x) => x.user.username).sort()).toEqual([ana.username, beto.username, dev.username].sort());
    const json = JSON.stringify([m, members]);
    for (const u of [dev, ana, beto]) expect(json).not.toContain(u.email);
  });
});

describe("insignias", () => {
  it("se ganan usando Sonora, se guardan, avisan y se ven en el perfil", async () => {
    const ana = await createUser();
    expect((await myBadges(ana)).badges.filter((b) => b.earned)).toHaveLength(0);
    await publish(ana);
    const mine = await myBadges(ana);
    expect(mine.badges.filter((b) => b.earned && b.kind === "earned").map((b) => b.id)).toEqual(["primera-cancion"]);
    expect(mine.unseen.map((b) => b.id)).toEqual(["primera-cancion"]);
    expect(mine.badges.find((b) => b.id === "melomano")!.hint).toBeTruthy();
    // La notificación «Ganaste la insignia…», sin actor
    const n = (await listNotifications(ana)).items;
    expect(n.map((x) => [x.kind, x.badge?.id, x.actor])).toEqual([["badge", "primera-cancion", null]]);
    expect((await getProfileByUsername(await createUser(), ana.username)).badges.map((b) => b.id)).toContain("primera-cancion");
    // Una vez ganada no se pierde aunque se borre la publicación
    await db().updateTable("posts").set({ deleted_at: new Date() }).where("author_id", "=", ana.id).execute();
    expect((await myBadges(ana)).badges.find((b) => b.id === "primera-cancion")!.earned).toBe(true);
  });

  it("solo la cuenta dueña da insignias, y la BD lo exige también", async () => {
    const [dev, admin, ana] = await Promise.all([createUser({ role: "dev" }), createUser({ role: "admin" }), createUser()]);
    const res = await setGrantedBadge(dev, { username: ana.username, badge: "socio", granted: true });
    expect(res.badges).toEqual(["socio"]);
    expect((await listNotifications(ana)).items.map((x) => x.badge?.label)).toEqual(["Socio"]);
    await expectAppError(setGrantedBadge(admin, { username: ana.username, badge: "fundador", granted: true }), ["FORBIDDEN"]);
    await expect(db().insertInto("user_badges").values({ user_id: ana.id, badge: "artista", granted_by: admin.id }).execute()).rejects.toThrow(/cuenta dueña/);
    // Nadie puede colar una ganada con quien la da ni una que no existe
    await expect(db().insertInto("user_badges").values({ user_id: ana.id, badge: "melomano", source: "earned", granted_by: dev.id }).execute()).rejects.toThrow();
    await expect(db().insertInto("user_badges").values({ user_id: ana.id, badge: "rey", source: "earned" }).execute()).rejects.toThrow();
    await expectAppError(setGrantedBadge(dev, { username: ana.username, badge: "rey" as never, granted: true }), ["VALIDATION"]);
    const roles = (await getProfileByUsername(ana, dev.username)).badges.map((b) => b.id);
    expect(roles).toContain("dev");
    await setGrantedBadge(dev, { username: ana.username, badge: "socio", granted: false });
    expect((await getProfileByUsername(dev, ana.username)).badges.map((b) => b.id)).not.toContain("socio");
    // Al retirarla, su aviso desaparece
    expect((await listNotifications(ana)).items).toHaveLength(0);
  });

  it("en un perfil privado que no sigo solo se ven las de rol y las otorgadas", async () => {
    const [dev, priv, extraño, amigo] = await Promise.all([createUser({ role: "dev" }), createUser({ isPrivate: true }), createUser(), createUser()]);
    await publish(priv);
    await setGrantedBadge(dev, { username: priv.username, badge: "artista", granted: true });
    expect((await getProfileByUsername(extraño, priv.username)).badges.map((b) => b.id)).toEqual(["artista"]);
    await follow(amigo, priv);
    expect((await getProfileByUsername(amigo, priv.username)).badges.map((b) => b.id).sort()).toEqual(["artista", "primera-cancion"]);
  });

  it("la chapa se elige solo del catálogo y solo para insignias que tengo", async () => {
    const ana = await createUser();
    await publish(ana);
    const { catalog } = await myBadges(ana);
    expect(catalog.length).toBeGreaterThan(20);
    const b = await setBadgeArt(ana, { badge: "primera-cancion", art: "mapache" });
    expect(b.art).toBe("mapache");
    expect((await getProfileByUsername(ana, ana.username)).badges.find((x) => x.id === "primera-cancion")!.art).toBe("mapache");
    await expectAppError(setBadgeArt(ana, { badge: "primera-cancion", art: "../../etc/passwd" }), ["VALIDATION"]);
    await expectAppError(setBadgeArt(ana, { badge: "primera-cancion", art: "logo-de-marca" }), ["VALIDATION"]);
    await expectAppError(setBadgeArt(ana, { badge: "melomano", art: "luna" }), ["NOT_FOUND"]);
    await expectAppError(setBadgeArt(ana, { badge: "dev", art: "luna" }), ["NOT_FOUND"]);
  });

  it("las nuevas se marcan como vistas", async () => {
    const ana = await createUser();
    await publish(ana);
    expect((await myBadges(ana)).unseen).toHaveLength(1);
    await markBadgesSeen(ana);
    expect((await myBadges(ana)).unseen).toHaveLength(0);
  });

  it("el worker da las que dependen de otras personas (seguidores)", async () => {
    const ana = await createUser();
    const fans = await Promise.all(Array.from({ length: 10 }, () => createUser()));
    for (const f of fans) await follow(f, ana);
    expect(await awardRecentActivity(15)).toBeGreaterThanOrEqual(1);
    expect((await myBadges(ana)).badges.find((b) => b.id === "comunidad")!.earned).toBe(true);
    // Repetirlo no duplica ni vuelve a avisar
    await awardRecentActivity(15);
    expect((await listNotifications(ana)).items.filter((n) => n.badge?.id === "comunidad")).toHaveLength(1);
  });

  it("20 acciones a la vez que dan la misma insignia: se gana una vez y avisa una vez", async () => {
    const ana = await createUser();
    await Promise.all(Array.from({ length: 20 }, () => awardBadges(ana.id)));
    await publish(ana);
    await Promise.all(Array.from({ length: 20 }, () => awardBadges(ana.id)));
    const rows = await db().selectFrom("user_badges").selectAll().where("user_id", "=", ana.id).execute();
    expect(rows.map((r) => r.badge)).toEqual(["primera-cancion"]);
    expect((await listNotifications(ana)).items).toHaveLength(1);
  });

  it("una cuenta suspendida no gana insignias", async () => {
    const ana = await createUser();
    await publish(ana);
    await db().deleteFrom("user_badges").where("user_id", "=", ana.id).execute();
    await db().updateTable("users").set({ status: "suspended", suspended_at: new Date() }).where("id", "=", ana.id).execute();
    expect(await awardBadges(ana.id)).toEqual([]);
  });
});
