"use client";

import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";
import { API_URL } from "./api";

/** Cliente de Better Auth (login, registro, MFA, contraseña). */
export const authClient = createAuthClient({
  // Better Auth vive en la API. Con API_URL absoluta (otro origen) la cookie
  // viaja con credentials; vacía = mismo origen (la web reenvía /api a la API)
  ...(API_URL ? { baseURL: `${API_URL}/api/auth` } : {}),
  fetchOptions: { credentials: "include" },
  plugins: [
    // Con MFA activo, la contraseña sola no da sesión: la página de login
    // recibe twoFactorRedirect y lleva a /mfa
    twoFactorClient(),
    // Entrar y gestionar passkeys (WebAuthn)
    passkeyClient(),
  ],
});

/** Traduce los códigos de error de Better Auth a mensajes en español. */
const MESSAGES: Record<string, string> = {
  STALE_SESSION: "Por seguridad, cierra sesión y vuelve a entrar para cambiar la verificación en dos pasos.",
  INVALID_EMAIL_OR_PASSWORD: "Email o contraseña incorrectos",
  EMAIL_NOT_VERIFIED: "Confirma tu correo antes de entrar (revisa tu bandeja)",
  USER_ALREADY_EXISTS: "Revisa tu correo para continuar",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Revisa tu correo para continuar",
  PASSWORD_TOO_SHORT: "La contraseña debe tener al menos 12 caracteres",
  PASSWORD_TOO_LONG: "La contraseña es demasiado larga",
  INVALID_PASSWORD: "Contraseña incorrecta",
  INVALID_TOKEN: "El enlace no es válido o caducó",
  INVALID_CODE: "Código incorrecto",
  INVALID_TWO_FACTOR_COOKIE: "La verificación caducó: vuelve a iniciar sesión",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Demasiados intentos: vuelve a iniciar sesión",
  ACCOUNT_TEMPORARILY_LOCKED: "Cuenta bloqueada 15 minutos por demasiados intentos",
  INVALID_BACKUP_CODE: "Código de respaldo incorrecto o ya usado",
  PASSWORD_COMPROMISED: "Esa contraseña aparece en filtraciones de datos conocidas. Elige otra distinta.",
  SESSION_NOT_FRESH: "Por seguridad, vuelve a iniciar sesión y repite la acción",
};

export function authErrorMessage(error: { code?: string; status?: number; message?: string } | null | undefined): string {
  if (!error) return "";
  if (error.status === 429) {
    // El bloqueo por cuenta trae su propio mensaje (en español)
    return error.message?.startsWith("Demasiados intentos fallidos") ? error.message : "Demasiados intentos. Espera un momento.";
  }
  return (error.code && MESSAGES[error.code]) || "No se pudo completar. Inténtalo de nuevo.";
}
