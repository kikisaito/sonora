/**
 * Módulo privacy: cumplimiento de la LFPDPPP (material de Ética y Legislación en TI).
 * Dueño de: consent_records, privacy_preferences, arco_requests.
 *
 * - Trazabilidad del consentimiento: fecha, IP cifrada, navegador y versión aceptada.
 * - Finalidades secundarias (opt-in) y oposición al perfilado.
 * - Derechos ARCO: exportar mis datos (Acceso) y solicitudes con plazo de 20 días hábiles.
 */
import { sql } from "kysely";
import { z } from "zod";
import { decryptText, encryptText } from "../../core/crypto";
import { db } from "../../core/db";
import { AppError } from "../../core/errors";
import { securityLog } from "../../core/log";
import { decodeCursor, pageSize, toPage, UUID_RE, type Page } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import { safeText } from "../../core/text";
import { validate } from "../../core/validate";
import { requireStaff, type Viewer } from "../../core/viewer";

/** Versión vigente del Aviso de privacidad y los Términos (subirla obliga a aceptarlos de nuevo). */
export const PRIVACY_DOCS_VERSION = "2026-12-16.1";
/** Plazo legal para responder una solicitud ARCO. */
export const ARCO_BUSINESS_DAYS = 20;

export type ConsentPurpose = "terms_privacy" | "age" | "secondary_email" | "personalization";

/** Lo que llega de la petición HTTP para la trazabilidad (lo pone la capa de entrada). */
export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

// ───────────────────────── Consentimiento ─────────────────────────

type Executor = Pick<ReturnType<typeof db>, "insertInto">;

/** Registra uno o varios consentimientos en la misma transacción que el cambio que los motiva. */
export async function recordConsents(
  exec: Executor,
  userId: string,
  meta: RequestMeta,
  entries: { purpose: ConsentPurpose; granted: boolean }[],
): Promise<void> {
  if (!entries.length) return;
  const ip = meta.ip ? encryptText(meta.ip.slice(0, 64)) : null;
  const ua = meta.userAgent ? meta.userAgent.slice(0, 300) : null;
  await exec
    .insertInto("consent_records")
    .values(entries.map((e) => ({ user_id: userId, purpose: e.purpose, granted: e.granted, document_version: PRIVACY_DOCS_VERSION, ip_encrypted: ip, user_agent: ua })))
    .execute();
}

export interface PrivacySettings {
  /** Finalidad secundaria: recibir novedades por correo. */
  secondaryEmail: boolean;
  /** false = me opongo a las recomendaciones personalizadas. */
  personalization: boolean;
  documentVersion: string;
  consents: { purpose: ConsentPurpose; granted: boolean; documentVersion: string; createdAt: Date }[];
}

export async function getPrivacySettings(viewer: Viewer): Promise<PrivacySettings> {
  const [prefs, consents] = await Promise.all([
    db().selectFrom("privacy_preferences").select(["secondary_email", "personalization"]).where("user_id", "=", viewer.id).executeTakeFirst(),
    db()
      .selectFrom("consent_records")
      .select(["purpose", "granted", "document_version", "created_at"])
      .where("user_id", "=", viewer.id)
      // id sigue el orden real de escritura (también con cambios simultáneos)
      .orderBy("id", "desc")
      .limit(50)
      .execute(),
  ]);
  return {
    secondaryEmail: prefs?.secondary_email ?? false,
    personalization: prefs?.personalization ?? true,
    documentVersion: PRIVACY_DOCS_VERSION,
    consents: consents.map((c) => ({ purpose: c.purpose, granted: c.granted, documentVersion: c.document_version, createdAt: c.created_at })),
  };
}

const preferencesInput = z
  .object({ secondaryEmail: z.boolean().optional(), personalization: z.boolean().optional() })
  .refine((v) => v.secondaryEmail !== undefined || v.personalization !== undefined, "Nada que cambiar");
export type PreferencesInput = z.input<typeof preferencesInput>;

