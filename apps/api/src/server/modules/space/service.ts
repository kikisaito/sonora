import { fontSchema, type FontId } from "../../core/fonts";
import { inBatches } from "../../core/batch";
import { awardBadges } from "../badges";
import { GIF_ID_RE, resolveGif, storedGifView } from "../gifs";
import { sql } from "kysely";
import { z } from "zod";
import { db, withTx } from "../../core/db";
import { AppError, fromDbError } from "../../core/errors";
import { rateLimit } from "../../core/rate-limit";
import { safeText } from "../../core/text";
import { UUID_RE } from "../../core/pagination";
import type { Viewer } from "../../core/viewer";
import { embedUrl, getPlayable, playerMode, resolveTrack } from "../catalog";
import { discardUpload, publicUrls, sniffImageType, sniffVideoType, uploadImage, uploadVideo } from "../media";

// ───────────────────────── Tipos ─────────────────────────

export type TileKind = "song" | "album" | "artist" | "header" | "note" | "photo" | "video";
export type TileTheme = "cover" | "glass" | "light" | "dark";
export type SpaceMediaKind = "image" | "animated" | "video";

export interface SpaceMedia {
  id: string;
  kind: SpaceMediaKind;
  /** URL firmada y temporal. */
  url: string | null;
  width: number | null;
  height: number | null;
}

export interface SpaceTile {
  id: string;
  kind: TileKind;
  /** Ancho y alto en celdas de una rejilla de 4 columnas (1–4). */
  cols: number;
  rows: number;
  theme: TileTheme;
  /** Color de fondo elegido (#rrggbb) o null. */
  color: string | null;
  font: FontId;
  /** Foto, GIF o vídeo subidos (fichas photo y video). */
  media: SpaceMedia | null;
  /** GIF de GIPHY (ficha photo). */
  gif: { id: string; url: string; width: number; height: number } | null;
  /** Canción o álbum (el álbum se muestra con su portada y título de álbum). */
  song: { id: string; title: string; albumTitle: string | null; coverUrl: string | null; artists: string[] } | null;
  artist: { id: string; name: string; imageUrl: string | null } | null;
  /** Encabezado, nota o pie de foto/vídeo. */
  text: string | null;
}

export interface ProfileStatus {
  /** null = solo la canción. */
  text: string | null;
  song: { id: string; title: string; coverUrl: string | null; artists: string[] } | null;
  setAt: Date;
}

export interface ProfileSpace {
  tiles: SpaceTile[];
  status: ProfileStatus | null;
  /** Fondo detrás de la tarjeta del perfil, o null (el negro de siempre). */
  backdrop: ProfileBackdrop | null;
}

export interface ProfileBackdrop {
  kind: "gradient" | "media" | "gif";
  /** Degradado: 2 o 3 colores (#rrggbb) y su ángulo. */
  colors: string[] | null;
  angle: number;
  /** Foto o vídeo propios (URL firmada). */
  media: SpaceMedia | null;
  gif: { id: string; url: string; width: number; height: number } | null;
  /** Difuminado en px (0–60) y oscurecido en % (0–90) para que se lea encima. */
  blur: number;
  dim: number;
}

export const MAX_TILES = 24;
/** Archivos guardados por persona (los que no usa ninguna ficha se borran a las 24 h). */
export const MAX_MEDIA = 48;
const STATUS_TTL_HOURS = 24;

// ───────────────────────── Validación ─────────────────────────

const track = z.object({ provider: z.enum(["deezer", "itunes"]), providerTrackId: z.string().regex(/^[0-9]{1,20}$/) });
const span = z.number().int().min(1).max(4).default(1);
const look = {
  cols: span,
  rows: span,
  theme: z.enum(["cover", "glass", "light", "dark"]).default("cover"),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Color no válido").transform((c) => c.toLowerCase()).nullish(),
  font: fontSchema.default("sonora"),
};

const tileInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["song", "album"]), songId: z.string().regex(UUID_RE).optional(), track: track.optional(), ...look })
    .refine((t) => Boolean(t.songId) !== Boolean(t.track), "Elige una canción"),
  z.object({ kind: z.literal("artist"), artistId: z.string().regex(UUID_RE).optional(), track: track.optional(), ...look })
    .refine((t) => Boolean(t.artistId) !== Boolean(t.track), "Elige un artista"),
  z.object({ kind: z.literal("header"), text: safeText(40, { min: 1, label: "El encabezado" }), ...look }),
  z.object({ kind: z.literal("note"), text: safeText(140, { min: 1, multiline: true, label: "La nota" }), ...look }),
  // Foto: archivo subido o GIF de GIPHY (uno de los dos). Vídeo: solo archivo subido.
  z.object({
    kind: z.enum(["photo", "video"]),
    mediaId: z.string().regex(UUID_RE, "Archivo no válido").optional(),
    gifId: z.string().regex(GIF_ID_RE, "GIF no válido").optional(),
    text: safeText(80, { label: "El pie" }).nullish(),
    ...look,
  }).refine((t) => (t.kind === "video" ? Boolean(t.mediaId) && !t.gifId : Boolean(t.mediaId) !== Boolean(t.gifId)), "Elige un archivo o un GIF"),
]);

const spaceInput = z.object({ tiles: z.array(tileInput).max(MAX_TILES, `Como máximo ${MAX_TILES} fichas`) });
export type SpaceInput = z.input<typeof spaceInput>;

