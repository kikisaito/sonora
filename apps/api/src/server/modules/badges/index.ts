/**
 * Módulo badges: insignias del perfil.
 * Dueño de: user_badges (otorgadas y ganadas) y user_badge_art (la chapa elegida).
 *
 * - De rol (se calculan): Dev y Moderación.
 * - Otorgadas a mano por la cuenta dueña (dev con MFA; la BD lo exige):
 *   Socio, Fundador, Artista y Colaborador.
 * - Ganadas usando Sonora: se comprueban tras cada acción que puede darlas
 *   (y en el worker las que dependen de otras personas), se guardan para
 *   siempre y la BD crea la notificación «Ganaste la insignia…».
 *
 * Cada insignia se muestra con una chapa que la persona elige de un catálogo
 * fijo (imágenes en la web, /chapas/<id>.webp). No se pueden subir chapas.
 *
 * En un perfil privado que no sigues solo se ven las de rol y las otorgadas:
 * las ganadas dirían cuánto publica.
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
  /** Chapa del catálogo con la que se muestra (/chapas/<art>.webp). */
  art: string;
}

/** Una insignia en "mis insignias": ganada o no, con lo que falta. */
export interface BadgeProgress extends Badge {
  earned: boolean;
  /** Qué hacer para ganarla (solo las que se ganan solas). */
  hint: string | null;
  /** Cuándo se consiguió (las de rol, null). */
  earnedAt: Date | null;
}

export interface ChapaView {
  id: string;
  label: string;
}

export interface MyBadges {
  badges: BadgeProgress[];
  /** Catálogo de chapas que se pueden elegir. */
  catalog: ChapaView[];
  /** Conseguidas y todavía sin ver (para el aviso «¡Nueva insignia!»). */
  unseen: Badge[];
}

// ───────────────────────── Catálogo de chapas ─────────────────────────

/** Catálogo fijo: los archivos están en apps/web/public/chapas/<id>.webp. */
export const CHAPAS: readonly ChapaView[] = [
  { id: "awesome", label: "Carita feliz" },
  { id: "awesome-loca", label: "Carita mareada" },
  { id: "awesome-bn", label: "Carita en blanco y negro" },
  { id: "nyan", label: "Gato arcoíris" },
  { id: "aliens", label: "I ♥ aliens" },
  { id: "rage", label: "Cara con lentes" },
  { id: "gatos", label: "I ♥ cats" },
  { id: "teclado", label: "Teclado" },
  { id: "gato-feliz", label: "Gato feliz" },
  { id: "gato-sonrisa", label: "Gato sonriente" },
  { id: "gato-meme", label: "Gato serio" },
  { id: "gatito", label: "Gatito" },
  { id: "alien-verde", label: "Gato alien" },
  { id: "carita-3", label: ":3" },
  { id: "musica", label: "I <3 music" },
  { id: "musica-bn", label: "I <3 music (negro)" },
  { id: "lentes", label: "Lentes" },
  { id: "espiral", label: "Espiral" },
  { id: "estrella", label: "Estrella" },
  { id: "ojo-morado", label: "Ojo morado" },
  { id: "sol-negro", label: "Sol negro" },
  { id: "hamburguesa", label: "Hamburguesa" },
  { id: "no-me-gusta", label: "No me gusta" },
  { id: "no-fumar", label: "Prohibido fumar" },
  { id: "radiactivo", label: "Radiactivo" },
  { id: "mapache", label: "Mapache" },
  { id: "estrellas", label: "Estrellas" },
  { id: "ojos", label: "Ojos" },
  { id: "estrella-espiral", label: "Estrella espiral" },
  { id: "luna", label: "Luna" },
  { id: "pareja-musical", label: "Pareja musical" },
];
const CHAPA_IDS = new Set(CHAPAS.map((c) => c.id));

// ───────────────────────── Definiciones ─────────────────────────

export const GRANTED: Record<GrantedBadge, { label: string; description: string; art: string }> = {
  socio: { label: "Socio", description: "Forma parte del equipo de Sonora", art: "pareja-musical" },
  fundador: { label: "Fundador", description: "Estuvo desde el principio", art: "estrella" },
  artista: { label: "Artista", description: "Hace música", art: "teclado" },
  colaborador: { label: "Colaborador", description: "Ayudó a mejorar Sonora", art: "estrellas" },
};

const ROLE: Record<"dev" | "admin", { label: string; description: string; art: string }> = {
  dev: { label: "Dev", description: "Crea y mantiene Sonora", art: "radiactivo" },
  admin: { label: "Moderación", description: "Cuida la comunidad", art: "ojo-morado" },
};

interface Facts {
  status: string;
  role: string;
  profileDone: boolean;
  tiles: number;
  posts: number;
  genres: number;
  days: number;
  comments: number;
  bestLikes: number;
  discoveries: number;
  followers: number;
}

