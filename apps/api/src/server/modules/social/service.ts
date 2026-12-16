import { sql } from "kysely";
import { db, type Tx } from "../../core/db";
import { AppError, fromDbError } from "../../core/errors";
import { decodeCursor, pageSize, toPage, type Page } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import { safeText } from "../../core/text";
import { validate } from "../../core/validate";
import type { Viewer } from "../../core/viewer";
import { getUserCards, type UserCard } from "../users";

export type FollowState = "none" | "pending" | "accepted";

// ───────────────────────── Seguir ─────────────────────────

/** Sigue a un usuario. La BD decide: aceptado si es público, pendiente si es privado. */
export async function follow(viewer: Viewer, targetId: string): Promise<FollowState> {
  if (targetId === viewer.id) throw new AppError("VALIDATION", "No puedes seguirte a ti mismo");
  await rateLimit("follow", viewer.id);
  try {
    const row = await db()
      .insertInto("follows")
      .values({ follower_id: viewer.id, followee_id: targetId, status: "pending" })
      .onConflict((oc) => oc.columns(["follower_id", "followee_id"]).doNothing())
      .returning("status")
      .executeTakeFirst();
    if (row) return row.status;
    const existing = await db()
      .selectFrom("follows")
      .select("status")
      .where("follower_id", "=", viewer.id)
      .where("followee_id", "=", targetId)
      .executeTakeFirstOrThrow();
    return existing.status;
  } catch (e) {
    throw fromDbError(e);
  }
}

/** Deja de seguir (o cancela la solicitud pendiente). La BD saca al usuario de los grupos. */
export async function unfollow(viewer: Viewer, targetId: string): Promise<void> {
  await rateLimit("follow", viewer.id);
  await db().deleteFrom("follows").where("follower_id", "=", viewer.id).where("followee_id", "=", targetId).execute();
}

/** Quita a alguien de mis seguidores. */
export async function removeFollower(viewer: Viewer, followerId: string): Promise<void> {
  await rateLimit("follow", viewer.id);
  await db().deleteFrom("follows").where("follower_id", "=", followerId).where("followee_id", "=", viewer.id).execute();
}

// ───────────────────────── Solicitudes ─────────────────────────

export interface FollowRequest {
  user: UserCard;
  createdAt: Date;
  id: string;
}

export async function listFollowRequests(viewer: Viewer, cursor?: string | null, limit?: number): Promise<Page<FollowRequest>> {
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  const rows = await db()
    .selectFrom("follows")
    .select(["follower_id as id", "created_at as createdAt"])
    .where("followee_id", "=", viewer.id)
    .where("status", "=", "pending")
    .$if(Boolean(c), (q) =>
      q.where((eb) => eb.or([eb("created_at", "<", c!.createdAt), eb.and([eb("created_at", "=", c!.createdAt), eb("follower_id", "<", c!.id)])])),
    )
    .orderBy("created_at", "desc")
    .orderBy("follower_id", "desc")
    .limit(size + 1)
    .execute();
  const cards = await getUserCards(rows.map((r) => r.id));
  const page = toPage(rows, size);
  return {
    nextCursor: page.nextCursor,
    items: page.items.filter((r) => cards.has(r.id)).map((r) => ({ id: r.id, createdAt: r.createdAt, user: cards.get(r.id)! })),
  };
}

export async function acceptFollowRequest(viewer: Viewer, followerId: string): Promise<void> {
  await rateLimit("follow", viewer.id);
  const res = await db()
    .updateTable("follows")
    .set({ status: "accepted", accepted_at: new Date() })
    .where("follower_id", "=", followerId)
    .where("followee_id", "=", viewer.id)
    .where("status", "=", "pending")
    .executeTakeFirst();
  if (Number(res.numUpdatedRows) === 0) throw new AppError("NOT_FOUND", "Solicitud no encontrada");
}

export async function rejectFollowRequest(viewer: Viewer, followerId: string): Promise<void> {
  await rateLimit("follow", viewer.id);
  await db()
    .deleteFrom("follows")
    .where("follower_id", "=", followerId)
    .where("followee_id", "=", viewer.id)
    .where("status", "=", "pending")
    .execute();
}

// ───────────────────────── Listas de seguidores y seguidos ─────────────────────────