// Texto, canción o los dos: un estado puede ser solo "lo que suena".
const statusInput = z
  .object({
    text: safeText(80, { label: "El estado" }).nullish(),
    track: track.optional(),
  })
  .transform(({ text, track: t }) => ({ text: text ? text : null, track: t }))
  .refine((s) => s.text !== null || s.track !== undefined, "Escribe algo o elige la canción que suena");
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
  if (!owner.can_view) return { tiles: [], status: null, backdrop: null };

  const rows = await db()
    .selectFrom("profile_tiles as t")
    .leftJoin("songs as s", "s.id", "t.song_id")
    .leftJoin("artists as a", "a.id", "t.artist_id")
    .leftJoin("space_media as m", "m.id", "t.media_id")
    .select([
      "t.id", "t.kind", "t.cols", "t.rows", "t.theme", "t.color", "t.font", "t.text",
      "m.id as media_id", "m.kind as media_kind", "m.path as media_path", "m.width as media_width", "m.height as media_height",
      "t.gif_id", "t.gif_url", "t.gif_width", "t.gif_height",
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
  const [names, mediaUrls] = await Promise.all([artistNames(songIds), publicUrls(rows.map((r) => r.media_path))]);

  const backdrop = await backdropOf(owner.id);

  return {
    backdrop,
    tiles: rows.map((r, i) => ({
      id: r.id,
      kind: r.kind,
      cols: r.cols,
      rows: r.rows,
      theme: r.theme,
      color: r.color,
      font: r.font as FontId,
      media: r.media_id
        ? { id: r.media_id, kind: r.media_kind!, url: mediaUrls[i] ?? null, width: r.media_width, height: r.media_height }
        : null,
      gif: storedGifView(r),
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
  type Row = {
    kind: TileKind; cols: number; rows: number; theme: TileTheme; color: string | null; font: FontId;
    song_id: string | null; artist_id: string | null; media_id: string | null; text: string | null;
    gif_id: string | null; gif_url: string | null; gif_width: number | null; gif_height: number | null;
  };
  const resolved: Row[] = [];
  for (const t of tiles) {
    const base = {
      kind: t.kind, cols: t.cols, rows: t.rows, theme: t.theme, color: t.color ?? null, font: t.font, song_id: null, artist_id: null, media_id: null, text: null,
      gif_id: null, gif_url: null, gif_width: null, gif_height: null,
    };
    if (t.kind === "song" || t.kind === "album") {
      const songId = t.songId ?? (await resolveTrack(t.track!.provider, t.track!.providerTrackId)).songId;
      resolved.push({ ...base, song_id: songId });
    } else if (t.kind === "artist") {
      const artistId = t.artistId ?? (await mainArtistOf((await resolveTrack(t.track!.provider, t.track!.providerTrackId)).songId));
      resolved.push({ ...base, artist_id: artistId });
    } else if (t.kind === "photo" || t.kind === "video") {
      // El GIF se resuelve con GIPHY a partir del id (nunca se acepta una URL del cliente)
      if (t.gifId) resolved.push({ ...base, ...(await resolveGif(t.gifId)), text: t.text || null });
      else resolved.push({ ...base, media_id: t.mediaId!, text: t.text || null });
    } else {
      resolved.push({ ...base, text: (t as { text: string }).text });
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
  // Los archivos tienen que ser tuyos y del tipo de la ficha (la BD lo vuelve a comprobar)
  const media = resolved.filter((r) => r.media_id);
  if (media.length) {
    const found = await db()
      .selectFrom("space_media")
      .select(["id", "kind"])
      .where("id", "in", media.map((r) => r.media_id!))
      .where("user_id", "=", viewer.id)
      .execute();
    const kinds = new Map(found.map((m) => [m.id, m.kind]));
    for (const r of media) {
      const k = kinds.get(r.media_id!);
      if (!k) throw new AppError("NOT_FOUND", "Algún archivo ya no existe; vuelve a subirlo");
      if ((r.kind === "video") !== (k === "video")) throw new AppError("VALIDATION", "El archivo no coincide con el tipo de ficha");
    }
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
  await awardBadges(viewer.id); // Curador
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
  await rateLimit("profile", viewer.id);
  await db().deleteFrom("profile_status").where("user_id", "=", viewer.id).execute();
}

/** Borra estados caducados (worker, diario). */
export async function purgeExpiredStatuses(): Promise<number> {
  return inBatches(async (n) => {
    const res = await db()
      .deleteFrom("profile_status")
      .where("user_id", "in", (eb) =>
        eb.selectFrom("profile_status").select("user_id").where("set_at", "<", sql<Date>`now() - make_interval(hours => ${STATUS_TTL_HOURS})`).limit(n),
      )
      .executeTakeFirst();
    return Number(res.numDeletedRows);
  });
}

// ───────────────────────── Archivos ─────────────────────────

/**
 * Sube una foto, GIF o vídeo para usarlo en una ficha. El tipo se decide por
 * el contenido del archivo, no por su nombre. Hasta guardar el Space no se ve
 * en el perfil; si ninguna ficha lo usa, se borra a las 24 h.
 */
export async function uploadSpaceMedia(viewer: Viewer, file: Buffer): Promise<SpaceMedia> {
  await rateLimit("upload", viewer.id);
  const { count } = await db()
    .selectFrom("space_media")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("user_id", "=", viewer.id)
    .executeTakeFirstOrThrow();
  if (Number(count) >= MAX_MEDIA) {
    throw new AppError("VALIDATION", `Tienes ${MAX_MEDIA} archivos subidos. Quita alguno del Space y vuelve a intentarlo mañana.`);
  }

  let row: { kind: SpaceMediaKind; path: string; mime: string; width: number | null; height: number | null; bytes: number };
  if (sniffImageType(file)) {
    const img = await uploadImage("space", viewer.id, file);
    row = { kind: img.animated ? "animated" : "image", path: img.path, mime: "image/webp", width: img.width, height: img.height, bytes: img.bytes };
  } else if (sniffVideoType(file)) {
    const v = await uploadVideo(viewer.id, file);
    row = { kind: "video", path: v.path, mime: v.mime, width: null, height: null, bytes: v.bytes };
  } else {
    throw new AppError("VALIDATION", "Formato no admitido: usa JPG, PNG, WebP, GIF, MP4, MOV o WebM");
  }

  try {
    const saved = await db().insertInto("space_media").values({ ...row, user_id: viewer.id }).returning("id").executeTakeFirstOrThrow();
    const [url] = await publicUrls([row.path]);
    return { id: saved.id, kind: row.kind, url: url ?? null, width: row.width, height: row.height };
  } catch (e) {
    await discardUpload(row.path);
    throw e;
  }
}

/** Borra los archivos que ninguna ficha ni el fondo del perfil usan desde hace 24 h (worker, diario). */
export async function purgeOrphanMedia(): Promise<number> {
  const res = await db()
    .deleteFrom("space_media as m")
    .where("m.created_at", "<", sql<Date>`now() - interval '24 hours'`)
    .where(({ not, exists, selectFrom }) => not(exists(selectFrom("profile_tiles as t").select("t.id").whereRef("t.media_id", "=", "m.id"))))
    .where(({ not, exists, selectFrom }) => not(exists(selectFrom("profile_backdrop as b").select("b.user_id").whereRef("b.media_id", "=", "m.id"))))
    .executeTakeFirst();
  return Number(res.numDeletedRows);
}

// ───────────────────────── Canción del estado ─────────────────────────

/**
 * La canción del estado de alguien, para escucharla en un modal pequeño. Mismas
 * reglas que su Space (can_view_profile) y solo mientras el estado sigue vivo.
 * En modo embed no sale la URL de la preview: solo el iframe del proveedor.
 */
export async function statusPlayable(viewer: Viewer, username: string): Promise<{ url: string | null; embedUrl: string | null; provider: string; providerUrl: string | null } | null> {
  if (!/^[a-z0-9_.]{3,30}$/i.test(String(username))) throw new AppError("NOT_FOUND", "Perfil no encontrado");
  await rateLimit("status.play", viewer.id);
  const row = await db()
    .selectFrom("users as u")
    .innerJoin("profile_status as ps", "ps.user_id", "u.id")
    .select(["ps.song_id"])
    .select((eb) => eb.fn<boolean>("can_view_profile", [eb.val(viewer.id), eb.ref("u.id")]).as("can_view"))
    .where("u.username", "=", username)
    .where("ps.set_at", ">", sql<Date>`now() - make_interval(hours => ${STATUS_TTL_HOURS})`)
    .executeTakeFirst();
  if (!row?.can_view || !row.song_id) throw new AppError("NOT_FOUND", "Esa persona no tiene una canción en su estado");
  const p = await getPlayable(row.song_id);
  if (!p) return null;
  if (playerMode() === "embed") return { url: null, embedUrl: embedUrl(p.provider, p.trackId, p.providerUrl), provider: p.provider, providerUrl: p.providerUrl };
  return { url: p.url, embedUrl: null, provider: p.provider, providerUrl: p.providerUrl };
}

// ───────────────────────── Fondo del perfil ─────────────────────────

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Color no válido").transform((c) => c.toLowerCase());
const backdropLook = { blur: z.number().int().min(0).max(60).default(24), dim: z.number().int().min(0).max(90).default(45) };
const backdropInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("gradient"), colors: z.array(hex).min(2, "Elige al menos 2 colores").max(3, "Como mucho 3 colores"), angle: z.number().int().min(0).max(359).default(160) }),
  z.object({ kind: z.literal("media"), mediaId: z.string().regex(UUID_RE, "Archivo no válido"), ...backdropLook }),
  z.object({ kind: z.literal("gif"), gifId: z.string().regex(GIF_ID_RE, "GIF no válido"), ...backdropLook }),
]);
export type BackdropInput = z.input<typeof backdropInput>;

async function backdropOf(userId: string): Promise<ProfileBackdrop | null> {
  const b = await db()
    .selectFrom("profile_backdrop as b")
    .leftJoin("space_media as m", "m.id", "b.media_id")
    .select(["b.kind", "b.colors", "b.angle", "b.gif_id", "b.gif_url", "b.blur", "b.dim", "m.id as media_id", "m.kind as media_kind", "m.path as media_path", "m.width", "m.height"])
    .where("b.user_id", "=", userId)
    .executeTakeFirst();
  if (!b) return null;
  // Se borró el archivo: como si no hubiera fondo
  if (b.kind === "media" && !b.media_id) return null;
  const [url] = b.media_path ? await publicUrls([b.media_path]) : [null];
  return {
    kind: b.kind as ProfileBackdrop["kind"],
    colors: b.colors,
    angle: b.angle,
    media: b.media_id ? { id: b.media_id, kind: b.media_kind!, url: url ?? null, width: b.width, height: b.height } : null,
    gif: b.gif_id && b.gif_url ? { id: b.gif_id, url: b.gif_url, width: 0, height: 0 } : null,
    blur: b.blur,
    dim: b.dim,
  };
}

/** Cambia (o quita, con kind = "none") el fondo de mi perfil. */
export async function setBackdrop(viewer: Viewer, input: BackdropInput): Promise<ProfileBackdrop | null> {
  const d = parse(backdropInput, input);
  await rateLimit("profile", viewer.id);
  if (d.kind === "none") {
    await db().deleteFrom("profile_backdrop").where("user_id", "=", viewer.id).execute();
    return null;
  }
  const gif = d.kind === "gif" ? await resolveGif(d.gifId) : null;
  const row = {
    kind: d.kind,
    colors: d.kind === "gradient" ? d.colors : null,
    angle: d.kind === "gradient" ? d.angle : 160,
    media_id: d.kind === "media" ? d.mediaId : null,
    gif_id: gif?.gif_id ?? null,
    gif_url: gif?.gif_url ?? null,
    blur: d.kind === "gradient" ? 0 : d.blur,
    dim: d.kind === "gradient" ? 0 : d.dim,
    updated_at: new Date(),
  };
  await db()
    .insertInto("profile_backdrop")
    .values({ user_id: viewer.id, ...row })
    .onConflict((oc) => oc.column("user_id").doUpdateSet(row))
    .execute()
    .catch((e) => {
      throw fromDbError(e);
    });
  return backdropOf(viewer.id);
}
