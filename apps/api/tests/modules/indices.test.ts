/**
 * Guardas del esquema (auditoría de la BD v3.10). Fallan si una migración nueva
 * repite errores que ya se corrigieron:
 *  - una clave foránea sin índice en la columna que referencia (al borrar el
 *    padre, Postgres recorre la tabla hija entera);
 *  - dos índices iguales (cada escritura paga los dos).
 */
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import { db } from "@/server/core/db";

/**
 * Claves foráneas que pueden ir sin índice, con su motivo. Añadir aquí solo con
 * una razón: el catálogo (canciones, artistas, géneros, pistas) nunca se borra y
 * el resto son tablas diminutas o borrados excepcionales.
 */
const SIN_INDICE_A_PROPOSITO = new Set([
  "artists.merged_into_id", // catálogo: no se borra
  "songs.merged_into_id",
  "users.anthem_song_id",
  "posts.track_id",
  "user_favorite_genres.genre_id",
  "user_genre_affinity.genre_id",
  "user_artist_affinity.artist_id",
  "profile_tiles.artist_id",
  "profile_tiles.song_id",
  "profile_status.song_id",
  "discoveries.song_id",
  "genre_aliases.genre_id",
  "username_reservations.user_id", // tabla pequeña y purgada a diario
  "reports.resolved_by", // borrar una cuenta del staff (excepcional, tablas pequeñas)
  "moderation_log.actor_id",
  "moderation_log.report_id",
  "user_badges.granted_by",
  "staff_invitations.invited_by",
]);

describe("esquema de la BD", () => {
  it("toda clave foránea tiene un índice que empieza por su columna (salvo las justificadas)", async () => {
    const { rows } = await sql<{ fk: string }>`
      SELECT c.conrelid::regclass::text || '.' || a.attname AS fk
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])
        AND NOT EXISTS (SELECT 1 FROM pg_inherits h WHERE h.inhrelid = c.conrelid)
    `.execute(db());
    const faltan = rows.map((r) => r.fk).filter((fk) => !SIN_INDICE_A_PROPOSITO.has(fk));
    expect(faltan, `Claves foráneas sin índice: ${faltan.join(", ")}`).toEqual([]);
  });

  it("no hay índices duplicados", async () => {
    const { rows } = await sql<{ tabla: string; indices: string }>`
      SELECT indrelid::regclass::text AS tabla, string_agg(indexrelid::regclass::text, ', ') AS indices
      FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
      WHERE t.relnamespace = 'public'::regnamespace
      GROUP BY indrelid, indkey::text, indclass::text, coalesce(pg_get_expr(indpred, indrelid), ''), coalesce(pg_get_expr(indexprs, indrelid), '')
      HAVING count(*) > 1
    `.execute(db());
    expect(rows).toEqual([]);
  });
});
