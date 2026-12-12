import { Kysely, PostgresDialect, type DatabaseConnection, type Dialect, type Driver, type Transaction } from "kysely";
import pg from "pg";
import { env } from "./env";
import { fromDbError } from "./errors";
import type { DB } from "../db/types.generated";

export type Database = DB;
export type Db = Kysely<DB>;
export type Tx = Transaction<DB>;

/**
 * Envuelve cada conexión para que CUALQUIER error de Postgres salga como
 * AppError (fromDbError). Así ningún módulo puede filtrar un error crudo
 * (con nombres de tablas o columnas) aunque olvide capturarlo, y entradas
 * inesperadas como un id que no es UUID dan 404/422 en vez de 500.
 */
function safeConnection(conn: DatabaseConnection): DatabaseConnection {
  return new Proxy(conn, {
    get(target, prop) {
      if (prop === "executeQuery") {
        return async (...args: Parameters<DatabaseConnection["executeQuery"]>) => {
          try {
            return await target.executeQuery(...args);
          } catch (e) {
            throw fromDbError(e);
          }
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function safeDialect(base: Dialect): Dialect {
  return {
    createAdapter: () => base.createAdapter(),
    createIntrospector: (k) => base.createIntrospector(k),
    createQueryCompiler: () => base.createQueryCompiler(),
    createDriver: (): Driver => {
      const driver = base.createDriver();
      return new Proxy(driver, {
        get(target, prop) {
          if (prop === "acquireConnection") {
            return async () => safeConnection(await target.acquireConnection());
          }
          const value = Reflect.get(target, prop, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    },
  };
}

// En desarrollo Next.js recarga módulos: guardamos el pool en globalThis
// para no abrir conexiones nuevas en cada recarga.
const globalForDb = globalThis as unknown as { sonoraDb?: Db };

function createDb(): Db {
  const pool = new pg.Pool({
    connectionString: env().DATABASE_URL,
    max: 10,
    // Ninguna consulta puede quedarse colgada: protege frente a consultas
    // patológicas y abusos que intenten agotar las conexiones (A04)
    statement_timeout: 10_000,
    idle_in_transaction_session_timeout: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  return new Kysely<DB>({ dialect: safeDialect(new PostgresDialect({ pool })) });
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
