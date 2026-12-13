import { sql } from "kysely";
import { db, poolStats } from "./db";

/** Estado del servicio para el balanceador y la monitorización (sin datos sensibles). */
export async function checkHealth(): Promise<{ status: "ok"; db: { latencyMs: number; waiting: number } }> {
  const started = performance.now();
  await sql`select 1`.execute(db());
  return { status: "ok", db: { latencyMs: Math.round(performance.now() - started), waiting: poolStats().waiting } };
}
