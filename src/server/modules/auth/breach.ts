import { createHash } from "node:crypto";
import { APIError } from "better-auth/api";
import { env } from "../../core/env";
import { securityLog } from "../../core/log";

/**
 * Contraseñas filtradas (OWASP A07, ASVS 2.1.7): al registrarse, cambiar o
 * restablecer la contraseña se comprueba contra Have I Been Pwned.
 *
 * Privacidad (k-anonimato): solo sale del servidor el PREFIJO de 5
 * caracteres del SHA-1 de la contraseña; la comparación se hace aquí. La
 * cabecera Add-Padding oculta incluso el tamaño de la respuesta.
 *
 * Falla ABIERTO: si el servicio tarda más de 2 s o falla, se deja pasar y se
 * registra (que un tercero caído no impida registrarse, y que no sea una vía
 * de DoS). El plugin oficial falla cerrado; por eso no se usa.
 *
 * PASSWORD_BREACH_CHECK=on|off; por defecto on solo en producción.
 */
const PATHS: Record<string, "password" | "newPassword"> = {
  "/sign-up/email": "password",
  "/change-password": "newPassword",
  "/reset-password": "newPassword",
};
const TIMEOUT_MS = 2000;

export function breachCheckEnabled(): boolean {
  const e = env();
  return (e.PASSWORD_BREACH_CHECK ?? (e.NODE_ENV === "production" ? "on" : "off")) === "on";
}

/** true = filtrada, false = no aparece, null = no se pudo comprobar. */
export async function isPasswordBreached(password: string): Promise<boolean | null> {
  const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "Sonora-password-check" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.text()).slice(0, 2_000_000);
    for (const line of body.split("\n")) {
      const [s, count] = line.trim().split(":");
      // Las líneas de relleno llevan cuenta 0
      if (s === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch (err) {
    securityLog("warn", "breach_check_unavailable", { error: err instanceof Error ? err.message : "desconocido" });
    return null;
  }
}

export async function rejectBreachedPassword(path: string | undefined, body: unknown): Promise<void> {
  const field = path ? PATHS[path] : undefined;
  if (!field || !breachCheckEnabled()) return;
  const password = (body as Record<string, unknown> | undefined)?.[field];
  if (typeof password !== "string" || !password) return;
  if ((await isPasswordBreached(password)) === true) {
    throw new APIError("BAD_REQUEST", {
      code: "PASSWORD_COMPROMISED",
      message: "Esa contraseña aparece en filtraciones de datos conocidas. Elige otra distinta.",
    });
  }
}