/** Cambiar las preferencias es dar o revocar consentimiento: queda registrado. */
export async function updatePrivacyPreferences(viewer: Viewer, input: PreferencesInput, meta: RequestMeta): Promise<PrivacySettings> {
  const d = validate(preferencesInput, input);
  await rateLimit("privacy", viewer.id);
  await db()
    .transaction()
    .execute(async (tx) => {
      const before = await tx.selectFrom("privacy_preferences").select(["secondary_email", "personalization"]).where("user_id", "=", viewer.id).forUpdate().executeTakeFirst();
      const changes: { purpose: ConsentPurpose; granted: boolean }[] = [];
      if (d.secondaryEmail !== undefined && d.secondaryEmail !== before?.secondary_email) changes.push({ purpose: "secondary_email", granted: d.secondaryEmail });
      if (d.personalization !== undefined && d.personalization !== before?.personalization) changes.push({ purpose: "personalization", granted: d.personalization });
      if (!changes.length) return;
      await tx
        .insertInto("privacy_preferences")
        .values({ user_id: viewer.id, secondary_email: d.secondaryEmail ?? before?.secondary_email ?? false, personalization: d.personalization ?? before?.personalization ?? true })
        .onConflict((oc) =>
          oc.column("user_id").doUpdateSet({
            ...(d.secondaryEmail !== undefined && { secondary_email: d.secondaryEmail }),
            ...(d.personalization !== undefined && { personalization: d.personalization }),
            updated_at: sql`now()`,
          }),
        )
        .execute();
      await recordConsents(tx, viewer.id, meta, changes);
    });
  securityLog("info", "privacy_preferences_changed", { userId: viewer.id });
  return getPrivacySettings(viewer);
}

/** ¿Acepta recomendaciones personalizadas? (lo leen reco y feed). */
export async function allowsPersonalization(userId: string): Promise<boolean> {
  const r = await db().selectFrom("privacy_preferences").select("personalization").where("user_id", "=", userId).executeTakeFirst();
  return r?.personalization ?? true;
}

// ───────────────────────── Derecho de Acceso: exportar mis datos ─────────────────────────

/**
 * Todos los datos personales de la cuenta en JSON (Acceso y portabilidad).
 * Solo lee: cada sección es la consulta directa sobre las tablas del usuario.
 */
