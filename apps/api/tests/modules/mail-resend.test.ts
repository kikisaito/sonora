import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkProductionEnv, resetEnvCache } from "@/server/core/env";
import { AppError } from "@/server/core/errors";
import { sendVerificationEmail } from "@/server/modules/mail";
import { resetResendBreaker } from "@/server/modules/mail/resend";

const KEY = "re_PruebaClaveFalsa_123456";

beforeEach(() => {
  resetResendBreaker();
  vi.stubEnv("RESEND_API_KEY", KEY);
  vi.stubEnv("MAIL_FROM", "Sonora <notificaciones@kikisait0.me>");
  resetEnvCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetEnvCache();
});

function stubResend(status = 200, body: unknown = { id: "email_123" }) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status });
    }),
  );
  return calls;
}

describe("correo por la API de Resend", () => {
  it("con RESEND_API_KEY envía por HTTPS con la clave en la cabecera, remitente y texto plano", async () => {
    const calls = stubResend();
    await sendVerificationEmail("ana@example.com", "Ana", "https://sonora.test/verificar?token=x");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.resend.com/emails");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ from: "Sonora <notificaciones@kikisait0.me>", to: ["ana@example.com"], subject: "Confirma tu correo en Sonora" });
    expect(body.html).toContain("https://sonora.test/verificar?token=x");
    expect(body.text).toContain("https://sonora.test/verificar?token=x");
  });

  it("si Resend rechaza (dominio sin verificar) da un error seguro, sin detalles", async () => {
    stubResend(403, { message: "The kikisait0.me domain is not verified" });
    await expect(sendVerificationEmail("ana@example.com", "Ana", "https://x.test")).rejects.toSatisfy(
      (e) => e instanceof AppError && e.code === "UPSTREAM" && !/kikisait0|verified/.test(e.message),
    );
  });

  it("tras 5 fallos seguidos deja de llamar durante un rato (cortacircuitos)", async () => {
    const calls = stubResend(503);
    for (let i = 0; i < 5; i++) await expect(sendVerificationEmail("a@example.com", "A", "https://x.test")).rejects.toThrow();
    await expect(sendVerificationEmail("a@example.com", "A", "https://x.test")).rejects.toThrow(/no está disponible/);
    expect(calls).toHaveLength(5);
  });

  it("una clave con formato inválido no arranca la configuración", async () => {
    vi.stubEnv("RESEND_API_KEY", "clave-pegada-mal");
    resetEnvCache();
    await expect(sendVerificationEmail("a@example.com", "A", "https://x.test")).rejects.toThrow(/RESEND_API_KEY/);
  });

  it("en producción, con Resend no importa que el SMTP sea interno", () => {
    const base = { NODE_ENV: "production", BETTER_AUTH_SECRET: "x".repeat(40), API_URL: "https://a", WEB_URL: "https://b", SMTP_HOST: "localhost" };
    expect(checkProductionEnv(base)).toContain("SMTP_HOST apunta a un servidor local");
    expect(checkProductionEnv({ ...base, RESEND_API_KEY: KEY })).not.toContain("SMTP_HOST apunta a un servidor local");
  });
});

describe("sin forma de enviar correos", () => {
  it("sin Resend ni SMTP falla con un mensaje claro (el worker arranca igual: no envía correos)", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("SMTP_HOST", "");
    resetEnvCache();
    await expect(sendVerificationEmail("a@test.local", "Ana", "https://x")).rejects.toThrow(/RESEND_API_KEY o SMTP_HOST/);
  });
});