async function assertCanViewProfile(viewer: Viewer, ownerId: string): Promise<void> {
  const row = await db()
    .selectNoFrom((eb) => eb.fn<boolean>("can_view_profile", [eb.val(viewer.id), eb.val(ownerId)]).as("ok"))
    .executeTakeFirst();
  if (!row?.ok) throw new AppError("FORBIDDEN", "Este perfil es privado");
}

async function listRelations(
  viewer: Viewer,
  userId: string,
  direction: "followers" | "following",
  cursor?: string | null,
  limit?: number,
): Promise<Page<UserCard & { createdAt: Date }>> {
  await assertCanViewProfile(viewer, userId);
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  const self = direction === "followers" ? "followee_id" : "follower_id";
  const other = direction === "followers" ? "follower_id" : "followee_id";
  const rows = await db()
    .selectFrom("follows")
    .select([`${other} as id`, "accepted_at"])
    .where(self, "=", userId)
    .where("status", "=", "accepted")
    .$if(Boolean(c), (q) =>
      q.where((eb) => eb.or([eb("accepted_at", "<", c!.createdAt), eb.and([eb("accepted_at", "=", c!.createdAt), eb(other, "<", c!.id)])])),
    )
    .orderBy("accepted_at", "desc")
    .orderBy(other, "desc")
    .limit(size + 1)
    .execute();
  const withDates = rows.map((r) => ({ id: r.id, createdAt: r.accepted_at! }));
  const cards = await getUserCards(withDates.map((r) => r.id));
  const page = toPage(withDates, size);
  return {
    nextCursor: page.nextCursor,
    items: page.items.filter((r) => cards.has(r.id)).map((r) => ({ ...cards.get(r.id)!, createdAt: r.createdAt })),
  };
}

export const listFollowers = (viewer: Viewer, userId: string, cursor?: string | null, limit?: number) =>
  listRelations(viewer, userId, "followers", cursor, limit);
export const listFollowing = (viewer: Viewer, userId: string, cursor?: string | null, limit?: number) =>
  listRelations(viewer, userId, "following", cursor, limit);

// ───────────────────────── Grupos de audiencia ─────────────────────────

const groupName = safeText(40, { min: 1, label: "El nombre del grupo" });

export interface AudienceGroup {
  id: string;
  name: string;
  isCloseFriends: boolean;
  memberCount: number;
}

export async function listMyGroups(viewer: Viewer): Promise<AudienceGroup[]> {
  const rows = await db()
    .selectFrom("audience_groups as g")
    .leftJoin("audience_group_members as m", "m.group_id", "g.id")
    .select(["g.id", "g.name", "g.is_close_friends"])
    .select((eb) => eb.fn.count<number>("m.member_id").as("members"))
    .where("g.owner_id", "=", viewer.id)
    .groupBy("g.id")
    .orderBy("g.is_close_friends", "desc")
    .orderBy("g.name")
    .execute();
  return rows.map((r) => ({ id: r.id, name: r.name, isCloseFriends: r.is_close_friends, memberCount: Number(r.members) }));
}

async function ownGroup(viewer: Viewer, groupId: string) {
  await rateLimit("group", viewer.id);
  const g = await db().selectFrom("audience_groups").selectAll().where("id", "=", groupId).where("owner_id", "=", viewer.id).executeTakeFirst();
  if (!g) throw new AppError("NOT_FOUND", "Grupo no encontrado");
  return g;
}

export async function createGroup(viewer: Viewer, name: string): Promise<AudienceGroup> {
  const n = validate(groupName, name);
  await rateLimit("group", viewer.id);
  try {
    const g = await db().insertInto("audience_groups").values({ owner_id: viewer.id, name: n }).returning(["id", "name"]).executeTakeFirstOrThrow();
    return { id: g.id, name: g.name, isCloseFriends: false, memberCount: 0 };
  } catch (e) {
    const err = fromDbError(e);
    if (err.code === "CONFLICT") throw new AppError("CONFLICT", "Ya tienes un grupo con ese nombre");
    throw err;
  }
}

export async function renameGroup(viewer: Viewer, groupId: string, name: string): Promise<void> {
  await rateLimit("group", viewer.id);
  const g = await ownGroup(viewer, groupId);
  if (g.is_close_friends) throw new AppError("VALIDATION", "El grupo \"Amigos cercanos\" no se puede renombrar");
  try {
    await db().updateTable("audience_groups").set({ name: validate(groupName, name) }).where("id", "=", groupId).execute();
  } catch (e) {
    throw fromDbError(e);
  }
}

