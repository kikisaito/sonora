import type { FontId } from "../../core/fonts";
import { inBatches } from "../../core/batch";
import { sql } from "kysely";
import { db, withTx } from "../../core/db";
import { AppError, fromDbError } from "../../core/errors";
import { securityLog } from "../../core/log";
import { rateLimit } from "../../core/rate-limit";
import { validate } from "../../core/validate";
import { UUID_RE } from "../../core/pagination";
import type { Viewer } from "../../core/viewer";
import { FRESH_MINUTES, isStale, revokeUserSessions } from "../auth";
import { getSong, type SongInfo } from "../catalog";
import { awardBadges, badgesFor, type Badge } from "../badges";
import { avatarPng, discardUpload, publicUrl, publicUrls, readAvatar, uploadImage } from "../media";
import { recordConsents, type RequestMeta } from "../privacy";
import { onboardingSchema, profileUpdateSchema, TERMS_VERSION, usernameSchema, type OnboardingInput, type ProfileUpdateInput } from "./schemas";

const RECOVERY_DAYS = 30;

// ───────────────────────── Lectura ─────────────────────────

/** Datos mínimos para mostrar a un usuario (autor de un post, lista de seguidores…). */
export interface UserCard {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isPrivate: boolean;
}

export interface Profile extends UserCard {
  bio: string | null;
  isMe: boolean;
  /** false = solo ficha básica (perfil privado que no sigo). */
  canViewFull: boolean;
  location: string | null;
  bannerUrl: string | null;
  accentColor: string | null;
  nameFont: FontId;
  favoriteGenres: { id: number; name: string; slug: string }[];
  anthem: SongInfo | null;
  stats: { followers: number; following: number; posts: number };
  /** Relación con quien mira (null si es su propio perfil). */
  relation: { following: "none" | "pending" | "accepted"; followsYou: boolean } | null;
  /** Insignias (en un perfil privado que no sigo, solo las de rol y las otorgadas). */
  badges: Badge[];
}

/** Tarjetas de usuario por id (lo usan otros módulos para pintar autores). */
export async function getUserCards(ids: string[]): Promise<Map<string, UserCard>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await db()
    .selectFrom("users")
    .select(["id", "username", "display_name", "avatar_path", "is_private"])
    .where("id", "in", unique)
    .where("status", "=", "active")
    .where("username", "is not", null)
    .execute();
  const avatars = await publicUrls(rows.map((r) => r.avatar_path));
  return new Map(
    rows.map((r, i) => [
      r.id,
      { id: r.id, username: r.username!, displayName: r.display_name, avatarUrl: avatars[i]!, isPrivate: r.is_private },
    ]),
  );
}

