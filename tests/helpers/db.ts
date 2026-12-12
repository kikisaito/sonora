import { sql } from "kysely";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { resetBreakers } from "@/server/modules/catalog/providers/types";

/** Tablas de catálogo sembradas por migraciones: no se vacían. */
const KEEP = new Set(["schema_migrations", "genres", "genre_aliases"]);

/** Vacía todas las tablas de la BD de pruebas (TRUNCATE no dispara los triggers por fila). */
export async function resetDb(): Promise<void> {
  resetLocalRateLimits();
  resetBreakers();
  const { rows } = await sql<{ tablename: string }>`
    select tablename from pg_tables
    where schemaname = 'public' and tablename !~ '^plays_\\d{4}_\\d{2}$'`.execute(db());
  const tables = rows.map((r) => r.tablename).filter((t) => !KEEP.has(t));
  if (tables.length) {
    await sql.raw(`truncate ${tables.map((t) => `"${t}"`).join(", ")} restart identity cascade`).execute(db());
  }
}