/** Cada insignia premia algo que aporta a la comunidad, no solo clics. */
export const EARNED: { id: string; label: string; description: string; hint: string; art: string; test: (f: Facts) => boolean }[] = [
  { id: "primera-cancion", label: "Primera canción", description: "Compartió su primera canción", hint: "Publica tu primera canción", art: "musica", test: (f) => f.posts >= 1 },
  { id: "con-identidad", label: "Con identidad", description: "Su perfil dice quién es: foto, portada, color, presentación e himno", hint: "Pon foto, portada, color, una presentación y tu himno", art: "awesome", test: (f) => f.profileDone },
  { id: "curador", label: "Curador", description: "Armó su Space con al menos 6 fichas", hint: "Pon al menos 6 fichas en tu Space", art: "estrella-espiral", test: (f) => f.tiles >= 6 },
  { id: "melomano", label: "Melómano", description: "Compartió 25 canciones", hint: "Publica 25 canciones", art: "musica-bn", test: (f) => f.posts >= 25 },
  { id: "eclectico", label: "Ecléctico", description: "Compartió canciones de 5 géneros distintos", hint: "Comparte canciones de 5 géneros distintos", art: "espiral", test: (f) => f.genres >= 5 },
  { id: "constante", label: "Constante", description: "Compartió música en 7 días distintos", hint: "Publica en 7 días distintos", art: "luna", test: (f) => f.days >= 7 },
  { id: "conversador", label: "Conversador", description: "Escribió 25 comentarios", hint: "Comenta 25 veces", art: "carita-3", test: (f) => f.comments >= 25 },
  { id: "buen-oido", label: "Buen oído", description: "Una de sus canciones recibió 10 me gusta", hint: "Consigue 10 me gusta en una publicación", art: "gato-feliz", test: (f) => f.bestLikes >= 10 },
  { id: "descubridor", label: "Descubridor", description: "5 personas descubrieron una canción gracias a sus publicaciones", hint: "Haz que 5 personas descubran una canción contigo", art: "aliens", test: (f) => f.discoveries >= 5 },
  { id: "comunidad", label: "Comunidad", description: "Lo siguen 10 personas", hint: "Consigue 10 seguidores", art: "mapache", test: (f) => f.followers >= 10 },
];
const EARNED_BY_ID = new Map(EARNED.map((e) => [e.id, e]));

function defaultArt(id: string): string {
  return EARNED_BY_ID.get(id)?.art ?? GRANTED[id as GrantedBadge]?.art ?? ROLE[id as "dev"]?.art ?? "estrella";
}

/** Umbral más alto de cada conteo: contar más allá no cambia nada y sale caro. */
const CAP = { tiles: 6, posts: 25, genres: 5, days: 7, comments: 25, discoveries: 5, followers: 10 };

async function facts(userId: string): Promise<Facts | null> {
  const r = await db()
    .selectFrom("users as u")
    .select(["u.status", "u.role"])
    .select(() => [
      sql<boolean>`(u.avatar_path is not null and u.banner_path is not null and u.accent_color is not null
                    and coalesce(btrim(u.bio), '') <> '' and u.anthem_song_id is not null)`.as("profile_done"),
      sql<string>`(select count(*) from (select 1 from profile_tiles t where t.user_id = u.id limit ${CAP.tiles}) x)`.as("tiles"),
      sql<string>`(select count(*) from (select 1 from posts p where p.author_id = u.id and p.deleted_at is null limit ${CAP.posts}) x)`.as("posts"),
      sql<string>`(select count(*) from (select distinct sg.genre_id from posts p join song_genres sg on sg.song_id = p.song_id
                    where p.author_id = u.id and p.deleted_at is null limit ${CAP.genres}) x)`.as("genres"),
      sql<string>`(select count(*) from (select distinct (p.created_at at time zone 'America/Mexico_City')::date from posts p
                    where p.author_id = u.id and p.deleted_at is null limit ${CAP.days}) x)`.as("days"),
      sql<string>`(select count(*) from (select 1 from comments c where c.author_id = u.id limit ${CAP.comments}) x)`.as("comments"),
      sql<number>`coalesce((select max(s.like_count) from posts p join post_stats s on s.post_id = p.id where p.author_id = u.id and p.deleted_at is null), 0)`.as("best_likes"),
      sql<string>`(select count(*) from (select 1 from discoveries d where d.from_user_id = u.id limit ${CAP.discoveries}) x)`.as("discoveries"),
      sql<string>`(select count(*) from (select 1 from follows f where f.followee_id = u.id and f.status = 'accepted' limit ${CAP.followers}) x)`.as("followers"),
    ])
    .where("u.id", "=", userId)
    .executeTakeFirst();
  if (!r) return null;
  return {
    status: r.status,
    role: r.role,
    profileDone: Boolean(r.profile_done),
    tiles: Number(r.tiles),
    posts: Number(r.posts),
    genres: Number(r.genres),
    days: Number(r.days),
    comments: Number(r.comments),
    bestLikes: Number(r.best_likes),
    discoveries: Number(r.discoveries),
    followers: Number(r.followers),
  };
}

