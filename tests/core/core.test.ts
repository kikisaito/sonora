import { afterAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { db } from "@/server/core/db";
import { AppError, fromDbError } from "@/server/core/errors";
import { decodeCursor, encodeCursor, toPage } from "@/server/core/pagination";
import { requireViewer } from "@/server/core/viewer";

describe("pagination", () => {
  it("codifica y decodifica el cursor", () => {
    const c = { createdAt: new Date("2026-12-12T10:00:00.000Z"), id: "abc" };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
  });

  it("rechaza un cursor manipulado", () => {
    expect(() => decodeCursor("basura")).toThrow(AppError);
  });

  it("detecta la página siguiente con la fila extra", () => {
    const rows = [1, 2, 3].map((n) => ({ id: String(n), createdAt: new Date(n * 1000) }));
    expect(toPage(rows, 2).nextCursor).not.toBeNull();
    expect(toPage(rows, 3).nextCursor).toBeNull();
  });
});

describe("viewer", () => {
  it("exige sesión y onboarding", () => {
    expect(() => requireViewer(null)).toThrow(/Inicia sesión/);
    expect(() => requireViewer({ id: "x", role: "user", onboarded: false })).toThrow(/Completa tu perfil/);
  });
});

describe("db + errores", () => {
  afterAll(async () => {
    await db().destroy();
  });

  it("se conecta a la BD de pruebas con el esquema migrado", async () => {
    const { rows } = await sql<{ n: number }>`select count(*)::int as n from genres`.execute(db());
    expect(rows[0]?.n).toBeGreaterThanOrEqual(0);
  });

  it("traduce un error de trigger a VALIDATION con su mensaje", async () => {
    const err = await db()
      .transaction()
      .execute(async (tx) => {
        await tx
          .insertInto("users")
          .values({ email: "t@x.test", display_name: "T", username: "tt", status: "deactivated" })
          .execute();
      })
      .catch((e: unknown) => fromDbError(e));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("VALIDATION");
  });
});
