import { sql } from "kysely";
import { db, withTx, type Tx } from "../../core/db";
import { allowsPersonalization } from "../privacy";

/**
 * Cálculo de recomendaciones de un usuario (lo ejecuta el worker cada pocos
 * minutos para los usuarios de reco_queue). Todo en SQL, en una transacción.
 *
 * Señales y pesos (con decaimiento: una señal pierde ~63 % de peso en 30 días):
 *   género favorito = 3 · guardado = 2.5 · me gusta = 2 · reproducción = 1
 */
const HALF_LIFE_DAYS = 30;

/** Interacciones del usuario con canciones, con su peso ya decaído. */
const signals = (userId: string) => sql`
  select p.song_id, 2.0 * exp(-extract(epoch from now() - l.created_at) / 86400 / ${HALF_LIFE_DAYS}) as w
    from likes l join posts p on p.id = l.post_id where l.user_id = ${userId}
  union all
  select p.song_id, 2.5 * exp(-extract(epoch from now() - s.created_at) / 86400 / ${HALF_LIFE_DAYS})
    from saves s join posts p on p.id = s.post_id where s.user_id = ${userId}
  union all
  select p.song_id, 1.0 * exp(-extract(epoch from now() - pl.first_played_at) / 86400 / ${HALF_LIFE_DAYS})
    from plays pl join posts p on p.id = pl.post_id where pl.user_id = ${userId}`;

async function computeGenreAffinity(tx: Tx, userId: string): Promise<void> {
  await tx.deleteFrom("user_genre_affinity").where("user_id", "=", userId).execute();
  await sql`
    insert into user_genre_affinity (user_id, genre_id, score)
    select ${userId}, genre_id, sum(score)::real from (
      -- cada interacción reparte su peso entre los géneros de la canción
      select sg.genre_id, s.w / gc.n as score
        from (${signals(userId)}) s
        join song_genres sg on sg.song_id = s.song_id
        join (select song_id, count(*) as n from song_genres group by song_id) gc on gc.song_id = s.song_id
      union all
      select genre_id, 3.0 from user_favorite_genres where user_id = ${userId}
    ) t
    group by genre_id`.execute(tx);
}

async function computeArtistAffinity(tx: Tx, userId: string): Promise<void> {
  await tx.deleteFrom("user_artist_affinity").where("user_id", "=", userId).execute();
  await sql`
    insert into user_artist_affinity (user_id, artist_id, score)
    select ${userId}, coalesce(a.merged_into_id, a.id), sum(s.w)::real
      from (${signals(userId)}) s
      join song_artists sa on sa.song_id = s.song_id
      join artists a on a.id = sa.artist_id
     group by coalesce(a.merged_into_id, a.id)`.execute(tx);
}

/** Similitud coseno sobre las canciones con las que interactuó cada uno. Top 50. */
async function computeSimilarity(tx: Tx, userId: string): Promise<void> {
  await tx.deleteFrom("user_similarity").where("user_id", "=", userId).execute();
  await sql`
    -- Solo se leen las interacciones con MIS canciones y las de quienes coinciden
    -- conmigo (antes se recorrían todas las interacciones de todo el mundo).
    with mine as (select song_id from (${signals(userId)}) s group by song_id),
    n_mine as (select count(*)::float as n from mine),
    my_posts as (select id, song_id from posts where song_id in (select song_id from mine)),
    inter_m as (
      select l.user_id, mp.song_id from likes l join my_posts mp on mp.id = l.post_id
      union select s.user_id, mp.song_id from saves s join my_posts mp on mp.id = s.post_id
      union select pl.user_id, mp.song_id from plays pl join my_posts mp on mp.id = pl.post_id),
    overlap as (
      select user_id, count(*)::float as shared from inter_m
       where user_id <> ${userId}
       group by user_id),
    sizes as (
      select user_id, count(distinct song_id)::float as n from (
        select l.user_id, p.song_id from likes l join posts p on p.id = l.post_id where l.user_id in (select user_id from overlap)
        union all select s.user_id, p.song_id from saves s join posts p on p.id = s.post_id where s.user_id in (select user_id from overlap)
        union all select pl.user_id, p.song_id from plays pl join posts p on p.id = pl.post_id where pl.user_id in (select user_id from overlap)
      ) x group by user_id)
    insert into user_similarity (user_id, similar_user_id, score)
    select ${userId}, o.user_id, (o.shared / sqrt(n_mine.n * s.n))::real
      from overlap o
      join sizes s using (user_id)
      cross join n_mine
      join users u on u.id = o.user_id and u.status = 'active'
      -- Quien se opuso al perfilado no se usa para perfilar a nadie
      join privacy_preferences pp on pp.user_id = o.user_id and pp.personalization
     order by 3 desc
     limit 50`.execute(tx);
}