export async function exportMyData(viewer: Viewer, meta: RequestMeta): Promise<Record<string, unknown>> {
  await rateLimit("privacy.export", viewer.id);
  const uid = viewer.id;
  const q = db();
  const [account, genres, posts, likes, saves, reposts, following, followers, groups, discoveries, plays, status, tiles, sessions, consents, arco, prefs, identities, comments, commentLikes, backdrop, spaceMedia, postMedia] = await Promise.all([
    q
      .selectFrom("users")
      .select(["email", "email_verified", "username", "display_name", "bio", "location", "accent_color", "name_font", "is_private", "role", "status", "created_at", "updated_at", "terms_version", "terms_accepted_at", "onboarding_completed_at", "two_factor_enabled", "avatar_path", "banner_path"])
      .where("id", "=", uid)
      .executeTakeFirstOrThrow(),
    q.selectFrom("user_favorite_genres as f").innerJoin("genres as g", "g.id", "f.genre_id").select("g.name").where("f.user_id", "=", uid).execute(),
    q
      .selectFrom("posts as p")
      .innerJoin("songs as s", "s.id", "p.song_id")
      .select(["p.id", "p.short_id", "s.title as song", "p.description", "p.text_font", "p.sticker_badge", "p.visibility", "p.image_path", "p.created_at", "p.edited_at", "p.deleted_at"])
      .where("p.author_id", "=", uid)
      .orderBy("p.created_at", "desc")
      .execute(),
    q.selectFrom("likes").select(["post_id", "created_at"]).where("user_id", "=", uid).orderBy("created_at", "desc").execute(),
    q.selectFrom("saves").select(["post_id", "created_at"]).where("user_id", "=", uid).orderBy("created_at", "desc").execute(),
    q.selectFrom("reposts").select(["post_id", "created_at"]).where("user_id", "=", uid).orderBy("created_at", "desc").execute(),
    q.selectFrom("follows as f").innerJoin("users as u", "u.id", "f.followee_id").select(["u.username", "f.status", "f.created_at"]).where("f.follower_id", "=", uid).execute(),
    q.selectFrom("follows as f").innerJoin("users as u", "u.id", "f.follower_id").select(["u.username", "f.status", "f.created_at"]).where("f.followee_id", "=", uid).execute(),
    q
      .selectFrom("audience_groups as g")
      .select((eb) => [
        "g.name",
        "g.is_close_friends",
        "g.created_at",
        eb
          .selectFrom("audience_group_members as m")
          .innerJoin("users as u", "u.id", "m.member_id")
          .select(sql<string[]>`coalesce(array_agg(u.username), '{}')`.as("members"))
          .whereRef("m.group_id", "=", "g.id")
          .as("members"),
      ])
      .where("g.owner_id", "=", uid)
      .execute(),
    q.selectFrom("discoveries as d").innerJoin("songs as s", "s.id", "d.song_id").select(["s.title as song", "d.discovered_at"]).where("d.user_id", "=", uid).orderBy("d.discovered_at", "desc").execute(),
    q.selectFrom("plays").select(["post_id", "played_on", "listened_ms"]).where("user_id", "=", uid).orderBy("played_on", "desc").limit(5000).execute(),
    q.selectFrom("profile_status").select(["text", "song_id", "set_at"]).where("user_id", "=", uid).executeTakeFirst(),
    q.selectFrom("profile_tiles").select(["kind", "text", "song_id", "artist_id", "position", "font"]).where("user_id", "=", uid).orderBy("position").execute(),
    q.selectFrom("sessions").select(["created_at", "expires_at", "ip_address", "user_agent"]).where("user_id", "=", uid).execute(),
    q.selectFrom("consent_records").select(["purpose", "granted", "document_version", "ip_encrypted", "user_agent", "created_at"]).where("user_id", "=", uid).orderBy("id").execute(),
    q.selectFrom("arco_requests").select(["right_type", "status", "details_encrypted", "response", "created_at", "due_at", "resolved_at"]).where("user_id", "=", uid).orderBy("created_at").execute(),
    q.selectFrom("privacy_preferences").select(["secondary_email", "personalization", "updated_at"]).where("user_id", "=", uid).executeTakeFirst(),
    q.selectFrom("user_identities").select(["provider_id", "created_at"]).where("user_id", "=", uid).execute(),
    q.selectFrom("comments").select(["post_id", "body", "created_at"]).where("author_id", "=", uid).orderBy("created_at", "desc").execute(),
    q.selectFrom("comment_likes").select(["comment_id", "created_at"]).where("user_id", "=", uid).orderBy("created_at", "desc").execute(),
    q.selectFrom("profile_backdrop").select(["kind", "colors", "angle", "media_id", "gif_id", "blur", "dim", "updated_at"]).where("user_id", "=", uid).executeTakeFirst(),
    q.selectFrom("space_media").select(["id", "kind", "path", "created_at"]).where("user_id", "=", uid).orderBy("created_at").execute(),
    q.selectFrom("post_media").select(["post_id", "position", "kind", "path", "gif_id", "created_at"]).where("user_id", "=", uid).orderBy("created_at").execute(),
  ]);
  securityLog("info", "personal_data_exported", { userId: uid, ip: meta.ip ? "registrada" : "desconocida" });
  return {
    generatedAt: new Date().toISOString(),
    notice:
      "Copia de tus datos personales en Sonora (derecho de Acceso, LFPDPPP). Las contraseñas no se incluyen: solo se guarda su huella (hash). Las imágenes se identifican por su ruta en el almacenamiento.",
    account,
    signInMethods: identities.map((i) => ({ provider: i.provider_id, since: i.created_at })),
    favoriteGenres: genres.map((g) => g.name),
    privacyPreferences: prefs ?? null,
    consents: consents.map((c) => ({ ...c, ip_encrypted: undefined, ip: decryptText(c.ip_encrypted) })),
    arcoRequests: arco.map((a) => ({ ...a, details_encrypted: undefined, details: decryptText(a.details_encrypted) })),
    posts,
    likes,
    saves,
    reposts,
    comments,
    following,
    followers,
    audienceGroups: groups,
    discoveries,
    playsLast90Days: plays,
    status: status ?? null,
    spaceTiles: tiles,
    spaceFiles: spaceMedia,
    postFiles: postMedia,
    profileBackdrop: backdrop ?? null,
    commentNotesGiven: commentLikes,
    sessions,
  };
}

