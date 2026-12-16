import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/core/errors";
import { addComment, deleteComment, listComments } from "@/server/modules/comments";
import { like, save, unlike } from "@/server/modules/interactions";
import { listNotifications, markAllRead, unreadCount } from "@/server/modules/notifications";
import { getPost } from "@/server/modules/posts";
import { acceptFollowRequest, follow, unfollow } from "@/server/modules/social";
import { ownerQuery, resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

const code = (c: string) => (e: unknown) => e instanceof AppError && e.code === c;
/** Avisos de actividad: los de insignias (publicar da «Primera canción») se prueban aparte. */
const activity = async (u: Parameters<typeof listNotifications>[0]) => (await listNotifications(u)).items.filter((n) => n.kind !== "badge");
const kinds = async (u: Parameters<typeof listNotifications>[0]) => (await activity(u)).map((n) => `${n.kind}:${n.actor?.username}`);

describe("comentarios", () => {
  it("se publican, se listan en orden, cuentan en el post y avisan al autor", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await addComment(beto, p.id, { body: "¡Qué temazo!" });
    await addComment(ana, p.id, { body: "¿Verdad que sí?" });
    const list = await listComments(beto, p.id);
    expect(list.items.map((c) => [c.author.id, c.body])).toEqual([
      [beto.id, "¡Qué temazo!"],
      [ana.id, "¿Verdad que sí?"],
    ]);
    expect((await getPost(beto, p.id)).stats.comments).toBe(2);
    // El autor recibe el comentario de beto, no el suyo
    const n = (await activity(ana));
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ kind: "comment", actor: { id: beto.id }, comment: "¡Qué temazo!", post: { id: p.id } });
  });

  it("solo comenta y lee quien puede ver el post", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana, { visibility: "followers" });
    await expect(addComment(beto, p.id, { body: "hola" })).rejects.toSatisfy(code("NOT_FOUND"));
    await expect(listComments(beto, p.id)).rejects.toSatisfy(code("NOT_FOUND"));
    await expect(listComments(beto, "no-es-uuid")).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("valida el texto", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await expect(addComment(beto, p.id, { body: "   " })).rejects.toSatisfy(code("VALIDATION"));
    await expect(addComment(beto, p.id, { body: "x".repeat(501) })).rejects.toSatisfy(code("VALIDATION"));
  });

  it("lo borra quien lo escribió, el autor del post o el staff; nadie más", async () => {
    const [ana, beto, carla, admin] = await Promise.all([createUser(), createUser(), createUser(), createUser({ role: "admin" })]);
    const p = await publish(ana);
    const c1 = await addComment(beto, p.id, { body: "uno" });
    const c2 = await addComment(beto, p.id, { body: "dos" });
    const c3 = await addComment(beto, p.id, { body: "tres" });
    await expect(deleteComment(carla, c1.id)).rejects.toSatisfy(code("NOT_FOUND"));
    await deleteComment(beto, c1.id);
    await deleteComment(ana, c2.id);
    await deleteComment(admin, c3.id);
    expect((await listComments(ana, p.id)).items).toEqual([]);
    expect((await getPost(ana, p.id)).stats.comments).toBe(0);
    // La notificación del comentario borrado desaparece
    expect((await activity(ana))).toEqual([]);
  });

  it("una cuenta suspendida no puede comentar y sus comentarios no se muestran", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await addComment(beto, p.id, { body: "antes" });
    await ownerQuery(`update users set status = 'suspended', suspended_at = now() where id = '${beto.id}'`);
    await expect(addComment(beto, p.id, { body: "después" })).rejects.toThrow();
    expect((await listComments(ana, p.id)).items).toEqual([]);
    expect((await activity(ana))).toEqual([]);
  });
});

describe("notificaciones", () => {
  it("me gusta y guardado avisan al autor; quitar el me gusta borra el aviso; repetirlo no duplica", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    await save(beto, p.id);
    expect(await kinds(ana)).toEqual([`save:${beto.username}`, `like:${beto.username}`]);
    await unlike(beto, p.id);
    await like(beto, p.id);
    await unlike(beto, p.id);
    await like(beto, p.id);
    expect((await kinds(ana)).filter((k) => k.startsWith("like"))).toHaveLength(1);
    // Lo que hago en mis propios posts no me avisa
    await like(ana, p.id);
    expect((await kinds(ana)).filter((k) => k.includes(ana.username))).toEqual([]);
  });

  it("seguir: perfil público avisa de un seguidor nuevo; dejar de seguir lo borra", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await follow(beto, ana.id);
    expect(await kinds(ana)).toEqual([`follow:${beto.username}`]);
    await unfollow(beto, ana.id);
    expect(await kinds(ana)).toEqual([]);
  });

  it("perfil privado: solicitud y, al aceptarla, seguidor nuevo para uno y aceptación para el otro", async () => {
    const [ana, beto] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await follow(beto, ana.id);
    expect(await kinds(ana)).toEqual([`follow_request:${beto.username}`]);
    await acceptFollowRequest(ana, beto.id);
    expect(await kinds(ana)).toEqual([`follow:${beto.username}`]);
    expect(await kinds(beto)).toEqual([`follow_accepted:${ana.username}`]);
  });

  it("menciones: avisan solo si la persona mencionada puede ver el post", async () => {
    const [ana, beto, carla] = await Promise.all([createUser(), createUser(), createUser()]);
    // Las tres se siguen mutuamente con ana (si no, la mención no se enlaza)
    for (const u of [beto, carla]) {
      await follow(ana, u.id);
      await follow(u, ana.id);
    }
    await publish(ana, { description: `Para @${beto.username}` });
    // Lista personalizada solo con beto: carla no puede verlo y no recibe aviso
    await publish(ana, { description: `Secreto para @${carla.username}`, visibility: "custom", audienceMode: "include", audienceUserIds: [beto.id] });
    // (también reciben «empezó a seguirte»: aquí solo interesan las menciones)
    const mentionsOf = async (u: typeof beto) => (await kinds(u)).filter((k) => k.startsWith("mention:"));
    expect(await mentionsOf(beto)).toEqual([`mention:${ana.username}`]);
    expect(await mentionsOf(carla)).toEqual([]);
  });

  it("contador de no leídas y marcar todo como leído", async () => {
    const [ana, beto, carla] = await Promise.all([createUser(), createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    await like(carla, p.id);
    // Dos me gusta y el aviso de «Primera canción» (sin actor: también cuenta)
    expect(await unreadCount(ana)).toEqual({ unread: 3 });
    await markAllRead(ana);
    expect(await unreadCount(ana)).toEqual({ unread: 0 });
    expect((await activity(ana)).every((n) => n.read)).toBe(true);
  });

  it("son privadas de cada persona", async () => {
    const [ana, beto, carla] = await Promise.all([createUser(), createUser(), createUser()]);
    await like(beto, (await publish(ana)).id);
    expect((await activity(carla))).toEqual([]);
    expect(await unreadCount(carla)).toEqual({ unread: 0 });
  });
});
