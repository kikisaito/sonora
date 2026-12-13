import pg from "pg";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { resetBreakers } from "@/server/modules/catalog/providers/types";

/** Tablas de catálogo sembradas por migraciones: no se vacían. */
const KEEP = new Set(["schema_migrations", "genres", "genre_aliases"]);
const PARTITION = /^plays_\d{4}_\d{2}$/;

/**
 * Conexión de DUEÑO, solo para las pruebas. La app se conecta con el usuario
 * de mínimo privilegio, que no puede hacer TRUNCATE ni ANALYZE.
 */
let owner: pg.Pool | undefined;
function ownerPool(): pg.Pool {
  owner ??= new pg.Pool({ connectionString: process.env.OWNER_DATABASE_URL, max: 1 });
  return owner;
}

/** Vacía todas las tablas de la BD de pruebas (TRUNCATE no dispara los triggers por fila). */
export async function resetDb(): Promise<void> {
  resetLocalRateLimits();
  resetBreakers();
  const { rows } = await ownerPool().query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'");
  const tables = rows.map((r) => r.tablename).filter((t) => !KEEP.has(t) && !PARTITION.test(t));
  if (tables.length) await ownerPool().query(`truncate ${tables.map((t) => `"${t}"`).join(", ")} restart identity cascade`);
}

/** Ejecuta SQL como dueño (solo pruebas: siembras masivas, ANALYZE). */
export async function ownerQuery(text: string): Promise<void> {
  await ownerPool().query(text);
}

/** Cierra la conexión de dueño (al terminar cada archivo de pruebas). */
export async function closeOwner(): Promise<void> {
  await owner?.end();
  owner = undefined;
}
