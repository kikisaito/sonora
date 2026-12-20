import { sql } from "kysely";
import { inBatches } from "./batch";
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
  /** Éxitos del proveedor para Explorar (en caché: casi nunca llega al proveedor). */
  "catalog.chart": { max: 30, windowSec: 60 },
  /** Vista previa de un éxito de Explorar (puede llegar al proveedor: en caché 10 min). */
  "catalog.preview": { max: 30, windowSec: 60 },
  /** Buscar GIF en GIPHY (la clave gratuita admite pocas búsquedas por hora: además hay caché). */
  "gif.search": { max: 30, windowSec: 60 },
  /** Tope por hora: una sola persona no puede agotar la cuota de GIPHY de todo Sonora. */
  "gif.search.hour": { max: 150, windowSec: 3600 },
  "upload": { max: 30, windowSec: 3600 },
  /** Fotos y vídeos del carrusel de una publicación (hasta 10 por post). */
  "post.media": { max: 80, windowSec: 3600 },
  "profile": { max: 60, windowSec: 3600 },
  /** Aceptar términos, reactivar o borrar la cuenta: pocas veces por hora. */
  "account": { max: 10, windowSec: 3600 },
  /** Marcar el recorrido guiado como visto (una escritura idempotente). */
  "tour": { max: 20, windowSec: 3600 },
  "feed": { max: 240, windowSec: 60 },
  /** Calcular el ranking de "Para ti" es lo más caro: muy pocas veces por minuto. */
  "feed.rank": { max: 6, windowSec: 60 },
  /** Comentar o borrar comentarios. */
  "comment": { max: 60, windowSec: 3600 },
  /** Dar o quitar la nota de un comentario (cada vez puede crear un aviso). */
  "comment.like": { max: 150, windowSec: 3600 },
  /** Escuchar la canción de un estado: puede pedir la preview al proveedor. */
  "status.play": { max: 30, windowSec: 60 },
  /** Privacidad: cambiar preferencias, exportar datos (caro) y solicitudes ARCO. */
  "privacy": { max: 30, windowSec: 3600 },
  "privacy.export": { max: 5, windowSec: 3600 },
  "privacy.arco": { max: 5, windowSec: 86400 },
  /** Panel de métricas (consultas de conteo): pocas veces por minuto. */
  "staff.metrics": { max: 20, windowSec: 60 },
  /** Dar o quitar insignias a mano. */
  "staff.badges": { max: 60, windowSec: 3600 },
  /** Invitar a moderar o quitar a alguien del equipo. */
  "staff.team": { max: 30, windowSec: 3600 },
} as const;

export type LimitName = keyof typeof LIMITS;

/**
 * Contador local (por proceso) que se consulta ANTES de la BD: una vez que
 * alguien supera su límite, los rechazos siguientes salen de memoria y no
 * escriben en Postgres (si no, una inundación convertiría la defensa en un
 * ataque contra la propia BD). La BD sigue siendo la fuente de verdad entre
 * procesos. Tabla acotada para no crecer sin fin.
 */
const LOCAL_MAX_ENTRIES = 50_000;
const local = new Map<string, { windowStart: number; count: number }>();

function localHit(key: string, max: number, windowSec: number, now: number): boolean {
  let e = local.get(key);
  if (!e || now - e.windowStart >= windowSec * 1000) {
    e = { windowStart: now, count: 0 };
    if (!local.has(key) && local.size >= LOCAL_MAX_ENTRIES) local.delete(local.keys().next().value!);
  }
  e.count++;
  local.set(key, e);
  return e.count > max;
}

/** Cuenta un uso de `action` por `subject` (normalmente el id del usuario) y lanza RATE_LIMITED si se pasa. */
export async function rateLimit(action: LimitName, subject: string): Promise<void> {
  const { max, windowSec } = LIMITS[action];
  const key = `${action}:${subject}`;
  if (localHit(key, max, windowSec, Date.now())) {
    throw new AppError("RATE_LIMITED", "Vas muy rápido. Espera un momento e inténtalo de nuevo.");
  }
  const { rows } = await sql<{ n: number }>`select hit_rate_limit(${key}, ${windowSec}) as n`.execute(db());
  const n = rows[0]?.n ?? 0;
  if (n > max) {
    if (n === max + 1) securityLog("warn", "rate_limited", { action, subject });
    throw new AppError("RATE_LIMITED", "Vas muy rápido. Espera un momento e inténtalo de nuevo.");
  }
}

/** Solo para pruebas: olvida los contadores locales. */
export function resetLocalRateLimits(): void {
  local.clear();
}

/** Borra contadores viejos (worker, diario). */
export async function purgeRateLimits(): Promise<number> {
  const before = new Date(Date.now() - 86_400_000);
  return inBatches(async (n) => {
    const res = await db().deleteFrom("rate_limits").where("key", "in", (eb) => eb.selectFrom("rate_limits").select("key").where("window_start", "<", before).limit(n)).executeTakeFirst();
    return Number(res.numDeletedRows);
  }, { batch: 5000 });
}
