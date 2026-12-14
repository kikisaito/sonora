/**
 * Módulo comments: comentarios en las publicaciones.
 * Dueño de: comments. La BD decide quién puede comentar (can_view_post) y
 * mantiene el contador (post_stats.comment_count) y las notificaciones.
 */
import { z } from "zod";
import { db } from "../../core/db";
import { AppError } from "../../core/errors";
import { securityLog } from "../../core/log";
import { decodeCursor, pageSize, toPage, UUID_RE, type Page } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import { safeText } from "../../core/text";
import { validate } from "../../core/validate";
import { isStaff, type Viewer } from "../../core/viewer";
import { getVisiblePostRef } from "../posts";
import { getUserCards, type UserCard } from "../users";

export const MAX_COMMENT_LENGTH = 500;

export interface CommentView {
  id: string;
  postId: string;
  body: string;
  author: UserCard;
  createdAt: Date;
  /** Lo puede borrar quien lo escribió o el autor del post. */
  canDelete: boolean;
}

const commentInput = z.object({ body: safeText(MAX_COMMENT_LENGTH, { min: 1, multiline: true, label: "El comentario" }) });
export type CommentInput = z.input<typeof commentInput>;

const validId = (id: string) => {
  if (!UUID_RE.test(id)) throw new AppError("NOT_FOUND", "Publicación no encontrada");
};

/** Comentarios de un post, del más antiguo al más nuevo (si puedes ver el post). */
export async function listComments(viewer: Viewer, postId: string, cursor?: string | null, limit?: number): Promise<Page<CommentView>> {
  validId(postId);
  const post = await getVisiblePostRef(viewer, postId);
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  const rows = await db()
    .selectFrom("comments")
    .select(["id", "author_id", "body", "created_at as createdAt"])
    .where("post_id", "=", postId)
    .$if(Boolean(c), (q) => q.where((eb) => eb.or([eb("created_at", ">", c!.createdAt), eb.and([eb("created_at", "=", c!.createdAt), eb("id", ">", c!.id)])])))
    .orderBy("created_at", "asc")
    .orderBy("id", "asc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const cards = await getUserCards(page.items.map((r) => r.author_id));
  return {
    nextCursor: page.nextCursor,
    // Las cuentas suspendidas o borradas no aparecen (getUserCards solo devuelve activas)
    items: page.items.flatMap((r) =>
      cards.has(r.author_id)
        ? [{ id: r.id, postId, body: r.body, author: cards.get(r.author_id)!, createdAt: r.createdAt, canDelete: r.author_id === viewer.id || post.authorId === viewer.id }]
        : [],
    ),
  };
}

export async function addComment(viewer: Viewer, postId: string, input: CommentInput): Promise<CommentView> {
  validId(postId);
  const { body } = validate(commentInput, input);
  await rateLimit("comment", viewer.id);
  await getVisiblePostRef(viewer, postId);
  const row = await db().insertInto("comments").values({ post_id: postId, author_id: viewer.id, body }).returning(["id", "created_at"]).executeTakeFirstOrThrow();
  const card = (await getUserCards([viewer.id])).get(viewer.id)!;
  return { id: row.id, postId, body, author: card, createdAt: row.created_at, canDelete: true };
}

/** Borra un comentario: quien lo escribió, el autor del post o el staff (con MFA). */
export async function deleteComment(viewer: Viewer, commentId: string): Promise<void> {
  if (!UUID_RE.test(commentId)) throw new AppError("NOT_FOUND", "Comentario no encontrado");
  await rateLimit("comment", viewer.id);
  const row = await db()
    .selectFrom("comments as c")
    .innerJoin("posts as p", "p.id", "c.post_id")
    .select(["c.id", "c.author_id", "p.author_id as post_author"])
    .select((eb) => eb.fn<boolean>("can_moderate_user", [eb.val(viewer.id), eb.ref("c.author_id")]).as("staff_ok"))
    .where("c.id", "=", commentId)
    .executeTakeFirst();
  const allowed = row && (row.author_id === viewer.id || row.post_author === viewer.id || (isStaff(viewer) && row.staff_ok));
  // No se distingue "no existe" de "no puedes": no se revela nada
  if (!row || !allowed) throw new AppError("NOT_FOUND", "Comentario no encontrado");
  await db().deleteFrom("comments").where("id", "=", commentId).execute();
  if (row.author_id !== viewer.id) securityLog("info", "comment_deleted_by_other", { actorId: viewer.id, commentId });
}
