import { betterAuth } from "better-auth";
import { twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import pg from "pg";
import { env } from "../../core/env";
import { clientIpHeaders } from "../../core/ip-guard";
import { sendPasswordResetEmail, sendVerificationEmail } from "../mail";
import { purgeUnverifiedUser, sendWelcomeIfNeeded } from "./accounts";
import { requireFreshSessionFor2fa } from "./two-factor-fresh";
import { createAuthMiddleware } from "better-auth/api";
import { signUpResponse } from "./signup-privacy";
import { rejectBreachedPassword } from "./breach";
import { lockoutAfter, lockoutBefore } from "./lockout";

const ts = { createdAt: "created_at", updatedAt: "updated_at" } as const;

function createAuth() {
  const e = env();
  const googleEnabled = Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);

  return betterAuth({
    appName: "Sonora",
    baseURL: e.API_URL,
    secret: e.BETTER_AUTH_SECRET,
    database: new pg.Pool({ connectionString: e.DATABASE_URL, max: 5, statement_timeout: 10_000 }),
    // Solo se aceptan peticiones que vengan de la propia app (CSRF)
    // y los callbackURL de los correos y de Google solo pueden volver a la web
    trustedOrigins: [new URL(e.WEB_URL).origin, new URL(e.API_URL).origin],
    // A07: límites de intentos por IP. Se guardan en Postgres para que valgan
    // con varios procesos. Detrás de un proxy, este debe fijar x-forwarded-for.
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "auth_rate_limits",
      fields: { lastRequest: "last_request" },
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 600, max: 5 },
        "/request-password-reset": { window: 600, max: 3 },
        "/forget-password": { window: 600, max: 3 },
        "/reset-password": { window: 600, max: 5 },
        "/send-verification-email": { window: 600, max: 3 },
        // Segundo factor: además del bloqueo por cuenta (10 fallos → 15 min)
        "/two-factor/verify-totp": { window: 60, max: 5 },
        "/two-factor/verify-backup-code": { window: 60, max: 5 },
        "/two-factor/enable": { window: 600, max: 5 },
        "/two-factor/disable": { window: 600, max: 5 },
        "/passkey/generate-authenticate-options": { window: 60, max: 10 },
        "/passkey/verify-authentication": { window: 60, max: 10 },
        "/passkey/generate-register-options": { window: 600, max: 10 },
        "/passkey/verify-registration": { window: 600, max: 10 },
      },
    },
    // A07: bloqueo por cuenta (además del límite por IP de arriba) y
    // rechazo de contraseñas filtradas
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        await lockoutBefore(ctx.path, ctx.body);
        await rejectBreachedPassword(ctx.path, ctx.body);
        await requireFreshSessionFor2fa(ctx);
      }),
      after: createAuthMiddleware(async (ctx) => {
        await lockoutAfter(ctx.path, ctx.body, ctx.context.returned);
        const signUp = signUpResponse(ctx.path, ctx.context.returned);
        if (signUp) return ctx.json(signUp);
      }),
    },
    advanced: {
      database: { generateId: false }, // los ids los genera la BD (uuid_v7)
      // Cookies: httpOnly siempre; Secure cuando la app va por https
      useSecureCookies: e.API_URL.startsWith("https://"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      // IP real del visitante para los límites por IP (las mismas cabeceras que
      // core/ip-guard). Sin esto Better Auth no la encuentra y todos comparten
      // un solo contador por ruta: unos pocos intentos bloquean a todo el mundo.
      ipAddress: { ipAddressHeaders: clientIpHeaders() },
    },

    // Better Auth sobre nuestras tablas (STACK.md §3)
    user: {
      modelName: "users",
      fields: { name: "display_name", emailVerified: "email_verified", image: "avatar_path", ...ts },
    },
    session: {
      modelName: "sessions",
      fields: { userId: "user_id", expiresAt: "expires_at", ipAddress: "ip_address", userAgent: "user_agent", ...ts },
      expiresIn: 60 * 60 * 24 * 30, // 30 días
      updateAge: 60 * 60 * 24,
    },
    account: {
      modelName: "user_identities",
      fields: {
        userId: "user_id",
        accountId: "account_id",
        providerId: "provider_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        password: "password_hash",
        ...ts,
      },
      // Unir Google a una cuenta existente solo si su email local está verificado
      accountLinking: { enabled: true, trustedProviders: ["google"], requireLocalEmailVerified: true },
    },
    verification: {
      modelName: "verifications",
      fields: { expiresAt: "expires_at", ...ts },
    },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12, // OWASP ASVS 2.1.1
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => sendPasswordResetEmail(user.email, user.name, url),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => sendVerificationEmail(user.email, user.name, url),
      afterEmailVerification: async (user) => {
        await sendWelcomeIfNeeded(user.id);
      },
    },

    socialProviders: googleEnabled
      ? {
          google: {
            clientId: e.GOOGLE_CLIENT_ID,
            clientSecret: e.GOOGLE_CLIENT_SECRET,
            // Defensa contra el secuestro de cuentas (hallazgo 2): si alguien
            // registró este email sin verificarlo, esa cuenta se borra antes de
            // que Better Auth busque al usuario. Así el dueño real del Gmail
            // entra con una cuenta limpia.
            mapProfileToUser: async (profile) => {
              if (profile.email_verified) await purgeUnverifiedUser(profile.email);
              return {};
            },
          },
        }
      : {},

    // MFA (OWASP A07, ASVS 2.7/2.8): TOTP con app autenticadora + 10 códigos
    // de respaldo. Secreto y códigos cifrados en la BD. Tras 10 fallos seguidos
    // del segundo factor, la cuenta se bloquea 15 minutos.
    plugins: [
      twoFactor({
        issuer: "Sonora",
        // Las cuentas creadas con Google no tienen contraseña: activan la
        // verificación con su sesión. Las que sí tienen contraseña la siguen
        // necesitando (Better Auth solo la omite si no existe).
        allowPasswordless: true,
        totpOptions: { digits: 6, period: 30 },
        backupCodeOptions: { amount: 10, length: 10, storeBackupCodes: "encrypted" },
        accountLockout: { enabled: true, maxFailedAttempts: 10, durationSeconds: 900 },
        schema: {
          user: { fields: { twoFactorEnabled: "two_factor_enabled" } },
          twoFactor: {
            modelName: "two_factors",
            fields: {
              userId: "user_id",
              backupCodes: "backup_codes",
              failedVerificationCount: "failed_verification_count",
              lockedUntil: "locked_until",
            },
          },
        },
      }),
      // Passkeys (WebAuthn): sin contraseña, resistentes al phishing. Registrar
      // una exige sesión reciente. La ceremonia ocurre en la WEB: el dominio
      // (rpID) y el origen salen de WEB_URL.
      passkey({
        rpName: "Sonora",
        rpID: new URL(e.WEB_URL).hostname,
        origin: new URL(e.WEB_URL).origin,
        schema: {
          passkey: {
            modelName: "passkeys",
            fields: {
              userId: "user_id",
              publicKey: "public_key",
              credentialID: "credential_id",
              deviceType: "device_type",
              backedUp: "backed_up",
              createdAt: "created_at",
            },
          },
        },
      }),
    ],

    databaseHooks: {
      user: {
        create: {
          // display_name admite 1–50 caracteres
          before: async (user) => ({
            data: { ...user, name: (user.name?.trim() || user.email.split("@")[0] || "Usuario").slice(0, 50) },
          }),
          // Con Google el email ya llega verificado: bienvenida inmediata
          after: async (user) => {
            if (user.emailVerified) await sendWelcomeIfNeeded(user.id);
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { sonoraAuth?: Auth };

/** Instancia única de Better Auth. */
export function auth(): Auth {
  globalForAuth.sonoraAuth ??= createAuth();
  return globalForAuth.sonoraAuth;
}
