import { betterAuth } from "better-auth";
import pg from "pg";
import { env } from "../../core/env";
import { sendPasswordResetEmail, sendVerificationEmail } from "../mail";
import { purgeUnverifiedUser, sendWelcomeIfNeeded } from "./accounts";

const ts = { createdAt: "created_at", updatedAt: "updated_at" } as const;

function createAuth() {
  const e = env();
  const googleEnabled = Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);

  return betterAuth({
    appName: "Sonora",
    baseURL: e.APP_URL,
    secret: e.BETTER_AUTH_SECRET,
    database: new pg.Pool({ connectionString: e.DATABASE_URL, max: 5, statement_timeout: 10_000 }),
    // Solo se aceptan peticiones que vengan de la propia app (CSRF)
    trustedOrigins: [e.APP_URL],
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
      },
    },
    advanced: {
      database: { generateId: false }, // los ids los genera la BD (uuid_v7)
      // Cookies: httpOnly siempre; Secure cuando la app va por https
      useSecureCookies: e.APP_URL.startsWith("https://"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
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
