/**
 * Bloqueo por cuenta en el paso de la contraseña (OWASP A07).
 * Las llamadas directas a la API no pasan por el límite por IP: simulan un
 * ataque repartido entre muchas IP contra una sola cuenta.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { isAPIError } from "better-auth/api";
import { db } from "@/server/core/db";
import { auth } from "@/server/modules/auth";
import { LOCKOUT } from "@/server/modules/auth/lockout";
import { resetDb } from "../helpers/db";

const PASSWORD = "una-clave-muy-segura-123";

beforeEach(resetDb);

async function account(email: string) {
  await auth().api.signUpEmail({ body: { email, password: PASSWORD, name: "Persona" } });
  await db().updateTable("users").set({ email_verified: true }).where("email", "=", email).execute();
}

/** Código HTTP del intento (el error del hook "before" se lanza en vez de devolverse). */
async function signIn(email: string, password: string): Promise<number> {
  try {
    return (await auth().api.signInEmail({ body: { email, password }, asResponse: true })).status;
  } catch (err) {
    if (isAPIError(err)) return err.statusCode;
    throw err;
  }
}

describe("bloqueo por cuenta", () => {
  it(`tras ${LOCKOUT.maxFailures} fallos bloquea la cuenta, incluso con la contraseña correcta`, async () => {
    await account("ana@test.local");
    for (let i = 0; i < LOCKOUT.maxFailures; i++) expect(await signIn("ana@test.local", `incorrecta-${i}-xyz`)).toBe(401);
    expect(await signIn("ana@test.local", PASSWORD)).toBe(429);
    // Mayúsculas y espacios no esquivan el bloqueo
    expect(await signIn("  ANA@test.local ", PASSWORD)).toBe(429);
  });

  it("otras cuentas no se ven afectadas", async () => {
    await account("ana@test.local");
    await account("beto@test.local");
    for (let i = 0; i < LOCKOUT.maxFailures; i++) await signIn("ana@test.local", `incorrecta-${i}-xyz`);
    expect(await signIn("beto@test.local", PASSWORD)).toBe(200);
  });

  it("un login correcto reinicia el contador", async () => {
    await account("ana@test.local");
    for (let i = 0; i < LOCKOUT.maxFailures - 1; i++) await signIn("ana@test.local", `incorrecta-${i}-xyz`);
    expect(await signIn("ana@test.local", PASSWORD)).toBe(200);
    for (let i = 0; i < LOCKOUT.maxFailures - 1; i++) expect(await signIn("ana@test.local", `incorrecta-${i}-xyz`)).toBe(401);
    expect(await signIn("ana@test.local", PASSWORD)).toBe(200);
  });

  it("emails que no existen se bloquean igual: el bloqueo no revela qué cuentas hay", async () => {
    for (let i = 0; i < LOCKOUT.maxFailures; i++) expect(await signIn("nadie@test.local", `incorrecta-${i}-xyz`)).toBe(401);
    expect(await signIn("nadie@test.local", PASSWORD)).toBe(429);
  });

  it("los contadores no guardan el email en claro", async () => {
    await signIn("ana@test.local", "incorrecta-xyz-1");
    const keys = await db().selectFrom("rate_limits").select("key").where("key", "like", "login.fail:%").execute();
    expect(keys).toHaveLength(1);
    expect(keys[0]!.key).not.toContain("ana");
  });
});
