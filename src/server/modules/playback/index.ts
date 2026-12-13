/**
 * Módulo playback: URL de la preview de un post y registro de reproducciones.
 * Dueño de: plays (particionada por mes; la BD suma post_stats.play_count).
 */
import { sql } from "kysely";
import { db } from "../../core/db";
import { rateLimit } from "../../core/rate-limit";
import type { Viewer } from "../../core/viewer";
import { AppError } from "../../core/errors";
import { getPlayable as catalogPlayable, playerMode, type Playable } from "../catalog";
import { getVisiblePostRef } from "../posts";

/** Segundos mínimos de escucha para contar una reproducción. */
export const MIN_LISTEN_MS = 5000;

/** Preview del post. `null` = "Audio no disponible" (ninguna versión de la canción funciona). */
export async function getPlayable(viewer: Viewer, postId: string): Promise<Playable | null> {
  const ref = await getVisiblePostRef(viewer, postId);
  // Modo embed: la URL de la preview no sale del servidor (términos de los proveedores)
  if (playerMode() === "embed") throw new AppError("FORBIDDEN", "Escucha esta canción con el reproductor del proveedor");
  return catalogPlayable(ref.songId, ref.trackId);
}

/**
 * Registra una reproducción si se escuchó al menos 5 s. Cuenta una vez por
 * usuario, post y día UTC. Devuelve true si sumó al contador.
 */
export async function recordPlay(viewer: Viewer, postId: string, listenedMs: number): Promise<boolean> {
  if (!Number.isFinite(listenedMs) || listenedMs < MIN_LISTEN_MS) return false;
  await rateLimit("play", viewer.id);
  await getVisiblePostRef(viewer, postId);
  const now = new Date();
  const res = await db()
    .insertInto("plays")
    .values({
      user_id: viewer.id,
      post_id: postId,
      played_on: sql<string>`(${now}::timestamptz at time zone 'UTC')::date`,
      first_played_at: now,
      listened_ms: Math.min(Math.round(listenedMs), 600_000),
    })
    .onConflict((oc) => oc.doNothing())
    .returning("post_id")
    .executeTakeFirst();
  return res !== undefined; // sin fila = ya contaba hoy
}

/** Crea las particiones de los próximos meses y borra las de más de 90 días (worker, mensual). */
export async function maintainPlayPartitions(): Promise<{ dropped: number }> {
  await sql`select ensure_plays_partitions(2)`.execute(db());
  const { rows } = await sql<{ n: number }>`select drop_old_plays_partitions(90) as n`.execute(db());
  return { dropped: rows[0]?.n ?? 0 };
}
