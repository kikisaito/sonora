/**
 * Módulo badges: insignias del perfil.
 * Dueño de: user_badges (las que da a mano la cuenta dueña).
 *
 * - De rol (se calculan): Dev y Moderación.
 * - Otorgadas a mano por la cuenta dueña (dev con MFA; la BD lo exige):
 *   Socio, Fundador, Artista y Colaborador.
 * - Ganadas personalizando el perfil y usando la app (se calculan, así que
 *   aparecen y desaparecen solas): foto, portada y color, presentación, himno,
 *   Space, publicaciones y comentarios.
 *
 * En un perfil privado que no sigues solo se ven las de rol y las otorgadas:
 * las de actividad dirían cuánto publica.
 */
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../../core/db";
import { AppError, fromDbError } from "../../core/errors";
import { securityLog } from "../../core/log";
import { rateLimit } from "../../core/rate-limit";
import { validate } from "../../core/validate";
import { requireStaff, requireViewer, type Viewer } from "../../core/viewer";

export type BadgeKind = "role" | "granted" | "earned";
export type GrantedBadge = "socio" | "fundador" | "artista" | "colaborador";

export interface Badge {
  id: string;
  kind: BadgeKind;
  label: string;
  description: string;
}

/** Una insignia en "mis insignias": ganada o no, con lo que falta. */
export interface BadgeProgress extends Badge {
  earned: boolean;
  /** Qué hacer para ganarla (solo las que se ganan solas). */
  hint: string | null;
}

export const GRANTED: Record<GrantedBadge, { label: string; description: string }> = {
  socio: { label: "Socio", description: "Forma parte del equipo de Sonora" },
  fundador: { label: "Fundador", description: "Estuvo desde el principio" },
  artista: { label: "Artista", description: "Hace música" },
  colaborador: { label: "Colaborador", description: "Ayudó a mejorar Sonora" },
};

const ROLE: Record<"dev" | "admin", { label: string; description: string }> = {
  dev: { label: "Dev", description: "Crea y mantiene Sonora" },
  admin: { label: "Moderación", description: "Cuida la comunidad" },
};

interface Facts {
  avatar: boolean;
  banner: boolean;
  accent: boolean;
  bio: boolean;
  anthem: boolean;
  tiles: number;
  posts: number;
  comments: number;
}

const EARNED: { id: string; label: string; description: string; hint: string; test: (f: Facts) => boolean }[] = [
  { id: "con-cara", label: "Con cara", description: "Tiene foto de perfil", hint: "Sube una foto de perfil", test: (f) => f.avatar },
  { id: "con-estilo", label: "Con estilo", description: "Eligió portada y color del perfil", hint: "Pon una portada y elige el color de tu perfil", test: (f) => f.banner && f.accent },
  { id: "presentado", label: "Presentado", description: "Escribió su presentación", hint: "Escribe algo sobre ti en tu perfil", test: (f) => f.bio },
  { id: "con-himno", label: "Con himno", description: "Eligió la canción que lo representa", hint: "Elige tu himno en el perfil", test: (f) => f.anthem },
  { id: "curador", label: "Curador", description: "Armó su Space con al menos 6 fichas", hint: "Pon al menos 6 fichas en tu Space", test: (f) => f.tiles >= 6 },
  { id: "primera-cancion", label: "Primera canción", description: "Compartió su primera canción", hint: "Publica tu primera canción", test: (f) => f.posts >= 1 },
  { id: "melomano", label: "Melómano", description: "Compartió 10 canciones", hint: "Publica 10 canciones", test: (f) => f.posts >= 10 },
  { id: "conversador", label: "Conversador", description: "Escribió 10 comentarios", hint: "Comenta 10 veces", test: (f) => f.comments >= 10 },
];
const COMPLETE = { id: "perfil-completo", label: "Perfil completo", description: "Personalizó todo su perfil", hint: "Consigue Con cara, Con estilo, Presentado, Con himno y Curador" };
const PROFILE_PARTS = ["con-cara", "con-estilo", "presentado", "con-himno", "curador"];

/** Umbral más alto de las insignias que cuentan cosas. */
const CAP = 10;

async function facts(userIds: string[]): Promise<Map<string, Facts & { role: string }>> {
  if (!userIds.length) return new Map();
  const rows = await db()
    .selectFrom("users as u")
    .select(["u.id", "u.role", "u.avatar_path", "u.banner_path", "u.accent_color", "u.bio", "u.anthem_song_id"])
    .select(() => [
      // Solo se cuenta hasta el umbral más alto (10): una cuenta con miles de
      // comentarios no hace más cara cada visita a su perfil
      sql<string>`(select count(*) from (select 1 from profile_tiles t where t.user_id = u.id limit ${CAP}) x)`.as("tiles"),
      sql<string>`(select count(*) from (select 1 from posts p where p.author_id = u.id and p.deleted_at is null limit ${CAP}) x)`.as("posts"),
      sql<string>`(select count(*) from (select 1 from comments c where c.author_id = u.id limit ${CAP}) x)`.as("comments"),
    ])
    .where("u.id", "in", userIds)
    .execute();
  return new Map(
    rows.map((r) => [
      r.id,
      {
        role: r.role,
        avatar: Boolean(r.avatar_path),
        banner: Boolean(r.banner_path),
        accent: Boolean(r.accent_color),
        bio: Boolean(r.bio?.trim()),
        anthem: Boolean(r.anthem_song_id),
        tiles: Number(r.tiles ?? 0),
        posts: Number(r.posts ?? 0),
        comments: Number(r.comments ?? 0),
      },
    ]),
  );
}

