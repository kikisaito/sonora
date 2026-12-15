/**
 * Al cambiar el nombre o el @usuario, todo lo que se muestra de esa persona
 * (posts, comentarios, búsqueda, perfil, avisos) lleva el dato nuevo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { addComment, listComments } from "@/server/modules/comments";
import { listNotifications } from "@/server/modules/notifications";
import { hydratePosts } from "@/server/modules/posts";
import { search } from "@/server/modules/search";
import { changeUsername, getProfileByUsername, updateProfile } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("cambio de nombre", () => {
  it("el nombre nuevo aparece en posts, comentarios, avisos, perfil y búsqueda", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    await addComment(ana, post.id, { body: "hola" });
    await addComment(beto, post.id, { body: "qué tal" });

    await updateProfile(ana, { displayName: "Ana Nueva" });
    await updateProfile(beto, { displayName: "Beto Nuevo" });

    expect((await hydratePosts(beto, [post.id]))[0]!.author.displayName).toBe("Ana Nueva");
    expect((await listComments(beto, post.id)).items.map((c) => c.author.displayName)).toEqual(["Ana Nueva", "Beto Nuevo"]);
    expect((await listNotifications(ana)).items[0]!.actor?.displayName).toBe("Beto Nuevo");
    const anaRow = await db().selectFrom("users").select("username").where("id", "=", ana.id).executeTakeFirstOrThrow();
    expect((await getProfileByUsername(beto, anaRow.username!)).displayName).toBe("Ana Nueva");
    expect((await search(beto, "Ana Nueva", { types: ["users"] })).users.map((u) => u.id)).toContain(ana.id);
  });

  it("el @usuario nuevo abre el perfil y aparece en los posts", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    // El límite de 30 días entre cambios cuenta desde el último cambio
    await db().updateTable("users").set({ username_changed_at: null }).where("id", "=", ana.id).execute();
    await changeUsername(ana, "ana_renombrada");
    expect((await hydratePosts(beto, [post.id]))[0]!.author.username).toBe("ana_renombrada");
    expect((await getProfileByUsername(beto, "ana_renombrada")).id).toBe(ana.id);
    expect((await search(beto, "ana_renombrada", { types: ["users"] })).users.map((u) => u.id)).toContain(ana.id);
  });
});
