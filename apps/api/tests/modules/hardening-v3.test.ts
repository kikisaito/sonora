/**
 * Hardening de Sonora v3: abuso, carreras y entradas inesperadas en los
 * módulos nuevos (enlaces cortos, nota en comentarios, estado escuchable,
 * fondo del perfil, tipografías e insignia como sticker).
 */
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { addComment, likeComment, listComments } from "@/server/modules/comments";
import { listNotifications } from "@/server/modules/notifications";
import { exportMyData } from "@/server/modules/privacy";
import { report } from "@/server/modules/moderation";
import { deletePost, editPost, getPost } from "@/server/modules/posts";
import { getSpace, purgeOrphanMedia, saveSpace, setBackdrop, setStatus, statusPlayable } from "@/server/modules/space";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("enlaces cortos: colisiones y cambios", () => {
  it("si el azar repite un código, la BD genera otro en lugar de fallar", async () => {
    const ana = await createUser();
    const p = await publish(ana);
    const r = await sql<{ short_id: string }>`
      INSERT INTO posts (author_id, song_id, track_id, short_id)
      SELECT author_id, song_id, track_id, ${p.shortId} FROM posts WHERE id = ${p.id}
      RETURNING short_id`.execute(db());
    expect(r.rows[0]!.short_id).toMatch(/^[0-9A-Za-z]{10}$/);
    expect(r.rows[0]!.short_id).not.toBe(p.shortId);
  });

  it("el código de una publicación no se puede cambiar (ni robar el de otra)", async () => {
    const ana = await createUser();
    const [a, b] = [await publish(ana), await publish(ana)];
    await expect(db().updateTable("posts").set({ short_id: b.shortId }).where("id", "=", a.id).execute()).rejects.toThrow(/no se puede cambiar/);
    await expect(db().updateTable("posts").set({ short_id: "ZZZZZZZZZZ" }).where("id", "=", a.id).execute()).rejects.toThrow(/no se puede cambiar/);
    // Editar el resto sigue funcionando
    expect((await editPost(ana, a.id, { description: "Editado" })).shortId).toBe(a.shortId);
  });

  it("entradas raras en la dirección no rompen nada", async () => {
    const ana = await createUser();
    for (const bad of ["AAAAAAAAA", "AAAAAAAAAAA", "AAAAAAAAA%", "ÁAAAAAAAAA", "AAAAA AAAA", "' OR 1=1--", "\u0000AAAAAAAAA", "a".repeat(5000)]) {
      await expectAppError(getPost(ana, bad), ["NOT_FOUND"]);
    }
  });

  it("una publicación en la papelera no se abre por su código", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await deletePost(ana, p.id);
    await expectAppError(getPost(beto, p.shortId), ["NOT_FOUND"]);
  });
});

describe("nota en comentarios: carreras y abuso", () => {
  it("20 notas a la vez de la misma persona cuentan una; de 20 personas, 20", async () => {
    const ana = await createUser();
    const p = await publish(ana);
    const c = await addComment(ana, p.id, { body: "Hola" });
    const beto = await createUser();
    await Promise.all(Array.from({ length: 20 }, () => likeComment(beto, c.id, true)));
    const fans = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    await Promise.all(fans.map((f) => likeComment(f, c.id, true)));
    const [row] = (await listComments(ana, p.id)).items;
    expect(row!.likes).toBe(21);
    const real = await db().selectFrom("comment_likes").select((eb) => eb.fn.countAll<string>().as("n")).where("comment_id", "=", c.id).executeTakeFirstOrThrow();
    expect(Number(real.n)).toBe(21);
  });

  it("dar y quitar muchas veces no llena de avisos a la autora", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    const c = await addComment(ana, p.id, { body: "Hola" });
    for (let i = 0; i < 6; i++) {
      await likeComment(beto, c.id, true);
      await likeComment(beto, c.id, false);
    }
    await likeComment(beto, c.id, true);
    expect((await listNotifications(ana)).items.filter((n) => n.kind === "comment_like")).toHaveLength(1);
  });

  it("tiene su propio límite por hora", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    const c = await addComment(ana, p.id, { body: "Hola" });
    for (let i = 0; i < 150; i++) await likeComment(beto, c.id, i % 2 === 0);
    await expectAppError(likeComment(beto, c.id, true), ["RATE_LIMITED"]);
  });

  it("no se puede dar nota a un comentario de una publicación en la papelera", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    const c = await addComment(beto, p.id, { body: "Hola" });
    await deletePost(ana, p.id);
    await expectAppError(likeComment(beto, c.id, true), ["NOT_FOUND"]);
    await expectAppError(likeComment(ana, c.id, true), ["NOT_FOUND"]);
  });

  it("al borrar el comentario se van sus notas y el aviso", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    const c = await addComment(ana, p.id, { body: "Hola" });
    await likeComment(beto, c.id, true);
    await db().deleteFrom("comments").where("id", "=", c.id).execute();
    expect(await db().selectFrom("comment_likes").selectAll().where("comment_id", "=", c.id).execute()).toEqual([]);
    expect((await listNotifications(ana)).items.filter((n) => n.kind === "comment_like")).toEqual([]);
  });
});

describe("canción del estado: límite propio", () => {
  it("más de 30 por minuto se frena", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await setStatus(ana, { track: { provider: "deezer", providerTrackId: "777" } });
    for (let i = 0; i < 30; i++) await statusPlayable(beto, ana.username);
    await expectAppError(statusPlayable(beto, ana.username), ["RATE_LIMITED"]);
  });
});

