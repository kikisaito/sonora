import { db } from "../../core/db";
import { inBatches } from "../../core/batch";
import { securityLog } from "../../core/log";
import { sendWelcomeEmail } from "../mail";

/**
 * Borra la cuenta sin verificar que use este email (y en cascada sus
 * identidades y sesiones). Nunca toca una cuenta verificada.
 */
export async function purgeUnverifiedUser(email: string): Promise<number> {
  const res = await db().deleteFrom("users").where("email", "=", email.toLowerCase()).where("email_verified", "=", false).executeTakeFirst();
  const n = Number(res.numDeletedRows);
  if (n > 0) securityLog("warn", "unverified_account_purged_on_google_login", { count: n });
  return n;
}

/** Registros sin verificar más antiguos que `hours` (lo ejecuta el worker). */
export async function purgeStaleUnverifiedUsers(hours = 24): Promise<number> {
  const before = new Date(Date.now() - hours * 3_600_000);
  // Por tandas: un ataque de registros masivos no debe dejar la limpieza atascada
  return inBatches(async (n) => {
    const res = await db()
      .deleteFrom("users")
      .where("id", "in", (eb) => eb.selectFrom("users").select("id").where("email_verified", "=", false).where("created_at", "<", before).limit(n).forUpdate().skipLocked())
      .executeTakeFirst();
    return Number(res.numDeletedRows);
  }, { batch: 200 });
}

/** Borra sesiones y tokens de verificación caducados (lo ejecuta el worker). */
export async function purgeExpiredAuthData(): Promise<void> {
  const now = new Date();
  await inBatches(async (n) => {
    const r = await db().deleteFrom("sessions").where("id", "in", (eb) => eb.selectFrom("sessions").select("id").where("expires_at", "<", now).limit(n)).executeTakeFirst();
    return Number(r.numDeletedRows);
  });
  await inBatches(async (n) => {
    const r = await db().deleteFrom("verifications").where("id", "in", (eb) => eb.selectFrom("verifications").select("id").where("expires_at", "<", now).limit(n)).executeTakeFirst();
    return Number(r.numDeletedRows);
  });
}

/**
 * Envía el correo de bienvenida una sola vez: la marca se pone antes de
 * enviar, de forma atómica, para que dos llamadas simultáneas no lo dupliquen.
 */
export async function sendWelcomeIfNeeded(userId: string): Promise<boolean> {
  const row = await db()
    .updateTable("users")
    .set({ welcome_email_sent_at: new Date() })
    .where("id", "=", userId)
    .where("welcome_email_sent_at", "is", null)
    .where("email_verified", "=", true)
    .returning(["email", "display_name"])
    .executeTakeFirst();
  if (!row) return false;
  await sendWelcomeEmail(row.email, row.display_name);
  return true;
}

/** Cierra todas las sesiones de un usuario (suspensión, desactivación). */
export async function revokeUserSessions(userId: string): Promise<void> {
  await db().deleteFrom("sessions").where("user_id", "=", userId).execute();
}
