import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decryptText, encryptText } from "@/server/core/crypto";
import { db } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import { like } from "@/server/modules/interactions";
import {
  addBusinessDays,
  arcoDueDate,
  createArcoRequest,
  exportMyData,
  getPrivacySettings,
  listArcoRequests,
  listMyArcoRequests,
  PRIVACY_DOCS_VERSION,
  updateArcoRequest,
  updatePrivacyPreferences,
} from "@/server/modules/privacy";
import { rankForYou, recomputeUser } from "@/server/modules/reco";
import { completeOnboarding, getMyAccount } from "@/server/modules/users";
import { ownerQuery, resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

const META = { ip: "203.0.113.7", userAgent: "Vitest/1.0" };

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

const isAppError = (code: string) => (e: unknown) => e instanceof AppError && e.code === code;

async function newAccount() {
  const row = await db()
    .insertInto("users")
    .values({ email: `n${Date.now()}${Math.random().toString(36).slice(2, 6)}@test.local`, email_verified: true, display_name: "Nueva" })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { id: row.id, role: "user" as const, onboarded: false };
}
const genreIds = async () => (await db().selectFrom("genres").select("id").limit(3).execute()).map((g) => g.id);

describe("consentimiento (LFPDPPP)", () => {
  it("el onboarding exige casillas separadas y registra fecha, IP cifrada, navegador y versión", async () => {
    const u = await newAccount();
    const base = { username: `c${Date.now().toString(36)}`, genreIds: await genreIds() };
    // @ts-expect-error: sin mayoría de edad no se puede
    await expect(completeOnboarding(u, { ...base, acceptTerms: true }, META)).rejects.toThrow(/18 años/);
    // @ts-expect-error: sin aceptar los términos no se puede
    await expect(completeOnboarding(u, { ...base, acceptTerms: false, ageConfirmed: true }, META)).rejects.toThrow(/aceptar/);

    await completeOnboarding(u, { ...base, acceptTerms: true, ageConfirmed: true }, META);
    const rows = await db().selectFrom("consent_records").selectAll().where("user_id", "=", u.id).orderBy("id").execute();
    expect(rows.map((r) => [r.purpose, r.granted])).toEqual([
      ["terms_privacy", true],
      ["age", true],
      ["secondary_email", false], // la finalidad secundaria nunca va premarcada
    ]);
    for (const r of rows) {
      expect(r.document_version).toBe(PRIVACY_DOCS_VERSION);
      expect(r.user_agent).toBe("Vitest/1.0");
      expect(r.ip_encrypted).not.toContain("203.0.113.7"); // cifrada en reposo
      expect(decryptText(r.ip_encrypted)).toBe("203.0.113.7");
    }
    expect((await getMyAccount(u)).mustAcceptTerms).toBe(false);
  });

  it("cambiar preferencias es dar o revocar consentimiento y queda registrado; sin cambios, no se registra nada", async () => {
    const u = await createUser();
    await updatePrivacyPreferences(u, { secondaryEmail: true }, META);
    await updatePrivacyPreferences(u, { secondaryEmail: true }, META); // igual: no registra
    const s = await updatePrivacyPreferences(u, { secondaryEmail: false, personalization: false }, META);
    expect(s).toMatchObject({ secondaryEmail: false, personalization: false });
    expect(s.consents.map((c) => [c.purpose, c.granted])).toEqual([
      ["personalization", false],
      ["secondary_email", false],
      ["secondary_email", true],
    ]);
  });

  it("el registro de consentimientos no se puede modificar, ni siquiera con acceso directo", async () => {
    const u = await createUser();
    await updatePrivacyPreferences(u, { secondaryEmail: true }, META);
    await expect(db().updateTable("consent_records").set({ granted: false }).where("user_id", "=", u.id).execute()).rejects.toThrow();
  });
});

describe("oposición al perfilado", () => {
  it("borra las afinidades, no las recalcula y 'Para ti' no usa mis gustos", async () => {
    const [yo, autor] = await Promise.all([createUser(), createUser()]);
    const p = await publish(autor);
    await like(yo, p.id);
    await recomputeUser(yo.id);
    expect(await db().selectFrom("user_genre_affinity").select("user_id").where("user_id", "=", yo.id).execute()).not.toHaveLength(0);

    await updatePrivacyPreferences(yo, { personalization: false }, META);
    expect(await db().selectFrom("user_genre_affinity").select("user_id").where("user_id", "=", yo.id).execute()).toHaveLength(0);
    await recomputeUser(yo.id);
    expect(await db().selectFrom("user_genre_affinity").select("user_id").where("user_id", "=", yo.id).execute()).toHaveLength(0);
    // El muro sigue funcionando, sin personalizar
    const otro = await publish(autor);
    expect(await rankForYou(yo)).toContain(otro.id);
  });

  it("quien se opone no se usa para perfilar a otros", async () => {
    const [yo, gemelo, autor] = await Promise.all([createUser(), createUser(), createUser()]);
    const p = await publish(autor);
    await like(yo, p.id);
    await like(gemelo, p.id);
    await updatePrivacyPreferences(gemelo, { personalization: false }, META);
    await recomputeUser(yo.id);
    const sim = await db().selectFrom("user_similarity").select("similar_user_id").where("user_id", "=", yo.id).execute();
    expect(sim.map((s) => s.similar_user_id)).not.toContain(gemelo.id);
  });
});

describe("derecho de Acceso: exportar mis datos", () => {
  it("incluye mis datos y nada de otras personas ni la contraseña", async () => {
    const [yo, otro] = await Promise.all([createUser(), createUser()]);
    const mio = await publish(yo, { description: "mi post" });
    await publish(otro, { description: "ajeno" });
    await like(yo, (await publish(otro)).id);
    await updatePrivacyPreferences(yo, { secondaryEmail: true }, META);
    const data = await exportMyData(yo, META);
    const text = JSON.stringify(data);
    expect(data).toMatchObject({ account: { email: yo.email, username: yo.username } });
    expect((data.posts as { id: string }[]).map((x) => x.id)).toEqual([mio.id]);
    expect(data.likes).toHaveLength(1);
    expect(data.discoveries).toHaveLength(1);
    expect(text).toContain("203.0.113.7"); // la IP se devuelve descifrada a su dueño
    expect(text).not.toContain("ajeno");
    expect(text).not.toMatch(/password_hash|ip_encrypted|details_encrypted/);
  });

  it("tiene un límite por hora (es una consulta cara)", async () => {
    const yo = await createUser();
    for (let i = 0; i < 5; i++) await exportMyData(yo, META);
    await expect(exportMyData(yo, META)).rejects.toSatisfy(isAppError("RATE_LIMITED"));
  });
});

describe("solicitudes ARCO", () => {
  it("plazo de 20 días hábiles (sin fines de semana)", () => {
    // Lunes 7 dic 2026 + 20 hábiles = lunes 4 ene 2027
    expect(addBusinessDays(new Date("2026-12-07T12:00:00Z"), 20).toISOString().slice(0, 10)).toBe("2027-01-04");
    // Viernes + 1 hábil = lunes
    expect(addBusinessDays(new Date("2026-12-11T12:00:00Z"), 1).toISOString().slice(0, 10)).toBe("2026-12-14");
  });

  it("vence al final del 20.º día hábil en hora de México (nunca en fin de semana al mostrarlo)", () => {
    // Domingo 13 dic, 22:00 en México (= lunes 14, 04:00 UTC): se cuenta desde el domingo
    const due = arcoDueDate(new Date("2026-12-14T04:00:00Z"));
    expect(due.toISOString()).toBe("2027-01-09T05:59:59.000Z"); // viernes 8 ene, 23:59:59 en México
    const mx = new Date(due.getTime() - 6 * 3600_000);
    expect([1, 2, 3, 4, 5]).toContain(mx.getUTCDay());
  });

  it("se crean cifradas, el dueño las ve y el staff con MFA las resuelve", async () => {
    const [yo, admin, mirón] = await Promise.all([createUser(), createUser({ role: "admin" }), createUser()]);
    const r = await createArcoRequest(yo, { right: "rectification", details: "Mi nombre está mal escrito, es Ana López" });
    const raw = await db().selectFrom("arco_requests").select("details_encrypted").where("id", "=", r.id).executeTakeFirstOrThrow();
    expect(raw.details_encrypted).not.toContain("Ana López");
    expect((await listMyArcoRequests(yo))[0]).toMatchObject({ id: r.id, details: "Mi nombre está mal escrito, es Ana López", status: "pending" });
    expect(await listMyArcoRequests(mirón)).toEqual([]);

    await expect(listArcoRequests(mirón)).rejects.toSatisfy(isAppError("FORBIDDEN"));
    const sinMfa = await createUser({ role: "admin", mfa: false });
    await expect(listArcoRequests(sinMfa)).rejects.toThrow();

    expect((await listArcoRequests(admin)).items.map((i) => i.id)).toEqual([r.id]);
    await expect(updateArcoRequest(admin, r.id, { status: "resolved" })).rejects.toSatisfy(isAppError("VALIDATION")); // sin respuesta
    await updateArcoRequest(admin, r.id, { status: "resolved", response: "Corregido" });
    expect((await listMyArcoRequests(yo))[0]).toMatchObject({ status: "resolved", response: "Corregido" });
    await expect(updateArcoRequest(admin, r.id, { status: "rejected", response: "x" })).rejects.toSatisfy(isAppError("NOT_FOUND")); // ya cerrada
    await expect(updateArcoRequest(admin, "no-es-uuid", { status: "in_progress" })).rejects.toSatisfy(isAppError("NOT_FOUND"));
  });

  it("valida la entrada y limita el abuso", async () => {
    const yo = await createUser();
    await expect(createArcoRequest(yo, { right: "access", details: "corto" })).rejects.toSatisfy(isAppError("VALIDATION"));
    // @ts-expect-error: derecho inexistente
    await expect(createArcoRequest(yo, { right: "borrar_todo", details: "quiero algo raro aquí" })).rejects.toSatisfy(isAppError("VALIDATION"));
    for (let i = 0; i < 5; i++) await createArcoRequest(yo, { right: "access", details: `Solicitud número ${i} de acceso` });
    await expect(createArcoRequest(yo, { right: "access", details: "Una más de las permitidas" })).rejects.toSatisfy(
      (e) => e instanceof AppError && ["CONFLICT", "RATE_LIMITED"].includes(e.code),
    );
  });

  it("una cuenta suspendida no puede crear solicitudes ni consentimientos", async () => {
    const yo = await createUser();
    await ownerQuery(`update users set status = 'suspended', suspended_at = now() where id = '${yo.id}'`);
    await expect(createArcoRequest(yo, { right: "access", details: "Quiero mis datos, por favor" })).rejects.toThrow();
    await expect(updatePrivacyPreferences(yo, { secondaryEmail: true }, META)).rejects.toThrow();
  });
});

describe("cifrado AES-256-GCM", () => {
  it("cifra con IV aleatorio y detecta alteraciones", () => {
    const a = encryptText("dato personal");
    const b = encryptText("dato personal");
    expect(a).not.toBe(b);
    expect(decryptText(a)).toBe("dato personal");
    const tampered = a.slice(0, -4) + (a.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect(decryptText(tampered)).toBeNull();
    expect(decryptText("texto plano")).toBeNull();
    expect(decryptText(null)).toBeNull();
  });

  it("las preferencias por defecto: secundaria desmarcada y personalización activa", async () => {
    const yo = await createUser();
    expect(await getPrivacySettings(yo)).toMatchObject({ secondaryEmail: false, personalization: true });
  });
});