/**
 * Comprueba y guarda las insignias que esta persona acaba de ganar. La BD crea
 * la notificación de cada una. Devuelve las nuevas. Nunca lanza: una insignia
 * no debe hacer fallar la acción que la provocó.
 */
export async function awardBadges(userId: string): Promise<string[]> {
  try {
    const f = await facts(userId);
    if (!f || f.status !== "active") return [];
    const ids = EARNED.filter((e) => e.test(f)).map((e) => e.id);
    if (!ids.length) return [];
    const rows = await db()
      .insertInto("user_badges")
      .values(ids.map((badge) => ({ user_id: userId, badge, source: "earned" })))
      .onConflict((oc) => oc.doNothing())
      .returning("badge")
      .execute();
    return rows.map((r) => r.badge);
  } catch (e) {
    console.error("[badges] awardBadges", e);
    return [];
  }
}

/**
 * Worker: insignias que dependen de lo que hacen otras personas (me gusta,
 * seguidores, descubrimientos). Revisa a quien recibió algo en los últimos
 * `minutes` minutos.
 */
export async function awardRecentActivity(minutes = 15): Promise<number> {
  const since = sql<Date>`now() - make_interval(mins => ${minutes})`;
  const { rows } = await sql<{ id: string }>`
    select distinct id from (
      select p.author_id as id from likes l join posts p on p.id = l.post_id where l.created_at >= ${since}
      union select f.followee_id from follows f where f.status = 'accepted' and f.accepted_at >= ${since}
      union select d.from_user_id from discoveries d where d.discovered_at >= ${since} and d.from_user_id is not null
    ) x limit 2000
  `.execute(db());
  let n = 0;
  for (const r of rows) n += (await awardBadges(r.id)).length;
  return n;
}

// ───────────────────────── Lectura ─────────────────────────

interface Held {
  id: string;
  kind: BadgeKind;
  at: Date | null;
  seen: boolean;
}

async function held(userId: string, role: string): Promise<Held[]> {
  const rows = await db()
    .selectFrom("user_badges")
    .select(["badge", "source", "granted_at", "seen_at"])
    .where("user_id", "=", userId)
    .orderBy("granted_at")
    .execute();
  const out: Held[] = [];
  if (role === "dev" || role === "admin") out.push({ id: role, kind: "role", at: null, seen: true });
  for (const r of rows) {
    const kind: BadgeKind = r.source === "earned" ? "earned" : "granted";
    // Una ganada que ya no existe en el catálogo de insignias no se muestra
    if (kind === "earned" && !EARNED_BY_ID.has(r.badge)) continue;
    out.push({ id: r.badge, kind, at: r.granted_at, seen: r.seen_at !== null });
  }
  return out;
}

async function artOf(userId: string): Promise<Map<string, string>> {
  const rows = await db().selectFrom("user_badge_art").select(["badge", "art"]).where("user_id", "=", userId).execute();
  // Una chapa que ya no está en el catálogo vuelve a la de siempre
  return new Map(rows.filter((r) => CHAPA_IDS.has(r.art)).map((r) => [r.badge, r.art]));
}

function info(id: string, kind: BadgeKind): { label: string; description: string } {
  if (kind === "role") return ROLE[id as "dev"];
  if (kind === "granted") return GRANTED[id as GrantedBadge];
  const e = EARNED_BY_ID.get(id)!;
  return { label: e.label, description: e.description };
}

function toBadge(h: Held, art: Map<string, string>): Badge {
  const { label, description } = info(h.id, h.kind);
  return { id: h.id, kind: h.kind, label, description, art: art.get(h.id) ?? defaultArt(h.id) };
}

/**
 * Insignias que se muestran en un perfil. `full` = quien mira puede ver el
 * perfil completo; si no, solo las de rol y las otorgadas.
 */
export async function badgesFor(userId: string, full: boolean): Promise<Badge[]> {
  const u = await db().selectFrom("users").select(["role", "status"]).where("id", "=", userId).executeTakeFirst();
  if (!u || u.status !== "active") return [];
  const [h, art] = await Promise.all([held(userId, u.role), artOf(userId)]);
  return h.filter((b) => b.kind !== "earned" || full).map((b) => toBadge(b, art));
}