async function loadProfile(viewer: Viewer, where: { id: string } | { username: string }): Promise<Profile> {
  // Exactamente un criterio y con formato válido: un id vacío NO debe quitar el filtro
  // (hallazgo del estrés: getProfileById("") devolvía el perfil de otra persona)
  if ("id" in where && !UUID_RE.test(String(where.id))) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  if ("username" in where && !/^[a-z0-9_.]{3,30}$/i.test(String(where.username))) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  let q = db()
    .selectFrom("users as u")
    .innerJoin("user_stats as s", "s.user_id", "u.id")
    .selectAll("u")
    .select(["s.follower_count", "s.following_count", "s.post_count"])
    .select((eb) => eb.fn<boolean>("can_view_profile", [eb.val(viewer.id), eb.ref("u.id")]).as("can_view"))
    .where("u.status", "=", "active")
    .where("u.username", "is not", null);
  q = "id" in where ? q.where("u.id", "=", where.id) : q.where("u.username", "=", where.username.toLowerCase());
  const u = await q.executeTakeFirst();
  if (!u) throw new AppError("NOT_FOUND", "Perfil no encontrado");

  const isMe = u.id === viewer.id;
  const full = Boolean(u.can_view);
  const [genres, rel] = await Promise.all([
    full
      ? db()
          .selectFrom("user_favorite_genres as f")
          .innerJoin("genres as g", "g.id", "f.genre_id")
          .select(["g.id", "g.name", "g.slug"])
          .where("f.user_id", "=", u.id)
          .orderBy("g.name")
          .execute()
      : Promise.resolve([]),
    isMe
      ? Promise.resolve(null)
      : db()
          .selectFrom("follows")
          .select(["follower_id", "status"])
          .where((eb) =>
            eb.or([
              eb.and([eb("follower_id", "=", viewer.id), eb("followee_id", "=", u.id)]),
              eb.and([eb("follower_id", "=", u.id), eb("followee_id", "=", viewer.id), eb("status", "=", "accepted")]),
            ]),
          )
          .execute(),
  ]);
  const mine = rel?.find((r) => r.follower_id === viewer.id);

  return {
    id: u.id,
    username: u.username!,
    displayName: u.display_name,
    avatarUrl: await publicUrl(u.avatar_path),
    isPrivate: u.is_private,
    bio: u.bio,
    isMe,
    canViewFull: full,
    location: full ? u.location : null,
    bannerUrl: full ? await publicUrl(u.banner_path) : null,
    accentColor: u.accent_color,
    nameFont: u.name_font as FontId,
    favoriteGenres: genres,
    anthem: full && u.anthem_song_id ? await getSong(u.anthem_song_id).catch(() => null) : null,
    stats: { followers: u.follower_count, following: u.following_count, posts: u.post_count },
    relation: rel ? { following: mine?.status ?? "none", followsYou: rel.some((r) => r.follower_id === u.id) } : null,
    badges: await badgesFor(u.id, full),
  };
}

export function getProfileByUsername(viewer: Viewer, username: string): Promise<Profile> {
  return loadProfile(viewer, { username });
}

export function getProfileById(viewer: Viewer, id: string): Promise<Profile> {
  return loadProfile(viewer, { id });
}

/** Datos de la propia cuenta, incluido el estado del onboarding (acepta viewers sin completar). */
export async function getMyAccount(viewer: Pick<Viewer, "id">) {
  const u = await db()
    .selectFrom("users")
    .select(["id", "email", "username", "display_name", "avatar_path", "is_private", "role", "onboarding_completed_at", "terms_version", "username_changed_at", "two_factor_enabled", "accent_color", "tour_seen_at"])
    // Solo si existe; nunca se devuelve nada de la contraseña. En la misma
    // consulta: /api/session es la ruta que más se pide (cada carga de la app)
    .select((eb) =>
      eb
        .exists(eb.selectFrom("user_identities").select("id").where("user_identities.user_id", "=", viewer.id).where("password_hash", "is not", null))
        .as("has_password"),
    )
    .where("id", "=", viewer.id)
    .executeTakeFirst();
  if (!u) throw new AppError("NOT_FOUND", "Cuenta no encontrada");
  const nextUsernameChangeAt = u.username_changed_at ? new Date(u.username_changed_at.getTime() + 30 * 86_400_000) : null;
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.display_name,
    avatarUrl: await publicUrl(u.avatar_path),
    isPrivate: u.is_private,
    role: u.role,
    onboarded: u.onboarding_completed_at !== null,
    mustAcceptTerms: u.terms_version !== TERMS_VERSION,
    mfaEnabled: u.two_factor_enabled,
    /** false = la cuenta entra solo con Google (no tiene contraseña de Sonora). */
    hasPassword: Boolean(u.has_password),
    accentColor: u.accent_color,
    /** Staff sin MFA: la app debe pedirle que lo active antes de moderar. */
    mustEnableMfa: (u.role === "admin" || u.role === "dev") && !u.two_factor_enabled,
    nextUsernameChangeAt: nextUsernameChangeAt && nextUsernameChangeAt > new Date() ? nextUsernameChangeAt : null,
    /** Recorrido guiado sin ver: la web lo abre sola en el inicio (una vez por cuenta, en cualquier dispositivo). */
    tourPending: u.onboarding_completed_at !== null && u.tour_seen_at === null,
  };
}

