/**
 * Verificación en dos pasos (OWASP A07, ASVS 2.7/2.8):
 * - activarla con app autenticadora (TOTP) y códigos de respaldo;
 * - el login exige el segundo factor y sin él no hay sesión;
 * - códigos erróneos, bloqueo de la cuenta, códigos de respaldo de un solo uso;
 * - secretos cifrados en la BD;
 * - el staff solo modera con MFA, también si se falsifica el Viewer.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import { auth, getViewer } from "@/server/modules/auth";
import { hidePost, listReports, suspendUser } from "@/server/modules/moderation";
import { getPost } from "@/server/modules/posts";
import { getMyAccount } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createSong, createUser } from "../helpers/factories";
import { clearInbox, waitForMail } from "../helpers/mailpit";
import { secretFromUri, totp } from "../helpers/totp";

const PASSWORD = "una-clave-muy-segura-123";

beforeEach(async () => {
  await resetDb();
  await clearInbox();
});

const cookiesOf = (res: Response) => new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });

async function verifiedAccount(email: string) {
  await auth().api.signUpEmail({ body: { email, password: PASSWORD, name: "Persona" } });
  const mail = await waitForMail(email, "Confirma");
  await auth().api.verifyEmail({ query: { token: mail.text.match(/token=([^&\s]+)/)![1]! } });
}

async function signIn(email: string) {
  const res = await auth().api.signInEmail({ body: { email, password: PASSWORD }, asResponse: true });
  return { res, body: (await res.clone().json()) as { twoFactorRedirect?: boolean }, headers: cookiesOf(res) };
}

function asTotp(r: { method: string } & Partial<{ totpURI: string; backupCodes: string[] }>) {
  if (r.method !== "totp" || !r.totpURI || !r.backupCodes) throw new Error("se esperaba TOTP");
  return { totpURI: r.totpURI, backupCodes: r.backupCodes };
}

/** Activa MFA y devuelve el secreto TOTP y los códigos de respaldo. */
async function enableMfa(email: string) {
  const { headers } = await signIn(email);
  const enabled = await asTotp(await auth().api.enableTwoFactor({ body: { password: PASSWORD, method: "totp" }, headers }));
  const secret = secretFromUri(enabled.totpURI);
  // Hasta confirmar un código, el MFA no queda activo
  expect((await db().selectFrom("users").select("two_factor_enabled").where("email", "=", email).executeTakeFirstOrThrow()).two_factor_enabled).toBe(false);
  await auth().api.verifyTOTP({ body: { code: totp(secret) }, headers });
  return { secret, backupCodes: enabled.backupCodes };
}

describe("activar MFA", () => {
  it("con app autenticadora: URI otpauth de Sonora y 10 códigos de respaldo", async () => {
    await verifiedAccount("ana@test.local");
    const { headers } = await signIn("ana@test.local");
    const enabled = await asTotp(await auth().api.enableTwoFactor({ body: { password: PASSWORD, method: "totp" }, headers }));
    expect(enabled.totpURI).toMatch(/^otpauth:\/\/totp\/Sonora:/);
    expect(enabled.backupCodes).toHaveLength(10);
    await auth().api.verifyTOTP({ body: { code: totp(secretFromUri(enabled.totpURI)) }, headers });
    const u = await db().selectFrom("users").select(["id", "two_factor_enabled"]).where("email", "=", "ana@test.local").executeTakeFirstOrThrow();
    expect(u.two_factor_enabled).toBe(true);
  });

  it("exige la contraseña para activarlo", async () => {
    await verifiedAccount("ana@test.local");
    const { headers } = await signIn("ana@test.local");
    await expect(auth().api.enableTwoFactor({ body: { password: "otra-clave-incorrecta", method: "totp" }, headers })).rejects.toThrow();
    // Sin contraseña tampoco: una cuenta que tiene contraseña siempre la necesita
    await expect(auth().api.enableTwoFactor({ body: { method: "totp" }, headers })).rejects.toThrow();
  });

  it("una cuenta sin contraseña (creada con Google) lo activa con su sesión", async () => {
    await verifiedAccount("google@test.local");
    const { headers } = await signIn("google@test.local");
    // Como si se hubiera creado con Google: sin contraseña de Sonora
    const user = await db().selectFrom("users").select("id").where("email", "=", "google@test.local").executeTakeFirstOrThrow();
    await db().updateTable("user_identities").set({ password_hash: null }).where("user_id", "=", user.id).execute();
    const enabled = await asTotp(await auth().api.enableTwoFactor({ body: { method: "totp" }, headers }));
    expect(enabled.totpURI).toContain("otpauth://");
  });

  it("el secreto y los códigos de respaldo se guardan cifrados", async () => {
    await verifiedAccount("ana@test.local");
    const { secret, backupCodes } = await enableMfa("ana@test.local");
    const row = await db().selectFrom("two_factors").select(["secret", "backup_codes"]).executeTakeFirstOrThrow();
    expect(row.secret).not.toContain(secret);
    for (const code of backupCodes) expect(row.backup_codes).not.toContain(code);
  });
});

