/**
 * Módulo moderation: reportes y acciones del staff.
 * Dueño de: reports, moderation_log, users (suspensión y roles), posts (ocultar).
 *
 * Toda acción comprueba la jerarquía con can_moderate_user (Dev > Admin >
 * Usuario) y escribe en moderation_log EN LA MISMA TRANSACCIÓN: si la
 * auditoría falla, la acción no ocurre.
 */
import { z } from "zod";
import { db, withTx, type Tx } from "../../core/db";
import { AppError, fromDbError } from "../../core/errors";
import { decodeCursor, pageSize, toPage, type Page } from "../../core/pagination";
import { securityLog } from "../../core/log";
import { rateLimit } from "../../core/rate-limit";
import { validate } from "../../core/validate";
import { requireStaff, requireViewer, type Role, type Viewer } from "../../core/viewer";
import { revokeUserSessions } from "../auth";
import { mergeArtists as catalogMergeArtists, mergeSongs as catalogMergeSongs } from "../catalog";
import { getVisiblePostRef, hydratePosts, moderationDeletePost, setPostHidden, type PostView } from "../posts";
import { getUserCards, type UserCard } from "../users";

type Action =
  | "hide_post" | "unhide_post" | "delete_post" | "suspend_user" | "reactivate_user"
  | "resolve_report" | "dismiss_report" | "change_role" | "merge_songs" | "merge_artists";

// ───────────────────────── Reportar (cualquier usuario) ─────────────────────────

const reportSchema = z
  .object({
    postId: z.uuid().optional(),
    userId: z.uuid().optional(),
    reason: z.enum(["spam", "offensive", "impersonation"]),
  })
  .refine((d) => Boolean(d.postId) !== Boolean(d.userId), "Reporta un post o un usuario (uno de los dos)");

export async function report(viewer: Viewer, input: z.input<typeof reportSchema>): Promise<void> {
  const v = requireViewer(viewer);
  const d = validate(reportSchema, input);
  await rateLimit("report", v.id);
  if (d.postId) {
    const ref = await getVisiblePostRef(v, d.postId); // solo se reporta lo que se puede ver
    if (ref.authorId === v.id) throw new AppError("VALIDATION", "No puedes reportar tu propia publicación");
  } else {
    if (d.userId === v.id) throw new AppError("VALIDATION", "No puedes reportarte a ti mismo");
    const exists = await db().selectFrom("users").select("id").where("id", "=", d.userId!).where("status", "=", "active").executeTakeFirst();
    if (!exists) throw new AppError("NOT_FOUND", "Usuario no encontrado");
  }
  try {
    await db()
      .insertInto("reports")
      .values({ reporter_id: v.id, target_post_id: d.postId ?? null, target_user_id: d.userId ?? null, reason: d.reason })
      .execute();
  } catch (e) {
    const err = fromDbError(e);
    if (err.code === "CONFLICT") throw new AppError("CONFLICT", "Ya lo reportaste; el equipo lo está revisando");
    throw err;
  }
}

// ───────────────────────── Auditoría ─────────────────────────

async function audit(
  tx: Tx,
  actor: Viewer,
  action: Action,
  target: { postId?: string | null; userId?: string | null; reportId?: string | null; note?: string | null },
): Promise<void> {
  const actorRow = await tx.selectFrom("users").select("username").where("id", "=", actor.id).executeTakeFirstOrThrow();
  const targetRow = target.userId
    ? await tx.selectFrom("users").select("username").where("id", "=", target.userId).executeTakeFirst()
    : undefined;
  await tx
    .insertInto("moderation_log")
    .values({
      actor_id: actor.id,
      actor_username: actorRow.username ?? actor.id,
      action,
      target_post_id: target.postId ?? null,
      target_user_id: target.userId ?? null,
      target_username: targetRow?.username ?? null,
      report_id: target.reportId ?? null,
      note: target.note ?? null,
    })
    .execute();
}

async function assertCanModerate(tx: Tx, actor: Viewer, targetUserId: string): Promise<void> {
  const row = await tx
    .selectNoFrom((eb) => eb.fn<boolean>("can_moderate_user", [eb.val(actor.id), eb.val(targetUserId)]).as("ok"))
    .executeTakeFirst();
  if (!row?.ok) {
    securityLog("warn", "moderation_denied", { actorId: actor.id, targetUserId });
    throw new AppError("FORBIDDEN", "No tienes permiso para moderar a esta persona");
  }
}

