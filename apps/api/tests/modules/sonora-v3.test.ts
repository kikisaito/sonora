/**
 * Sonora v3: tipografías, enlaces cortos, nota musical en comentarios,
 * insignia como sticker, canción del estado y fondo del perfil.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { addComment, likeComment, listComments } from "@/server/modules/comments";
import { listNotifications } from "@/server/modules/notifications";
import { editPost, getPost, resolvePostId } from "@/server/modules/posts";
import { getSpace, saveSpace, setBackdrop, setStatus, statusPlayable } from "@/server/modules/space";
import { avatarImage, getProfileByUsername as getProfile, publicAvatarPng, publicCard, setAvatar, setPrivacy, updateProfile } from "@/server/modules/users";
import { testImage } from "../helpers/images";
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

describe("enlaces cortos", () => {
  it("cada publicación tiene un código de 10 caracteres y se abre con él", async () => {
    const ana = await createUser();
    const a = await publish(ana);
    const b = await publish(ana);
    expect(a.shortId).toMatch(/^[0-9A-Za-z]{10}$/);
    expect(a.shortId).not.toBe(b.shortId);
    expect((await getPost(ana, a.shortId)).id).toBe(a.id);
    expect(await resolvePostId(a.id)).toBe(a.id);
  });

  it("un código inventado o con otros caracteres no encuentra nada", async () => {
    const ana = await createUser();
    await expectAppError(getPost(ana, "AAAAAAAAAA"), ["NOT_FOUND"]);
    await expectAppError(getPost(ana, "../../etc/x"), ["NOT_FOUND"]);
    await expectAppError(getPost(ana, ""), ["NOT_FOUND"]);
  });

  it("el código de un post privado no lo abre otra persona", async () => {
    const [ana, beto] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    const p = await publish(ana, { visibility: "followers" });
    await expectAppError(getPost(beto, p.shortId), ["NOT_FOUND"]);
  });
});

describe("tipografías", () => {
  it("se guardan en la publicación, el nombre y las fichas del Space", async () => {
    const ana = await createUser();
    const p = await publish(ana, { description: "Hola", style: { font: "manuscrita" } });
    expect(p.style.font).toBe("manuscrita");
    expect((await editPost(ana, p.id, { style: { font: "poster" } })).style.font).toBe("poster");

    await updateProfile(ana, { nameFont: "revista" });
    expect((await getProfile(ana, ana.username)).nameFont).toBe("revista");

    const space = await saveSpace(ana, { tiles: [{ kind: "note", text: "Nota", font: "maquina" }, { kind: "header", text: "Título" }] });
    expect(space.tiles.map((t) => t.font)).toEqual(["maquina", "sonora"]);
  });

  it("una letra fuera del catálogo se rechaza (API y BD)", async () => {
    const ana = await createUser();
    await expectAppError(publish(ana, { style: { font: "comic-sans" as never } }), ["VALIDATION"]);
    await expectAppError(updateProfile(ana, { nameFont: "x" as never }), ["VALIDATION"]);
    await expect(db().updateTable("users").set({ name_font: "inventada" }).where("id", "=", ana.id).execute()).rejects.toThrow();
  });
});

describe("nota musical en comentarios", () => {
  it("cuenta, avisa al autor, es idempotente y al quitarla desaparece el aviso", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    const c = await addComment(ana, p.id, { body: "Qué temazo" });

    expect(await likeComment(beto, c.id, true)).toEqual({ likes: 1, likedByMe: true });
    expect(await likeComment(beto, c.id, true)).toEqual({ likes: 1, likedByMe: true });
    const [mine] = (await listComments(beto, p.id)).items;
    expect(mine).toMatchObject({ likes: 1, likedByMe: true });
    const kinds = async () => (await listNotifications(ana)).items.filter((n) => n.kind === "comment_like").length;
    expect(await kinds()).toBe(1);

    expect(await likeComment(beto, c.id, false)).toEqual({ likes: 0, likedByMe: false });
    expect(await likeComment(beto, c.id, false)).toEqual({ likes: 0, likedByMe: false });
    expect(await kinds()).toBe(0);
  });

  it("darte una nota a ti misma no te avisa", async () => {
    const ana = await createUser();
    const p = await publish(ana);
    const c = await addComment(ana, p.id, { body: "Yo" });
    await likeComment(ana, c.id, true);
    expect((await listNotifications(ana)).items.filter((n) => n.kind === "comment_like")).toEqual([]);
  });

  it("no se puede dar a un comentario de un post que no puedes ver ni a uno que no existe", async () => {
    const [ana, amiga, extra] = await Promise.all([createUser({ isPrivate: true }), createUser(), createUser()]);
    await follow(amiga, ana);
    const p = await publish(ana, { visibility: "followers" });
    const c = await addComment(amiga, p.id, { body: "Solo para seguidores" });
    await expectAppError(likeComment(extra, c.id, true), ["NOT_FOUND"]);
    await expectAppError(likeComment(extra, "00000000-0000-7000-8000-000000000000", true), ["NOT_FOUND"]);
    await expectAppError(likeComment(extra, "no-es-un-id", true), ["NOT_FOUND"]);
  });

  it("una cuenta suspendida no puede dar notas", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    const c = await addComment(ana, p.id, { body: "Hola" });
    await db().updateTable("users").set({ status: "suspended", suspended_at: new Date() }).where("id", "=", beto.id).execute();
    await expect(likeComment(beto, c.id, true)).rejects.toThrow();
  });
});

describe("insignia como sticker", () => {
  it("solo puedes lucir una insignia que tienes, y se ve con su chapa", async () => {
    const [dev, ana] = await Promise.all([createUser({ role: "dev" }), createUser()]);
    const p = await publish(dev, { style: { badge: "dev" } });
    expect(p.style.badge).toMatchObject({ id: "dev", label: expect.any(String), art: expect.any(String) });
    await expectAppError(publish(ana, { style: { badge: "dev" } }), ["VALIDATION"]);
    await expectAppError(publish(ana, { style: { badge: "socio" } }), ["VALIDATION"]);
  });

  it("emoji e insignia a la vez no se permite", async () => {
    const dev = await createUser({ role: "dev" });
    await expectAppError(publish(dev, { style: { badge: "dev", sticker: "🔥" } }), ["VALIDATION"]);
  });
});

describe("canción del estado", () => {
  it("se escucha si puedes ver el perfil; si no, no", async () => {
    const [ana, beto, priv] = await Promise.all([createUser(), createUser(), createUser({ isPrivate: true })]);
    await setStatus(ana, { track: { provider: "deezer", providerTrackId: "4242" } });
    const play = await statusPlayable(beto, ana.username);
    expect(play?.url).toMatch(/^https:\/\//);
    expect(play?.provider).toBe("deezer");

    await setStatus(priv, { track: { provider: "deezer", providerTrackId: "4343" } });
    await expectAppError(statusPlayable(beto, priv.username), ["NOT_FOUND"]);
  });

  it("sin canción en el estado, o caducado, no hay nada que escuchar", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await setStatus(ana, { text: "Solo texto" });
    await expectAppError(statusPlayable(beto, ana.username), ["NOT_FOUND"]);
    await setStatus(ana, { track: { provider: "deezer", providerTrackId: "4444" } });
    await db().updateTable("profile_status").set({ set_at: new Date(Date.now() - 25 * 3600_000) }).where("user_id", "=", ana.id).execute();
    await expectAppError(statusPlayable(beto, ana.username), ["NOT_FOUND"]);
    await expectAppError(statusPlayable(beto, "x'; drop"), ["NOT_FOUND"]);
  });
});

describe("fondo del perfil", () => {
  it("degradado: se guarda, se ve en el Space y se quita", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const b = await setBackdrop(ana, { kind: "gradient", colors: ["#FF3D9A", "#7b2cff"], angle: 90 });
    expect(b).toMatchObject({ kind: "gradient", colors: ["#ff3d9a", "#7b2cff"], angle: 90 });
    expect((await getSpace(beto, ana.username)).backdrop?.kind).toBe("gradient");
    expect(await setBackdrop(ana, { kind: "none" })).toBeNull();
    expect((await getSpace(beto, ana.username)).backdrop).toBeNull();
  });

  it("valida colores, cantidad y archivos ajenos", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await expectAppError(setBackdrop(ana, { kind: "gradient", colors: ["#fff"] }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "gradient", colors: ["#000000", "#111111", "#222222", "#333333"] }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "gradient", colors: ["red", "blue"] }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "media", mediaId: "no-uuid" }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "bogus" } as never), ["VALIDATION"]);
    // Un archivo que no es tuyo
    const m = await db()
      .insertInto("space_media")
      .values({ user_id: beto.id, kind: "image", path: `space/${beto.id}/${crypto.randomUUID()}.webp`, mime: "image/webp", bytes: 10, width: 1, height: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();
    await expect(setBackdrop(ana, { kind: "media", mediaId: m.id })).rejects.toThrow(/Sube primero/);
  });

  it("un perfil privado que no sigues no enseña su fondo", async () => {
    const [priv, beto] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await setBackdrop(priv, { kind: "gradient", colors: ["#000000", "#ffffff"] });
    expect((await getSpace(beto, priv.username)).backdrop).toBeNull();
  });
});

describe("foto de perfil para compartir", () => {
  it("se sirve desde Sonora como WebP; sin foto, null; cuenta inexistente, no encontrada", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    expect(await avatarImage(beto, ana.username)).toBeNull();
    await setAvatar(ana, await testImage(400, 400));
    const img = await avatarImage(beto, ana.username);
    expect(img?.subarray(8, 12).toString("ascii")).toBe("WEBP");
    await expectAppError(avatarImage(beto, "no_existe_nadie"), ["NOT_FOUND"]);
    await expectAppError(avatarImage(beto, "../../etc"), ["NOT_FOUND"]);
  });

  it("una cuenta suspendida no expone su foto", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await setAvatar(ana, await testImage(200, 200));
    await db().updateTable("users").set({ status: "suspended", suspended_at: new Date() }).where("id", "=", ana.id).execute();
    await expectAppError(avatarImage(beto, ana.username), ["NOT_FOUND"]);
  });
});

describe("foto de Google para compartir", () => {
  it("se descarga con protecciones y se sirve como WebP; otros dominios, no", async () => {
    const [ana, beto, eva] = await Promise.all([createUser(), createUser(), createUser()]);
    const png = await testImage(120, 120);
    vi.stubGlobal("fetch", vi.fn(async (u: string | URL) =>
      String(u).startsWith("https://lh3.googleusercontent.com/") ? new Response(new Uint8Array(png), { headers: { "content-type": "image/png" } }) : new Response("no", { status: 404 }),
    ));
    await db().updateTable("users").set({ avatar_path: "https://lh3.googleusercontent.com/a/foto" }).where("id", "=", ana.id).execute();
    const img = await avatarImage(beto, ana.username);
    expect(img?.subarray(8, 12).toString("ascii")).toBe("WEBP");
    await db().updateTable("users").set({ avatar_path: "https://evil.example.com/x.png" }).where("id", "=", eva.id).execute().catch(() => undefined);
    expect(await avatarImage(beto, eva.username)).toBeNull();
  });
});

describe("tarjeta pública para la vista previa de /@usuario", () => {
  it("solo de perfiles públicos y activos, con nombre y foto en PNG", async () => {
    const ana = await createUser();
    await setAvatar(ana, await testImage(300, 300));
    expect(await publicCard(ana.username, "1.2.3.4")).toEqual({ username: ana.username, displayName: ana.username, hasAvatar: true });
    const png = await publicAvatarPng(ana.username, "1.2.3.4");
    expect(png?.subarray(1, 4).toString("ascii")).toBe("PNG");
  });

  it("un perfil privado, suspendido o inexistente no enseña nada", async () => {
    const [priv, sus] = await Promise.all([createUser(), createUser()]);
    await setPrivacy(priv, true);
    await db().updateTable("users").set({ status: "suspended", suspended_at: new Date() }).where("id", "=", sus.id).execute();
    for (const u of [priv.username, sus.username, "nadie_existe", "../x"]) {
      await expectAppError(publicCard(u, "1.2.3.4"), ["NOT_FOUND"]);
      await expectAppError(publicAvatarPng(u, "1.2.3.4"), ["NOT_FOUND"]);
    }
  });
});

