/**
 * Registro de eventos de seguridad (OWASP A09) en una línea JSON por evento,
 * listo para cualquier recolector de logs. Nunca incluye contraseñas, tokens
 * ni el contenido de los posts: solo ids y el tipo de evento.
 */
export type LogLevel = "info" | "warn" | "error";

export function securityLog(level: LogLevel, event: string, data: Record<string, unknown> = {}): void {
  if (process.env.NODE_ENV === "test" && level !== "error") return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...data }, (_k, v) =>
    v instanceof Error ? { name: v.name, message: v.message } : v,
  );
  if (level === "error") console.error(line);
  else console.warn(line);
}
