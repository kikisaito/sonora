import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { like, listLikers, listMyLikes, listMySaves, save, unlike } from "@/server/modules/interactions";
import { getPlayable, maintainPlayPartitions, recordPlay } from "@/server/modules/playback";
import { deletePost, editPost, getPost } from "@/server/modules/posts";
import { resetDb } from "../helpers/db";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("me gusta y guardados", () => {
  it("cuentan, son idempotentes y aparecen en 'quién dio me gusta'", async () => {
    const ana = await createUser();
    const [beto, carla] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await like(beto, p.id);
    await like(beto, p.id);
    await like(carla, p.id);
    await save(beto, p.id);
    expect((await getPost(beto, p.id)).viewer).toMatchObject({ liked: true, saved: true });
    expect((await getPost(ana, p.id)).stats).toEqual({ likes: 2, plays: 0, saves: 1, comments: 0, reposts: 0 });
    expect((await getPost(beto, p.id)).stats.saves).toBeNull(); // guardados: solo el autor
    expect((await listLikers(ana, p.id)).items.map((u) => u.id).sort()).toEqual([beto.id, carla.id].sort());
    await unlike(beto, p.id);
    expect((await getPost(ana, p.id)).stats.likes).toBe(1);
  });

  it("no se puede dar me gusta a lo que no puedes ver", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const p = await publish(ana, { visibility: "followers" });
    await expect(like(beto, p.id)).rejects.toThrow(/no encontrada/);
  });

  it("'no disponible' si se restringe; desaparece si el autor lo borra (decisión 18)", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const restringido = await publish(ana);
    const borrado = await publish(ana);
    await save(beto, restringido.id);
    await save(beto, borrado.id);
    await like(beto, restringido.id);

    await editPost(ana, restringido.id, { visibility: "followers" });
    await deletePost(ana, borrado.id);

    const saves = await listMySaves(beto);
    expect(saves.items).toEqual([expect.objectContaining({ postId: restringido.id, available: false })]);
    expect((await listMyLikes(beto)).items[0]).toMatchObject({ available: false });

    await follow(beto, ana);
    expect((await listMySaves(beto)).items[0]).toMatchObject({ available: true });
  });
});

describe("reproducción", () => {
  it("devuelve la preview del post", async () => {
    const ana = await createUser();
    const p = await publish(ana, { providerTrackId: "4242" });
    expect((await getPlayable(ana, p.id))?.url).toContain("/4242.mp3");
  });

  it("cuenta una por día y solo desde 5 segundos", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const p = await publish(ana);
    expect(await recordPlay(beto, p.id, 2000)).toBe(false);
    expect(await recordPlay(beto, p.id, 8000)).toBe(true);
    expect(await recordPlay(beto, p.id, 9000)).toBe(false);
    expect((await getPost(ana, p.id)).stats.plays).toBe(1);
  });

  it("mantenimiento de particiones", async () => {
    await expect(maintainPlayPartitions()).resolves.toMatchObject({ dropped: 0 });
  });
});