describe("fondo del perfil: datos limpios y archivos protegidos", () => {
  async function media(userId: string, ageHours = 48) {
    return db()
      .insertInto("space_media")
      .values({ user_id: userId, kind: "image", path: `space/${userId}/${crypto.randomUUID()}.webp`, mime: "image/webp", bytes: 10, width: 1, height: 1, created_at: new Date(Date.now() - ageHours * 3600_000) })
      .returning("id")
      .executeTakeFirstOrThrow();
  }

  it("al cambiar de tipo no quedan datos del anterior en la fila", async () => {
    const ana = await createUser();
    await setBackdrop(ana, { kind: "gradient", colors: ["#000000", "#ffffff"] });
    const m = await media(ana.id);
    await setBackdrop(ana, { kind: "media", mediaId: m.id, blur: 10, dim: 20 });
    const row = await db().selectFrom("profile_backdrop").selectAll().where("user_id", "=", ana.id).executeTakeFirstOrThrow();
    expect(row).toMatchObject({ kind: "media", colors: null, gif_id: null, gif_url: null, media_id: m.id, blur: 10, dim: 20 });
  });

  it("el archivo del fondo no lo borra la limpieza de archivos sin usar", async () => {
    const ana = await createUser();
    const used = await media(ana.id);
    const loose = await media(ana.id);
    await setBackdrop(ana, { kind: "media", mediaId: used.id });
    await purgeOrphanMedia();
    const left = await db().selectFrom("space_media").select("id").where("user_id", "=", ana.id).execute();
    expect(left.map((r) => r.id)).toEqual([used.id]);
    expect(left.map((r) => r.id)).not.toContain(loose.id);
  });

  it("si el archivo desaparece, el perfil se ve sin fondo (no se rompe)", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const m = await media(ana.id);
    await setBackdrop(ana, { kind: "media", mediaId: m.id });
    await db().deleteFrom("space_media").where("id", "=", m.id).execute();
    expect((await getSpace(beto, ana.username)).backdrop).toBeNull();
  });

  it("se puede borrar la cuenta aunque tenga un fondo con archivo", async () => {
    const ana = await createUser();
    const m = await media(ana.id);
    await setBackdrop(ana, { kind: "media", mediaId: m.id });
    await db().deleteFrom("users").where("id", "=", ana.id).execute();
    expect(await db().selectFrom("profile_backdrop").selectAll().where("user_id", "=", ana.id).execute()).toEqual([]);
  });

  it("valores fuera de rango o con trucos se rechazan", async () => {
    const ana = await createUser();
    await expectAppError(setBackdrop(ana, { kind: "gradient", colors: ["#000000", "#ffffff"], angle: 400 }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "gradient", colors: ["#000000", "#fff;background:url(x)"] }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "media", mediaId: crypto.randomUUID(), blur: -5 }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "media", mediaId: crypto.randomUUID(), dim: 95 }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, { kind: "gif", gifId: "../../x" }), ["VALIDATION"]);
    await expectAppError(setBackdrop(ana, null as never), ["VALIDATION"]);
  });
});

describe("tipografías e insignias: datos falsificados", () => {
  it("una letra con CSS dentro se rechaza", async () => {
    const ana = await createUser();
    await expectAppError(publish(ana, { style: { font: "sonora;color:red" as never } }), ["VALIDATION"]);
    await expectAppError(saveSpace(ana, { tiles: [{ kind: "note", text: "x", font: "</style>" as never }] }), ["VALIDATION"]);
  });

  it("si la web manda otra chapa u otro nombre de la insignia, manda el servidor", async () => {
    const dev = await createUser({ role: "dev" });
    const p = await publish(dev, { style: { badge: { id: "dev", label: "Falsa", art: "../../etc/passwd" } as never } });
    expect(p.style.badge?.label).not.toBe("Falsa");
    expect(p.style.badge?.art).toMatch(/^[a-z0-9_-]+$/);
  });
});

describe("exportación de datos (derecho de acceso)", () => {
  it("incluye las notas dadas, el fondo, los archivos del Space y las tipografías", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(beto);
    const c = await addComment(beto, p.id, { body: "Hola" });
    await likeComment(ana, c.id, true);
    await setBackdrop(ana, { kind: "gradient", colors: ["#123456", "#abcdef"] });
    await publish(ana, { style: { font: "redonda" } });
    const data = (await exportMyData(ana, { ip: null, userAgent: null } as never)) as Record<string, unknown>;
    expect(data.commentNotesGiven).toHaveLength(1);
    expect(data.profileBackdrop).toMatchObject({ kind: "gradient", colors: ["#123456", "#abcdef"] });
    expect(data.account).toHaveProperty("name_font", "sonora");
    expect((data.posts as { text_font: string; short_id: string }[])[0]).toMatchObject({ text_font: "redonda", short_id: expect.stringMatching(/^[0-9A-Za-z]{10}$/) });
    expect(data).toHaveProperty("spaceFiles");
  });
});

describe("motivos de reporte nuevos", () => {
  it("se puede reportar por derechos de autor y por ser menor de edad", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await report(beto, { postId: p.id, reason: "copyright" });
    await report(beto, { userId: ana.id, reason: "underage" });
    const rows = await db().selectFrom("reports").select("reason").where("reporter_id", "=", beto.id).execute();
    expect(rows.map((r) => r.reason).sort()).toEqual(["copyright", "underage"]);
    await expectAppError(report(beto, { postId: p.id, reason: "otro" as never }), ["VALIDATION"]);
  });
});