describe("login con MFA", () => {
  it("la contraseña sola no da sesión: hace falta el segundo factor", async () => {
    await verifiedAccount("ana@test.local");
    const { secret } = await enableMfa("ana@test.local");

    const first = await signIn("ana@test.local");
    expect(first.body.twoFactorRedirect).toBe(true);
    expect(await getViewer(first.headers)).toBeNull();

    const res = await auth().api.verifyTOTP({ body: { code: totp(secret, Date.now() + 30_000) }, headers: first.headers, asResponse: true });
    expect(res.ok).toBe(true);
    const viewer = await getViewer(cookiesOf(res));
    expect(viewer).toMatchObject({ email: "ana@test.local", mfa: true });
  });

  it("un código incorrecto no da sesión", async () => {
    await verifiedAccount("ana@test.local");
    await enableMfa("ana@test.local");
    const first = await signIn("ana@test.local");
    const res = await auth().api.verifyTOTP({ body: { code: "000000" }, headers: first.headers, asResponse: true });
    expect(res.ok).toBe(false);
    expect(await getViewer(cookiesOf(res))).toBeNull();
  });

  it("capa 1: un mismo reto caduca tras pocos fallos (hay que volver a meter la contraseña)", async () => {
    await verifiedAccount("ana@test.local");
    const { secret } = await enableMfa("ana@test.local");
    const challenge = await signIn("ana@test.local");
    let res: Response | undefined;
    for (let i = 0; i < 6; i++) {
      res = await auth().api.verifyTOTP({ body: { code: String(100000 + i) }, headers: challenge.headers, asResponse: true });
    }
    // Ni siquiera el código correcto sirve con ese reto
    res = await auth().api.verifyTOTP({ body: { code: totp(secret) }, headers: challenge.headers, asResponse: true });
    expect(res.ok).toBe(false);
  });

  it("capa 2: 10 fallos sumando varios logins bloquean la CUENTA, incluso con el código correcto", async () => {
    await verifiedAccount("ana@test.local");
    const { secret } = await enableMfa("ana@test.local");
    let failures = 0;
    while (failures < 10) {
      const challenge = await signIn("ana@test.local");
      for (let i = 0; i < 2 && failures < 10; i++, failures++) {
        await auth().api.verifyTOTP({ body: { code: String(200000 + failures) }, headers: challenge.headers, asResponse: true });
      }
    }
    const row = await db().selectFrom("two_factors").select(["failed_verification_count", "locked_until"]).executeTakeFirstOrThrow();
    expect(row.locked_until!.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000); // ~15 min
    const fresh = await signIn("ana@test.local");
    const res = await auth().api.verifyTOTP({ body: { code: totp(secret, Date.now() + 30_000) }, headers: fresh.headers, asResponse: true });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(429);
  });

  it("un código de respaldo sirve una sola vez", async () => {
    await verifiedAccount("ana@test.local");
    const { backupCodes } = await enableMfa("ana@test.local");
    const a = await signIn("ana@test.local");
    const ok = await auth().api.verifyBackupCode({ body: { code: backupCodes[0]! }, headers: a.headers, asResponse: true });
    expect(ok.ok).toBe(true);
    const b = await signIn("ana@test.local");
    const again = await auth().api.verifyBackupCode({ body: { code: backupCodes[0]! }, headers: b.headers, asResponse: true });
    expect(again.ok).toBe(false);
  });
});

describe("MFA obligatorio para el staff", () => {
  it("un admin sin MFA no puede usar las herramientas de moderación", async () => {
    const admin = await createUser({ role: "admin", mfa: false });
    const user = await createUser();
    await expectAppError(listReports(admin), ["FORBIDDEN"]);
    await expectAppError(suspendUser(admin, user.id), ["FORBIDDEN"]);
    expect(await getMyAccount(admin)).toMatchObject({ mfaEnabled: false, mustEnableMfa: true });
  });

  it("falsificar el Viewer (mfa: true) no sirve: la BD lo comprueba", async () => {
    const admin = await createUser({ role: "admin", mfa: false });
    const user = await createUser();
    await expectAppError(suspendUser({ ...admin, mfa: true }, user.id), ["FORBIDDEN"]);
  });

  it("sin MFA el staff tampoco ve contenido privado reportado", async () => {
    const admin = await createUser({ role: "admin", mfa: false });
    const [autor, fan] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    const { songId } = await createSong();
    const post = await db().insertInto("posts").values({ author_id: autor.id, song_id: songId }).returning("id").executeTakeFirstOrThrow();
    await db().insertInto("reports").values({ reporter_id: fan.id, target_post_id: post.id, reason: "spam" }).execute();
    await expectAppError(getPost(admin, post.id), ["NOT_FOUND"]);
    const conMfa = await createUser({ role: "admin" });
    await expect(getPost(conMfa, post.id)).resolves.toBeTruthy();
  });

  it("con MFA el staff modera con normalidad", async () => {
    const admin = await createUser({ role: "admin" });
    const autor = await createUser();
    const { songId } = await createSong();
    const post = await db().insertInto("posts").values({ author_id: autor.id, song_id: songId }).returning("id").executeTakeFirstOrThrow();
    await hidePost(admin, post.id, { note: "prueba" });
    expect((await db().selectFrom("posts").select("hidden_at").where("id", "=", post.id).executeTakeFirstOrThrow()).hidden_at).not.toBeNull();
  });
});
