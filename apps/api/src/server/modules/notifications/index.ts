/**
 * Módulo notifications: lo que pasa con tu cuenta y tus publicaciones.
 * Dueño de: notifications. Las crea la BD con triggers (follows, likes, saves,
 * comments, post_mentions); aquí solo se leen, se marcan como leídas y se purgan.
 */
import { inBatches } from "../../core/batch";
import { sql } from "kysely";
import { db } from "../../core/db";
import { decodeCursor, pageSize, toPage, type Page } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import type { Viewer } from "../../core/viewer";
import { badgeLabel } from "../badges";
import { getUserCards, type UserCard } from "../users";

/** "reply": alguien respondió a tu comentario (en la BD es un "comment" cuyo comentario responde a uno tuyo). */
export type NotificationKind = "follow" | "follow_request" | "follow_accepted" | "like" | "save" | "comment" | "reply" | "mention" | "comment_mention" | "comment_like" | "repost" | "badge" | "staff_invite";

export interface NotificationView {
  id: string;
  kind: NotificationKind;
  /** Quién lo hizo; null en las de Sonora (insignias). */
  actor: UserCard | null;
  /** Insignia ganada u otorgada (solo kind "badge"). */
  badge: { id: string; label: string; art: string } | null;
  /** Publicación relacionada (me gusta, guardado, comentario, mención). */
  post: { id: string; title: string; coverUrl: string | null } | null;
  /** Texto del comentario (recortado). */
  comment: string | null;
  createdAt: Date;
  read: boolean;
}

/** Retención: las notificaciones de más de 90 días se borran. */
export const NOTIFICATION_RETENTION_DAYS = 90;

export async function listNotifications(viewer: Viewer, cursor?: string | null, limit?: number): Promise<Page<NotificationView>> {
  await rateLimit("feed", viewer.id);
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  const rows = await db()
    .selectFrom("notifications as n")
    .leftJoin("posts as p", "p.id", "n.post_id")
    .leftJoin("songs as s", "s.id", "p.song_id")
    .leftJoin("comments as cm", "cm.id", "n.comment_id")
    .leftJoin("comments as parent", "parent.id", "cm.parent_id")
    .leftJoin("user_badge_art as ba", (j) => j.onRef("ba.user_id", "=", "n.user_id").onRef("ba.badge", "=", "n.badge"))
    .select(["n.id", "n.kind", "n.actor_id", "n.post_id", "n.comment_id", "n.created_at as createdAt", "n.read_at", "s.title", "s.cover_url", "cm.body", "parent.author_id as parent_author", "n.badge", "ba.art"])
    .where("n.user_id", "=", viewer.id)
    // Una mención en un post que ya no puedo ver deja de mostrarse
    .where((eb) => eb.or([eb("n.post_id", "is", null), eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("n.post_id")])]))
    .$if(Boolean(c), (q) => q.where((eb) => eb.or([eb("n.created_at", "<", c!.createdAt), eb.and([eb("n.created_at", "=", c!.createdAt), eb("n.id", "<", c!.id)])])))
    .orderBy("n.created_at", "desc")
    .orderBy("n.id", "desc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const cards = await getUserCards(page.items.flatMap((r) => (r.actor_id ? [r.actor_id] : [])));
  return {
    nextCursor: page.nextCursor,
    // Las de cuentas suspendidas o borradas no se muestran
    items: page.items.flatMap((r) => {
      const badge = r.badge ? badgeLabel(r.badge, r.art) : null;
      // Sin actor solo las de insignia (y solo si la insignia existe)
      const ok = r.actor_id ? cards.has(r.actor_id) : Boolean(badge);
      return ok
        ? [
            {
              id: r.id,
              kind:
                r.kind === "comment" && r.parent_author === viewer.id
                  ? ("reply" as const)
                  : r.kind === "mention" && r.comment_id
                    ? ("comment_mention" as const)
                    : (r.kind as NotificationKind),
              actor: r.actor_id ? cards.get(r.actor_id)! : null,
              badge,
              post: r.post_id ? { id: r.post_id, title: r.title ?? "", coverUrl: r.cover_url } : null,
              comment: r.body ? (r.body.length > 140 ? `${r.body.slice(0, 139)}…` : r.body) : null,
              createdAt: r.createdAt,
              read: r.read_at !== null,
            },
          ]
        : [];
    }),
  };
}

/** Número de notificaciones sin leer (usa el índice parcial notifications_unread). */
export async function unreadCount(viewer: Viewer): Promise<{ unread: number }> {
  const r = await db()
    .selectFrom("notifications as n")
    .leftJoin("users as a", "a.id", "n.actor_id")
    .select((eb) => eb.fn.countAll<string>().as("n"))
    .where("n.user_id", "=", viewer.id)
    .where("n.read_at", "is", null)
    // Las de insignia no tienen actor
    .where((eb) => eb.or([eb("a.status", "=", "active"), eb("n.actor_id", "is", null)]))
    .executeTakeFirstOrThrow();
  return { unread: Math.min(Number(r.n), 99) };
}

export async function markAllRead(viewer: Viewer): Promise<{ ok: true }> {
  await rateLimit("interaction", viewer.id);
  await db().updateTable("notifications").set({ read_at: sql`now()` }).where("user_id", "=", viewer.id).where("read_at", "is", null).execute();
  return { ok: true };
}

/** Worker, diario: borra las notificaciones antiguas. */
export async function purgeOldNotifications(): Promise<number> {
  // Por tandas (y con su índice por fecha): es de las tablas que más crecen
  return inBatches(async (n) => {
    const r = await db()
      .deleteFrom("notifications")
      .where("id", "in", (eb) =>
        eb.selectFrom("notifications").select("id").where("created_at", "<", sql<Date>`now() - make_interval(days => ${NOTIFICATION_RETENTION_DAYS})`).limit(n),
      )
      .executeTakeFirst();
    return Number(r.numDeletedRows);
  }, { batch: 5000 });
}
