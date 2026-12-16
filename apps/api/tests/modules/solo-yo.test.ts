/** Visibilidad «Solo yo»: la publicación solo la ve quien la hizo. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { listNotifications } from "@/server/modules/notifications";
import { editPost, getPost, listByAuthor } from "@/server/modules/posts";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("Solo yo", () => {
  it("solo la ve su autor: ni seguidores, ni mencionados, ni Explorar", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await follow(beto, ana);
    const p = await publish(ana, { visibility: "private", description: `Para mí, @${beto.username}` });
    expect((await getPost(ana, p.id)).audience?.visibility).toBe("private");
    await expectAppError(getPost(beto, p.id), ["NOT_FOUND"]);
    expect((await listByAuthor(beto, ana.id)).items).toEqual([]);
    expect((await listByAuthor(ana, ana.id)).items.map((x) => x.id)).toEqual([p.id]);
    const row = await db().selectFrom("posts").select("is_discoverable").where("id", "=", p.id).executeTakeFirstOrThrow();
    expect(row.is_discoverable).toBe(false);
    // La mención no avisa a quien no puede verla
    expect((await listNotifications(beto)).items.filter((n) => n.kind === "mention")).toEqual([]);
  });

  it("se puede pasar a Solo yo al editar y volver a pública", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await getPost(beto, p.id);
    await editPost(ana, p.id, { visibility: "private" });
    await expectAppError(getPost(beto, p.id), ["NOT_FOUND"]);
    await editPost(ana, p.id, { visibility: "public" });
    expect((await getPost(beto, p.id)).id).toBe(p.id);
  });
});
