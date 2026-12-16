/**
 * Hallazgos de la revisión de seguridad de Antigravity (16/12/2026), cada uno
 * con su prueba: borde y multipart, IP inventada, cuerpos ambiguos, copias
 * cifradas sin contraseña en argumentos, rotación de claves, variables de
 * producción, sesión reciente para borrar la cuenta, límites y MFA del staff.
 */
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { decryptFile, decryptText, encryptFile, encryptText, resetCryptoKeyCache } from "@/server/core/crypto";
import { edgeAllowed } from "@/server/core/edge-guard";
import { checkProductionEnv, productionWarnings, resetEnvCache } from "@/server/core/env";
import { clientIp } from "@/server/core/ip-guard";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { addComment, deleteComment } from "@/server/modules/comments";
import { BACKUP_KEY_RE } from "@/server/modules/media";
import { acceptTerms, deactivateAccount } from "@/server/modules/users";
import { proxy } from "@/proxy";
import { backupKey, pgEnv } from "@/worker/backup";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

const SECRET = "s3creto-de-prueba-con-longitud-suficiente-32";
const req = (path: string, headers: Record<string, string> = {}, method = "GET") => ({ method, path, headers: new Headers(headers) });
const MP = { "content-type": "multipart/form-data; boundary=x" };

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetEnvCache();
  resetCryptoKeyCache();
});

describe("1. borde: la excepción multipart solo vale en las rutas de subida", () => {
  it("multipart a una ruta que no es de subida necesita el secreto", () => {
    for (const p of ["/api/account/reactivate", "/api/auth/sign-in/email", "/api/me/terms", "/api/posts/x/comments"]) {
      expect(edgeAllowed(req(p, MP, "POST"), SECRET), p).toBe(false);
    }
    for (const p of ["/api/posts", "/api/me/avatar", "/api/me/banner", "/api/me/space/media", "/api/posts/"]) {
      expect(edgeAllowed(req(p, MP, "POST"), SECRET), p).toBe(true);
    }
  });

  it("con EDGE_SECRET, una IP de Vercel inventada no cuenta si falta el secreto", () => {
    vi.stubEnv("EDGE_SECRET", SECRET);
    const h = (extra: Record<string, string>) => new Headers({ "x-vercel-forwarded-for": "6.6.6.6", "x-real-ip": "1.2.3.4", ...extra });
    const PROD = "x-vercel-forwarded-for,x-real-ip";
    expect(clientIp(h({}), PROD)).toBe("1.2.3.4");
    expect(clientIp(h({ "x-sonora-edge": "falso" }), PROD)).toBe("1.2.3.4");
    expect(clientIp(h({ "x-sonora-edge": SECRET }), PROD)).toBe("6.6.6.6");
  });

  it("sin EDGE_SECRET (hoy) se sigue usando la IP de Vercel", () => {
    vi.stubEnv("EDGE_SECRET", "");
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "6.6.6.6", "x-real-ip": "1.2.3.4" }), "x-vercel-forwarded-for,x-real-ip")).toBe("6.6.6.6");
  });
});

describe("4. proxy: cuerpos ambiguos o con longitud imposible", () => {
  const post = (headers: Record<string, string>) => proxy(new NextRequest("http://localhost:4000/api/me/terms", { method: "POST", headers }));
  it("cualquier Transfer-Encoding se rechaza, también junto a Content-Length", () => {
    expect(post({ "transfer-encoding": "chunked" }).status).toBe(411);
    expect(post({ "transfer-encoding": "chunked", "content-length": "10" }).status).toBe(411);
  });
  it("Content-Length negativo, con letras o repetido se rechaza", () => {
    for (const cl of ["-5", "10abc", "10, 10", "1e3"]) expect(post({ "content-length": cl }).status, cl).toBe(413);
    expect(post({ "content-length": "20" }).status).not.toBe(413);
  });
});

