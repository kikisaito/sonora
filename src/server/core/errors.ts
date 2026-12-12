/**
 * Errores de la app. Cada módulo lanza AppError y la capa HTTP / Server
 * Actions lo convierte en una respuesta con el código adecuado.
 */
export type ErrorCode =
  | "UNAUTHENTICATED" // 401: no hay sesión
  | "FORBIDDEN" //       403: hay sesión pero no hay permiso
  | "NOT_FOUND" //       404: no existe o no se puede ver (no se distingue a propósito)
  | "VALIDATION" //      422: datos inválidos o una regla del negocio lo impide
  | "CONFLICT" //        409: ya existe (por ejemplo, @usuario ocupado)
  | "UPSTREAM" //        502: falló el proveedor de música u otro servicio externo
  | "INTERNAL"; //       500

const HTTP_STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 422,
  CONFLICT: 409,
  UPSTREAM: 502,
  INTERNAL: 500,
};

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }

  get status(): number {
    return HTTP_STATUS[this.code];
  }
}

/**
 * Traduce los errores de Postgres a AppError. Los triggers lanzan mensajes
 * pensados para el usuario (en español), así que se reutilizan tal cual.
 */
export function fromDbError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const e = err as { code?: string; message?: string; constraint?: string };
  switch (e?.code) {
    case "23505": // unique_violation
      return new AppError("CONFLICT", e.message ?? "Ya existe", { constraint: e.constraint });
    case "23514": // check_violation
    case "23502": // not_null_violation
    case "22001": // texto demasiado largo
      return new AppError("VALIDATION", e.message ?? "Datos inválidos", { constraint: e.constraint });
    case "23503": // foreign_key_violation
      return new AppError("NOT_FOUND", "El recurso relacionado no existe", { constraint: e.constraint });
    case "42501": // insufficient_privilege
      return new AppError("FORBIDDEN", e.message ?? "No permitido");
    default:
      return new AppError("INTERNAL", "Error interno");
  }
}
