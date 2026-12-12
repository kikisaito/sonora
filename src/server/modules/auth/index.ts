/**
 * Módulo auth: registro, verificación, Google, sesiones y el Viewer.
 * Dueño de: users (alta), user_identities, sessions, verifications.
 */
import { db } from "../../core/db";
import type { Viewer } from "../../core/viewer";
import { auth } from "./auth";

export { auth } from "./auth";
export {
  purgeUnverifiedUser,
  purgeStaleUnverifiedUsers,
  purgeExpiredAuthData,
  sendWelcomeIfNeeded,
  revokeUserSessions,
} from "./accounts";

export interface SessionUser extends Viewer {
  email: string;
}

/**
 * Convierte la sesión de la petición en un Viewer. `null` si no hay sesión
 * válida o la cuenta no está activa. `onboarded` indica si ya completó el
 * perfil (las páginas de onboarding aceptan Viewers sin completar).
 */
export async function getViewer(headers: Headers): Promise<SessionUser | null> {
  const session = await auth().api.getSession({ headers });
  if (!session) return null;
  const u = await db()
    .selectFrom("users")
    .select(["id", "email", "role", "status", "onboarding_completed_at", "email_verified", "two_factor_enabled"])
    .where("id", "=", session.user.id)
    .executeTakeFirst();
  if (!u || u.status !== "active" || !u.email_verified) return null;
  return { id: u.id, email: u.email, role: u.role, onboarded: u.onboarding_completed_at !== null, mfa: u.two_factor_enabled };
}
