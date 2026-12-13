import { createHash } from "node:crypto";
import { APIError, isAPIError } from "better-auth/api";
import { sql } from "kysely";
import { db } from "../../core/db";
import { securityLog } from "../../core/log";

/**
 * Bloqueo por cuenta en el paso de la contraseña (OWASP A07).
 * El límite por IP de Better Auth (5/min) no frena a quien reparte los
 * intentos contra UNA cuenta entre muchas IPs. Aquí se cuentan los fallos
 * por email: 10 en 15 minutos bloquean ese email 15 minutos.
 *
 * - Cuenta fallos también para emails que no existen: así el bloqueo no
 *   revela qué cuentas hay (A07, enumeración).
 * - El email se guarda como hash: la tabla de contadores no lista emails.
 * - Un login correcto borra el contador.
 * - Riesgo aceptado: alguien puede bloquear la cuenta de otra persona
 *   15 minutos (sigue pudiendo entrar con Google o restablecer contraseña).
 */
export const LOCKOUT = { maxFailures: 10, windowSec: 15 * 60 } as const;
const PATH = "/sign-in/email";

function keyFor(email: unknown): string | null {
  if (typeof email !== "string" || !email.trim()) return null;
  return "login.fail:" + createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

async function failures(key: string): Promise<number> {
  const row = await db()
    .selectFrom("rate_limits")
    .select("count")
    .where("key", "=", key)
    .where("window_start", ">", sql<Date>`now() - make_interval(secs => ${LOCKOUT.windowSec})`)
    .executeTakeFirst();
  return row?.count ?? 0;
}

type Body = { email?: unknown } | undefined;

/** Antes del login: rechaza si el email está bloqueado. */
export async function lockoutBefore(path: string | undefined, body: Body): Promise<void> {
  if (path !== PATH) return;
  const key = keyFor(body?.email);
  if (!key) return;
  if ((await failures(key)) >= LOCKOUT.maxFailures) {
    throw new APIError("TOO_MANY_REQUESTS", {
      message: "Demasiados intentos fallidos para esta cuenta. Espera 15 minutos o restablece tu contraseña.",
    });
  }
}

/** Después del login: cuenta el fallo o, si entró, borra el contador. */
export async function lockoutAfter(path: string | undefined, body: Body, returned: unknown): Promise<void> {
  if (path !== PATH) return;
  const key = keyFor(body?.email);
  if (!key) return;
  if (isAPIError(returned)) {
    // Solo cuentan los errores de credenciales, no los de validación
    if (returned.statusCode !== 401) return;
    const { rows } = await sql<{ n: number }>`select hit_rate_limit(${key}, ${LOCKOUT.windowSec}) as n`.execute(db());
    if (rows[0]?.n === LOCKOUT.maxFailures) securityLog("warn", "account_locked", { key: key.slice(0, 24) });
    return;
  }
  await db().deleteFrom("rate_limits").where("key", "=", key).execute();
}