function progress(f: Facts & { role: string }, granted: GrantedBadge[]): BadgeProgress[] {
  const out: BadgeProgress[] = [];
  if (f.role === "dev" || f.role === "admin") out.push({ id: f.role, kind: "role", ...ROLE[f.role], earned: true, hint: null });
  for (const g of granted) out.push({ id: g, kind: "granted", ...GRANTED[g], earned: true, hint: null });
  const earned = EARNED.map((e) => ({ id: e.id, kind: "earned" as const, label: e.label, description: e.description, earned: e.test(f), hint: e.hint }));
  const complete = PROFILE_PARTS.every((id) => earned.find((e) => e.id === id)?.earned);
  // «Perfil completo» va primero entre las ganadas: es la que más cuesta
  out.push({ id: COMPLETE.id, kind: "earned", label: COMPLETE.label, description: COMPLETE.description, earned: complete, hint: COMPLETE.hint }, ...earned);
  return out;
}

async function grantedOf(userIds: string[]): Promise<Map<string, GrantedBadge[]>> {
  if (!userIds.length) return new Map();
  const rows = await db().selectFrom("user_badges").select(["user_id", "badge"]).where("user_id", "in", userIds).orderBy("granted_at").execute();
  const map = new Map<string, GrantedBadge[]>();
  for (const r of rows) map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.badge as GrantedBadge]);
  return map;
}

const strip = ({ id, kind, label, description }: BadgeProgress): Badge => ({ id, kind, label, description });

/**
 * Insignias que se muestran en un perfil. `full` = quien mira puede ver el
 * perfil completo; si no, solo las de rol y las otorgadas.
 */
export async function badgesFor(userId: string, full: boolean): Promise<Badge[]> {
  const [f, g] = await Promise.all([facts([userId]), grantedOf([userId])]);
  const fx = f.get(userId);
  if (!fx) return [];
  return progress(fx, g.get(userId) ?? [])
    .filter((b) => b.earned && (full || b.kind !== "earned"))
    .map(strip);
}

/** Todas las insignias con mi progreso: las que tengo y lo que me falta. */
export async function myBadges(viewer: Viewer): Promise<BadgeProgress[]> {
  const me = requireViewer(viewer);
  const [f, g] = await Promise.all([facts([me.id]), grantedOf([me.id])]);
  return progress(f.get(me.id)!, g.get(me.id) ?? []);
}

// ───────────────────────── Otorgar (cuenta dueña) ─────────────────────────

const grantInput = z.object({
  username: z.string().regex(/^[a-z0-9_.]{3,30}$/i, "Usuario no válido"),
  badge: z.enum(["socio", "fundador", "artista", "colaborador"]),
  granted: z.boolean(),
});

function requireOwner(viewer: Viewer | null): Viewer {
  const staff = requireStaff(viewer);
  if (staff.role !== "dev") throw new AppError("FORBIDDEN", "Solo la cuenta dueña de Sonora puede dar insignias");
  return staff;
}

/** Insignias otorgadas de una persona (para el panel). */
export async function grantedBadgesOf(viewer: Viewer | null, username: string): Promise<{ username: string; badges: GrantedBadge[] }> {
  requireOwner(viewer);
  const { username: u } = validate(grantInput.pick({ username: true }), { username });
  const user = await db().selectFrom("users").select(["id", "username"]).where("username", "=", u.toLowerCase()).where("status", "=", "active").executeTakeFirst();
  if (!user) throw new AppError("NOT_FOUND", "No hay nadie con ese @usuario");
  return { username: user.username!, badges: (await grantedOf([user.id])).get(user.id) ?? [] };
}

/** Da o quita una insignia. La BD vuelve a exigir que quien la da sea dev con MFA. */
export async function setGrantedBadge(viewer: Viewer | null, input: z.input<typeof grantInput>): Promise<{ username: string; badges: GrantedBadge[] }> {
  const owner = requireOwner(viewer);
  const d = validate(grantInput, input);
  await rateLimit("staff.badges", owner.id);
  const user = await db().selectFrom("users").select("id").where("username", "=", d.username.toLowerCase()).where("status", "=", "active").executeTakeFirst();
  if (!user) throw new AppError("NOT_FOUND", "No hay nadie con ese @usuario");
  try {
    if (d.granted) {
      await db().insertInto("user_badges").values({ user_id: user.id, badge: d.badge, granted_by: owner.id }).onConflict((oc) => oc.doNothing()).execute();
    } else {
      await db().deleteFrom("user_badges").where("user_id", "=", user.id).where("badge", "=", d.badge).execute();
    }
  } catch (e) {
    throw fromDbError(e);
  }
  securityLog("info", d.granted ? "badge_granted" : "badge_revoked", { actorId: owner.id, userId: user.id, badge: d.badge });
  return grantedBadgesOf(owner, d.username);
}

