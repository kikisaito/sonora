/**
 * Módulo interactions: me gusta, guardados, reposts, "quién dio me gusta" y nuevos descubrimientos.
 * Dueño de: likes, saves, reposts, discoveries. Los contadores los mantiene la BD (post_stats);
 * los descubrimientos los crea la BD al dar me gusta (trigger likes_record_discovery).
 */
import { db } from "../../core/db";
import { rateLimit } from "../../core/rate-limit";
import { AppError } from "../../core/errors";
import { decodeCursor, pageSize, toPage, UUID_RE, type Page } from "../../core/pagination";
import type { Viewer } from "../../core/viewer";
import { getVisiblePostRef, hydratePosts, type PostView } from "../posts";
import { getUserCards, type UserCard } from "../users";

export async function like(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  await getVisiblePostRef(viewer, postId);
  await db().insertInto("likes").values({ user_id: viewer.id, post_id: postId }).onConflict((oc) => oc.doNothing()).execute();
}

/** Quitar un me gusta siempre está permitido, aunque ya no pueda ver el post. */
export async function unlike(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  await db().deleteFrom("likes").where("user_id", "=", viewer.id).where("post_id", "=", postId).execute();
}

export async function save(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  await getVisiblePostRef(viewer, postId);
  await db().insertInto("saves").values({ user_id: viewer.id, post_id: postId }).onConflict((oc) => oc.doNothing()).execute();
}

export async function unsave(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  await db().deleteFrom("saves").where("user_id", "=", viewer.id).where("post_id", "=", postId).execute();
}

/**
 * Compartir en el perfil (pestaña «Reposts»). La BD exige que sea una
 * publicación descubrible de otra persona (trigger reposts_rules): un repost no
 * puede sacar a la luz algo de seguidores, de «Solo yo» o de una cuenta privada.
 */
export async function repost(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  await getVisiblePostRef(viewer, postId);
  await db().insertInto("reposts").values({ user_id: viewer.id, post_id: postId }).onConflict((oc) => oc.doNothing()).execute();
}

/** Quitar un repost siempre está permitido, aunque el post ya no se pueda ver. */
export async function unrepost(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  if (!UUID_RE.test(postId)) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  await db().deleteFrom("reposts").where("user_id", "=", viewer.id).where("post_id", "=", postId).execute();
}

/** Quién dio me gusta a un post (si puedo ver el post). */
export async function listLikers(viewer: Viewer, postId: string, cursor?: string | null, limit?: number): Promise<Page<UserCard & { createdAt: Date }>> {
  await getVisiblePostRef(viewer, postId);
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  const rows = await db()
    .selectFrom("likes")
    .select(["user_id as id", "created_at as createdAt"])
    .where("post_id", "=", postId)
    .$if(Boolean(c), (q) =>
      q.where((eb) => eb.or([eb("created_at", "<", c!.createdAt), eb.and([eb("created_at", "=", c!.createdAt), eb("user_id", "<", c!.id)])])),
    )
    .orderBy("created_at", "desc")
    .orderBy("user_id", "desc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const cards = await getUserCards(page.items.map((r) => r.id));
  return { nextCursor: page.nextCursor, items: page.items.flatMap((r) => (cards.has(r.id) ? [{ ...cards.get(r.id)!, createdAt: r.createdAt }] : [])) };
}

/** Un elemento de "Mis me gusta" / "Guardados": el post o el aviso "no disponible" (decisión 18). */
export type CollectionItem = { postId: string; createdAt: Date } & ({ available: true; post: PostView } | { available: false });

async function listCollection(viewer: Viewer, table: "likes" | "saves", cursor?: string | null, limit?: number): Promise<Page<CollectionItem>> {
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  // La tabla sale de dos literales fijos, nunca de texto construido (auditoría SQL).
  // likes y saves tienen las mismas columnas, así que comparten el tipo de la consulta.
  const likesFrom = () => db().selectFrom("likes as x");
  const from = table === "likes" ? likesFrom() : (db().selectFrom("saves as x") as unknown as ReturnType<typeof likesFrom>);
  const rows = await from
    .innerJoin("posts as p", "p.id", "x.post_id")
    .select(["x.post_id as id", "x.created_at as createdAt"])
    .select((eb) => eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("p.id")]).as("visible"))
    .where("x.user_id", "=", viewer.id)
    .where("p.deleted_at", "is", null) // los borrados por el autor desaparecen
    .$if(Boolean(c), (q) =>
      q.where((eb) => eb.or([eb("x.created_at", "<", c!.createdAt), eb.and([eb("x.created_at", "=", c!.createdAt), eb("x.post_id", "<", c!.id)])])),
    )
    .orderBy("x.created_at", "desc")
    .orderBy("x.post_id", "desc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const posts = await hydratePosts(viewer, page.items.filter((r) => r.visible).map((r) => r.id));
  const byId = new Map(posts.map((p) => [p.id, p]));
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((r) =>
      r.visible && byId.has(r.id)
        ? { postId: r.id, createdAt: r.createdAt, available: true as const, post: byId.get(r.id)! }
        : { postId: r.id, createdAt: r.createdAt, available: false as const },
    ),
  };
}

