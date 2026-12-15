/**
 * A07: cambiar la verificación en dos pasos exige un inicio de sesión reciente
 * en las cuentas sin contraseña (las de Google).
 *
 * Con `allowPasswordless`, Better Auth deja activar, desactivar, ver el secreto
 * TOTP o generar códigos de respaldo sin pedir contraseña a quien no la tiene.
 * Así, una sesión robada (un portátil abierto, una cookie copiada) bastaría
 * para quitar el segundo factor o llevarse el secreto. Las cuentas con
 * contraseña ya la vuelven a escribir; las demás deben haber entrado hace
 * poco (FRESH_MINUTES), como piden los bancos antes de un cambio sensible.
 */
import { APIError, getSessionFromCtx } from "better-auth/api";
import { db } from "../../core/db";
import { securityLog } from "../../core/log";

export const FRESH_MINUTES = 10;

const SENSITIVE = new Set(["/two-factor/enable", "/two-factor/disable", "/two-factor/get-totp-uri", "/two-factor/generate-backup-codes"]);

export const STALE_SESSION_MESSAGE = "Por seguridad, cierra sesión y vuelve a entrar para cambiar la verificación en dos pasos.";

/** true si la sesión se creó hace más de FRESH_MINUTES (o la fecha no es válida). */
export function isStale(createdAt: Date | string | null | undefined, now = Date.now()): boolean {
  const t = createdAt ? new Date(createdAt).getTime() : NaN;
  return !Number.isFinite(t) || now - t > FRESH_MINUTES * 60_000;
}

type Ctx = Parameters<typeof getSessionFromCtx>[0];

export async function requireFreshSessionFor2fa(ctx: Ctx): Promise<void> {
  if (!ctx.path || !SENSITIVE.has(ctx.path)) return;
  const session = await getSessionFromCtx(ctx);
  // Sin sesión, el propio endpoint responde 401
  if (!session) return;
  const withPassword = await db()
    .selectFrom("user_identities")
    .select("id")
    .where("user_id", "=", session.user.id)
    .where("password_hash", "is not", null)
    .executeTakeFirst();
  if (withPassword) return;
  if (isStale(session.session.createdAt)) {
    securityLog("warn", "two_factor_change_stale_session", { actorId: session.user.id, path: ctx.path });
    throw new APIError("FORBIDDEN", { code: "STALE_SESSION", message: STALE_SESSION_MESSAGE });
  }
}