async function closeReport(tx: Tx, actor: Viewer, reportId: string | null | undefined, status: "resolved" | "dismissed"): Promise<void> {
  if (!reportId) return;
  await tx
    .updateTable("reports")
    .set({ status, resolved_by: actor.id, resolved_at: new Date() })
    .where("id", "=", reportId)
    .where("status", "=", "pending")
    .execute();
}

async function postAuthor(tx: Tx, postId: string): Promise<string> {
  const p = await tx.selectFrom("posts").select("author_id").where("id", "=", postId).executeTakeFirst();
  if (!p) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  return p.author_id;
}

interface ActionOpts {
  reportId?: string | null;
  note?: string | null;
}

// ───────────────────────── Acciones sobre posts ─────────────────────────

export async function hidePost(staff: Viewer, postId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  await withTx(async (tx) => {
    await assertCanModerate(tx, actor, await postAuthor(tx, postId));
    await setPostHidden(tx, postId, true, actor.id);
    await closeReport(tx, actor, opts.reportId, "resolved");
    await audit(tx, actor, "hide_post", { postId, reportId: opts.reportId, note: opts.note });
  });
}

export async function unhidePost(staff: Viewer, postId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  await withTx(async (tx) => {
    await assertCanModerate(tx, actor, await postAuthor(tx, postId));
    await setPostHidden(tx, postId, false, actor.id);
    await audit(tx, actor, "unhide_post", { postId, note: opts.note });
  });
}

/** Envía el post a la papelera (el autor puede verlo ahí 30 días). */
export async function deletePostAsStaff(staff: Viewer, postId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  await withTx(async (tx) => {
    await assertCanModerate(tx, actor, await postAuthor(tx, postId));
    await moderationDeletePost(tx, postId);
    await closeReport(tx, actor, opts.reportId, "resolved");
    await audit(tx, actor, "delete_post", { postId, reportId: opts.reportId, note: opts.note });
  });
}

// ───────────────────────── Acciones sobre usuarios ─────────────────────────

/** Suspende la cuenta: no puede entrar y sus posts dejan de verse (la BD recalcula). */
export async function suspendUser(staff: Viewer, userId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  await withTx(async (tx) => {
    await assertCanModerate(tx, actor, userId);
    const res = await tx
      .updateTable("users")
      .set({ status: "suspended", suspended_at: new Date(), suspended_by: actor.id })
      .where("id", "=", userId)
      .where("status", "=", "active")
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) throw new AppError("VALIDATION", "La cuenta no está activa");
    await closeReport(tx, actor, opts.reportId, "resolved");
    await audit(tx, actor, "suspend_user", { userId, reportId: opts.reportId, note: opts.note });
  });
  await revokeUserSessions(userId);
}

export async function reactivateUser(staff: Viewer, userId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  await withTx(async (tx) => {
    await assertCanModerate(tx, actor, userId);
    const res = await tx
      .updateTable("users")
      .set({ status: "active", suspended_at: null, suspended_by: null })
      .where("id", "=", userId)
      .where("status", "=", "suspended")
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) throw new AppError("VALIDATION", "La cuenta no está suspendida");
    await audit(tx, actor, "reactivate_user", { userId, note: opts.note });
  });
}

/** Cambiar el rol: solo un Dev (decisión 24). */
export async function changeRole(staff: Viewer, userId: string, role: Role, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  if (actor.role !== "dev") {
    securityLog("warn", "role_change_denied", { actorId: actor.id, targetUserId: userId });
    throw new AppError("FORBIDDEN", "Solo un dev puede cambiar roles");
  }
  const newRole = validate(z.enum(["user", "admin", "dev"]), role);
  await withTx(async (tx) => {
    await assertCanModerate(tx, actor, userId);
    const before = await tx.selectFrom("users").select("role").where("id", "=", userId).executeTakeFirstOrThrow();
    await tx.updateTable("users").set({ role: newRole }).where("id", "=", userId).execute();
    await audit(tx, actor, "change_role", { userId, note: `${before.role} → ${newRole}${opts.note ? `: ${opts.note}` : ""}` });
  });
}

