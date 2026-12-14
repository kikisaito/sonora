/**
 * Estrés de carga: datos a escala del MVP y tiempos de respuesta de cada
 * consulta importante. Siembra en SQL (rápido) y mide con el código real.
 *
 * Volumen: 1 000 usuarios · 300 canciones · 10 000 posts · 60 000 me gusta
 *          · 15 000 follows · 20 000 reproducciones.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { db } from "@/server/core/db";
import { explore, following, forYou } from "@/server/modules/feed";
import { listDiscoveries, listMyLikes } from "@/server/modules/interactions";
import {
  exportMyData,
  getPrivacySettings,
  listArcoRequests,
  updatePrivacyPreferences,
} from "@/server/modules/privacy";
import {
  getPost,
  listByAuthor,
  listByHashtag,
  listBySong,
} from "@/server/modules/posts";
import {
  listSuggestions,
  processRecoQueue,
  rankForYou,
} from "@/server/modules/reco";
import { search } from "@/server/modules/search";
import { getProfileById } from "@/server/modules/users";
import type { Viewer } from "@/server/core/viewer";
import { ownerQuery, resetDb } from "../helpers/db";
import { timed } from "../helpers/expect";

const report: { consulta: string; ms: number; limite: number }[] = [];
async function measure<T>(
  name: string,
  limit: number,
  fn: () => Promise<T>,
): Promise<T> {
  // Una vuelta en frío y la medida en caliente
  await fn();
  const { ms, result } = await timed(fn);
  report.push({ consulta: name, ms, limite: limit });
  expect(ms, `${name} tardó ${ms} ms (límite ${limit})`).toBeLessThan(limit);
  return result;
}

let viewer: Viewer;

beforeAll(async () => {
  await resetDb();
  const t = performance.now();
  await sql`
    insert into users (email, email_verified, username, display_name, is_private, onboarding_completed_at)
    select 'u'||i||'@load.test', true, 'user'||i, 'Usuario '||i, i % 10 = 0, now()
      from generate_series(1, 1000) i`.execute(db());
  await sql`
    insert into songs (isrc, title) select 'LOAD'||i, 'Canción número '||i from generate_series(1, 300) i`.execute(
    db(),
  );
  await sql`
    insert into song_genres (song_id, genre_id)
    select s.id, g.id from songs s join genres g on g.id = (abs(hashtext(s.id::text)) % 30) + 1`.execute(
    db(),
  );
  await sql`
    insert into artists (name, normalized_name) select 'Artista '||i, 'artista '||i from generate_series(1, 100) i`.execute(
    db(),
  );
  await sql`
    insert into song_artists (song_id, artist_id)
    select s.id, a.id from (select id, row_number() over () as rn from songs) s
      join (select id, row_number() over () as rn from artists) a on a.rn = (s.rn % 100) + 1`.execute(
    db(),
  );
  await sql`
    insert into posts (author_id, song_id, description, visibility, created_at)
    select u.id, s.id, 'Post '||i||' sobre la canción #tema'||(i % 50),
           (array['public','public','public','followers'])[1 + i % 4]::post_visibility,
           now() - make_interval(hours => i % 1000)
      from generate_series(1, 10000) i
      join (select id, row_number() over () as rn from users) u on u.rn = (i % 1000) + 1
      join (select id, row_number() over () as rn from songs) s on s.rn = (i % 300) + 1`.execute(
    db(),
  );
  await sql`
    insert into hashtags (tag) select 'tema'||i from generate_series(0, 49) i`.execute(
    db(),
  );
  await sql`
    insert into post_hashtags (post_id, hashtag_id)
    select p.id, h.id from posts p join hashtags h on h.tag::text = substring(p.description from '#(tema\\d+)')`.execute(
    db(),
  );
  await sql`
    insert into follows (follower_id, followee_id, status)
    select a.id, b.id, 'pending' from (select id, row_number() over () as rn from users) a
      cross join generate_series(1, 15) k
      join (select id, row_number() over () as rn from users) b on b.rn = ((a.rn * 7 + k) % 1000) + 1
     where a.id <> b.id
    on conflict do nothing`.execute(db());
  // 60 000 me gusta en UNA sentencia disparan 2 triggers por fila (reco y
  // descubrimientos): más que el tiempo máximo por sentencia de la app (5 s).
  // En la app cada me gusta es su propia sentencia; aquí se amplía solo esta.
  await db()
    .transaction()
    .execute(async (tx) => {
      await sql`set local statement_timeout = '180s'`.execute(tx);
      await sql`
      insert into likes (user_id, post_id)
      select u.id, p.id from (select id, row_number() over () as rn from users) u
        cross join generate_series(1, 60) k
        join (select id, row_number() over (order by created_at desc) as rn from posts) p on p.rn = ((u.rn * 13 + k * 101) % 10000) + 1
      on conflict do nothing`.execute(tx);
    });
  await sql`
    insert into plays (user_id, post_id, played_on, first_played_at, listened_ms)
    select u.id, p.id, (now() at time zone 'UTC')::date, now(), 10000 from (select id, row_number() over () as rn from users) u
      cross join generate_series(1, 20) k
      join (select id, row_number() over (order by created_at desc) as rn from posts) p on p.rn = ((u.rn * 17 + k * 37) % 10000) + 1
    on conflict do nothing`.execute(db());
  await sql`
    insert into arco_requests (user_id, right_type, details_encrypted, due_at, created_at)
    select u.id, (array['access','rectification','cancellation','opposition']::arco_right[])[1 + (rn % 4)::int], 'v1:x', now() + make_interval(days => (rn % 40)::int), now()
      from (select id, row_number() over () as rn from users) u`.execute(db());
  await ownerQuery("analyze"); // ANALYZE es de dueño: la app no puede
  const v = await db()
    .selectFrom("users")
    .select(["id", "role"])
    .where("username", "=", "user7")
    .executeTakeFirstOrThrow();
  viewer = { id: v.id, role: v.role, onboarded: true };
  console.log(
    `[carga] datos sembrados en ${Math.round(performance.now() - t)} ms`,
  );
}, 300_000);

afterAll(() => {
  console.table(report);
});

describe("tiempos de respuesta con volumen del MVP", () => {
  it("volumen sembrado", async () => {
    const counts = await sql<{ t: string; n: number }>`
      select 'posts' t, count(*)::int n from posts union all select 'likes', count(*)::int from likes
      union all select 'follows', count(*)::int from follows union all select 'plays', count(*)::int from plays`.execute(
      db(),
    );
    console.table(counts.rows);
    expect(counts.rows.find((r) => r.t === "posts")!.n).toBe(10000);
  });

  it("feeds", async () => {
    const page = await measure("Explorar (1ª página)", 250, () =>
      explore(viewer),
    );
    await measure("Explorar (2ª página, cursor)", 250, () =>
      explore(viewer, { cursor: page.nextCursor }),
    );
    await measure("Explorar por género", 300, () =>
      explore(viewer, { genre: "pop" }),
    );
    await measure("Siguiendo", 400, () => following(viewer));
    await measure("Para ti: ranking (500 candidatos)", 2500, () =>
      rankForYou(viewer),
    );
    const s = await measure(
      "Para ti: reabrir (reutiliza el ranking)",
      3000,
      () => forYou(viewer),
    );
    await measure("Para ti: página siguiente", 250, () =>
      forYou(viewer, { sessionId: s.sessionId, cursor: s.nextCursor }),
    );
  }, 120_000);

  it("listados y detalle", async () => {
    const p = (await explore(viewer)).items[0]!;
    await measure("Detalle de post", 150, () => getPost(viewer, p.id));
    await measure("Posts por autor", 300, () =>
      listByAuthor(viewer, p.author.id),
    );
    await measure("Posts por canción", 300, () =>
      listBySong(viewer, p.song.id),
    );
    await measure("Posts por hashtag", 400, () =>
      listByHashtag(viewer, "tema3"),
    );
    await measure("Mis me gusta", 400, () => listMyLikes(viewer));
    await measure("Perfil", 150, () => getProfileById(viewer, p.author.id));
  }, 120_000);

  it("privacidad y descubrimientos", async () => {
    await measure("Nuevos descubrimientos", 300, () => listDiscoveries(viewer));
    await measure("Preferencias y consentimientos", 100, () =>
      getPrivacySettings(viewer),
    );
    await measure("Exportar mis datos (Acceso)", 1500, () =>
      exportMyData(viewer, { ip: null, userAgent: null }),
    );
    const staff = await db()
      .selectFrom("users")
      .select("id")
      .where("username", "=", "user1")
      .executeTakeFirstOrThrow();
    await ownerQuery(
      `update users set role = 'admin', two_factor_enabled = true where id = '${staff.id}'`,
    );
    await measure("Panel ARCO (1 000 solicitudes)", 200, () =>
      listArcoRequests({
        id: staff.id,
        role: "admin",
        onboarded: true,
        mfa: true,
      }),
    );
    const opuesto = await db()
      .selectFrom("users")
      .select(["id", "role"])
      .where("username", "=", "user8")
      .executeTakeFirstOrThrow();
    const v8 = { id: opuesto.id, role: opuesto.role, onboarded: true };
    await updatePrivacyPreferences(
      v8,
      { personalization: false },
      { ip: null, userAgent: null },
    );
    await measure("Para ti sin personalizar (oposición)", 2500, () =>
      rankForYou(v8),
    );
  }, 120_000);

  it("búsqueda", async () => {
    await measure("Búsqueda global", 600, () =>
      search(viewer, "cancion numero 12"),
    );
    await measure("Búsqueda de usuarios", 300, () =>
      search(viewer, "usuario 99", { types: ["users"] }),
    );
  }, 120_000);

  it("recomendaciones", async () => {
    const { ms } = await timed(() => processRecoQueue(50));
    report.push({
      consulta: "Recalcular 50 usuarios (worker)",
      ms,
      limite: 30000,
    });
    expect(ms).toBeLessThan(30000);
    await measure("Personas que quizá conozcas", 200, () =>
      listSuggestions(viewer),
    );
  }, 120_000);
});
