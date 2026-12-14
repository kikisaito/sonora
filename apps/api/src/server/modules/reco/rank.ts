import { rateLimit } from "../../core/rate-limit";
import { sql } from "kysely";
import { db } from "../../core/db";
import type { Viewer } from "../../core/viewer";
import { allowsPersonalization } from "../privacy";
import { getUserCards, type UserCard } from "../users";

/** Ventana de candidatos y de posts ya vistos. */
const CANDIDATE_DAYS = 30;
const SEEN_DAYS = 7;
const FALLBACK_DAYS = 90;
/** Diversidad: máximo de posts del mismo autor en el ranking. */
const MAX_PER_AUTHOR = 3;
/** Último recurso cuando no queda nada nuevo: los posts más recientes que puedo ver. */
const REWIND_LIMIT = 100;

/**
 * Ranking de "Para ti" (DISENO_BD.md A3). Devuelve ids de posts ordenados.
 *
 * Candidatos: posts visibles de los últimos 30 días que no son míos, a los
 * que no di me gusta y que no vi en los últimos 7 días.
 *
 *   puntuación = (1 + 2·género + 2·artista + 3·parecidos + 1.5·sigo + 0.3·popularidad)
 *              × (0.3 + 0.7·frescura)
 *
 * género y artista: afinidad normalizada a 0–1 · parecidos: suma de la
 * similitud de quienes le dieron me gusta · popularidad: ln(1 + likes +
 * reproducciones/5) · frescura: e^(−horas/72).
 * Si hay pocos candidatos, se completa con lo más popular de 90 días. Si aun
 * así no queda nada (ya viste o te gustó todo), vuelve lo más reciente que
 * puedes ver, incluido lo que te gustó: el muro nunca queda vacío si hay posts.
 */
export async function rankForYou(viewer: Viewer, limit = 500): Promise<string[]> {
  // Oposición al perfilado: mismo muro, pero solo por popularidad y frescura
  const p = (await allowsPersonalization(viewer.id)) ? 1 : 0;
  const { rows } = await sql<{ id: string; author_id: string }>`
    with gmax as (select greatest(max(score), 1e-6) as m from user_genre_affinity where user_id = ${viewer.id}),
         amax as (select greatest(max(score), 1e-6) as m from user_artist_affinity where user_id = ${viewer.id}),
    cand as (
      select p.id, p.author_id, p.song_id, p.created_at
        from posts p
       where p.created_at > now() - make_interval(days => ${CANDIDATE_DAYS})
         and p.deleted_at is null
         and p.author_id <> ${viewer.id}
         and not exists (select 1 from likes l where l.user_id = ${viewer.id} and l.post_id = p.id)
         and not exists (select 1 from post_impressions i where i.user_id = ${viewer.id} and i.post_id = p.id
                           and i.last_seen_at > now() - make_interval(days => ${SEEN_DAYS}))
         -- is_discoverable (columna precalculada) ya garantiza que cualquiera lo ve:
         -- can_view_post solo se evalúa para lo no público (antes: para cada post)
         and (p.is_discoverable or can_view_post(${viewer.id}, p.id))
    ),
    -- Cada señal se calcula UNA vez (antes: 5 subconsultas por cada candidato)
    g as (select sg.song_id, sum(ga.score) as s from user_genre_affinity ga
            join song_genres sg on sg.genre_id = ga.genre_id
           where ga.user_id = ${viewer.id} group by sg.song_id),
    ar as (select sa.song_id, sum(aa.score) as s from user_artist_affinity aa
             join song_artists sa on sa.artist_id = aa.artist_id
            where aa.user_id = ${viewer.id} group by sa.song_id),
    simlikes as (select l.post_id, sum(us.score) as s from user_similarity us
                   join likes l on l.user_id = us.similar_user_id
                  where us.user_id = ${viewer.id} group by l.post_id),
    fol as (select followee_id from follows where follower_id = ${viewer.id} and status = 'accepted'),
    scored as (
      select c.id, c.author_id,
        (1
         + ${p} * 2 * coalesce(g.s, 0) / (select m from gmax)
         + ${p} * 2 * least(coalesce(ar.s, 0) / (select m from amax), 1)
         + ${p} * 3 * coalesce(sl.s, 0)
         + ${p} * 1.5 * (f.followee_id is not null)::int
         + 0.3 * ln(1 + st.like_count + st.play_count / 5.0)
        ) * (0.3 + 0.7 * exp(-extract(epoch from now() - c.created_at) / 3600 / 72)) as score
        from cand c
        join post_stats st on st.post_id = c.id
        left join g on g.song_id = c.song_id
        left join ar on ar.song_id = c.song_id
        left join simlikes sl on sl.post_id = c.id
        left join fol f on f.followee_id = c.author_id
    )
    select id, author_id from scored order by score desc, id desc limit ${limit * 2}`.execute(db());

  // Diversidad: como mucho MAX_PER_AUTHOR posts de cada autor
  const perAuthor = new Map<string, number>();
  const ranked: string[] = [];
  for (const r of rows) {
    const n = perAuthor.get(r.author_id) ?? 0;
    if (n >= MAX_PER_AUTHOR) continue;
    perAuthor.set(r.author_id, n + 1);
    ranked.push(r.id);
    if (ranked.length === limit) break;
  }

  if (ranked.length < 50) {
    // Poco contenido (app nueva): lo popular de los últimos 90 días
    const fallback = await db()
      .selectFrom("posts as p")
      .innerJoin("post_stats as s", "s.post_id", "p.id")
      .select("p.id")
      .where("p.is_discoverable", "=", true)
      .where("p.author_id", "<>", viewer.id)
      .where("p.created_at", ">", new Date(Date.now() - FALLBACK_DAYS * 86_400_000))
      // Lo que ya me gustó no se repite; lo ya visto sí puede volver (mejor que un feed vacío)
      .where((eb) => eb.not(eb.exists(eb.selectFrom("likes as l").select("l.post_id").where("l.user_id", "=", viewer.id).whereRef("l.post_id", "=", "p.id"))))
      .$if(ranked.length > 0, (q) => q.where("p.id", "not in", ranked))
      .orderBy(sql`s.like_count + s.play_count / 5.0`, "desc")
      .orderBy("p.created_at", "desc")
      .limit(limit - ranked.length)
      .execute();
    ranked.push(...fallback.map((f) => f.id));
  }

  if (ranked.length === 0) {
    // Último recurso: ya viste o te gustó todo lo de otras personas. Antes que
    // un muro vacío, lo más reciente que puedes ver (aunque ya te gustara).
    const rewind = await db()
      .selectFrom("posts as p")
      .select("p.id")
      .where("p.deleted_at", "is", null)
      .where("p.author_id", "<>", viewer.id)
      .where((eb) => eb.or([eb("p.is_discoverable", "=", true), eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("p.id")])]))
      .orderBy("p.created_at", "desc")
      .orderBy("p.id", "desc")
      .limit(Math.min(limit, REWIND_LIMIT))
      .execute();
    ranked.push(...rewind.map((r) => r.id));
  }
  return ranked;
}