// ───────────────────────── Reportes y catálogo ─────────────────────────

export async function dismissReport(staff: Viewer, reportId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  await withTx(async (tx) => {
    await closeReport(tx, actor, reportId, "dismissed");
    await audit(tx, actor, "dismiss_report", { reportId, note: opts.note });
  });
}

export async function resolveReport(staff: Viewer, reportId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  await withTx(async (tx) => {
    await closeReport(tx, actor, reportId, "resolved");
    await audit(tx, actor, "resolve_report", { reportId, note: opts.note });
  });
}

export async function mergeSongs(staff: Viewer, fromId: string, intoId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  try {
    await withTx(async (tx) => {
      await catalogMergeSongs(tx, fromId, intoId);
      await audit(tx, actor, "merge_songs", { note: `${fromId} → ${intoId}${opts.note ? `: ${opts.note}` : ""}` });
    });
  } catch (e) {
    throw fromDbError(e);
  }
}

export async function mergeArtists(staff: Viewer, fromId: string, intoId: string, opts: ActionOpts = {}): Promise<void> {
  const actor = requireStaff(staff);
  try {
    await withTx(async (tx) => {
      await catalogMergeArtists(tx, fromId, intoId);
      await audit(tx, actor, "merge_artists", { note: `${fromId} → ${intoId}${opts.note ? `: ${opts.note}` : ""}` });
    });
  } catch (e) {
    throw fromDbError(e);
  }
}

// ───────────────────────── Panel del staff ─────────────────────────

export interface ReportItem {
  id: string;
  createdAt: Date;
  reason: "spam" | "offensive" | "impersonation";
  status: "pending" | "resolved" | "dismissed";
  reporter: UserCard | null;
  /** El post reportado (el staff lo puede ver porque está reportado). */
  post: PostView | null;
  user: UserCard | null;
}

export async function listReports(staff: Viewer, opts: { status?: "pending" | "resolved" | "dismissed"; cursor?: string | null; limit?: number } = {}): Promise<Page<ReportItem>> {
  const actor = requireStaff(staff);
  const size = pageSize(opts.limit);
  const c = decodeCursor(opts.cursor);
  const rows = await db()
    .selectFrom("reports")
    .selectAll()
    .where("status", "=", opts.status ?? "pending")
    .$if(Boolean(c), (q) => q.where((eb) => eb.or([eb("created_at", "<", c!.createdAt), eb.and([eb("created_at", "=", c!.createdAt), eb("id", "<", c!.id)])])))
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows.map((r) => ({ ...r, createdAt: r.created_at })), size);
  const [cards, posts] = await Promise.all([
    getUserCards(page.items.flatMap((r) => [r.reporter_id, r.target_user_id].filter((x): x is string => Boolean(x)))),
    hydratePosts(actor, page.items.flatMap((r) => (r.target_post_id ? [r.target_post_id] : []))),
  ]);
  const postById = new Map(posts.map((p) => [p.id, p]));
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      reason: r.reason,
      status: r.status,
      reporter: r.reporter_id ? (cards.get(r.reporter_id) ?? null) : null,
      post: r.target_post_id ? (postById.get(r.target_post_id) ?? null) : null,
      user: r.target_user_id ? (cards.get(r.target_user_id) ?? null) : null,
    })),
  };
}

export interface LogEntry {
  id: number;
  createdAt: Date;
  actorUsername: string;
  action: Action;
  targetUsername: string | null;
  targetPostId: string | null;
  reportId: string | null;
  note: string | null;
}

export async function listModerationLog(staff: Viewer, opts: { limit?: number; beforeId?: number } = {}): Promise<LogEntry[]> {
  requireStaff(staff);
  const rows = await db()
    .selectFrom("moderation_log")
    .selectAll()
    .$if(Boolean(opts.beforeId), (q) => q.where("id", "<", String(opts.beforeId)))
    .orderBy("id", "desc")
    .limit(pageSize(opts.limit))
    .execute();
  return rows.map((r) => ({
    id: Number(r.id),
    createdAt: r.created_at,
    actorUsername: r.actor_username,
    action: r.action,
    targetUsername: r.target_username,
    targetPostId: r.target_post_id,
    reportId: r.report_id,
    note: r.note,
  }));
}