// ───────────────────────── Solicitudes ARCO ─────────────────────────

export type ArcoRight = "access" | "rectification" | "cancellation" | "opposition" | "revocation";
export type ArcoStatus = "pending" | "in_progress" | "resolved" | "rejected";

export interface ArcoRequest {
  id: string;
  right: ArcoRight;
  details: string;
  status: ArcoStatus;
  response: string | null;
  createdAt: Date;
  dueAt: Date;
  resolvedAt: Date | null;
}

/** Suma días hábiles (lunes a viernes) a una fecha, en UTC. */
export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d;
}

/** México no tiene horario de verano desde 2022: hora del centro = UTC−6. */
const MX_OFFSET_MS = 6 * 3600_000;

/**
 * Vencimiento de una solicitud ARCO: final (23:59:59, hora del centro de
 * México) del vigésimo día hábil. Contar en UTC desplazaba el día al mostrarlo.
 * No descuenta los días festivos oficiales.
 */
export function arcoDueDate(received: Date): Date {
  const local = new Date(received.getTime() - MX_OFFSET_MS); // fecha "de pared" en México
  const day = addBusinessDays(new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())), ARCO_BUSINESS_DAYS);
  return new Date(day.getTime() + MX_OFFSET_MS + 86_400_000 - 1000);
}

const arcoInput = z.object({
  right: z.enum(["access", "rectification", "cancellation", "opposition", "revocation"], { error: "Elige el derecho que quieres ejercer" }),
  details: safeText(2000, { min: 10, multiline: true, label: "La descripción" }),
});
export type ArcoInput = z.input<typeof arcoInput>;

const MAX_OPEN_REQUESTS = 5;

export async function createArcoRequest(viewer: Viewer, input: ArcoInput): Promise<ArcoRequest> {
  const d = validate(arcoInput, input);
  await rateLimit("privacy.arco", viewer.id);
  const now = new Date();
  const details = encryptText(d.details);
  // Contar e insertar bajo un bloqueo por persona: peticiones simultáneas no superan el máximo
  const row = await db()
    .transaction()
    .execute(async (tx) => {
      await sql`select pg_advisory_xact_lock(hashtextextended(${`arco:${viewer.id}`}, 0))`.execute(tx);
      const open = await tx
        .selectFrom("arco_requests")
        .select((eb) => eb.fn.countAll<string>().as("n"))
        .where("user_id", "=", viewer.id)
        .where("status", "in", ["pending", "in_progress"])
        .executeTakeFirstOrThrow();
      if (Number(open.n) >= MAX_OPEN_REQUESTS) {
        throw new AppError("CONFLICT", `Ya tienes ${MAX_OPEN_REQUESTS} solicitudes abiertas. Espera a que las respondamos.`);
      }
      return tx
        .insertInto("arco_requests")
        .values({ user_id: viewer.id, right_type: d.right, details_encrypted: details, due_at: arcoDueDate(now) })
        .returning(["id", "right_type", "status", "response", "created_at", "due_at", "resolved_at"])
        .executeTakeFirstOrThrow();
    });
  securityLog("info", "arco_request_created", { userId: viewer.id, requestId: row.id, right: d.right });
  return toArco({ ...row, details_encrypted: null }, d.details);
}

