/**
 * Respuestas a comentarios, panel de métricas (solo la cuenta dueña) e insignias.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { myBadges, setGrantedBadge } from "@/server/modules/badges";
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
    expect((await listNotifications(ana)).items.map((n) => n.kind)).toEqual(["comment", "comment"]);
  });

  it("si el autor del comentario es el del post, recibe un solo aviso", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    const c = await addComment(ana, post.id, { body: "dato curioso" });
    await addComment(beto, post.id, { body: "no sabía", parentId: c.id });
    expect((await listNotifications(ana)).items.map((n) => n.kind)).toEqual(["reply"]);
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
  it("se ganan personalizando el perfil y se ven en el perfil", async () => {
    const ana = await createUser();
    expect((await myBadges(ana)).filter((b) => b.earned)).toHaveLength(0);
    await db().updateTable("users").set({ bio: "Melómana", avatar_path: "avatars/x.webp" }).where("id", "=", ana.id).execute();
    await publish(ana);
    const earned = (await myBadges(ana)).filter((b) => b.earned).map((b) => b.id);
    expect(earned.sort()).toEqual(["con-cara", "presentado", "primera-cancion"].sort());
    const pending = (await myBadges(ana)).find((b) => b.id === "con-himno")!;
    expect(pending.hint).toBeTruthy();
    expect((await getProfileByUsername(await createUser(), ana.username)).badges.map((b) => b.id)).toContain("presentado");
  });

  it("solo la cuenta dueña da insignias, y la BD lo exige también", async () => {
    const [dev, admin, ana] = await Promise.all([createUser({ role: "dev" }), createUser({ role: "admin" }), createUser()]);
    const res = await setGrantedBadge(dev, { username: ana.username, badge: "socio", granted: true });
    expect(res.badges).toEqual(["socio"]);
    await expectAppError(setGrantedBadge(admin, { username: ana.username, badge: "fundador", granted: true }), ["FORBIDDEN"]);
    await expect(db().insertInto("user_badges").values({ user_id: ana.id, badge: "artista", granted_by: admin.id }).execute()).rejects.toThrow(/cuenta dueña/);
    await expectAppError(setGrantedBadge(dev, { username: ana.username, badge: "rey" as never, granted: true }), ["VALIDATION"]);
    const roles = (await getProfileByUsername(ana, dev.username)).badges.map((b) => b.id);
    expect(roles).toContain("dev");
    await setGrantedBadge(dev, { username: ana.username, badge: "socio", granted: false });
    expect((await getProfileByUsername(dev, ana.username)).badges.map((b) => b.id)).not.toContain("socio");
  });

  it("en un perfil privado que no sigo solo se ven las de rol y las otorgadas", async () => {
    const [dev, priv, extraño, amigo] = await Promise.all([createUser({ role: "dev" }), createUser({ isPrivate: true }), createUser(), createUser()]);
    await db().updateTable("users").set({ bio: "secreta" }).where("id", "=", priv.id).execute();
    await setGrantedBadge(dev, { username: priv.username, badge: "artista", granted: true });
    expect((await getProfileByUsername(extraño, priv.username)).badges.map((b) => b.id)).toEqual(["artista"]);
    await follow(amigo, priv);
    expect((await getProfileByUsername(amigo, priv.username)).badges.map((b) => b.id)).toEqual(["artista", "presentado"]);
  });
});