/**
 * "Personas que quizá conozcas": seguidos de mis seguidos, usuarios con
 * gustos parecidos y géneros favoritos en común. Pesos: 3 por persona en
 * común, 5 × similitud, 0.5 por género compartido. Top 30.
 * Los géneros compartidos solo salen de perfiles PÚBLICOS (hallazgo 3).
 */
async function computePymk(tx: Tx, userId: string): Promise<void> {
  await tx.deleteFrom("pymk_suggestions").where("user_id", "=", userId).execute();
  await sql`
    with mutual as (
      select f2.followee_id as uid, count(*) as mutuals
        from follows f1
        join follows f2 on f2.follower_id = f1.followee_id and f2.status = 'accepted'
       where f1.follower_id = ${userId} and f1.status = 'accepted'
       group by f2.followee_id),
    sim as (select similar_user_id as uid, score from user_similarity where user_id = ${userId}),
    genres as (
      select o.user_id as uid, array_agg(o.genre_id order by o.genre_id) as shared
        from user_favorite_genres o
        join user_favorite_genres m on m.genre_id = o.genre_id and m.user_id = ${userId}
        join users u on u.id = o.user_id and not u.is_private
       where o.user_id <> ${userId}
       group by o.user_id),
    candidates as (select uid from mutual union select uid from sim union select uid from genres)
    insert into pymk_suggestions (user_id, suggested_user_id, score, mutual_count, shared_genre_ids)
    select ${userId}, c.uid,
           (3 * coalesce(mu.mutuals, 0) + 5 * coalesce(si.score, 0) + 0.5 * coalesce(cardinality(ge.shared), 0))::real,
           coalesce(mu.mutuals, 0), coalesce(ge.shared, '{}')
      from candidates c
      join users u on u.id = c.uid and u.status = 'active' and u.username is not null
      left join mutual mu on mu.uid = c.uid
      left join sim si on si.uid = c.uid
      left join genres ge on ge.uid = c.uid
     where c.uid <> ${userId}
       and not exists (select 1 from follows f where f.follower_id = ${userId} and f.followee_id = c.uid)
       and not exists (select 1 from pymk_dismissed d where d.user_id = ${userId} and d.suggested_user_id = c.uid)
     order by 3 desc
     limit 30`.execute(tx);
}

/** Recalcula todo lo de un usuario. */
export async function recomputeUser(userId: string): Promise<void> {
  // Oposición (derecho ARCO): sin afinidades, similitud ni sugerencias calculadas.
  // FOR SHARE: si alguien se opone durante el cálculo, su cambio espera a que
  // termine y su trigger borra lo calculado; si ya se opuso, no se calcula nada.
  if (!(await allowsPersonalization(userId))) return;
  await withTx(async (tx) => {
    const pref = await tx.selectFrom("privacy_preferences").select("personalization").where("user_id", "=", userId).forShare().executeTakeFirst();
    if (pref && !pref.personalization) return;
    await computeGenreAffinity(tx, userId);
    await computeArtistAffinity(tx, userId);
    await computeSimilarity(tx, userId);
    await computePymk(tx, userId);
  });
}

/**
 * Procesa la cola: toma hasta `batch` usuarios (sin chocar con otro worker
 * gracias a SKIP LOCKED) y los recalcula. Devuelve cuántos procesó.
 */
export async function processRecoQueue(batch = 100): Promise<number> {
  const users = await withTx(async (tx) => {
    const rows = await sql<{ user_id: string }>`
      delete from reco_queue
       where user_id in (select user_id from reco_queue order by queued_at limit ${batch} for update skip locked)
      returning user_id`.execute(tx);
    return rows.rows.map((r) => r.user_id);
  });
  for (const id of users) {
    try {
      await recomputeUser(id);
    } catch (e) {
      // Se registra y se vuelve a encolar para el siguiente ciclo
      console.error(`[reco] fallo al recalcular ${id}:`, e);
      await db().insertInto("reco_queue").values({ user_id: id }).onConflict((oc) => oc.doNothing()).execute();
    }
  }
  return users.length;
}