/** El recorrido guiado ya se vio (terminado o saltado). Idempotente: solo escribe la primera vez. */
export async function markTourSeen(viewer: Pick<Viewer, "id">): Promise<void> {
  await rateLimit("tour", viewer.id);
  await db().updateTable("users").set({ tour_seen_at: new Date() }).where("id", "=", viewer.id).where("tour_seen_at", "is", null).execute();
}

// ───────────────────────── @usuario ─────────────────────────

/** Comprueba formato, que nadie lo use y que no esté reservado para otra persona. */
export async function isUsernameAvailable(username: string, forUserId?: string): Promise<boolean> {
  const parsed = usernameSchema.safeParse(username);
  if (!parsed.success) return false;
  const name = parsed.data;
  const taken = await db()
    .selectFrom("users")
    .select("id")
    .where("username", "=", name)
    .$if(Boolean(forUserId), (q) => q.where("id", "<>", forUserId!))
    .executeTakeFirst();
  if (taken) return false;
  const reserved = await db()
    .selectFrom("username_reservations")
    .select("user_id")
    .where("username", "=", name)
    .where("reserved_until", ">", new Date())
    .executeTakeFirst();
  return !reserved || reserved.user_id === forUserId;
}

export async function changeUsername(viewer: Viewer, username: string): Promise<void> {
  const name = validate(usernameSchema, username);
  await rateLimit("profile", viewer.id);
  try {
    await db().updateTable("users").set({ username: name }).where("id", "=", viewer.id).execute();
  } catch (e) {
    throw fromDbError(e); // la BD aplica el límite de 30 días y las reservas
  }
}

// ───────────────────────── Onboarding y perfil ─────────────────────────

async function assertGenresExist(ids: number[]): Promise<void> {
  const found = await db().selectFrom("genres").select("id").where("id", "in", ids).execute();
  if (found.length !== new Set(ids).size) throw new AppError("VALIDATION", "Algún género no existe");
}

async function replaceFavoriteGenres(tx: Parameters<Parameters<typeof withTx>[0]>[0], userId: string, ids: number[]) {
  await tx.deleteFrom("user_favorite_genres").where("user_id", "=", userId).execute();
  await tx
    .insertInto("user_favorite_genres")
    .values([...new Set(ids)].map((genre_id) => ({ user_id: userId, genre_id })))
    .execute();
}

/** Último paso del registro: @usuario, al menos 3 géneros y aceptar las políticas. */
export async function completeOnboarding(viewer: Pick<Viewer, "id">, input: OnboardingInput, meta: RequestMeta = { ip: null, userAgent: null }): Promise<void> {
  const data = validate(onboardingSchema, input);
  await rateLimit("profile", viewer.id);
  await assertGenresExist(data.genreIds);
  if (!(await isUsernameAvailable(data.username, viewer.id))) {
    throw new AppError("CONFLICT", "Ese nombre de usuario no está disponible");
  }
  try {
    await withTx(async (tx) => {
      await tx
        .updateTable("users")
        .set({
          username: data.username,
          terms_version: TERMS_VERSION,
          terms_accepted_at: new Date(),
          onboarding_completed_at: sql`coalesce(onboarding_completed_at, now())`,
        })
        .where("id", "=", viewer.id)
        .execute();
      await replaceFavoriteGenres(tx, viewer.id, data.genreIds);
      await tx.updateTable("privacy_preferences").set({ secondary_email: data.secondaryEmail, updated_at: new Date() }).where("user_id", "=", viewer.id).execute();
      // Trazabilidad: fecha, IP cifrada, navegador y versión de cada consentimiento
      await recordConsents(tx, viewer.id, meta, [
        { purpose: "terms_privacy", granted: true },
        { purpose: "age", granted: true },
        { purpose: "secondary_email", granted: data.secondaryEmail },
      ]);
    });
  } catch (e) {
    throw fromDbError(e);
  }
}

/** Acepta una versión nueva de las políticas. */
export async function acceptTerms(viewer: Pick<Viewer, "id">, meta: RequestMeta = { ip: null, userAgent: null }): Promise<void> {
  await rateLimit("account", viewer.id);
  await withTx(async (tx) => {
    await tx.updateTable("users").set({ terms_version: TERMS_VERSION, terms_accepted_at: new Date() }).where("id", "=", viewer.id).execute();
    await recordConsents(tx, viewer.id, meta, [{ purpose: "terms_privacy", granted: true }]);
  });
}

