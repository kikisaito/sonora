/**
 * Menciones solo entre personas que se siguen mutuamente, en publicaciones y
 * comentarios. La API solo enlaza a quien cumple la regla y la BD lo exige.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { addComment, listComments } from "@/server/modules/comments";
import { listNotifications } from "@/server/modules/notifications";
import { editPost } from "@/server/modules/posts";
import { listMentionable } from "@/server/modules/social";
import { resetDb } from "../helpers/db";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

/** Seguimiento aceptado en los dos sentidos. */
async function mutual(a: { id: string }, b: { id: string }) {
  await follow(a, b);
  await follow(b, a);
}
const mentionKinds = async (u: Parameters<typeof listNotifications>[0]) => (await listNotifications(u)).items.filter((n) => n.kind === "mention" || n.kind === "comment_mention").map((n) => n.kind);

describe("menciones en publicaciones", () => {
  it("solo se enlaza y avisa a quien se sigue mutuamente; los demás quedan como texto", async () => {
    const [ana, amiga, fan, idolo] = await Promise.all([createUser(), createUser(), createUser(), createUser()]);
    await mutual(ana, amiga);
    await follow(fan, ana); // fan sigue a ana, pero ana no a fan
    await follow(ana, idolo); // ana sigue a idolo, pero idolo no a ana
    const post = await publish(ana, { description: `Con @${amiga.username}, @${fan.username} y @${idolo.username}` });
    expect(post.mentions.map((m) => m.username)).toEqual([amiga.username]);
    expect(post.description).toContain(`@${fan.username}`); // el texto se conserva
    expect(await mentionKinds(amiga)).toEqual(["mention"]);
    expect(await mentionKinds(fan)).toEqual([]);
    expect(await mentionKinds(idolo)).toEqual([]);
  });

  it("mencionarse a una misma no hace nada; al editar se aplica la misma regla", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana, { description: `Yo @${ana.username}` });
    expect(post.mentions).toEqual([]);
    const edited = await editPost(ana, post.id, { description: `Ahora @${beto.username}` });
    expect(edited.mentions).toEqual([]);
    await mutual(ana, beto);
    expect((await editPost(ana, post.id, { description: `Ahora sí @${beto.username}` })).mentions.map((m) => m.username)).toEqual([beto.username]);
  });

  it("la BD rechaza una mención entre personas que no se siguen mutuamente", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    await expect(db().insertInto("post_mentions").values({ post_id: post.id, start_offset: 0, length: 4, mentioned_user_id: beto.id }).execute()).rejects.toThrow(/te siguen y a las que sigues/);
  });

  it("una solicitud pendiente (perfil privado) no cuenta como seguimiento", async () => {
    const [ana, priv] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await follow(priv, ana);
    // Solicitud sin aceptar (el ayudante follow siempre acepta)
    await db().insertInto("follows").values({ follower_id: ana.id, followee_id: priv.id, status: "pending" }).execute();
    const post = await publish(ana, { description: `Hola @${priv.username}` });
    expect(post.mentions).toEqual([]);
  });
});

describe("menciones en comentarios", () => {
  it("enlaza y avisa «te mencionó en un comentario» solo a quien se sigue mutuamente y puede ver el post", async () => {
    const [ana, beto, carla, dani] = await Promise.all([createUser(), createUser(), createUser(), createUser()]);
    await mutual(beto, carla);
    const post = await publish(ana);
    const c = await addComment(beto, post.id, { body: `@${carla.username} escucha esto, y @${dani.username} también` });
    expect(c.mentions.map((m) => m.username)).toEqual([carla.username]);
    expect((await listComments(ana, post.id)).items[0]!.mentions.map((m) => m.username)).toEqual([carla.username]);
    expect(await mentionKinds(carla)).toEqual(["comment_mention"]);
    expect(await mentionKinds(dani)).toEqual([]);
    // Otra mención en otro comentario: otro aviso (uno por comentario)
    await addComment(beto, post.id, { body: `@${carla.username} y esta parte` });
    expect(await mentionKinds(carla)).toEqual(["comment_mention", "comment_mention"]);
  });

  it("en un post de solo seguidores, quien no puede verlo no recibe aviso aunque sea mutuo del que comenta", async () => {
    const [ana, beto, carla] = await Promise.all([createUser(), createUser(), createUser()]);
    await follow(beto, ana); // beto ve los posts de ana
    await mutual(beto, carla); // carla no sigue a ana
    const post = await publish(ana, { visibility: "followers" });
    const c = await addComment(beto, post.id, { body: `@${carla.username} mira` });
    expect(c.mentions).toHaveLength(1);
    expect(await mentionKinds(carla)).toEqual([]);
  });

  it("al borrar el comentario se van sus menciones y su aviso", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await mutual(ana, beto);
    const post = await publish(ana);
    const c = await addComment(ana, post.id, { body: `@${beto.username} hola` });
    await db().deleteFrom("comments").where("id", "=", c.id).execute();
    expect(await db().selectFrom("comment_mentions").selectAll().execute()).toHaveLength(0);
    expect(await mentionKinds(beto)).toEqual([]);
  });
});

describe("a quién puedo mencionar", () => {
  it("solo a quien se sigue mutuamente conmigo, filtrando por @usuario o nombre", async () => {
    const [ana, amiga, otro] = await Promise.all([createUser(), createUser(), createUser()]);
    await db().updateTable("users").set({ display_name: "Valeria Ruiz" }).where("id", "=", amiga.id).execute();
    await mutual(ana, amiga);
    await follow(ana, otro);
    expect((await listMentionable(ana, "")).map((u) => u.id)).toEqual([amiga.id]);
    expect((await listMentionable(ana, "rui")).map((u) => u.id)).toEqual([amiga.id]);
    expect((await listMentionable(ana, `@${amiga.username.slice(0, 4)}`)).map((u) => u.id)).toEqual([amiga.id]);
    expect(await listMentionable(ana, "zzz")).toEqual([]);
    // Comodines de LIKE no amplían la búsqueda
    expect(await listMentionable(ana, "%")).toEqual([]);
    expect(await listMentionable(otro, "")).toEqual([]);
  });
});
