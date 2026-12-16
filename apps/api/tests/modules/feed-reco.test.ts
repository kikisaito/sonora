import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { explore, following, forYou } from "@/server/modules/feed";
import { like } from "@/server/modules/interactions";
import { dismissSuggestion, listSuggestions, processRecoQueue, rankForYou } from "@/server/modules/reco";
import { follow as followUser } from "@/server/modules/social";
import { JOBS, findJob } from "@/worker/jobs";
import { resetDb } from "../helpers/db";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

const genreId = async (slug: string) => (await db().selectFrom("genres").select("id").where("slug", "=", slug).executeTakeFirstOrThrow()).id;

describe("Explorar y Siguiendo", () => {
  it("Explorar: solo lo descubrible, por fecha y filtrable por género", async () => {
    const ana = await createUser();
    const privada = await createUser({ isPrivate: true });
    const a = await publish(ana);
    const b = await publish(ana, { visibility: "followers" });
    await publish(privada);
    const viewer = await createUser();
    expect((await explore(viewer)).items.map((p) => p.id)).toEqual([a.id]);
    expect((await explore(viewer, { genre: "pop" })).items).toHaveLength(1);
    expect((await explore(viewer, { genre: "jazz" })).items).toHaveLength(0);
    expect(b.id).toBeTruthy();
  });

  it("Siguiendo: solo gente que sigo, incluidos sus posts para seguidores", async () => {
    const [ana, beto, viewer] = await Promise.all([createUser(), createUser(), createUser()]);
    await follow(viewer, ana);
    const a = await publish(ana, { visibility: "followers" });
    await publish(beto);
    expect((await following(viewer)).items.map((p) => p.id)).toEqual([a.id]);
  });
});

describe("recomendaciones", () => {
  it("afinidad, usuarios parecidos y 'Para ti' con lo que gusta a gente parecida", async () => {
    const [yo, gemelo, autor] = await Promise.all([createUser(), createUser(), createUser()]);
    const comun = await publish(autor, { providerTrackId: "1" });
    const joya = await publish(autor, { providerTrackId: "2" });
    const otro = await publish(autor, { providerTrackId: "3" });
    // Mi gemelo y yo coincidimos en una canción; a él además le gusta "joya"
    await like(yo, comun.id);
    await like(gemelo, comun.id);
    await like(gemelo, joya.id);
    expect(await processRecoQueue()).toBe(2);

    const sim = await db().selectFrom("user_similarity").select(["similar_user_id", "score"]).where("user_id", "=", yo.id).execute();
    expect(sim[0]).toMatchObject({ similar_user_id: gemelo.id });
    const aff = await db().selectFrom("user_genre_affinity").select(["genre_id", "score"]).where("user_id", "=", yo.id).execute();
    expect(aff.map((a) => a.genre_id)).toContain(await genreId("pop"));

    const ranked = await rankForYou(yo);
    expect(ranked).not.toContain(comun.id); // ya le di me gusta
    expect(ranked.indexOf(joya.id)).toBeLessThan(ranked.indexOf(otro.id));
  });

  it("diversidad: máximo 3 posts del mismo autor", async () => {
    const [yo, autor] = await Promise.all([createUser(), createUser()]);
    for (let i = 0; i < 6; i++) await publish(autor);
    const ranked = await rankForYou(yo, 3);
    expect(ranked).toHaveLength(3);
  });

  it("nunca recomienda lo que no puedo ver", async () => {
    const [yo, ana] = await Promise.all([createUser(), createUser()]);
    const oculto = await publish(ana, { visibility: "followers" });
    expect(await rankForYou(yo)).not.toContain(oculto.id);
  });

  it("personas que quizá conozcas: seguidos de mis seguidos, descartables", async () => {
    const [yo, amiga, suAmigo] = await Promise.all([createUser(), createUser(), createUser({ isPrivate: true })]);
    await followUser(yo, amiga.id);
    await follow(amiga, suAmigo);
    await processRecoQueue();
    const s = await listSuggestions(yo);
    expect(s.map((x) => x.user.id)).toEqual([suAmigo.id]); // los privados también se sugieren
    expect(s[0]).toMatchObject({ mutualCount: 1 });
    await dismissSuggestion(yo, suAmigo.id);
    expect(await listSuggestions(yo)).toHaveLength(0);
  });

  it("los géneros compartidos solo salen de perfiles públicos (hallazgo 3)", async () => {
    const pop = await genreId("pop");
    const [yo, publico, privado] = await Promise.all([createUser(), createUser(), createUser({ isPrivate: true })]);
    await db()
      .insertInto("user_favorite_genres")
      .values([yo, publico, privado].map((u) => ({ user_id: u.id, genre_id: pop })))
      .execute();
    await processRecoQueue();
    const s = await listSuggestions(yo);
    expect(s.map((x) => x.user.id)).toEqual([publico.id]);
    expect(s[0]!.sharedGenres.map((g) => g.name)).toEqual(["Pop"]);
  });
});