/** Todas las insignias con mi progreso; antes comprueba si gané alguna nueva. */
export async function myBadges(viewer: Viewer): Promise<MyBadges> {
  const me = requireViewer(viewer);
  // La web lo consulta al cargar y al volver a la pestaña
  await rateLimit("feed", me.id);
  await awardBadges(me.id);
  const u = await db().selectFrom("users").select("role").where("id", "=", me.id).executeTakeFirstOrThrow();
  const [h, art] = await Promise.all([held(me.id, u.role), artOf(me.id)]);
  const byId = new Map(h.map((b) => [b.id, b]));
  const mine: BadgeProgress[] = h.filter((b) => b.kind !== "earned").map((b) => ({ ...toBadge(b, art), earned: true, hint: null, earnedAt: b.at }));
  const earned: BadgeProgress[] = EARNED.map((e) => {
    const got = byId.get(e.id);
    return {
      id: e.id,
      kind: "earned",
      label: e.label,
      description: e.description,
      art: art.get(e.id) ?? e.art,
      earned: Boolean(got),
      hint: got ? null : e.hint,
      earnedAt: got?.at ?? null,
    };
  });
  return {
    badges: [...mine, ...earned],
    catalog: [...CHAPAS],
    unseen: h.filter((b) => !b.seen).map((b) => toBadge(b, art)),
  };
}

/** Marca como vistas mis insignias nuevas (se cerró el aviso). */
export async function markBadgesSeen(viewer: Viewer): Promise<{ ok: true }> {
  const me = requireViewer(viewer);
  await rateLimit("interaction", me.id);
  await db().updateTable("user_badges").set({ seen_at: sql`now()` }).where("user_id", "=", me.id).where("seen_at", "is", null).execute();
  return { ok: true };
}

const artInput = z.object({
  badge: z.string().regex(/^[a-z0-9-]{2,30}$/, "Insignia no válida"),
  art: z.string().refine((a) => CHAPA_IDS.has(a), "Esa chapa no está en el catálogo"),
});

/** Elige la chapa de una de mis insignias: solo del catálogo y solo si la tengo. */
export async function setBadgeArt(viewer: Viewer, input: z.input<typeof artInput>): Promise<Badge> {
  const me = requireViewer(viewer);
  const d = validate(artInput, input);
  await rateLimit("profile", me.id);
  const u = await db().selectFrom("users").select("role").where("id", "=", me.id).executeTakeFirstOrThrow();
  const mine = (await held(me.id, u.role)).find((b) => b.id === d.badge);
  if (!mine) throw new AppError("NOT_FOUND", "Todavía no tienes esa insignia");
  try {
    await db()
      .insertInto("user_badge_art")
      .values({ user_id: me.id, badge: d.badge, art: d.art })
      .onConflict((oc) => oc.columns(["user_id", "badge"]).doUpdateSet({ art: d.art, updated_at: sql`now()` }))
      .execute();
  } catch (e) {
    throw fromDbError(e);
  }
  return toBadge(mine, new Map([[d.badge, d.art]]));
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

async function grantedOf(userId: string): Promise<GrantedBadge[]> {
  const rows = await db().selectFrom("user_badges").select("badge").where("user_id", "=", userId).where("source", "=", "granted").orderBy("granted_at").execute();
  return rows.map((r) => r.badge as GrantedBadge);
}

/** Insignias otorgadas de una persona (para el panel). */
export async function grantedBadgesOf(viewer: Viewer | null, username: string): Promise<{ username: string; badges: GrantedBadge[] }> {
  requireOwner(viewer);
  const { username: u } = validate(grantInput.pick({ username: true }), { username });
  const user = await db().selectFrom("users").select(["id", "username"]).where("username", "=", u.toLowerCase()).where("status", "=", "active").executeTakeFirst();
  if (!user) throw new AppError("NOT_FOUND", "No hay nadie con ese @usuario");
  return { username: user.username!, badges: await grantedOf(user.id) };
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
      await db().insertInto("user_badges").values({ user_id: user.id, badge: d.badge, source: "granted", granted_by: owner.id }).onConflict((oc) => oc.doNothing()).execute();
    } else {
      await db().deleteFrom("user_badges").where("user_id", "=", user.id).where("badge", "=", d.badge).where("source", "=", "granted").execute();
    }
  } catch (e) {
    throw fromDbError(e);
  }
  securityLog("info", d.granted ? "badge_granted" : "badge_revoked", { actorId: owner.id, userId: user.id, badge: d.badge });
  return grantedBadgesOf(owner, d.username);
}

/** Nombre y chapa de una insignia (para las notificaciones). */
export function badgeLabel(id: string, art?: string | null): { id: string; label: string; art: string } | null {
  const label = EARNED_BY_ID.get(id)?.label ?? GRANTED[id as GrantedBadge]?.label ?? (ROLE as Record<string, { label: string } | undefined>)[id]?.label;
  if (!label) return null;
  return { id, label, art: art && CHAPA_IDS.has(art) ? art : defaultArt(id) };
}
