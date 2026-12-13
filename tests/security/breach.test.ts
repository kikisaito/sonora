/**
 * Contraseñas filtradas (OWASP A07, ASVS 2.1.7). El servicio externo se
 * simula: se comprueba qué sale del servidor y cómo se decide.
 */
import { createHash } from "node:crypto";
import { isAPIError } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/server/core/env";
import { auth } from "@/server/modules/auth";
import { breachCheckEnabled, isPasswordBreached } from "@/server/modules/auth/breach";
import { resetDb } from "../helpers/db";

const LEAKED = "password123456";
const sha1 = (s: string) => createHash("sha1").update(s).digest("hex").toUpperCase();

/** Simula la API por rangos: la contraseña LEAKED aparece; añade relleno con cuenta 0. */
function stubHibp(mode: "ok" | "down" | "slow" = "ok") {
  const calls: { url: string; headers: Headers }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers) });
      if (mode === "down") return new Response("error", { status: 503 });
      if (mode === "slow") {
        return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
      }
      const leaked = sha1(LEAKED);
      const prefix = String(input).slice(-5);
      const lines = ["0000000000000000000000000000000000A:0"];
      if (leaked.startsWith(prefix)) lines.push(`${leaked.slice(5)}:52256`);
      return new Response(lines.join("\r\n"), { status: 200 });
    }),
  );
  return calls;
}

beforeEach(async () => {
  await resetDb();
  vi.stubEnv("PASSWORD_BREACH_CHECK", "on");
  resetEnvCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetEnvCache();
});

async function signUp(password: string): Promise<number> {
  try {
    const res = await auth().api.signUpEmail({ body: { email: "ana@test.local", password, name: "Ana" }, asResponse: true });
    return res.status;
  } catch (err) {
    if (isAPIError(err)) return err.statusCode;
    throw err;
  }
}

describe("contraseñas filtradas", () => {
  it("solo envía el prefijo de 5 caracteres del hash, con relleno", async () => {
    const calls = stubHibp();
    await isPasswordBreached(LEAKED);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`https://api.pwnedpasswords.com/range/${sha1(LEAKED).slice(0, 5)}`);
    expect(calls[0]!.url).not.toContain(LEAKED);
    expect(calls[0]!.headers.get("add-padding")).toBe("true");
  });

  it("rechaza registrarse con una contraseña filtrada y acepta una que no lo está", async () => {
    stubHibp();
    expect(await signUp(LEAKED)).toBe(400);
    expect(await signUp("una-clave-rara-y-larga-8317")).toBe(200);
  });

  it("las líneas de relleno (cuenta 0) no cuentan como filtradas", async () => {
    stubHibp();
    expect(await isPasswordBreached("una-clave-rara-y-larga-8317")).toBe(false);
  });

  it("falla abierto si el servicio cae o tarda: registrarse sigue funcionando", async () => {
    stubHibp("down");
    expect(await isPasswordBreached(LEAKED)).toBeNull();
    stubHibp("slow");
    const t0 = Date.now();
    expect(await signUp("una-clave-rara-y-larga-8317")).toBe(200);
    expect(Date.now() - t0).toBeLessThan(5000);
  }, 10_000);

  it("desactivado con PASSWORD_BREACH_CHECK=off: no hace ninguna petición", async () => {
    vi.stubEnv("PASSWORD_BREACH_CHECK", "off");
    resetEnvCache();
    const calls = stubHibp();
    expect(breachCheckEnabled()).toBe(false);
    expect(await signUp(LEAKED)).toBe(200);
    expect(calls).toHaveLength(0);
  });
});
