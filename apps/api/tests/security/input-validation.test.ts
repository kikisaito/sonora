/**
 * OWASP A03 (inyección) y entradas inesperadas: ids mal formados, cursores
 * manipulados, cadenas de inyección SQL, caracteres de control, textos enormes.
 * Ninguna entrada debe producir un error crudo de Postgres ni un 500.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { explore, forYou, following } from "@/server/modules/feed";
import { like, listLikers, save } from "@/server/modules/interactions";
import { hidePost, report } from "@/server/modules/moderation";
import { getPlayable, recordPlay } from "@/server/modules/playback";
import { editPost, getPost, listByArtist, listByAuthor, listByHashtag, listBySong } from "@/server/modules/posts";
import { search } from "@/server/modules/search";
import { addGroupMember, follow, listFollowers, listGroupMembers } from "@/server/modules/social";
import { changeUsername, completeOnboarding, getProfileById, getProfileByUsername, updateProfile } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

const BAD_IDS = ["no-es-un-uuid", "", "' OR '1'='1", "00000000-0000-0000-0000-00000000000Z", "1; DROP TABLE users;--", "x".repeat(5000)];
const SQLI = ["' OR 1=1 --", "'; DROP TABLE posts; --", "\\'; select pg_sleep(5); --", "%' AND '1'='1", "_%_%_%", "$$ $1 $$"];

describe("ids mal formados en cada función que recibe un id", () => {
  it("devuelven NOT_FOUND o VALIDATION, nunca un error de Postgres", async () => {
    const u = await createUser({ username: "ana" });
    const admin = await createUser({ role: "admin" });
    for (const id of BAD_IDS) {
      // Funciones, no promesas: cada llamada se crea al esperarla (si no, las que
      // fallan antes de su turno salen como "rechazo no capturado")
      const calls: [string, () => Promise<unknown>][] = [
        ["getPost", () => getPost(u, id)],
        ["editPost", () => editPost(u, id, { description: "x" })],
        ["like", () => like(u, id)],
        ["save", () => save(u, id)],
        ["listLikers", () => listLikers(u, id)],
        ["getPlayable", () => getPlayable(u, id)],
        ["recordPlay", () => recordPlay(u, id, 9000)],
        ["follow", () => follow(u, id)],
        ["listFollowers", () => listFollowers(u, id)],
        ["listGroupMembers", () => listGroupMembers(u, id)],
        ["addGroupMember", () => addGroupMember(u, id, id)],
        ["getProfileById", () => getProfileById(u, id)],
        ["listByAuthor", () => listByAuthor(u, id)],
        ["listBySong", () => listBySong(u, id)],
        ["listByArtist", () => listByArtist(u, id)],
        ["report", () => report(u, { postId: id, reason: "spam" })],
        ["hidePost", () => hidePost(admin, id)],
        ["forYou", () => forYou(u, { sessionId: id })],
      ];
      for (const [name, call] of calls) {
        await expectAppError(call(), ["NOT_FOUND", "VALIDATION", "FORBIDDEN"]).catch((e: Error) => {
          throw new Error(`${name}(${JSON.stringify(id.slice(0, 30))}): ${e.message}`);
        });
      }
    }
  });
});

describe("cursores manipulados", () => {
  it("rechazan cursores falsificados con VALIDATION", async () => {
    const u = await createUser();
    const forged = [
      Buffer.from("2026-01-01T00:00:00.000Z|' OR 1=1 --").toString("base64url"),
      Buffer.from("no-es-fecha|abc").toString("base64url"),
      "%%%%",
      "A".repeat(10_000),
    ];
    for (const cursor of forged) {
      await expectAppError(explore(u, { cursor }), ["VALIDATION"]);
      await expectAppError(following(u, { cursor }), ["VALIDATION"]);
      await expectAppError(listByAuthor(u, u.id, cursor), ["VALIDATION"]);
    }
    await expectAppError(forYou(u, { cursor: "-5" }), ["VALIDATION"]);
  });
});

describe("cadenas de inyección SQL", () => {
  it("search, hashtags, géneros y @usuario las tratan como texto", async () => {
    const u = await createUser({ username: "ana" });
    await publish(u, { description: "normal #tag" });
    for (const s of SQLI) {
      const r = await search(u, s);
      expect(r.posts).toHaveLength(0);
      expect((await listByHashtag(u, s)).items).toHaveLength(0);
      expect((await explore(u, { genre: s })).items).toHaveLength(0);
      await expectAppError(getProfileByUsername(u, s), ["NOT_FOUND"]);
      await expectAppError(changeUsername(u, s), ["VALIDATION"]);
    }
    // Las tablas siguen ahí
    expect(await db().selectFrom("posts").select("id").execute()).toHaveLength(1);
  });

  it("'%' y '_' en la búsqueda no actúan como comodines", async () => {
    const u = await createUser();
    await createUser({ username: "zeta_user" });
    expect((await search(u, "__")).users).toHaveLength(0);
  });
});

describe("caracteres de control y Unicode engañoso", () => {
  it("bytes nulos no rompen la BD (se limpian o se rechazan)", async () => {
    const u = await createUser({ username: "ana" });
    const p = await publish(u, { description: "hola\u0000mundo" }).catch((e) => e);
    if (p instanceof Error) await expectAppError(Promise.reject(p), ["VALIDATION"]);
    else expect(p.description).not.toContain("\u0000");
    const r = await updateProfile(u, { bio: "bio\u0000x", displayName: "Ana\u0000" }).catch((e) => e);
    if (r instanceof Error) await expectAppError(Promise.reject(r), ["VALIDATION"]);
  });

  it("caracteres de control de dirección y de ancho cero se eliminan del nombre visible", async () => {
    const u = await createUser({ username: "ana" });
    // Suplantación: "Bad Bunny" con caracteres invisibles e inversión de texto
    await updateProfile(u, { displayName: "Bad​ Bunny‮⁦", bio: "x‮y" });
    const p = await getProfileByUsername(u, "ana");
    expect(p.displayName).toBe("Bad Bunny");
    expect(p.bio).toBe("xy");
  });

  it("un nombre visible solo con espacios o invisibles se rechaza", async () => {
    const u = await createUser();
    await expectAppError(updateProfile(u, { displayName: "​​  " }), ["VALIDATION"]);
  });
});

describe("tamaños fuera de rango", () => {
  it("se rechazan con VALIDATION", async () => {
    const u = await createUser();
    await expectAppError(publish(u, { description: "x".repeat(10_000) }), ["VALIDATION"]);
    await expectAppError(updateProfile(u, { displayName: "x".repeat(51) }), ["VALIDATION"]);
    await expectAppError(search(u, "x".repeat(101)), ["VALIDATION"]);
    await expectAppError(
      publish(u, { visibility: "custom", audienceMode: "include", audienceUserIds: Array.from({ length: 201 }, () => crypto.randomUUID()) }),
      ["VALIDATION"],
    );
    await expectAppError(
      completeOnboarding(u, { username: "valido", genreIds: Array.from({ length: 50 }, (_, i) => i + 1), acceptTerms: true, ageConfirmed: true }),
      ["VALIDATION"],
    );
    await expectAppError(publish(u, { providerTrackId: "1".repeat(500) }), ["VALIDATION"]);
  });

  it("una lista 'incluir' con ids que no existen no da 500", async () => {
    const u = await createUser();
    await expectAppError(
      publish(u, { visibility: "custom", audienceMode: "include", audienceUserIds: [crypto.randomUUID()] }),
      ["NOT_FOUND", "VALIDATION"],
    );
  });
});

describe("limpieza de texto (cleanText)", () => {
  it("quita sustitutos UTF-16 sueltos sin romper los emoji completos", async () => {
    const { cleanText } = await import("@/server/core/text");
    expect(cleanText("hola\uD800mundo")).toBe("holamundo");
    expect(cleanText("a\uDC00b")).toBe("ab");
    expect(cleanText("🎵 bien \uD83C")).toBe("🎵 bien");
  });
});
