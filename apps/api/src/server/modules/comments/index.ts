/**
 * Módulo comments: comentarios en las publicaciones.
 * Dueño de: comments. La BD decide quién puede comentar (can_view_post) y
 * mantiene el contador (post_stats.comment_count) y las notificaciones.
 */
import { z } from "zod";
import { db, withTx } from "../../core/db";
import { AppError, fromDbError } from "../../core/errors";
import { securityLog } from "../../core/log";
import { decodeCursor, pageSize, toPage, UUID_RE, type Page } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import { safeText } from "../../core/text";
import { validate } from "../../core/validate";
import { isStaff, type Viewer } from "../../core/viewer";
import { extractMentions, getVisiblePostRef } from "../posts";
import { mutualsAmong } from "../social";
import { getUserCards, type UserCard } from "../users";
import { awardBadges } from "../badges";
import { resolveGif, storedGifView } from "../gifs";

export const MAX_COMMENT_LENGTH = 500;

export interface CommentMention {
  start: number;
  length: number;
  userId: string;
  /** @usuario actual (si cambia de nombre, el enlace sigue funcionando). */
  username: string;
}

/** Menciones de varios comentarios, con el @usuario actual. */
async function mentionsOf(commentIds: string[]): Promise<Map<string, CommentMention[]>> {
  const map = new Map<string, CommentMention[]>();
  if (!commentIds.length) return map;
  const rows = await db()
    .selectFrom("comment_mentions as m")
    .innerJoin("users as u", "u.id", "m.mentioned_user_id")
    .select(["m.comment_id", "m.start_offset", "m.length", "u.id", "u.username"])
    .where("m.comment_id", "in", commentIds)
    .where("u.status", "=", "active")
    .orderBy("m.start_offset")
    .execute();
  for (const r of rows) {
    if (!r.username) continue;
    map.set(r.comment_id, [...(map.get(r.comment_id) ?? []), { start: r.start_offset, length: r.length, userId: r.id, username: r.username }]);
  }
  return map;
}

export interface CommentView {
  id: string;
  postId: string;
  body: string;
  /** Comentario al que responde (un solo nivel), o null. */
  parentId: string | null;
  /** GIF de GIPHY del comentario, si lo hay. */
  gif: { id: string; url: string; width: number; height: number } | null;
  /** Menciones enlazadas (solo a personas que se siguen mutuamente con quien comenta). */
  mentions: CommentMention[];
  author: UserCard;
  createdAt: Date;
  /** Lo puede borrar quien lo escribió o el autor del post. */
  canDelete: boolean;
  /** «Me gusta» (una nota musical) y si quien mira ya lo dio. */
  likes: number;
  likedByMe: boolean;
}

// Texto, GIF o los dos: al menos uno
const commentInput = z
  .object({
    body: safeText(MAX_COMMENT_LENGTH, { multiline: true, label: "El comentario" }).default(""),
    gifId: z.string().regex(/^[A-Za-z0-9]{1,40}$/, "GIF no válido").nullish(),
    /** Responder a este comentario (del mismo post). */
    parentId: z.string().regex(UUID_RE, "Comentario no válido").nullish(),
  })
  .refine((c) => c.body.length > 0 || Boolean(c.gifId), { message: "Escribe algo o elige un GIF", path: ["body"] });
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
    .select(["id", "author_id", "body", "created_at as createdAt", "gif_id", "gif_url", "gif_width", "gif_height", "parent_id", "like_count"])
    .where("post_id", "=", postId)
    .$if(Boolean(c), (q) => q.where((eb) => eb.or([eb("created_at", ">", c!.createdAt), eb.and([eb("created_at", "=", c!.createdAt), eb("id", ">", c!.id)])])))
    .orderBy("created_at", "asc")
    .orderBy("id", "asc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const ids = page.items.map((r) => r.id);
  const [cards, mentions, mine] = await Promise.all([
    getUserCards(page.items.map((r) => r.author_id)),
    mentionsOf(ids),
    ids.length
      ? db().selectFrom("comment_likes").select("comment_id").where("user_id", "=", viewer.id).where("comment_id", "in", ids).execute()
      : Promise.resolve([]),
  ]);
  const liked = new Set(mine.map((m) => m.comment_id));
  return {
    nextCursor: page.nextCursor,
    // Las cuentas suspendidas o borradas no aparecen (getUserCards solo devuelve activas)
    items: page.items.flatMap((r) =>
      cards.has(r.author_id)
        ? [{ id: r.id, postId, body: r.body, parentId: r.parent_id, gif: storedGifView(r), mentions: mentions.get(r.id) ?? [], author: cards.get(r.author_id)!, createdAt: r.createdAt, canDelete: r.author_id === viewer.id || post.authorId === viewer.id, likes: r.like_count, likedByMe: liked.has(r.id) }]
        : [],
    ),
  };
}