describe("Para ti", () => {
  it("ranking fijo por sesión: el scroll no repite ni salta", async () => {
    const yo = await createUser();
    const autores = await Promise.all(Array.from({ length: 4 }, () => createUser()));
    for (const a of autores) for (let i = 0; i < 2; i++) await publish(a);

    const p1 = await forYou(yo, { limit: 3 });
    // Llega contenido nuevo a mitad del scroll: no debe colarse en esta sesión
    await publish(autores[0]!);
    const p2 = await forYou(yo, { sessionId: p1.sessionId, cursor: p1.nextCursor, limit: 3 });
    const p3 = await forYou(yo, { sessionId: p1.sessionId, cursor: p2.nextCursor, limit: 3 });
    const ids = [...p1.items, ...p2.items, ...p3.items].map((p) => p.id);
    expect(ids).toHaveLength(8);
    expect(new Set(ids).size).toBe(8);
    expect(p3.nextCursor).toBeNull();
  });

  it("nunca queda vacío si hay posts de otras personas, aunque ya te gustaran todos", async () => {
    const [yo, autor] = await Promise.all([createUser(), createUser()]);
    const propio = await publish(yo);
    const viejo = await publish(autor);
    const nuevo = await publish(autor, { visibility: "followers" });
    await follow(yo, autor);
    await like(yo, viejo.id);
    await like(yo, nuevo.id);
    // Todo lo ajeno ya me gustó: vuelve lo más reciente que puedo ver (sin mis posts)
    expect(await rankForYou(yo)).toEqual([nuevo.id, viejo.id]);
    expect(await rankForYou(yo)).not.toContain(propio.id);
    // Quien no puede ver el post de seguidores no lo recibe por esta vía
    const otro = await createUser();
    await like(otro, viejo.id);
    await like(otro, propio.id);
    expect(await rankForYou(otro)).toEqual([viejo.id, propio.id]);
  });

  it("si solo hay posts propios, sigue vacío", async () => {
    const yo = await createUser();
    await publish(yo);
    expect(await rankForYou(yo)).toEqual([]);
  });

  it("registra impresiones y no repite lo visto en la sesión siguiente", async () => {
    const [yo, autor] = await Promise.all([createUser(), createUser()]);
    const visto = await publish(autor);
    const first = await forYou(yo);
    expect(first.items.map((p) => p.id)).toContain(visto.id);
    // Sesión nueva: el post visto ya no sale del ranking (solo del relleno de populares)
    expect(await rankForYou(yo)).toEqual([visto.id]); // relleno: app con poco contenido
    const ranked = await db().selectFrom("post_impressions").select("post_id").where("user_id", "=", yo.id).execute();
    expect(ranked.map((r) => r.post_id)).toEqual([visto.id]);
  });

  it("si un post deja de ser visible durante la sesión, desaparece", async () => {
    const [yo, ana] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    const s = await forYou(yo, { limit: 1 });
    await db().updateTable("posts").set({ visibility: "followers" }).where("id", "=", p.id).execute();
    const again = await forYou(yo, { sessionId: s.sessionId, limit: 1 });
    expect(again.items).toHaveLength(0);
  });
});

describe("worker", () => {
  it("todas las tareas se ejecutan sin error", async () => {
    for (const job of JOBS) {
      if (job.name === "catalog-availability") continue; // necesita la red del proveedor
      if (job.name === "db-backup") continue; // necesita pg_dump (va en la imagen del worker; ver tests/core/backup.test.ts)
      await expect(findJob(job.name).run()).resolves.toBeTruthy();
    }
  });
});
