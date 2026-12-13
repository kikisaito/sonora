import { db } from "@/server/core/db";
import { auth } from "@/server/modules/auth";

/** Origen de la web (el único permitido) y dirección de la API. */
const WEB = "http://localhost:3000";
const API = "http://localhost:4000";
let seq = 0;

export interface ApiUser {
  id: string;
  username: string;
  cookie: string;
}

/**
 * Usuario real con sesión de Better Auth (cookie firmada), verificado y con
 * onboarding completo. Para staff se asigna el rol y el MFA DESPUÉS de entrar
 * (con MFA activo el login pediría el segundo factor).
 */
export async function apiUser(opts: { role?: "user" | "admin" | "dev"; mfa?: boolean; isPrivate?: boolean } = {}): Promise<ApiUser> {
  const username = `api${Date.now().toString(36)}${seq++}`;
  const email = `${username}@test.local`;
  const password = "clave-de-prueba-larga-1";
  await auth().api.signUpEmail({ body: { email, password, name: username } });
  const u = await db()
    .updateTable("users")
    .set({ email_verified: true, username, onboarding_completed_at: new Date(), is_private: opts.isPrivate ?? false })
    .where("email", "=", email)
    .returning("id")
    .executeTakeFirstOrThrow();
  const res = await auth().api.signInEmail({ body: { email, password }, asResponse: true });
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  if (opts.role && opts.role !== "user") {
    await db().updateTable("users").set({ role: opts.role, two_factor_enabled: opts.mfa ?? true }).where("id", "=", u.id).execute();
  }
  return { id: u.id, username, cookie };
}

// Cualquier handler de ruta (cada uno tipa sus propios params)
type Handler = (req: Request, ctx?: never) => Promise<Response>;

/** Llama a un handler de ruta como lo haría el navegador. */
export async function call(
  handler: Handler,
  opts: {
    method?: string;
    path?: string;
    user?: ApiUser | null;
    body?: unknown;
    form?: FormData;
    params?: Record<string, string>;
    origin?: string | null;
  } = {},
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- respuestas JSON de forma libre en las pruebas
): Promise<{ status: number; body: any; headers: Headers }> {
  const method = opts.method ?? "GET";
  const headers = new Headers();
  if (opts.user) headers.set("cookie", opts.user.cookie);
  if (opts.origin !== null && method !== "GET") headers.set("origin", opts.origin ?? WEB);
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers.set("content-type", "application/json");
    body = typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body);
  }
  const res = await handler(new Request(`${API}${opts.path ?? "/api/x"}`, { method, headers, body }), {
    params: Promise.resolve(opts.params ?? {}),
  } as never);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}
