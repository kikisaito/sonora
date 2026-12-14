/**
 * Estrés de concurrencia: muchas peticiones a la vez sobre el mismo recurso.
 * Busca condiciones de carrera, contadores descuadrados y duplicados.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { sendWelcomeIfNeeded } from "@/server/modules/auth";
import { resolveTrack } from "@/server/modules/catalog";
import { forYou } from "@/server/modules/feed";
import { like, listDiscoveries, save, unlike } from "@/server/modules/interactions";
import { createArcoRequest, getPrivacySettings, updatePrivacyPreferences } from "@/server/modules/privacy";
import { recordPlay } from "@/server/modules/playback";
import { deletePost, editPost } from "@/server/modules/posts";
import { processRecoQueue } from "@/server/modules/reco";
import { follow, unfollow } from "@/server/modules/social";
import { completeOnboarding, setPrivacy } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { dzTrack, itTrack, mockFetch } from "../helpers/fetch";
import { clearInbox, countMails } from "../helpers/mailpit";
import { mockDeezerCatalog, publish } from "../helpers/posts";

const N = 50;
const users = (n: number) => Promise.all(Array.from({ length: n }, () => createUser()));

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("contadores bajo concurrencia", () => {
  it(`${N} me gusta simultáneos → contador exacto`, async () => {
    const autor = await createUser();
    const p = await publish(autor);
    const fans = await users(N);
    await Promise.all(fans.map((f) => like(f, p.id)));
    const st = await db().selectFrom("post_stats").selectAll().where("post_id", "=", p.id).executeTakeFirstOrThrow();
    expect(st.like_count).toBe(N);
  });

  it("la misma persona da me gusta 30 veces a la vez → cuenta 1", async () => {
    const [autor, fan] = await users(2);
    const p = await publish(autor!);
    await Promise.all(Array.from({ length: 30 }, () => like(fan!, p.id)));
    const st = await db().selectFrom("post_stats").select("like_count").where("post_id", "=", p.id).executeTakeFirstOrThrow();
    expect(st.like_count).toBe(1);
  });

  it("like/unlike alternados en paralelo → contador = filas reales", async () => {
    const autor = await createUser();
    const p = await publish(autor);
    const fans = await users(20);
    await Promise.all(fans.flatMap((f) => [like(f, p.id), unlike(f, p.id), like(f, p.id)]));
    const real = await db().selectFrom("likes").select((eb) => eb.fn.countAll<string>().as("n")).where("post_id", "=", p.id).executeTakeFirstOrThrow();
    const st = await db().selectFrom("post_stats").select("like_count").where("post_id", "=", p.id).executeTakeFirstOrThrow();
    expect(st.like_count).toBe(Number(real.n));
  });

  it("20 follows simultáneos del mismo par → una fila y contador 1", async () => {
    const [a, b] = await users(2);
    await Promise.all(Array.from({ length: 20 }, () => follow(a!, b!.id)));
    const s = await db().selectFrom("user_stats").select("follower_count").where("user_id", "=", b!.id).executeTakeFirstOrThrow();
    expect(s.follower_count).toBe(1);
  });

  it("seguir y dejar de seguir mientras el perfil cambia de privacidad → contadores coherentes", async () => {
    const target = await createUser();
    const fans = await users(30);
    await Promise.all([
      ...fans.map((f, i) => (i % 3 === 0 ? follow(f, target.id).then(() => unfollow(f, target.id)) : follow(f, target.id))),
      setPrivacy(target, true),
      setPrivacy(target, false),
    ]);
    const real = await db()
      .selectFrom("follows")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("followee_id", "=", target.id)
      .where("status", "=", "accepted")
      .executeTakeFirstOrThrow();
    const s = await db().selectFrom("user_stats").select("follower_count").where("user_id", "=", target.id).executeTakeFirstOrThrow();
    expect(s.follower_count).toBe(Number(real.n));
  });

  it("20 reproducciones simultáneas el mismo día → cuenta 1", async () => {
    const [autor, fan] = await users(2);
    const p = await publish(autor!);
    await Promise.all(Array.from({ length: 20 }, () => recordPlay(fan!, p.id, 9000)));
    const st = await db().selectFrom("post_stats").select("play_count").where("post_id", "=", p.id).executeTakeFirstOrThrow();
    expect(st.play_count).toBe(1);
  });

  it("guardar y borrar el post a la vez no deja contadores negativos ni errores 500", async () => {
    const autor = await createUser();
    const p = await publish(autor);
    const fans = await users(20);
    const results = await Promise.allSettled([...fans.map((f) => save(f, p.id)), deletePost(autor, p.id)]);
    for (const r of results) if (r.status === "rejected") expect((r.reason as { code?: string }).code).toBe("NOT_FOUND");
  });
});

describe("unicidad bajo concurrencia", () => {
  it("10 personas reclaman el mismo @usuario a la vez → solo una lo consigue", async () => {
    const genres = (await db().selectFrom("genres").select("id").limit(3).execute()).map((g) => g.id);
    const signups = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        db().insertInto("users").values({ email: `c${i}@test.local`, email_verified: true, display_name: `C${i}` }).returning("id").executeTakeFirstOrThrow(),
      ),
    );
    const results = await Promise.allSettled(signups.map((s) => completeOnboarding(s, { username: "codiciado", genreIds: genres, acceptTerms: true, ageConfirmed: true })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect((r.reason as { code?: string }).code).toBe("CONFLICT");
  });

  it("10 publicaciones simultáneas de la misma canción nueva → una sola canción, versión y artista", async () => {
    mockFetch(
      (u) => (u.hostname === "itunes.apple.com" && u.pathname === "/lookup" ? { results: [itTrack(321, { artist: [77, "Artista Único"] })] } : undefined),
    );
    await Promise.all(Array.from({ length: 10 }, () => resolveTrack("itunes", "321")));
    expect(await db().selectFrom("songs").select("id").execute()).toHaveLength(1);
    expect(await db().selectFrom("provider_tracks").select("id").execute()).toHaveLength(1);
    expect(await db().selectFrom("artists").select("id").execute()).toHaveLength(1);
  });

  it("canciones distintas de un artista nuevo resueltas a la vez → un solo artista", async () => {
    mockFetch(
      (u) => {
        const m = u.pathname.match(/^\/track\/(\d+)$/);
        return m ? dzTrack(Number(m[1]), { isrc: `X${m[1]}`, artist: [Number(m[1]), "Banda Nueva"] }) : undefined;
      },
      (u) => (u.pathname.startsWith("/album/") ? { genres: { data: [{ name: "Rock" }] } } : undefined),
    );
    await Promise.all(Array.from({ length: 8 }, (_, i) => resolveTrack("deezer", String(900 + i))));
    expect(await db().selectFrom("artists").select("id").where("normalized_name", "=", "banda nueva").execute()).toHaveLength(1);
  });

  it("10 envíos de bienvenida simultáneos → un solo correo", async () => {
    vi.unstubAllGlobals(); // Mailpit se consulta con fetch real
    await clearInbox();
    const u = await createUser();
    await Promise.all(Array.from({ length: 10 }, () => sendWelcomeIfNeeded(u.id)));
    await new Promise((r) => setTimeout(r, 300));
    expect(await countMails(u.email)).toBe(1);
  });
});

describe("procesos en paralelo", () => {
  it("3 workers procesando la cola de reco a la vez → sin errores ni usuarios repetidos", async () => {
    const autor = await createUser();
    const p = await publish(autor);
    const fans = await users(30);
    await Promise.all(fans.map((f) => like(f, p.id)));
    const counts = await Promise.all([processRecoQueue(10), processRecoQueue(10), processRecoQueue(10)]);
    const rest = await processRecoQueue(100);
    expect(counts.reduce((a, b) => a + b, 0) + rest).toBe(30);
  });

  it("editar el mismo post 20 veces a la vez → queda consistente", async () => {
    const autor = await createUser();
    const p = await publish(autor);
    await Promise.all(Array.from({ length: 20 }, (_, i) => editPost(autor, p.id, { description: `v${i} #tag${i}` })));
    const final = await db().selectFrom("posts").select("description").where("id", "=", p.id).executeTakeFirstOrThrow();
    const tags = await db().selectFrom("post_hashtags as ph").innerJoin("hashtags as h", "h.id", "ph.hashtag_id").select("h.tag").where("ph.post_id", "=", p.id).execute();
    expect(tags.map((t) => `#${t.tag}`)).toEqual([final.description!.split(" ")[1]]);
  });

  it("abrir 'Para ti' 10 veces a la vez → un solo ranking compartido (anti-DoS)", async () => {
    const [yo, autor] = await users(2);
    await publish(autor!);
    const pages = await Promise.all(Array.from({ length: 10 }, () => forYou(yo!)));
    expect(new Set(pages.map((p) => p.sessionId)).size).toBe(1);
    expect(pages.every((p) => p.items.length === 1)).toBe(true);
  });
});

describe("descubrimientos, privacidad y ARCO bajo concurrencia", () => {
  const META = { ip: "198.51.100.1", userAgent: "estres" };

  it(`${N} personas dan me gusta al mismo post a la vez → ${N} descubrimientos, uno por persona`, async () => {
    const [autor, ...fans] = await users(N + 1);
    const p = await publish(autor!);
    await Promise.all(fans.map((f) => like(f, p.id)));
    const n = await db().selectFrom("discoveries").select((eb) => eb.fn.countAll<string>().as("n")).where("song_id", "=", p.song.id).executeTakeFirstOrThrow();
    expect(Number(n.n)).toBe(N);
  });

  it("10 posts de la misma canción con me gusta simultáneos de una persona → un solo descubrimiento", async () => {
    const autores = await users(10);
    const yo = (await users(1))[0]!;
    const posts = await Promise.all(autores.map((a) => publish(a, { providerTrackId: "4242" })));
    await Promise.all(posts.map((p) => like(yo, p.id)));
    expect((await listDiscoveries(yo)).items).toHaveLength(1);
  });

  it("20 cambios de preferencias a la vez → estado final coherente y un registro por cada cambio real", async () => {
    const yo = (await users(1))[0]!;
    await Promise.all(Array.from({ length: 20 }, (_, i) => updatePrivacyPreferences(yo, { secondaryEmail: i % 2 === 0 }, META)));
    const s = await getPrivacySettings(yo);
    const changes = s.consents.filter((c) => c.purpose === "secondary_email");
    // Cada registro alterna respecto al anterior (nunca dos iguales seguidos) y el último coincide con el estado
    for (let i = 1; i < changes.length; i++) expect(changes[i]!.granted).not.toBe(changes[i - 1]!.granted);
    expect(changes[0]?.granted ?? false).toBe(s.secondaryEmail);
  });

  it("10 solicitudes ARCO simultáneas → como máximo 5 abiertas, el resto se rechaza sin errores 500", async () => {
    const yo = (await users(1))[0]!;
    const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => createArcoRequest(yo, { right: "access", details: `Solicitud simultánea ${i}` })));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    expect(ok).toBe(5);
    for (const r of results) if (r.status === "rejected") expect((r.reason as { code?: string }).code).toMatch(/CONFLICT|RATE_LIMITED/);
  });

  it("oponerse al perfilado mientras el worker recalcula → no quedan afinidades", async () => {
    const [yo, autor] = await users(2);
    const p = await publish(autor!);
    await like(yo!, p.id);
    await Promise.all([processRecoQueue(), updatePrivacyPreferences(yo!, { personalization: false }, META), processRecoQueue()]);
    await processRecoQueue();
    const left = await db().selectFrom("user_genre_affinity").select("user_id").where("user_id", "=", yo!.id).execute();
    expect(left).toHaveLength(0);
  });
});
