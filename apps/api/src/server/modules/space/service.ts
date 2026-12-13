import { sql } from "kysely";
import { z } from "zod";
import { db, withTx } from "../../core/db";
import { AppError } from "../../core/errors";
import { rateLimit } from "../../core/rate-limit";
import { safeText } from "../../core/text";
import { UUID_RE } from "../../core/pagination";
import type { Viewer } from "../../core/viewer";
import { resolveTrack } from "../catalog";

// ───────────────────────── Tipos ─────────────────────────

export type TileKind = "song" | "album" | "artist" | "header" | "note";
export type TileSize = "square" | "wide";
export type TileTheme = "cover" | "glass" | "light" | "dark";

export interface SpaceTile {
  id: string;
  kind: TileKind;
  size: TileSize;
  theme: TileTheme;
  /** Canción o álbum (el álbum se muestra con su portada y título de álbum). */
  song: { id: string; title: string; albumTitle: string | null; coverUrl: string | null; artists: string[] } | null;
  artist: { id: string; name: string; imageUrl: string | null } | null;
  /** Encabezado o nota. */
  text: string | null;
}

export interface ProfileStatus {
  text: string;
  song: { id: string; title: string; coverUrl: string | null; artists: string[] } | null;
  setAt: Date;
}

export interface ProfileSpace {
  tiles: SpaceTile[];
  status: ProfileStatus | null;
}

export const MAX_TILES = 24;
const STATUS_TTL_HOURS = 24;

// ───────────────────────── Validación ─────────────────────────

const track = z.object({ provider: z.enum(["deezer", "itunes"]), providerTrackId: z.string().regex(/^[0-9]{1,20}$/) });
const look = { size: z.enum(["square", "wide"]).default("square"), theme: z.enum(["cover", "glass", "light", "dark"]).default("cover") };

const tileInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["song", "album"]), songId: z.string().regex(UUID_RE).optional(), track: track.optional(), ...look })
    .refine((t) => Boolean(t.songId) !== Boolean(t.track), "Elige una canción"),
  z.object({ kind: z.literal("artist"), artistId: z.string().regex(UUID_RE).optional(), track: track.optional(), ...look })
    .refine((t) => Boolean(t.artistId) !== Boolean(t.track), "Elige un artista"),
  z.object({ kind: z.literal("header"), text: safeText(40, { min: 1, label: "El encabezado" }), ...look }),
  z.object({ kind: z.literal("note"), text: safeText(140, { min: 1, multiline: true, label: "La nota" }), ...look }),
]);

const spaceInput = z.object({ tiles: z.array(tileInput).max(MAX_TILES, `Como máximo ${MAX_TILES} fichas`) });
export type SpaceInput = z.input<typeof spaceInput>;

const statusInput = z.object({
  text: safeText(80, { min: 1, label: "El estado" }),
  track: track.optional(),
});
export type StatusInput = z.input<typeof statusInput>;

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new AppError("VALIDATION", r.error.issues[0]?.message ?? "Datos no válidos");
  return r.data;
}

// ───────────────────────── Lectura ─────────────────────────

/** Space de un perfil. Mismas reglas que el perfil: si no puedes verlo entero, no ves su Space. */
export async function getSpace(viewer: Viewer, username: string): Promise<ProfileSpace> {
  if (!/^[a-z0-9_.]{3,30}$/i.test(String(username))) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  const owner = await db()
    .selectFrom("users as u")
    .select(["u.id"])
    .select((eb) => eb.fn<boolean>("can_view_profile", [eb.val(viewer.id), eb.ref("u.id")]).as("can_view"))
    .where("u.username", "=", username)
    .executeTakeFirst();
  if (!owner) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  if (!owner.can_view) return { tiles: [], status: null };

  const rows = await db()
    .selectFrom("profile_tiles as t")
    .leftJoin("songs as s", "s.id", "t.song_id")
    .leftJoin("artists as a", "a.id", "t.artist_id")
    .select([
      "t.id", "t.kind", "t.size", "t.theme", "t.text",
      "s.id as song_id", "s.title as song_title", "s.album_title", "s.cover_url",
      "a.id as artist_id", "a.name as artist_name", "a.image_url as artist_image",
    ])
    .where("t.user_id", "=", owner.id)
    .orderBy("t.position")
    .execute();

  const songIds = rows.map((r) => r.song_id).filter((x): x is string => Boolean(x));
  const status = await db()
    .selectFrom("profile_status as ps")
    .leftJoin("songs as s", "s.id", "ps.song_id")
    .select(["ps.text", "ps.set_at", "s.id as song_id", "s.title", "s.cover_url"])
    .where("ps.user_id", "=", owner.id)
    .where("ps.set_at", ">", sql<Date>`now() - make_interval(hours => ${STATUS_TTL_HOURS})`)
    .executeTakeFirst();
  if (status?.song_id) songIds.push(status.song_id);
  const names = await artistNames(songIds);

  return {
    tiles: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      size: r.size,
      theme: r.theme,
      song: r.song_id
        ? { id: r.song_id, title: r.song_title!, albumTitle: r.album_title, coverUrl: r.cover_url, artists: names.get(r.song_id) ?? [] }
        : null,
      artist: r.artist_id ? { id: r.artist_id, name: r.artist_name!, imageUrl: r.artist_image } : null,
      text: r.text,
    })),
    status: status
      ? {
          text: status.text,
          setAt: status.set_at,
          song: status.song_id ? { id: status.song_id, title: status.title!, coverUrl: status.cover_url, artists: names.get(status.song_id) ?? [] } : null,
        }
      : null,
  };
}