export async function addComment(viewer: Viewer, postId: string, input: CommentInput): Promise<CommentView> {
  validId(postId);
  const { body, gifId, parentId } = validate(commentInput, input);
  await rateLimit("comment", viewer.id);
  await getVisiblePostRef(viewer, postId);
  const gif = gifId ? await resolveGif(gifId) : null;
  // @menciones: solo a quien se sigue mutuamente con quien comenta; las demás quedan como texto
  const parsed = extractMentions(body);
  const users = parsed.length
    ? await db().selectFrom("users").select(["id", "username"]).where("username", "in", [...new Set(parsed.map((m) => m.username))]).where("status", "=", "active").execute()
    : [];
  const mutuals = await mutualsAmong(viewer.id, users.map((u) => u.id));
  const byName = new Map(users.filter((u) => mutuals.has(u.id)).map((u) => [u.username!.toString(), u.id]));
  const mentions: CommentMention[] = parsed.flatMap((m) => (byName.has(m.username) ? [{ start: m.start, length: m.length, userId: byName.get(m.username)!, username: m.username }] : []));
  const row = await withTx(async (tx) => {
    const c = await tx
      .insertInto("comments")
      .values({ post_id: postId, author_id: viewer.id, body, parent_id: parentId ?? null, ...gif })
      .returning(["id", "created_at"])
      .executeTakeFirstOrThrow();
    if (mentions.length) {
      await tx
        .insertInto("comment_mentions")
        .values(mentions.map((m) => ({ comment_id: c.id, start_offset: m.start, length: m.length, mentioned_user_id: m.userId })))
        .execute();
    }
    return c;
  }).catch((e) => {
    throw fromDbError(e);
  });
  await awardBadges(viewer.id);
  const card = (await getUserCards([viewer.id])).get(viewer.id)!;
  return { id: row.id, postId, body, parentId: parentId ?? null, gif: gif && storedGifView(gif), mentions, author: card, createdAt: row.created_at, canDelete: true, likes: 0, likedByMe: false };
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
  const allowed = row && (row.author_id === viewer.id || row.post_author === viewer.id || (isStaff(viewer) && Boolean(viewer.mfa) && row.staff_ok));
  // No se distingue "no existe" de "no puedes": no se revela nada
  if (!row || !allowed) throw new AppError("NOT_FOUND", "Comentario no encontrado");
  await db().deleteFrom("comments").where("id", "=", commentId).execute();
  if (row.author_id !== viewer.id) securityLog("info", "comment_deleted_by_other", { actorId: viewer.id, commentId });
}

/**
 * «Me gusta» en un comentario (una nota musical). Solo si puedes ver la
 * publicación (lo exige la BD). El aviso al autor y el contador los llevan los
 * triggers. Idempotente: dar dos veces o quitar uno que no estaba no falla.
 */
export async function likeComment(viewer: Viewer, commentId: string, liked: boolean): Promise<{ likes: number; likedByMe: boolean }> {
  if (!UUID_RE.test(commentId)) throw new AppError("NOT_FOUND", "Comentario no encontrado");
  await rateLimit("comment.like", viewer.id);
  try {
    if (liked) {
      await db().insertInto("comment_likes").values({ comment_id: commentId, user_id: viewer.id }).onConflict((oc) => oc.doNothing()).execute();
    } else {
      await db().deleteFrom("comment_likes").where("comment_id", "=", commentId).where("user_id", "=", viewer.id).execute();
    }
  } catch (e) {
    const err = fromDbError(e);
    // Llave foránea (no existe) o sin permiso de ver el post: la misma respuesta
    if (err.code !== "FORBIDDEN") throw new AppError("NOT_FOUND", "Comentario no encontrado");
    throw err;
  }
  const row = await db()
    .selectFrom("comments as c")
    .select(["c.like_count", "c.post_id"])
    .where("c.id", "=", commentId)
    .executeTakeFirst();
  // Que el contador no revele un comentario de un post que no puedes ver
  if (!row) throw new AppError("NOT_FOUND", "Comentario no encontrado");
  await getVisiblePostRef(viewer, row.post_id);
  return { likes: row.like_count, likedByMe: liked };
}
