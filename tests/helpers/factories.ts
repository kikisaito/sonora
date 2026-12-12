import { randomUUID } from "node:crypto";
import { db } from "@/server/core/db";
import type { Role, Viewer } from "@/server/core/viewer";

let n = 0;
const next = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

export interface TestUser extends Viewer {
  username: string;
  email: string;
}

/** Crea un usuario verificado y con onboarding completo. */
export async function createUser(
  opts: { username?: string; role?: Role; isPrivate?: boolean; emailVerified?: boolean; mfa?: boolean } = {},
): Promise<TestUser> {
  const username = opts.username ?? `u${next()}`.slice(0, 30);
  const email = `${username}@test.local`;
  const row = await db()
    .insertInto("users")
    .values({
      email,
      email_verified: opts.emailVerified ?? true,
      username,
      display_name: username,
      role: opts.role ?? "user",
      is_private: opts.isPrivate ?? false,
      onboarding_completed_at: new Date(),
      // El staff debe tener MFA; para probar lo contrario, pasar mfa: false
      two_factor_enabled: opts.mfa ?? (opts.role === "admin" || opts.role === "dev"),
    })
    .returning(["id", "role", "two_factor_enabled"])
    .executeTakeFirstOrThrow();
  return { id: row.id, role: row.role, onboarded: true, mfa: row.two_factor_enabled, username, email };
}

/** Crea una canción mínima en el catálogo (sin pasar por el proveedor). */
export async function createSong(title = "Canción de prueba"): Promise<{ songId: string; trackId: string }> {
  const song = await db()
    .insertInto("songs")
    .values({ title, isrc: `TEST${next()}`.slice(0, 12).toUpperCase() })
    .returning("id")
    .executeTakeFirstOrThrow();
  const track = await db()
    .insertInto("provider_tracks")
    .values({
      song_id: song.id,
      provider: "deezer",
      provider_track_id: randomUUID(),
      preview_url: "https://cdn.test/preview.mp3",
      preview_expires_at: new Date(Date.now() + 3600_000),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { songId: song.id, trackId: track.id };
}

/** Hace que `follower` siga a `followee` y acepta la solicitud si hace falta. */
export async function follow(follower: { id: string }, followee: { id: string }): Promise<void> {
  await db().insertInto("follows").values({ follower_id: follower.id, followee_id: followee.id, status: "pending" }).execute();
  await db()
    .updateTable("follows")
    .set({ status: "accepted", accepted_at: new Date() })
    .where("follower_id", "=", follower.id)
    .where("followee_id", "=", followee.id)
    .where("status", "=", "pending")
    .execute();
}
