import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import { auth, getViewer, purgeStaleUnverifiedUsers, purgeUnverifiedUser, sendWelcomeIfNeeded } from "@/server/modules/auth";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { clearInbox, countMails, waitForMail } from "../helpers/mailpit";

const PASSWORD = "contraseña-segura-1";

async function signUp(email: string) {
  await auth().api.signUpEmail({ body: { email, password: PASSWORD, name: "Ana Prueba" } });
}

async function signIn(email: string): Promise<Headers> {
  const res = await auth().api.signInEmail({ body: { email, password: PASSWORD }, asResponse: true });
  if (!res.ok) throw new Error(`login ${res.status}`);
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return new Headers({ cookie });
}

async function verifyFromMail(email: string) {
  const mail = await waitForMail(email, "Confirma");
  const token = mail.text.match(/token=([^&\s]+)/)?.[1];
  expect(token).toBeTruthy();
  await auth().api.verifyEmail({ query: { token: token! } });
}

beforeEach(async () => {
  await resetDb();
  await clearInbox();
});

describe("registro con email", () => {
  it("crea la cuenta sin verificar y envía el correo de verificación", async () => {
    await signUp("ana@test.local");
    const u = await db().selectFrom("users").selectAll().where("email", "=", "ana@test.local").executeTakeFirstOrThrow();
    expect(u.email_verified).toBe(false);
    expect(u.display_name).toBe("Ana Prueba");
    const identity = await db().selectFrom("user_identities").selectAll().where("user_id", "=", u.id).executeTakeFirstOrThrow();
    expect(identity.provider_id).toBe("credential");
    expect(identity.password_hash).not.toContain(PASSWORD);
    expect((await waitForMail("ana@test.local", "Confirma")).text).toContain("/api/auth/verify-email");
  });

  it("no deja entrar sin verificar", async () => {
    await signUp("ana@test.local");
    await expect(signIn("ana@test.local")).rejects.toThrow(/403/);
  });

  it("al verificar envía una sola bienvenida con términos y privacidad, y deja entrar", async () => {
    await signUp("ana@test.local");
    await verifyFromMail("ana@test.local");
    const welcome = await waitForMail("ana@test.local", "Bienvenido");
    expect(welcome.text).toContain("/terminos");
    expect(welcome.text).toContain("/privacidad");

    const viewer = await getViewer(await signIn("ana@test.local"));
    expect(viewer).toMatchObject({ email: "ana@test.local", role: "user", onboarded: false });
    expect(await countMails("ana@test.local")).toBe(2); // verificación + bienvenida
  });
});

describe("getViewer", () => {
  it("null sin sesión", async () => {
    expect(await getViewer(new Headers())).toBeNull();
  });

  it("null si la cuenta está suspendida", async () => {
    await signUp("ana@test.local");
    await verifyFromMail("ana@test.local");
    const headers = await signIn("ana@test.local");
    await db()
      .updateTable("users")
      .set({ status: "suspended", suspended_at: new Date() })
      .where("email", "=", "ana@test.local")
      .execute();
    expect(await getViewer(headers)).toBeNull();
  });
});

describe("defensa contra el secuestro de cuentas (hallazgo 2)", () => {
  it("purgeUnverifiedUser borra la cuenta sin verificar y sus identidades", async () => {
    await signUp("victima@test.local");
    expect(await purgeUnverifiedUser("Victima@test.local")).toBe(1);
    expect(await db().selectFrom("users").select("id").execute()).toHaveLength(0);
    expect(await db().selectFrom("user_identities").select("id").execute()).toHaveLength(0);
  });

  it("nunca borra una cuenta verificada", async () => {
    const u = await createUser({ username: "real" });
    expect(await purgeUnverifiedUser(u.email)).toBe(0);
  });

  it("el worker borra los registros sin verificar de más de 24 h", async () => {
    await signUp("viejo@test.local");
    await db().updateTable("users").set({ created_at: new Date(Date.now() - 25 * 3_600_000) }).execute();
    expect(await purgeStaleUnverifiedUsers(24)).toBe(1);
  });
});

describe("sendWelcomeIfNeeded", () => {
  it("es idempotente", async () => {
    const u = await createUser();
    expect(await sendWelcomeIfNeeded(u.id)).toBe(true);
    expect(await sendWelcomeIfNeeded(u.id)).toBe(false);
    expect(await countMails(u.email)).toBe(1);
  });
});
