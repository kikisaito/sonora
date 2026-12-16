import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import {
  createPost,
  deletePost,
  editPost,
  extractHashtags,
  extractMentions,
  getPost,
  listByAuthor,
  listByHashtag,
  listBySong,
  listTrash,
  purgeDeletedPosts,
  restorePost,
} from "@/server/modules/posts";
import { changeUsername } from "@/server/modules/users";
import { listMyGroups, addGroupMember } from "@/server/modules/social";
import { resetDb } from "../helpers/db";
import { createUser, follow } from "../helpers/factories";
import { testImage } from "../helpers/images";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("texto: hashtags y menciones", () => {
  it("extrae hashtags únicos y menciones con posición", () => {
    const t = "Escúchala con @Ana_m. #Indie #indie #noche correo@x.com";
    expect(extractHashtags(t)).toEqual(["indie", "noche"]);
    expect(extractMentions(t)).toEqual([{ username: "ana_m", start: 14, length: 6 }]);
  });
});

describe("publicar", () => {
  it("crea el post con canción, hashtags y menciones enlazadas por id", async () => {
    const ana = await createUser({ username: "ana" });
    const beto = await createUser({ username: "beto" });
    // Solo se menciona a quien se sigue mutuamente
    await follow(ana, beto);
    await follow(beto, ana);
    const p = await publish(ana, { description: "Para @beto #verano" });
    expect(p).toMatchObject({ description: "Para @beto #verano", hashtags: ["verano"], viewer: { isAuthor: true } });
    expect(p.song.artists[0]!.name).toBe("Daft Punk");
    expect(p.song.genres[0]!.slug).toBe("pop");
    expect(p.mentions).toEqual([expect.objectContaining({ start: 5, length: 5, username: "beto" })]);
    expect(p.imageUrl).toBe("https://cdn-images.dzcdn.net/cover.jpg"); // sin foto: portada de la canción
  });

  it("la mención sigue a la persona aunque cambie de @usuario (hallazgo 5)", async () => {
    const ana = await createUser({ username: "ana" });
    const beto = await createUser({ username: "beto" });
    await follow(ana, beto);
    await follow(beto, ana);
    const p = await publish(ana, { description: "Para @beto" });
    await changeUsername(beto, "beto_nuevo");
    expect((await getPost(ana, p.id)).mentions[0]).toMatchObject({ userId: beto.id, username: "beto_nuevo" });
  });

  it("con foto propia", async () => {
    const ana = await createUser();
    const withImage = await createPost(ana, { provider: "deezer", providerTrackId: "777" }, await testImage());
    expect(new URL(withImage.imageUrl!).pathname).toMatch(/posts\/.+\.webp$/);
    expect(withImage.imageUrl).toContain("X-Amz-Signature"); // URL firmada
  });

  it("valida visibilidad de grupo y lista personalizada", async () => {
    const ana = await createUser();
    await expect(publish(ana, { visibility: "group" })).rejects.toThrow(/Elige un grupo/);
    await expect(publish(ana, { visibility: "custom", audienceMode: "include" })).rejects.toThrow(/al menos una persona/);
  });
});

describe("visibilidad", () => {
  it("solo seguidores / grupo / todos excepto", async () => {
    const ana = await createUser({ username: "ana" });
    const [seguidor, amigo, extrano] = await Promise.all([createUser(), createUser(), createUser()]);
    await follow(seguidor, ana);
    await follow(amigo, ana);
    const [cf] = await listMyGroups(ana);
    await addGroupMember(ana, cf!.id, amigo.id);

    const soloSeguidores = await publish(ana, { visibility: "followers" });
    const cercanos = await publish(ana, { visibility: "group", audienceGroupId: cf!.id });
    const excepto = await publish(ana, { visibility: "custom", audienceMode: "exclude", audienceUserIds: [seguidor.id] });

    await expect(getPost(extrano, soloSeguidores.id)).rejects.toThrow(/no encontrada/);
    await expect(getPost(seguidor, soloSeguidores.id)).resolves.toBeTruthy();
    await expect(getPost(seguidor, cercanos.id)).rejects.toThrow(/no encontrada/);
    await expect(getPost(amigo, cercanos.id)).resolves.toBeTruthy();
    await expect(getPost(seguidor, excepto.id)).rejects.toThrow(/no encontrada/);
    await expect(getPost(extrano, excepto.id)).resolves.toBeTruthy(); // perfil público: cualquiera excepto la lista

    const visibles = await listByAuthor(extrano, ana.id);
    expect(visibles.items.map((p) => p.id)).toEqual([excepto.id]);
    expect((await listByAuthor(ana, ana.id)).items).toHaveLength(3);
  });

  it("la audiencia solo la ve el autor", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const p = await publish(ana);
    expect((await getPost(ana, p.id)).audience).toMatchObject({ visibility: "public" });
    expect((await getPost(beto, p.id)).audience).toBeNull();
  });
});

describe("editar y borrar", () => {
  it("edita texto y visibilidad; reescribe hashtags", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const p = await publish(ana, { description: "#viejo" });
    const e = await editPost(ana, p.id, { description: "Ahora #nuevo", visibility: "followers" });
    expect(e).toMatchObject({ description: "Ahora #nuevo", hashtags: ["nuevo"], audience: { visibility: "followers" } });
    expect(e.editedAt).not.toBeNull();
    await expect(getPost(beto, p.id)).rejects.toThrow(/no encontrada/);
  });

  it("solo el autor puede editar", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const p = await publish(ana);
    await expect(editPost(beto, p.id, { description: "hackeado" })).rejects.toThrow(/no encontrada/);
  });

  it("papelera: borrar, restaurar y purgar a los 30 días", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const p = await publish(ana);
    await deletePost(ana, p.id);
    await expect(getPost(beto, p.id)).rejects.toThrow();
    expect((await listTrash(ana)).map((x) => x.id)).toEqual([p.id]);
    await restorePost(ana, p.id);
    await expect(getPost(beto, p.id)).resolves.toBeTruthy();

    await deletePost(ana, p.id);
    await db().updateTable("posts").set({ deleted_at: new Date(Date.now() - 31 * 86_400_000) }).execute();
    expect(await purgeDeletedPosts()).toBe(1);
  });
});

describe("listados", () => {
  it("por canción y por hashtag, paginados", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const a = await publish(ana, { providerTrackId: "55", description: "#joya" });
    const b = await publish(beto, { providerTrackId: "55", description: "#Joya otra vez" });
    expect((await listBySong(ana, a.song.id)).items.map((p) => p.id)).toEqual([b.id, a.id]);
    const p1 = await listByHashtag(ana, "#JOYA", null, 1);
    const p2 = await listByHashtag(ana, "joya", p1.nextCursor, 1);
    expect([...p1.items, ...p2.items].map((p) => p.id)).toEqual([b.id, a.id]);
    expect(p2.nextCursor).toBeNull();
  });
});
