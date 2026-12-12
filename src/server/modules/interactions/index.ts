/**
 * Módulo interactions: me gusta, guardados y "quién dio me gusta".
 * Dueño de: likes, saves. Los contadores los mantiene la BD (post_stats).
 */
import { db } from "../../core/db";
import { rateLimit } from "../../core/rate-limit";
import { decodeCursor, pageSize, toPage, type Page } from "../../core/pagination";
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
  await db().deleteFrom("likes").where("user_id", "=", viewer.id).where("post_id", "=", postId).execute();
}

export async function save(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("interaction", viewer.id);
  await getVisiblePostRef(viewer, postId);
  await db().insertInto("saves").values({ user_id: viewer.id, post_id: postId }).onConflict((oc) => oc.doNothing()).execute();
}

export async function unsave(viewer: Viewer, postId: string): Promise<void> {
  await db().deleteFrom("saves").where("user_id", "=", viewer.id).where("post_id", "=", postId).execute();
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
