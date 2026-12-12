import { randomUUID } from "node:crypto";
import { securityLog } from "./log";

/**
 * Errores de la app. Cada módulo lanza AppError y la capa HTTP / Server
 * Actions lo convierte en respuesta con `toHttpError`.
 */
export type ErrorCode =
  | "UNAUTHENTICATED" // 401: no hay sesión
  | "FORBIDDEN" //       403: hay sesión pero no hay permiso
  | "NOT_FOUND" //       404: no existe o no se puede ver (no se distingue a propósito)
  | "VALIDATION" //      422: datos inválidos o una regla del negocio lo impide
  | "CONFLICT" //        409: ya existe (por ejemplo, @usuario ocupado)
  | "RATE_LIMITED" //    429: demasiadas peticiones seguidas
  | "UPSTREAM" //        502: falló el proveedor de música u otro servicio externo
  | "UNAVAILABLE" //     503: sobrecarga momentánea (descarte de carga); reintentar luego
  | "INTERNAL"; //       500

const HTTP_STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 422,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  UPSTREAM: 502,
  UNAVAILABLE: 503,
  INTERNAL: 500,
};

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AppError";
  }

  get status(): number {
    return HTTP_STATUS[this.code];
  }
}

interface PgError {
  code?: string;
  message?: string;
  constraint?: string;
}

/**
 * Traduce los errores de Postgres a AppError (lo aplica el cliente de BD a
 * TODAS las consultas). Reglas para no filtrar detalles internos (A05):
 * - Los errores lanzados por nuestros triggers (RAISE, sin `constraint`)
 *   llevan mensajes pensados para el usuario y se reutilizan.
 * - Las violaciones de restricciones llevan nombres de tablas y columnas:
 *   se sustituyen por un mensaje genérico.
 */
export function fromDbError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const e = err as PgError;
  const own = !e?.constraint && e?.message ? e.message : undefined;
  const cause = { cause: err };
  switch (e?.code) {
    case "23505": // unique_violation
      return new AppError("CONFLICT", own ?? "Ya existe", undefined, cause);
    case "23514": // check_violation
    case "23502": // not_null_violation
    case "22001": // texto demasiado largo
      return new AppError("VALIDATION", own ?? "Datos inválidos", undefined, cause);
    case "22021": // secuencia de bytes no válida
    case "22P05": // carácter no traducible (p. ej. \u0000)
    case "22003": // número fuera de rango
    case "22007": // fecha inválida
    case "22008":
      return new AppError("VALIDATION", "Datos inválidos", undefined, cause);
    case "22P02": // texto con formato inválido (p. ej. un id que no es UUID)
      return new AppError("NOT_FOUND", "No encontrado", undefined, cause);
    case "23503": // foreign_key_violation
      return new AppError("NOT_FOUND", "El recurso relacionado no existe", undefined, cause);
    case "42501": // insufficient_privilege (RAISE de nuestros triggers)
      return new AppError("FORBIDDEN", own ?? "No permitido", undefined, cause);
    case "40001": // serialization_failure
    case "40P01": // deadlock_detected
      return new AppError("CONFLICT", "Hubo un conflicto con otra operación; inténtalo de nuevo", undefined, cause);
    default:
      return new AppError("INTERNAL", "Error interno", undefined, cause);
  }
}

export interface HttpError {
  status: number;
  body: { error: ErrorCode; message: string; errorId?: string };
}

/**
 * Convierte cualquier error en una respuesta segura para el cliente. Los
 * errores no controlados se registran con un id y el cliente solo recibe
 * ese id: nunca mensajes, rutas ni trazas internas.
 */
export function toHttpError(err: unknown): HttpError {
  if (err instanceof AppError && err.code !== "INTERNAL") {
    return { status: err.status, body: { error: err.code, message: err.message } };
  }
  const errorId = randomUUID();
  securityLog("error", "unhandled_error", { errorId, error: err instanceof Error ? (err.cause ?? err) : err });
  return { status: 500, body: { error: "INTERNAL", message: "Error interno", errorId } };
}
