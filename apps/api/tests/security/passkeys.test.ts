/**
 * Passkeys (WebAuthn): lo que se puede comprobar sin un autenticador.
 * La ceremonia completa (huella/cara) se prueba en un navegador real.
 */
import { isAPIError } from "better-auth/api";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import { auth } from "@/server/modules/auth";
import { ownerQuery, resetDb } from "../helpers/db";

const PASSWORD = "una-clave-muy-segura-123";

beforeEach(resetDb);

async function session(email: string): Promise<{ headers: Headers; id: string }> {
  await auth().api.signUpEmail({ body: { email, password: PASSWORD, name: "Persona" } });
  const { id } = await db().updateTable("users").set({ email_verified: true }).where("email", "=", email).returning("id").executeTakeFirstOrThrow();
  const res = await auth().api.signInEmail({ body: { email, password: PASSWORD }, asResponse: true });
  return { id, headers: new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") }) };
}

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (err) {
    if (isAPIError(err)) return err.statusCode;
    throw err;
  }
}

describe("passkeys", () => {
  it("registrar una passkey exige sesión", async () => {
    expect(await status(auth().api.generatePasskeyRegistrationOptions({ headers: new Headers() }))).toBe(401);
  });

  it("las opciones de registro llevan el dominio de la WEB (donde ocurre la ceremonia) y un reto aleatorio", async () => {
    const { headers } = await session("ana@test.local");
    const a = await auth().api.generatePasskeyRegistrationOptions({ headers });
    const b = await auth().api.generatePasskeyRegistrationOptions({ headers });
    expect(a.rp).toMatchObject({ id: "localhost", name: "Sonora" });
    expect(a.challenge).toBeTruthy();
    expect(a.challenge).not.toBe(b.challenge);
  });

  it("una credencial inventada no da sesión", async () => {
    await auth().api.generatePasskeyAuthenticationOptions({});
    const fake = {
      id: "AAAA",
      rawId: "AAAA",
      type: "public-key",
      response: { clientDataJSON: "e30", authenticatorData: "AAAA", signature: "AAAA" },
      clientExtensionResults: {},
    };
    const s = await status(auth().api.verifyPasskeyAuthentication({ body: { response: fake as never }, headers: new Headers() }));
    expect(s).toBeGreaterThanOrEqual(400);
    expect(s).toBeLessThan(500);
    expect(await db().selectFrom("sessions").select("id").execute()).toHaveLength(0);
  });

  it("mínimo privilegio: la app no puede cambiar de dueño una passkey", async () => {
    const ana = await session("ana@test.local");
    const beto = await session("beto@test.local");
    await ownerQuery(
      `insert into passkeys (user_id, public_key, credential_id, device_type) values ('${ana.id}', 'pk', 'cred-1', 'singleDevice')`,
    );
    await expect(sql`update passkeys set user_id = ${beto.id} where credential_id = 'cred-1'`.execute(db())).rejects.toThrow();
    // Lo que sí puede: renombrar
    await sql`update passkeys set name = 'Portátil' where credential_id = 'cred-1'`.execute(db());
  });

  it("al borrar la cuenta se borran sus passkeys", async () => {
    const ana = await session("ana@test.local");
    await ownerQuery(`insert into passkeys (user_id, public_key, credential_id, device_type) values ('${ana.id}', 'pk', 'cred-2', 'singleDevice')`);
    await ownerQuery(`delete from users where id = '${ana.id}'`);
    expect(await db().selectFrom("passkeys").select("id").execute()).toHaveLength(0);
  });
});
