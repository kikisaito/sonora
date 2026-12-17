import { Kysely, PostgresDialect, type DatabaseConnection, type Dialect, type Driver, type Transaction } from "kysely";
import pg from "pg";
import { env } from "./env";
import { AppError, fromDbError } from "./errors";
import { securityLog } from "./log";
import type { DB } from "../db/types.generated";

/**
 * Descarte de carga (anti-DoS) por TIEMPO DE ESPERA ESTIMADO, no por tamaño
 * de cola: espera ≈ en_cola × duración_media / conexiones. Una ráfaga de
 * consultas rápidas (200 × 5 ms) no se descarta; una avalancha de consultas
 * lentas sí, antes de dejar colgado al resto. Tope absoluto como red de
 * seguridad. La duración media es una media móvil (EWMA) de las consultas.
 */
const POOL_MAX = 10;
// 2 s (antes 1 s): una ráfaga de 400 aperturas de post (~3 200 consultas de 2 ms)
// se sirve entera en < 1 s, pero la estimación rozaba 1 s y descartaba ~40 %.
// El límite duro sigue siendo connectionTimeoutMillis (3 s).
const MAX_EXPECTED_WAIT_MS = 2_000;
const MIN_WAITING_TO_SHED = 20;
// Red de seguridad, no el mecanismo principal: una apertura de post lanza ~8
// consultas en paralelo, así que con 500 una ráfaga de 400 personas (consultas
// de 2 ms) se descartaba casi entera (estrés v3.6). El tiempo estimado decide.
const HARD_MAX_WAITING = 5_000;
let currentPool: pg.Pool | undefined;
let avgQueryMs = 5;

function recordQueryTime(ms: number): void {
  avgQueryMs = avgQueryMs * 0.9 + ms * 0.1;
}

function shouldShed(): boolean {
  const waiting = currentPool?.waitingCount ?? 0;
  if (waiting >= HARD_MAX_WAITING) return true;
  return waiting >= MIN_WAITING_TO_SHED && (waiting * avgQueryMs) / POOL_MAX > MAX_EXPECTED_WAIT_MS;
}

export function poolStats(): { total: number; idle: number; waiting: number; avgQueryMs: number } {
  return {
    total: currentPool?.totalCount ?? 0,
    idle: currentPool?.idleCount ?? 0,
    waiting: currentPool?.waitingCount ?? 0,
    avgQueryMs: Math.round(avgQueryMs),
  };
}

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
          const started = performance.now();
          try {
            return await target.executeQuery(...args);
          } catch (e) {
            throw fromDbError(e);
          } finally {
            recordQueryTime(performance.now() - started);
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
            return async () => {
              if (shouldShed()) {
                securityLog("warn", "load_shed", poolStats());
                throw new AppError("UNAVAILABLE", "El servicio está muy cargado; inténtalo en unos segundos");
              }
              try {
                return safeConnection(await target.acquireConnection());
              } catch (e) {
                throw e instanceof AppError ? e : new AppError("UNAVAILABLE", "El servicio está muy cargado; inténtalo en unos segundos", undefined, { cause: e });
              }
            };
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
    max: POOL_MAX,
    // Ninguna consulta puede quedarse colgada: protege frente a consultas
    // patológicas y abusos que intenten agotar las conexiones (A04)
    statement_timeout: 5_000,
    idle_in_transaction_session_timeout: 15_000,
    connectionTimeoutMillis: 3_000, // esperar una conexión más de 3 s = sobrecarga → 503
  });
  currentPool = pool;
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
