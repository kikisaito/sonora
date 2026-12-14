import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/core/errors";
import { forgetDiscovery, like, listDiscoveries, unlike } from "@/server/modules/interactions";
import { deletePost, editPost } from "@/server/modules/posts";
import { ownerQuery, resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("nuevos descubrimientos", () => {
  it("un me gusta a un post ajeno guarda la canción, con quién la compartió", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    const page = await listDiscoveries(beto);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ song: { id: p.song.id, title: p.song.title }, from: { id: ana.id }, post: { id: p.id } });
  });

  it("tus propios posts no cuentan", async () => {
    const ana = await createUser();
    const p = await publish(ana);
    await like(ana, p.id);
    expect((await listDiscoveries(ana)).items).toEqual([]);
  });

  it("la misma canción en dos posts cuenta una sola vez, con el primer origen", async () => {
    const [ana, carla, beto] = await Promise.all([createUser(), createUser(), createUser()]);
    const primero = await publish(ana, { providerTrackId: "500" });
    const segundo = await publish(carla, { providerTrackId: "500" });
    expect(segundo.song.id).toBe(primero.song.id);
    await like(beto, primero.id);
    await like(beto, segundo.id);
    const items = (await listDiscoveries(beto)).items;
    expect(items).toHaveLength(1);
    expect(items[0]!.from?.id).toBe(ana.id);
  });

  it("se queda aunque quites el me gusta o el autor borre el post", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    await unlike(beto, p.id);
    await deletePost(ana, p.id);
    await ownerQuery(`delete from posts where id = '${p.id}'`); // purga definitiva
    const items = (await listDiscoveries(beto)).items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ song: { id: p.song.id }, post: null, from: { id: ana.id } });
  });

  it("si el post se vuelve privado, la canción sigue pero el post no se devuelve", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    await editPost(ana, p.id, { visibility: "followers" });
    const items = (await listDiscoveries(beto)).items;
    expect(items[0]).toMatchObject({ song: { id: p.song.id }, post: null });
  });

  it("no muestra a quien la compartió si su cuenta ya no está activa", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    await ownerQuery(`update users set status = 'suspended', suspended_at = now() where id = '${ana.id}'`);
    expect((await listDiscoveries(beto)).items[0]).toMatchObject({ from: null, post: null });
  });

  it("es privada de cada persona", async () => {
    const [ana, beto, carla] = await Promise.all([createUser(), createUser(), createUser()]);
    await like(beto, (await publish(ana)).id);
    expect((await listDiscoveries(carla)).items).toEqual([]);
  });

  it("se pagina por cursor, de lo más reciente a lo más antiguo", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const posts = [];
    for (let i = 0; i < 5; i++) posts.push(await publish(ana));
    for (const p of posts) await like(beto, p.id);
    const first = await listDiscoveries(beto, null, 3);
    expect(first.items).toHaveLength(3);
    expect(first.nextCursor).not.toBeNull();
    const second = await listDiscoveries(beto, first.nextCursor, 3);
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.items, ...second.items].map((d) => d.song.id);
    expect(new Set(ids).size).toBe(5);
    expect(ids[0]).toBe(posts[4]!.song.id);
  });

  it("se puede quitar una canción; un id mal formado da 404", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    await forgetDiscovery(beto, p.song.id);
    expect((await listDiscoveries(beto)).items).toEqual([]);
    await expect(forgetDiscovery(beto, "no-es-un-uuid")).rejects.toSatisfy((e) => e instanceof AppError && e.code === "NOT_FOUND");
  });

  it("una cuenta suspendida no acumula descubrimientos", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await ownerQuery(`update users set status = 'suspended', suspended_at = now() where id = '${beto.id}'`);
    await expect(like(beto, p.id)).rejects.toThrow();
    await ownerQuery(`update users set status = 'active', suspended_at = null where id = '${beto.id}'`);
    expect((await listDiscoveries(beto)).items).toEqual([]);
  });
});
