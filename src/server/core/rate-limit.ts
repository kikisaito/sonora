import { sql } from "kysely";
import { db } from "./db";
import { AppError } from "./errors";
import { securityLog } from "./log";

/**
 * Límites de frecuencia por usuario y acción (OWASP A04). Ventana fija
 * guardada en Postgres (tabla rate_limits), así funciona igual con varios
 * procesos o servidores. Valores pensados para uso humano normal.
 */
export const LIMITS = {
  "post.create": { max: 15, windowSec: 3600 },
  "post.edit": { max: 60, windowSec: 3600 },
  "interaction": { max: 300, windowSec: 3600 },
  "play": { max: 600, windowSec: 3600 },
  "follow": { max: 100, windowSec: 3600 },
  "group": { max: 120, windowSec: 3600 },
  "report": { max: 20, windowSec: 3600 },
  "search": { max: 60, windowSec: 60 },
  "catalog.search": { max: 60, windowSec: 60 },
  "upload": { max: 30, windowSec: 3600 },
  "profile": { max: 60, windowSec: 3600 },
  "feed": { max: 240, windowSec: 60 },
} as const;

export type LimitName = keyof typeof LIMITS;

/** Cuenta un uso de `action` por `subject` (normalmente el id del usuario) y lanza RATE_LIMITED si se pasa. */
export async function rateLimit(action: LimitName, subject: string): Promise<void> {
  const { max, windowSec } = LIMITS[action];
  const { rows } = await sql<{ n: number }>`select hit_rate_limit(${`${action}:${subject}`}, ${windowSec}) as n`.execute(db());
  const n = rows[0]?.n ?? 0;
  if (n > max) {
    if (n === max + 1) securityLog("warn", "rate_limited", { action, subject });
    throw new AppError("RATE_LIMITED", "Vas muy rápido. Espera un momento e inténtalo de nuevo.");
  }
}

/** Borra contadores viejos (worker, diario). */
export async function purgeRateLimits(): Promise<number> {
  const res = await db().deleteFrom("rate_limits").where("window_start", "<", new Date(Date.now() - 86_400_000)).executeTakeFirst();
  return Number(res.numDeletedRows);
}