async function artistNames(songIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!songIds.length) return out;
  const rows = await db()
    .selectFrom("song_artists as sa")
    .innerJoin("artists as a", "a.id", "sa.artist_id")
    .select(["sa.song_id", "a.name"])
    .where("sa.song_id", "in", [...new Set(songIds)])
    .orderBy("sa.position")
    .execute();
  for (const r of rows) out.set(r.song_id, [...(out.get(r.song_id) ?? []), r.name]);
  return out;
}

// ───────────────────────── Escritura ─────────────────────────

async function mainArtistOf(songId: string): Promise<string> {
  const row = await db()
    .selectFrom("song_artists")
    .select("artist_id")
    .where("song_id", "=", songId)
    .orderBy("is_main", "desc")
    .orderBy("position")
    .executeTakeFirst();
  if (!row) throw new AppError("NOT_FOUND", "No encontramos el artista de esa canción");
  return row.artist_id;
}

/**
 * Guarda el Space completo (reemplaza el anterior, en el orden recibido).
 * Las canciones y artistas nuevos se resuelven contra el proveedor.
 */
export async function saveSpace(viewer: Viewer, input: SpaceInput): Promise<ProfileSpace> {
  await rateLimit("profile", viewer.id);
  const { tiles } = parse(spaceInput, input);

  // Resolver referencias antes de abrir la transacción (pueden llamar al proveedor)
  type Row = { kind: TileKind; size: TileSize; theme: TileTheme; song_id: string | null; artist_id: string | null; text: string | null };
  const resolved: Row[] = [];
  for (const t of tiles) {
    if (t.kind === "song" || t.kind === "album") {
      const songId = t.songId ?? (await resolveTrack(t.track!.provider, t.track!.providerTrackId)).songId;
      resolved.push({ kind: t.kind, size: t.size, theme: t.theme, song_id: songId, artist_id: null, text: null });
    } else if (t.kind === "artist") {
      const artistId = t.artistId ?? (await mainArtistOf((await resolveTrack(t.track!.provider, t.track!.providerTrackId)).songId));
      resolved.push({ kind: t.kind, size: t.size, theme: t.theme, song_id: null, artist_id: artistId, text: null });
    } else {
      resolved.push({ kind: t.kind, size: t.size, theme: t.theme, song_id: null, artist_id: null, text: "text" in t ? t.text : null });
    }
  }

  // Ids que llegan del cliente: deben existir
  const songIds = resolved.map((r) => r.song_id).filter((x): x is string => Boolean(x));
  const artistIds = resolved.map((r) => r.artist_id).filter((x): x is string => Boolean(x));
  if (songIds.length) {
    const found = await db().selectFrom("songs").select("id").where("id", "in", songIds).execute();
    if (found.length !== new Set(songIds).size) throw new AppError("NOT_FOUND", "Alguna canción ya no existe");
  }
  if (artistIds.length) {
    const found = await db().selectFrom("artists").select("id").where("id", "in", artistIds).execute();
    if (found.length !== new Set(artistIds).size) throw new AppError("NOT_FOUND", "Algún artista ya no existe");
  }

  await withTx(async (tx) => {
    await tx.deleteFrom("profile_tiles").where("user_id", "=", viewer.id).execute();
    if (resolved.length) {
      await tx
        .insertInto("profile_tiles")
        .values(resolved.map((r, position) => ({ ...r, user_id: viewer.id, position })))
        .execute();
    }
  });
  const me = await db().selectFrom("users").select("username").where("id", "=", viewer.id).executeTakeFirstOrThrow();
  return getSpace(viewer, me.username!);
}

/** Publica (o cambia) el estado. Caduca solo a las 24 h. */
export async function setStatus(viewer: Viewer, input: StatusInput): Promise<void> {
  await rateLimit("profile", viewer.id);
  const { text, track: t } = parse(statusInput, input);
  const songId = t ? (await resolveTrack(t.provider, t.providerTrackId)).songId : null;
  await db()
    .insertInto("profile_status")
    .values({ user_id: viewer.id, text, song_id: songId })
    .onConflict((oc) => oc.column("user_id").doUpdateSet({ text, song_id: songId, set_at: sql`now()` }))
    .execute();
}

export async function clearStatus(viewer: Viewer): Promise<void> {
  await db().deleteFrom("profile_status").where("user_id", "=", viewer.id).execute();
}

/** Borra estados caducados (worker, diario). */
export async function purgeExpiredStatuses(): Promise<number> {
  const res = await db()
    .deleteFrom("profile_status")
    .where("set_at", "<", sql<Date>`now() - make_interval(hours => ${STATUS_TTL_HOURS})`)
    .executeTakeFirst();
  return Number(res.numDeletedRows);
}