// ───────────────────────── Personas que quizá conozcas ─────────────────────────

export interface Suggestion {
  user: UserCard;
  mutualCount: number;
  sharedGenres: { id: number; name: string }[];
}

export async function listSuggestions(viewer: Viewer, limit = 20): Promise<Suggestion[]> {
  const rows = await db()
    .selectFrom("pymk_suggestions as s")
    .select(["s.suggested_user_id", "s.mutual_count", "s.shared_genre_ids"])
    .where("s.user_id", "=", viewer.id)
    // Lo que cambió desde el último cálculo
    .where((eb) =>
      eb.not(eb.exists(eb.selectFrom("follows as f").select("f.followee_id").where("f.follower_id", "=", viewer.id).whereRef("f.followee_id", "=", "s.suggested_user_id"))),
    )
    .where((eb) =>
      eb.not(eb.exists(eb.selectFrom("pymk_dismissed as d").select("d.user_id").where("d.user_id", "=", viewer.id).whereRef("d.suggested_user_id", "=", "s.suggested_user_id"))),
    )
    .orderBy("s.score", "desc")
    .limit(limit)
    .execute();
  const cards = await getUserCards(rows.map((r) => r.suggested_user_id));
  const genreIds = [...new Set(rows.flatMap((r) => r.shared_genre_ids))];
  const genres = genreIds.length ? await db().selectFrom("genres").select(["id", "name"]).where("id", "in", genreIds).execute() : [];
  const gName = new Map(genres.map((g) => [g.id, g.name]));
  return rows.flatMap((r) =>
    cards.has(r.suggested_user_id)
      ? [
          {
            user: cards.get(r.suggested_user_id)!,
            mutualCount: r.mutual_count,
            sharedGenres: r.shared_genre_ids.flatMap((id) => (gName.has(id) ? [{ id, name: gName.get(id)! }] : [])),
          },
        ]
      : [],
  );
}

export async function dismissSuggestion(viewer: Viewer, userId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  await db().insertInto("pymk_dismissed").values({ user_id: viewer.id, suggested_user_id: userId }).onConflict((oc) => oc.doNothing()).execute();
  await db().deleteFrom("pymk_suggestions").where("user_id", "=", viewer.id).where("suggested_user_id", "=", userId).execute();
}
