import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { repost, unrepost } from "@/server/modules/interactions";
import { listNotifications } from "@/server/modules/notifications";
import { deletePost, editPost, getPost, listRepostsByUser } from "@/server/modules/posts";
import { exportMyData } from "@/server/modules/privacy";
import { setPrivacy } from "@/server/modules/users";
import { POST as repostRoute } from "@/app/api/posts/[id]/repost/route";
import { resetDb, ownerQuery } from "../helpers/db";
import { createUser, follow } from "../helpers/factories";
import { apiUser, call } from "../helpers/http";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
  resetLocalRateLimits();
});

const META = { ip: null, userAgent: null };

describe("reposts", () => {
  it("compartir una publicación pública la pone en la pestaña «Reposts», suma al contador y avisa a la autora una sola vez", async () => {
    const autora = await createUser();
    const ana = await createUser();
    const lector = await createUser();
    const post = await publish(autora);
    await repost(ana, post.id);
    await repost(ana, post.id); // repetido: sin duplicados
    const page = await listRepostsByUser(lector, ana.id);
    expect(page.items.map((p) => p.id)).toEqual([post.id]);
    const visto = await getPost(ana, post.id);
    expect(visto.stats.reposts).toBe(1);
    expect(visto.viewer.reposted).toBe(true);
    const avisos = (await listNotifications(autora)).items.filter((n) => n.kind === "repost");
    expect(avisos).toHaveLength(1);
    // Quitar y volver a compartir: sigue habiendo un solo aviso
    await unrepost(ana, post.id);
    expect((await listRepostsByUser(lector, ana.id)).items).toEqual([]);
    expect((await getPost(autora, post.id)).stats.reposts).toBe(0);
    expect((await listNotifications(autora)).items.filter((n) => n.kind === "repost")).toHaveLength(0);
    await repost(ana, post.id);
    expect((await listNotifications(autora)).items.filter((n) => n.kind === "repost")).toHaveLength(1);
  });

  it("no se puede compartir lo propio", async () => {
    const autora = await createUser();
    const post = await publish(autora);
    await expect(repost(autora, post.id)).rejects.toThrow(/públicas de otras personas/);
    expect((await getPost(autora, post.id)).viewer.canRepost).toBe(false);
  });

  it("no se puede compartir algo de seguidores, de «Solo yo» ni de una cuenta privada, aunque se pueda ver", async () => {
    const autora = await createUser();
    const seguidor = await createUser();
    await follow(seguidor, autora);
    const deSeguidores = await publish(autora, { visibility: "followers" });
    expect((await getPost(seguidor, deSeguidores.id)).viewer.canRepost).toBe(false);
    await expect(repost(seguidor, deSeguidores.id)).rejects.toThrow(/públicas de otras personas/);

    const soloYo = await publish(autora, { visibility: "private" });
    await expect(repost(seguidor, soloYo.id)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const privada = await createUser({ isPrivate: true });
    await follow(seguidor, privada);
    const dePrivada = await publish(privada);
    await expect(repost(seguidor, dePrivada.id)).rejects.toThrow(/públicas de otras personas/);
    expect(await db().selectFrom("reposts").select("post_id").execute()).toEqual([]);
  });

  it("una cuenta suspendida no puede compartir", async () => {
    const autora = await createUser();
    const beto = await createUser();
    const post = await publish(autora);
    await ownerQuery(`update users set status = 'suspended', suspended_at = now() where id = '${beto.id}'`);
    await expect(repost(beto, post.id)).rejects.toBeTruthy();
    expect(await db().selectFrom("reposts").select("post_id").execute()).toEqual([]);
  });

  it("la pestaña de una cuenta privada solo la ven sus seguidores", async () => {
    const autora = await createUser();
    const reservada = await createUser();
    const post = await publish(autora);
    await repost(reservada, post.id);
    await setPrivacy(reservada, true);
    const extraño = await createUser();
    const amigo = await createUser();
    await follow(amigo, reservada);
    expect((await listRepostsByUser(extraño, reservada.id)).items).toEqual([]);
    expect((await listRepostsByUser(amigo, reservada.id)).items.map((p) => p.id)).toEqual([post.id]);
  });

  it("si la publicación deja de ser visible o se borra, desaparece de la pestaña", async () => {
    const autora = await createUser();
    const ana = await createUser();
    const lector = await createUser();
    const a = await publish(autora);
    const b = await publish(autora);
    await repost(ana, a.id);
    await repost(ana, b.id);
    await editPost(autora, a.id, { visibility: "followers" });
    await deletePost(autora, b.id);
    expect((await listRepostsByUser(lector, ana.id)).items).toEqual([]);
  });

  it("se puede quitar un repost aunque la publicación ya no se pueda ver", async () => {
    const autora = await createUser();
    const ana = await createUser();
    const post = await publish(autora);
    await repost(ana, post.id);
    await editPost(autora, post.id, { visibility: "private" });
    await unrepost(ana, post.id);
    expect(await db().selectFrom("reposts").select("post_id").execute()).toEqual([]);
  });

  it("la exportación de datos (ARCO) incluye los reposts", async () => {
    const autora = await createUser();
    const ana = await createUser();
    const post = await publish(autora);
    await repost(ana, post.id);
    const data = (await exportMyData(ana, META)) as { reposts: { post_id: string }[] };
    expect(data.reposts.map((r) => r.post_id)).toEqual([post.id]);
  });

  it("por HTTP: 201 con sesión, 401 sin ella y 403 desde otro origen; ids raros dan 404", async () => {
    const autora = await createUser();
    const post = await publish(autora);
    const u = await apiUser();
    type H = Parameters<typeof call>[0];
    expect((await call(repostRoute as H, { method: "POST", user: u, params: { id: post.id } })).status).toBe(201);
    expect((await call(repostRoute as H, { method: "POST", params: { id: post.id } })).status).toBe(401);
    expect((await call(repostRoute as H, { method: "POST", user: u, params: { id: post.id }, origin: "https://malo.example" })).status).toBe(403);
    expect((await call(repostRoute as H, { method: "POST", user: u, params: { id: "x' or 1=1" } })).status).toBe(404);
  });
});