export async function updateProfile(viewer: Viewer, input: ProfileUpdateInput): Promise<void> {
  const d = validate(profileUpdateSchema, input);
  await rateLimit("profile", viewer.id);
  if (d.favoriteGenreIds) await assertGenresExist(d.favoriteGenreIds);
  try {
    await withTx(async (tx) => {
      const set = {
        ...(d.displayName !== undefined && { display_name: d.displayName }),
        ...(d.bio !== undefined && { bio: d.bio || null }),
        ...(d.location !== undefined && { location: d.location || null }),
        ...(d.accentColor !== undefined && { accent_color: d.accentColor }),
        ...(d.nameFont !== undefined && { name_font: d.nameFont }),
        ...(d.anthemSongId !== undefined && { anthem_song_id: d.anthemSongId }),
      };
      if (Object.keys(set).length) await tx.updateTable("users").set(set).where("id", "=", viewer.id).execute();
      if (d.favoriteGenreIds) await replaceFavoriteGenres(tx, viewer.id, d.favoriteGenreIds);
    });
  } catch (e) {
    throw fromDbError(e);
  }
  await awardBadges(viewer.id); // Con identidad
}

/** Perfil público ↔ privado. La BD acepta solicitudes pendientes y recalcula los posts descubribles. */
export async function setPrivacy(viewer: Viewer, isPrivate: boolean): Promise<void> {
  await rateLimit("profile", viewer.id);
  await db().updateTable("users").set({ is_private: isPrivate }).where("id", "=", viewer.id).execute();
}

// ───────────────────────── Fotos ─────────────────────────

async function setImage(viewer: Viewer, column: "avatar_path" | "banner_path", kind: "avatar" | "banner", file: Buffer): Promise<string> {
  await rateLimit("upload", viewer.id);
  const { path } = await uploadImage(kind, viewer.id, file);
  try {
    // La foto anterior pasa a la cola de borrado por trigger
    await db().updateTable("users").set({ [column]: path }).where("id", "=", viewer.id).execute();
  } catch (e) {
    await discardUpload(path);
    throw fromDbError(e);
  }
  await awardBadges(viewer.id); // Con identidad
  return (await publicUrl(path))!;
}

export const setAvatar = (viewer: Viewer, file: Buffer) => setImage(viewer, "avatar_path", "avatar", file);
export const setBanner = (viewer: Viewer, file: Buffer) => setImage(viewer, "banner_path", "banner", file);

export async function removeAvatar(viewer: Viewer): Promise<void> {
  await rateLimit("profile", viewer.id);
  await db().updateTable("users").set({ avatar_path: null }).where("id", "=", viewer.id).execute();
}

export async function removeBanner(viewer: Viewer): Promise<void> {
  await rateLimit("profile", viewer.id);
  await db().updateTable("users").set({ banner_path: null }).where("id", "=", viewer.id).execute();
}

// ───────────────────────── Borrar y recuperar la cuenta ─────────────────────────

/** "Borrar cuenta": desaparece de inmediato; se puede recuperar durante 30 días. */
/**
 * «Borrar cuenta» (recuperable 30 días). Exige una sesión iniciada hace poco
 * (FRESH_MINUTES): con una sesión robada no se puede borrar la cuenta de nadie.
 */
export async function deactivateAccount(viewer: Viewer & { sessionCreatedAt?: Date | null }): Promise<void> {
  await rateLimit("account", viewer.id);
  if (isStale(viewer.sessionCreatedAt ?? null)) {
    securityLog("warn", "deactivate_stale_session", { actorId: viewer.id });
    throw new AppError("FORBIDDEN", `Por seguridad, cierra sesión y vuelve a entrar (hace menos de ${FRESH_MINUTES} minutos) para borrar tu cuenta.`);
  }
  await db().updateTable("users").set({ status: "deactivated", deactivated_at: new Date() }).where("id", "=", viewer.id).where("status", "=", "active").execute();
  await revokeUserSessions(viewer.id);
}