export const listMyLikes = (viewer: Viewer, cursor?: string | null, limit?: number) => listCollection(viewer, "likes", cursor, limit);
export const listMySaves = (viewer: Viewer, cursor?: string | null, limit?: number) => listCollection(viewer, "saves", cursor, limit);

// ───────────────────────── Nuevos descubrimientos ─────────────────────────

/**
 * Una canción que te gustó en la publicación de otra persona. La BD la guarda
 * una sola vez al dar me gusta (trigger `likes_record_discovery`) y la conserva
 * aunque el post se borre o se quite el me gusta.
 */
export interface Discovery {
  song: { id: string; title: string; albumTitle: string | null; coverUrl: string | null; artists: string[] };
  discoveredAt: Date;
  /** Quién la compartió, si su cuenta sigue activa. */
  from: UserCard | null;
  /** La publicación de origen, si todavía la puedes ver (para escucharla). */
  post: PostView | null;
}

export async function listDiscoveries(viewer: Viewer, cursor?: string | null, limit?: number): Promise<Page<Discovery>> {
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  // Usa el índice discoveries_user_recent (user_id, discovered_at DESC, song_id DESC)
  const rows = await db()
    .selectFrom("discoveries as d")
    .innerJoin("songs as s", "s.id", "d.song_id")
    .select([
      "d.song_id as id",
      "d.discovered_at as createdAt",
      "d.from_post_id",
      "d.from_user_id",
      "s.title",
      "s.album_title",
      "s.cover_url",
    ])
    .select((eb) =>
      eb
        .case()
        .when("d.from_post_id", "is", null)
        .then(false)
        .else(eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("d.from_post_id")]))
        .end()
        .as("post_visible"),
    )
    .where("d.user_id", "=", viewer.id)
    .$if(Boolean(c), (q) =>
      q.where((eb) => eb.or([eb("d.discovered_at", "<", c!.createdAt), eb.and([eb("d.discovered_at", "=", c!.createdAt), eb("d.song_id", "<", c!.id)])])),
    )
    .orderBy("d.discovered_at", "desc")
    .orderBy("d.song_id", "desc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const [artists, cards, posts] = await Promise.all([
    artistNames(page.items.map((r) => r.id)),
    getUserCards(page.items.flatMap((r) => (r.from_user_id ? [r.from_user_id] : []))),
    hydratePosts(viewer, page.items.flatMap((r) => (r.post_visible && r.from_post_id ? [r.from_post_id] : []))),
  ]);
  const postById = new Map(posts.map((p) => [p.id, p]));
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((r) => ({
      song: { id: r.id, title: r.title, albumTitle: r.album_title, coverUrl: r.cover_url, artists: artists.get(r.id) ?? [] },
      discoveredAt: r.createdAt,
      from: (r.from_user_id && cards.get(r.from_user_id)) || null,
      post: (r.from_post_id && postById.get(r.from_post_id)) || null,
    })),
  };
}

/** Quitar una canción de "Nuevos descubrimientos". */
export async function forgetDiscovery(viewer: Viewer, songId: string): Promise<void> {
  if (!UUID_RE.test(songId)) throw new AppError("NOT_FOUND", "Canción no encontrada");
  await rateLimit("interaction", viewer.id);
  await db().deleteFrom("discoveries").where("user_id", "=", viewer.id).where("song_id", "=", songId).execute();
}

async function artistNames(songIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!songIds.length) return out;
  const rows = await db()
    .selectFrom("song_artists as sa")
    .innerJoin("artists as a", "a.id", "sa.artist_id")
    .select(["sa.song_id", "a.name"])
    .where("sa.song_id", "in", songIds)
    .orderBy("sa.song_id")
    .orderBy("sa.position")
    .execute();
  for (const r of rows) out.set(r.song_id, [...(out.get(r.song_id) ?? []), r.name]);
  return out;
}
