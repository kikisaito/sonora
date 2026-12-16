/**
 * Proceso worker: `npm run worker`.
 * Programa las tareas de jobs.ts con pg-boss (cola guardada en la misma
 * Postgres, esquema "pgboss"). Con `npm run worker -- --once <tarea>` ejecuta
 * una tarea una sola vez y termina (útil para pruebas manuales).
 */
import { PgBoss } from "pg-boss";
import { closeDb } from "../server/core/db";
import { env } from "../server/core/env";
import { backupIfStale } from "./backup";
import { findJob, JOBS } from "./jobs";

const log = (msg: string, data?: unknown) => console.log(`[worker] ${new Date().toISOString()} ${msg}`, data ?? "");

async function runOnce(name: string): Promise<void> {
  const result = await findJob(name).run();
  log(`${name} terminó`, result);
  await closeDb();
}

async function main(): Promise<void> {
  const onceIdx = process.argv.indexOf("--once");
  if (onceIdx !== -1) return runOnce(process.argv[onceIdx + 1] ?? "");

  const boss = new PgBoss(env().DATABASE_URL);
  boss.on("error", (e) => log("error de pg-boss", e));
  await boss.start();

  for (const job of JOBS) {
    await boss.createQueue(job.name).catch(() => undefined); // ya existe
    await boss.schedule(job.name, job.cron, null, { tz: "UTC" });
    await boss.work(job.name, async () => {
      const started = Date.now();
      const result = await job.run();
      log(`${job.name} (${Date.now() - started} ms)`, result);
    });
    log(`programada ${job.name} [${job.cron}]: ${job.description}`);
  }

  // Al arrancar: asegurar particiones del mes (por si el worker estuvo parado)
  await findJob("plays-partitions").run();
  // Y una copia de la BD si la última tiene más de un día (sin frenar el arranque)
  backupIfStale().then(
    (r) => log(`copia de seguridad: ${r}`),
    (e) => log("copia de seguridad fallida", e instanceof Error ? e.message : e),
  );

  const stop = async () => {
    log("deteniendo…");
    await boss.stop({ graceful: true });
    await closeDb();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