/** Recupera una cuenta desactivada dentro del plazo. Devuelve false si ya no es posible. */
export async function reactivateAccount(userId: string): Promise<boolean> {
  await rateLimit("account", userId);
  const res = await db()
    .updateTable("users")
    .set({ status: "active", deactivated_at: null })
    .where("id", "=", userId)
    .where("status", "=", "deactivated")
    .where("deactivated_at", ">", new Date(Date.now() - RECOVERY_DAYS * 86_400_000))
    .executeTakeFirst();
  return Number(res.numUpdatedRows) === 1;
}

/** Elimina definitivamente las cuentas desactivadas hace más de 30 días (lo ejecuta el worker). */
export async function purgeDeactivatedAccounts(): Promise<number> {
  const before = new Date(Date.now() - RECOVERY_DAYS * 86_400_000);
  // Por tandas pequeñas: cada cuenta arrastra en cascada todo lo suyo
  return inBatches(async (n) => {
    const res = await db()
      .deleteFrom("users")
      .where("id", "in", (eb) => eb.selectFrom("users").select("id").where("status", "=", "deactivated").where("deactivated_at", "<", before).limit(n).forUpdate().skipLocked())
      .executeTakeFirst();
    return Number(res.numDeletedRows);
  }, { batch: 50 });
}

/** Borra las reservas de @usuario vencidas (lo ejecuta el worker). */
export async function purgeExpiredUsernameReservations(): Promise<number> {
  const now = new Date();
  return inBatches(async (n) => {
    const res = await db()
      .deleteFrom("username_reservations")
      .where("username", "in", (eb) => eb.selectFrom("username_reservations").select("username").where("reserved_until", "<", now).limit(n))
      .executeTakeFirst();
    return Number(res.numDeletedRows);
  });
}

/**
 * Bytes de la foto de perfil de una cuenta activa (la misma que ya ve todo el
 * mundo en su tarjeta). La web la usa para dibujar la imagen de «Compartir
 * perfil» desde su propio dominio. null si no tiene foto guardada en Sonora.
 */
export async function avatarImage(viewer: Viewer, username: string): Promise<Buffer | null> {
  if (!/^[a-z0-9_.]{3,30}$/i.test(String(username))) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  await rateLimit("feed", viewer.id);
  const u = await db().selectFrom("users").select("avatar_path").where("username", "=", username).where("status", "=", "active").executeTakeFirst();
  if (!u) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  return u.avatar_path ? readAvatar(u.avatar_path) : null;
}

/**
 * Tarjeta pública mínima de un perfil (nombre, @usuario y si tiene foto) para la
 * vista previa de los enlaces que se comparten (/@usuario). Sin sesión, así que
 * solo de cuentas activas y PÚBLICAS; un perfil privado no enseña nada (404).
 * Límite por IP (las redes piden la vista previa una vez por enlace).
 */
export async function publicCard(username: string, ip: string | null): Promise<{ username: string; displayName: string; hasAvatar: boolean }> {
  if (!/^[a-z0-9_.]{3,30}$/i.test(String(username))) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  await rateLimit("feed", `ip:${ip ?? "desconocida"}`);
  const u = await db()
    .selectFrom("users")
    .select(["username", "display_name", "avatar_path"])
    .where("username", "=", username)
    .where("status", "=", "active")
    .where("is_private", "=", false)
    .where("onboarding_completed_at", "is not", null)
    .executeTakeFirst();
  if (!u) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  return { username: u.username!, displayName: u.display_name, hasAvatar: Boolean(u.avatar_path) };
}

/** La foto de un perfil PÚBLICO en PNG para la vista previa. null si no tiene. */
export async function publicAvatarPng(username: string, ip: string | null): Promise<Buffer | null> {
  await publicCard(username, ip);
  const u = await db().selectFrom("users").select("avatar_path").where("username", "=", username).executeTakeFirst();
  return u?.avatar_path ? avatarPng(u.avatar_path) : null;
}

