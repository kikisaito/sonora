/**
 * A07 / privacidad: el alta con correo no revela si un correo ya tiene cuenta.
 *
 * Better Auth, cuando el correo ya existe y se exige verificarlo, responde con
 * un usuario falso para no delatarlo, pero ese usuario lleva un id con otro
 * formato que el de los reales (uuid_v7 de la BD): comparando los dos se podía
 * saber quién está registrado. Aquí la respuesta del alta se reduce siempre a
 * lo mismo, exista o no el correo. La web solo mira si hubo error.
 */
import { isAPIError } from "better-auth/api";

export const SIGN_UP_RESPONSE = { token: null, user: null } as const;

/** Devuelve la respuesta que debe ver el cliente, o null si no hay que tocarla. */
export function signUpResponse(
  path: string | undefined,
  returned: unknown,
): typeof SIGN_UP_RESPONSE | null {
  if (path !== "/sign-up/email") return null;
  if (isAPIError(returned) || returned instanceof Response) return null;
  return SIGN_UP_RESPONSE;
}
