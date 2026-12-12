import { sql } from "kysely";
import { db, poolStats } from "@/server/core/db";
import { json, route } from "@/server/http/route";

/** Salud del servicio para el balanceador y la monitorización (sin datos sensibles). */
export const GET = route("public", async () => {
  const started = performance.now();
  await sql`select 1`.execute(db());
  const { waiting } = poolStats();
  return json({ status: "ok", db: { latencyMs: Math.round(performance.now() - started), waiting } });
});