/** Borra el grupo. Los posts con esa visibilidad quedan visibles solo para el autor. */
export async function deleteGroup(viewer: Viewer, groupId: string): Promise<void> {
  await rateLimit("group", viewer.id);
  await ownGroup(viewer, groupId);
  try {
    await db().deleteFrom("audience_groups").where("id", "=", groupId).execute();
  } catch (e) {
    throw fromDbError(e);
  }
}

export async function listGroupMembers(viewer: Viewer, groupId: string): Promise<UserCard[]> {
  await ownGroup(viewer, groupId);
  const rows = await db().selectFrom("audience_group_members").select("member_id").where("group_id", "=", groupId).orderBy("added_at", "desc").execute();
  const cards = await getUserCards(rows.map((r) => r.member_id));
  return rows.flatMap((r) => (cards.has(r.member_id) ? [cards.get(r.member_id)!] : []));
}

/** Añade a un seguidor al grupo (la BD exige que me siga). */
export async function addGroupMember(viewer: Viewer, groupId: string, userId: string): Promise<void> {
  await rateLimit("group", viewer.id);
  await ownGroup(viewer, groupId);
  try {
    await db().insertInto("audience_group_members").values({ group_id: groupId, member_id: userId }).onConflict((oc) => oc.doNothing()).execute();
  } catch (e) {
    throw fromDbError(e);
  }
}

export async function removeGroupMember(viewer: Viewer, groupId: string, userId: string): Promise<void> {
  await rateLimit("group", viewer.id);
  await ownGroup(viewer, groupId);
  await db().deleteFrom("audience_group_members").where("group_id", "=", groupId).where("member_id", "=", userId).execute();
}

// ───────────────────────── Menciones ─────────────────────────

/**
 * De estas personas, las que se siguen mutuamente con `userId` (seguimiento
 * aceptado en los dos sentidos): son las únicas que se pueden mencionar. La BD
 * lo vuelve a exigir (trigger mentions_require_mutuals).
 */
export async function mutualsAmong(userId: string, ids: string[], q: Pick<Tx, "selectFrom"> = db()): Promise<Set<string>> {
  const unique = [...new Set(ids)].filter((id) => id !== userId);
  if (!unique.length) return new Set();
  const rows = await q
    .selectFrom("follows as a")
    .innerJoin("follows as b", (j) => j.onRef("b.follower_id", "=", "a.followee_id").onRef("b.followee_id", "=", "a.follower_id"))
    .select("a.followee_id as id")
    .where("a.follower_id", "=", userId)
    .where("a.followee_id", "in", unique)
    .where("a.status", "=", "accepted")
    .where("b.status", "=", "accepted")
    .execute();
  return new Set(rows.map((r) => r.id));
}

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Personas que puedo mencionar: las que me siguen y a las que sigo. Para el
 * menú al escribir «@». Filtra por inicio del @usuario o del nombre.
 */
export async function listMentionable(viewer: Viewer, rawQuery: string | null | undefined): Promise<UserCard[]> {
  await rateLimit("search", viewer.id);
  const text = String(rawQuery ?? "").replace(/^@/, "").trim().slice(0, 30);
  const rows = await db()
    .selectFrom("follows as a")
    .innerJoin("follows as b", (j) => j.onRef("b.follower_id", "=", "a.followee_id").onRef("b.followee_id", "=", "a.follower_id"))
    .innerJoin("users as u", "u.id", "a.followee_id")
    .select("u.id")
    .where("a.follower_id", "=", viewer.id)
    .where("a.status", "=", "accepted")
    .where("b.status", "=", "accepted")
    .where("u.status", "=", "active")
    .$if(text.length > 0, (qb) =>
      qb.where((eb) =>
        eb.or([
          eb(sql`u.username::text`, "ilike", `${likeEscape(text.toLowerCase())}%`),
          eb(sql`f_unaccent(u.display_name)`, "ilike", sql`f_unaccent(${`${likeEscape(text)}%`})`),
          eb(sql`f_unaccent(u.display_name)`, "ilike", sql`f_unaccent(${`% ${likeEscape(text)}%`})`),
        ]),
      ),
    )
    .orderBy("u.username")
    .limit(8)
    .execute();
  const cards = await getUserCards(rows.map((r) => r.id));
  return rows.flatMap((r) => (cards.has(r.id) ? [cards.get(r.id)!] : []));
}