function toArco(
  r: { id: string; right_type: ArcoRight; status: ArcoStatus; response: string | null; created_at: Date; due_at: Date; resolved_at: Date | null; details_encrypted: string | null },
  details?: string,
): ArcoRequest {
  return {
    id: r.id,
    right: r.right_type,
    details: details ?? decryptText(r.details_encrypted) ?? "",
    status: r.status,
    response: r.response,
    createdAt: r.created_at,
    dueAt: r.due_at,
    resolvedAt: r.resolved_at,
  };
}

const ARCO_COLUMNS = ["id", "right_type", "status", "response", "created_at", "due_at", "resolved_at", "details_encrypted"] as const;

export async function listMyArcoRequests(viewer: Viewer): Promise<ArcoRequest[]> {
  const rows = await db().selectFrom("arco_requests").select(ARCO_COLUMNS).where("user_id", "=", viewer.id).orderBy("created_at", "desc").limit(50).execute();
  return rows.map((r) => toArco(r));
}

export interface StaffArcoRequest extends ArcoRequest {
  user: { id: string; username: string | null; email: string };
  overdue: boolean;
}

/** Panel del staff (con MFA): abiertas por vencimiento, o cerradas por fecha. */
export async function listArcoRequests(staff: Viewer, opts: { open?: boolean; cursor?: string | null; limit?: number } = {}): Promise<Page<StaffArcoRequest>> {
  requireStaff(staff);
  const size = pageSize(opts.limit);
  const c = decodeCursor(opts.cursor);
  const open = opts.open ?? true;
  const rows = await db()
    .selectFrom("arco_requests as a")
    .innerJoin("users as u", "u.id", "a.user_id")
    .select(["a.id", "a.right_type", "a.status", "a.response", "a.created_at", "a.due_at", "a.resolved_at", "a.details_encrypted", "u.id as user_id", "u.username", "u.email"])
    .$if(open, (q) => q.where("a.status", "in", ["pending", "in_progress"]))
    .$if(!open, (q) => q.where("a.status", "in", ["resolved", "rejected"]))
    // Abiertas: la que vence antes primero (usa arco_requests_open)
    .$if(Boolean(c), (q) => q.where((eb) => eb.or([eb("a.due_at", ">", c!.createdAt), eb.and([eb("a.due_at", "=", c!.createdAt), eb("a.id", ">", c!.id)])])))
    .orderBy("a.due_at", "asc")
    .orderBy("a.id", "asc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows.map((r) => ({ ...r, createdAt: r.due_at })), size);
  const now = Date.now();
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((r) => ({
      ...toArco(r),
      user: { id: r.user_id, username: r.username, email: r.email },
      overdue: (r.status === "pending" || r.status === "in_progress") && r.due_at.getTime() < now,
    })),
  };
}

const resolveInput = z.object({
  status: z.enum(["in_progress", "resolved", "rejected"]),
  response: safeText(2000, { multiline: true, label: "La respuesta" }).nullish(),
});

export async function updateArcoRequest(staff: Viewer, id: string, input: z.input<typeof resolveInput>): Promise<void> {
  const actor = requireStaff(staff);
  if (!UUID_RE.test(id)) throw new AppError("NOT_FOUND", "Solicitud no encontrada");
  const d = validate(resolveInput, input);
  if (d.status !== "in_progress" && !d.response) throw new AppError("VALIDATION", "Escribe la respuesta para la persona");
  const closing = d.status !== "in_progress";
  const res = await db()
    .updateTable("arco_requests")
    .set({ status: d.status, response: d.response ?? null, resolved_by: closing ? actor.id : null, resolved_at: closing ? new Date() : null })
    .where("id", "=", id)
    .where("status", "in", ["pending", "in_progress"])
    .executeTakeFirst();
  if (!Number(res.numUpdatedRows)) throw new AppError("NOT_FOUND", "Solicitud no encontrada o ya cerrada");
  securityLog("info", "arco_request_updated", { staffId: actor.id, requestId: id, status: d.status });
}