describe("2. copias de la BD", () => {
  it("la conexión va en variables de entorno, sin la contraseña en los argumentos", () => {
    const e = pgEnv("postgresql://sonora_owner:p%40ss%3Aw0rd@db.internal:5433/sonora?sslmode=require");
    expect(e).toEqual({ PGHOST: "db.internal", PGPORT: "5433", PGUSER: "sonora_owner", PGPASSWORD: "p@ss:w0rd", PGDATABASE: "sonora", PGSSLMODE: "require" });
  });

  it("se guardan cifradas (.dump.enc); el nombre de las antiguas sigue siendo válido", () => {
    expect(backupKey(new Date("2026-12-16T03:30:00Z"))).toBe("backups/sonora-20261216T033000Z.dump.enc");
    expect(BACKUP_KEY_RE.test("backups/sonora-20261216T033000Z.dump")).toBe(true);
    expect(BACKUP_KEY_RE.test("backups/sonora-20261216T033000Z.dump.enc.exe")).toBe(false);
  });

  it("cifrado de archivo: ida y vuelta; clave equivocada o archivo alterado fallan", () => {
    const plain = Buffer.from("PGDMP contenido de la base de datos");
    const enc = encryptFile(plain);
    expect(enc.includes(plain)).toBe(false);
    expect(decryptFile(enc).equals(plain)).toBe(true);
    expect(() => decryptFile(enc, Buffer.alloc(32, 7))).toThrow();
    const tampered = Buffer.from(enc);
    tampered[tampered.length - 1]! ^= 1;
    expect(() => decryptFile(tampered)).toThrow();
    expect(() => decryptFile(plain)).toThrow(/No es una copia cifrada/);
  });

  it("con BACKUP_ENCRYPTION_KEY propia, la copia se cifra con ella", () => {
    const k = Buffer.alloc(32, 9);
    vi.stubEnv("BACKUP_ENCRYPTION_KEY", k.toString("base64"));
    resetEnvCache();
    const enc = encryptFile(Buffer.from("x"));
    expect(decryptFile(enc, k).toString()).toBe("x");
  });
});

describe("3. claves y variables de producción", () => {
  it("rotación: poner una DATA_ENCRYPTION_KEY nueva no pierde lo cifrado antes", () => {
    const viejo = encryptText("ip 1.2.3.4");
    vi.stubEnv("DATA_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
    resetEnvCache();
    resetCryptoKeyCache();
    expect(decryptText(viejo)).toBe("ip 1.2.3.4");
    const conClave1 = encryptText("dato nuevo");
    // Rotar otra vez: la clave 1 pasa a ser la anterior
    vi.stubEnv("DATA_ENCRYPTION_KEY", Buffer.alloc(32, 2).toString("base64"));
    vi.stubEnv("DATA_ENCRYPTION_KEY_PREVIOUS", Buffer.alloc(32, 1).toString("base64"));
    resetEnvCache();
    resetCryptoKeyCache();
    expect(decryptText(conClave1)).toBe("dato nuevo");
    expect(decryptText(viejo)).toBe("ip 1.2.3.4");
  });

  it("avisa al arrancar en producción si faltan EDGE_SECRET o las claves propias", () => {
    expect(productionWarnings({ NODE_ENV: "production" }).join(" ")).toMatch(/EDGE_SECRET.*DATA_ENCRYPTION_KEY.*BACKUP_ENCRYPTION_KEY/);
    expect(productionWarnings({ NODE_ENV: "production", EDGE_SECRET: SECRET, DATA_ENCRYPTION_KEY: "x", BACKUP_ENCRYPTION_KEY: "y" })).toEqual([]);
    expect(productionWarnings({ NODE_ENV: "development" })).toEqual([]);
    expect(checkProductionEnv({ NODE_ENV: "development" })).toEqual([]);
  });

  it("un EDGE_SECRET corto no se acepta", () => {
    vi.stubEnv("EDGE_SECRET", "corto");
    resetEnvCache();
    expect(() => encryptText("x")).toThrow(/EDGE_SECRET/);
  });
});

describe("5. cuenta: sesión reciente y límites", () => {
  it("borrar la cuenta exige haber entrado hace menos de 10 minutos", async () => {
    const ana = await createUser();
    await expectAppError(deactivateAccount({ ...ana, sessionCreatedAt: new Date(Date.now() - 11 * 60_000) }), ["FORBIDDEN"]);
    await expectAppError(deactivateAccount({ ...ana, sessionCreatedAt: null }), ["FORBIDDEN"]);
    await deactivateAccount({ ...ana, sessionCreatedAt: new Date() });
    const u = await db().selectFrom("users").select("status").where("id", "=", ana.id).executeTakeFirstOrThrow();
    expect(u.status).toBe("deactivated");
  });

  it("aceptar los términos tiene límite (no se pueden llenar los consentimientos)", async () => {
    const ana = await createUser();
    for (let i = 0; i < 10; i++) await acceptTerms(ana);
    await expectAppError(acceptTerms(ana), ["RATE_LIMITED"]);
  });
});

describe("6. staff sin MFA no borra comentarios ajenos", () => {
  it("la comprobación también está en TypeScript (no solo en la BD)", async () => {
    mockDeezerCatalog();
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const staffSinMfa = await createUser({ role: "admin", mfa: false });
    const p = await publish(ana);
    const c = await addComment(beto, p.id, { body: "Hola" });
    await expectAppError(deleteComment({ ...staffSinMfa, mfa: false }, c.id), ["NOT_FOUND"]);
    const staff = await createUser({ role: "admin" });
    await deleteComment(staff, c.id);
  });
});
