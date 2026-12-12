import { Kysely, PostgresDialect, type Transaction } from "kysely";
import pg from "pg";
import { env } from "./env";
import type { DB } from "../db/types.generated";

export type Database = DB;
export type Db = Kysely<DB>;
export type Tx = Transaction<DB>;

// En desarrollo Next.js recarga módulos: guardamos el pool en globalThis
// para no abrir conexiones nuevas en cada recarga.
const globalForDb = globalThis as unknown as { sonoraDb?: Db };

function createDb(): Db {
  const pool = new pg.Pool({ connectionString: env().DATABASE_URL, max: 10 });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}

/** Cliente Kysely compartido por la app y el worker. */
export function db(): Db {
  globalForDb.sonoraDb ??= createDb();
  return globalForDb.sonoraDb;
}

/** Cierra el pool (pruebas y apagado del worker). */
export async function closeDb(): Promise<void> {
  const current = globalForDb.sonoraDb;
  globalForDb.sonoraDb = undefined;
  await current?.destroy();
}

/** Ejecuta `fn` dentro de una transacción. */
export function withTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().transaction().execute(fn);
}
