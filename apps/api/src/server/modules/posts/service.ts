import { sql, type SelectQueryBuilder } from "kysely";
import { inBatches } from "../../core/batch";
import { db, withTx, type Database, type Tx } from "../../core/db";
import { AppError, fromDbError } from "../../core/errors";
import { decodeCursor, pageSize, toPage, UUID_RE, type Page } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import { validate } from "../../core/validate";
import type { Viewer } from "../../core/viewer";
import { resolveTrack, songIdsFor } from "../catalog";
import { discardUpload, publicUrls, sniffImageType, sniffVideoType, uploadImage, uploadVideo } from "../media";
import { awardBadges, badgesFor } from "../badges";
import { resolveGif } from "../gifs";
import { mutualsAmong } from "../social";
import { hydratePosts, type PostView } from "./hydrate";
import { createPostSchema, editPostSchema, type CreatePostInput, type EditPostInput, type StyleInput } from "./schemas";

/** Columnas de la tabla posts para un estilo. */
async function styleColumns(s: StyleInput, authorId: string) {
  // La insignia del sticker tiene que ser tuya; se guarda con la chapa con que la luces
  let badge: { id: string; art: string } | null = null;
  if (s.badge) {
    const mine = await badgesFor(authorId, true);
    const b = mine.find((x) => x.id === s.badge);
    if (!b) throw new AppError("VALIDATION", "Solo puedes poner insignias que tengas");
    badge = { id: b.id, art: b.art };
  }
  return {
    sticker_badge: badge?.id ?? null,
    sticker_badge_art: badge?.art ?? null,
    card_theme: s.theme,
    card_color: s.color ?? null,
    card_layout: s.layout,
    text_style: s.textStyle,
    text_font: s.font,
    sticker: s.sticker || null,
  };
}
import { extractHashtags, extractMentions } from "./text";

const TRASH_DAYS = 30;

// ───────────────────────── Escritura ─────────────────────────

/**
 * Reescribe hashtags y menciones a partir del texto (misma transacción). Solo
 * se enlaza a quien se sigue mutuamente con quien publica; los demás @usuario
 * se quedan como texto (sin enlace ni aviso).
 */
async function writeTextLinks(tx: Tx, postId: string, authorId: string, description: string | null | undefined): Promise<void> {
  await tx.deleteFrom("post_hashtags").where("post_id", "=", postId).execute();
  await tx.deleteFrom("post_mentions").where("post_id", "=", postId).execute();
  const text = description ?? "";

  const tags = extractHashtags(text);
  if (tags.length) {
    await tx.insertInto("hashtags").values(tags.map((tag) => ({ tag }))).onConflict((oc) => oc.column("tag").doNothing()).execute();
    const rows = await tx.selectFrom("hashtags").select("id").where("tag", "in", tags).execute();
    await tx.insertInto("post_hashtags").values(rows.map((r) => ({ post_id: postId, hashtag_id: r.id }))).execute();
  }

  const mentions = extractMentions(text);
  if (mentions.length) {
    const users = await tx
      .selectFrom("users")
      .select(["id", "username"])
      .where("username", "in", [...new Set(mentions.map((m) => m.username))])
      .where("status", "=", "active")
      .execute();
    const mutuals = await mutualsAmong(authorId, users.map((u) => u.id), tx);
    const byName = new Map(users.filter((u) => mutuals.has(u.id)).map((u) => [u.username!.toString(), u.id]));
    const values = mentions.flatMap((m) =>
      byName.has(m.username) ? [{ post_id: postId, start_offset: m.start, length: m.length, mentioned_user_id: byName.get(m.username)! }] : [],
    );
    if (values.length) await tx.insertInto("post_mentions").values(values).execute();
  }
}

async function writeAudience(tx: Tx, postId: string, userIds: string[] | null | undefined): Promise<void> {
  await tx.deleteFrom("post_audience").where("post_id", "=", postId).execute();
  const ids = [...new Set(userIds ?? [])];
  if (ids.length) await tx.insertInto("post_audience").values(ids.map((user_id) => ({ post_id: postId, user_id }))).execute();
}

/**
 * Publica una canción. La canción se resuelve en el catálogo (sin
 * duplicados) y la imagen opcional se procesa y sube antes de la transacción.
 */
export async function createPost(viewer: Viewer, input: CreatePostInput, image?: Buffer | null, video?: Buffer | null): Promise<PostView> {
  const d = validate(createPostSchema, input);
  // Lo que acompaña a la canción: foto, vídeo o GIF, como mucho uno
  if ([image, video, d.gifId].filter(Boolean).length > 1) throw new AppError("VALIDATION", "Elige solo una cosa: foto, vídeo o GIF");
  if (d.media?.length && (image || video)) throw new AppError("VALIDATION", "Sube las fotos y vídeos con la lista de archivos");
  await rateLimit("post.create", viewer.id);
  const { songId, trackId } = await resolveTrack(d.provider, d.providerTrackId);
  const gif = d.gifId ? await resolveGif(d.gifId) : null;
  const styleCols = d.style ? await styleColumns(d.style, viewer.id) : {};
  // GIF del carrusel: se resuelven antes de abrir la transacción (llaman a GIPHY)
  const carouselGifs = new Map<string, Awaited<ReturnType<typeof resolveGif>>>();
  for (const m of d.media ?? []) if (m.type === "gif" && !carouselGifs.has(m.gifId)) carouselGifs.set(m.gifId, await resolveGif(m.gifId));
  const upload = image ? await uploadImage("post", viewer.id, image) : null;
  const clip = video ? await uploadVideo(viewer.id, video) : null;

  try {
    const postId = await withTx(async (tx) => {
      const post = await tx
        .insertInto("posts")
        .values({
          author_id: viewer.id,
          song_id: songId,
          track_id: trackId,
          image_path: upload?.path ?? null,
          video_path: clip?.path ?? null,
          ...gif,
          description: d.description || null,
          preview_start_ms: d.previewStartSec * 1000,
          lyrics_offset_ms: d.lyricsOffsetMs ?? null,
          visibility: d.visibility,
          audience_group_id: d.visibility === "group" ? d.audienceGroupId : null,
          audience_mode: d.visibility === "custom" ? d.audienceMode : null,
          ...styleCols,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (d.visibility === "custom") await writeAudience(tx, post.id, d.audienceUserIds);
      await writeTextLinks(tx, post.id, viewer.id, d.description);
      // Carrusel, en el orden recibido (los límites los exige post_media_check)
      for (const [position, m] of (d.media ?? []).entries()) {
        if (m.type === "upload") {
          const r = await tx
            .updateTable("post_media")
            .set({ post_id: post.id, position })
            .where("id", "=", m.id)
            .where("user_id", "=", viewer.id)
            .where("post_id", "is", null)
            .executeTakeFirst();
          if (Number(r.numUpdatedRows) !== 1) throw new AppError("VALIDATION", "Uno de los archivos ya no está disponible: vuelve a subirlo");
        } else {
          const g = carouselGifs.get(m.gifId)!;
          await tx
            .insertInto("post_media")
            .values({ user_id: viewer.id, post_id: post.id, position, kind: "gif", gif_id: g.gif_id, gif_url: g.gif_url, width: g.gif_width, height: g.gif_height })
            .execute();
        }
      }
      return post.id;
    });
    // Primera canción, Melómano, Ecléctico, Constante…
    await awardBadges(viewer.id);
    return (await hydratePosts(viewer, [postId]))[0]!;
  } catch (e) {
    if (upload) await discardUpload(upload.path);
    if (clip) await discardUpload(clip.path);
    throw fromDbError(e);
  }
}

async function ownPost(q: Tx, viewer: Viewer, postId: string, opts: { deleted?: boolean } = {}) {
  const p = await q
    .selectFrom("posts")
    .selectAll()
    .where("id", "=", postId)
    .where("author_id", "=", viewer.id)
    .where("deleted_at", opts.deleted ? "is not" : "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!p) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  return p;
}

/** Edita el texto y/o la visibilidad (lo único editable). */
export async function editPost(viewer: Viewer, postId: string, input: EditPostInput): Promise<PostView> {
  const d = validate(editPostSchema, input);
  await rateLimit("post.edit", viewer.id);
  const styleCols = d.style ? await styleColumns(d.style, viewer.id) : {};
  try {
    await withTx(async (tx) => {
      const p = await ownPost(tx, viewer, postId);
      const visibility = d.visibility ?? p.visibility;
      await tx
        .updateTable("posts")
        .set({
          ...(d.description !== undefined && { description: d.description || null }),
          ...(d.lyricsOffsetMs !== undefined && { lyrics_offset_ms: d.lyricsOffsetMs }),
          visibility,
          audience_group_id: visibility === "group" ? (d.audienceGroupId ?? p.audience_group_id) : null,
          audience_mode: visibility === "custom" ? (d.audienceMode ?? p.audience_mode) : null,
          ...styleCols,
          edited_at: new Date(),
        })
        .where("id", "=", postId)
        .execute();
      if (visibility !== "custom") await writeAudience(tx, postId, []);
      else if (d.audienceUserIds !== undefined) await writeAudience(tx, postId, d.audienceUserIds);
      if (d.description !== undefined) await writeTextLinks(tx, postId, viewer.id, d.description);
    });
  } catch (e) {
    throw fromDbError(e);
  }
  return (await hydratePosts(viewer, [postId]))[0]!;
}

/** Envía el post a la papelera (30 días para restaurarlo). */
export async function deletePost(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("post.edit", viewer.id);
  await withTx(async (tx) => {
    await ownPost(tx, viewer, postId);
    await tx.updateTable("posts").set({ deleted_at: new Date() }).where("id", "=", postId).execute();
  });
}

export async function restorePost(viewer: Viewer, postId: string): Promise<void> {
  await rateLimit("post.edit", viewer.id);
  await withTx(async (tx) => {
    const p = await ownPost(tx, viewer, postId, { deleted: true });
    if (p.deleted_at!.getTime() < Date.now() - TRASH_DAYS * 86_400_000) throw new AppError("NOT_FOUND", "La publicación ya no se puede restaurar");
    await tx.updateTable("posts").set({ deleted_at: null }).where("id", "=", postId).execute();
  });
}

/** Mi papelera. */
export async function listTrash(viewer: Viewer): Promise<PostView[]> {
  const rows = await db()
    .selectFrom("posts")
    .select("id")
    .where("author_id", "=", viewer.id)
    .where("deleted_at", ">", new Date(Date.now() - TRASH_DAYS * 86_400_000))
    .orderBy("deleted_at", "desc")
    .execute();
  return hydratePosts(viewer, rows.map((r) => r.id));
}

/** Borra definitivamente los posts en la papelera hace más de 30 días (worker). */
export async function purgeDeletedPosts(): Promise<number> {
  const before = new Date(Date.now() - TRASH_DAYS * 86_400_000);
  // Por tandas: cada post arrastra en cascada sus me gusta, comentarios, impresiones…
  return inBatches(async (n) => {
    const res = await db()
      .deleteFrom("posts")
      .where("id", "in", (eb) => eb.selectFrom("posts").select("id").where("deleted_at", "<", before).limit(n).forUpdate().skipLocked())
      .executeTakeFirst();
    return Number(res.numDeletedRows);
  }, { batch: 200 });
}

/** Ocultar o mostrar por moderación. Lo llama el módulo moderation dentro de su transacción. */
export async function setPostHidden(tx: Tx, postId: string, hidden: boolean, by: string): Promise<void> {
  await tx
    .updateTable("posts")
    .set(hidden ? { hidden_at: new Date(), hidden_by: by } : { hidden_at: null, hidden_by: null })
    .where("id", "=", postId)
    .execute();
}

/** Borrado por moderación (a la papelera, igual que si lo borrara el autor). */
export async function moderationDeletePost(tx: Tx, postId: string): Promise<void> {
  await tx.updateTable("posts").set({ deleted_at: new Date() }).where("id", "=", postId).where("deleted_at", "is", null).execute();
}

// ───────────────────────── Lectura ─────────────────────────

/** Datos mínimos de un post que el viewer puede ver (para interactions y playback). */
export async function getVisiblePostRef(viewer: Viewer, postId: string): Promise<{ id: string; songId: string; trackId: string | null; authorId: string }> {
  const p = await db()
    .selectFrom("posts")
    .select(["id", "song_id", "track_id", "author_id"])
    .where("id", "=", postId)
    .where("deleted_at", "is", null)
    .where((eb) => eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("id")]), "=", true)
    .executeTakeFirst();
  // No se distingue "no existe" de "no puedes verlo": no revelamos posts privados
  if (!p) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  return { id: p.id, songId: p.song_id, trackId: p.track_id, authorId: p.author_id };
}

const SHORT_ID_RE = /^[0-9A-Za-z]{10}$/;

/** Acepta el id (uuid) o el enlace corto (/p/<10 caracteres>) de una publicación. */
export async function resolvePostId(idOrShort: string, viewerId?: string): Promise<string> {
  if (UUID_RE.test(idOrShort)) return idOrShort;
  if (!SHORT_ID_RE.test(idOrShort)) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  // Adivinar códigos es inútil (~59 bits), pero además cada intento cuenta
  if (viewerId) await rateLimit("feed", viewerId);
  const r = await db().selectFrom("posts").select("id").where("short_id", "=", idOrShort).executeTakeFirst();
  if (!r) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  return r.id;
}

export async function getPost(viewer: Viewer, idOrShort: string): Promise<PostView> {
  const postId = await resolvePostId(idOrShort, viewer.id);
  await getVisiblePostRef(viewer, postId);
  const [post] = await hydratePosts(viewer, [postId]);
  if (!post) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  return post;
}

type PostQuery = SelectQueryBuilder<Database & { p: Database["posts"] }, "p", { id: string; createdAt: Date }>;

/** Página de posts visibles por fecha (cursor), a partir de una consulta base. */
export async function pageOfVisiblePosts(
  viewer: Viewer,
  base: (q: PostQuery) => PostQuery,
  cursor?: string | null,
  limit?: number,
): Promise<Page<PostView>> {
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  let q = db()
    .selectFrom("posts as p")
    .select(["p.id", "p.created_at as createdAt"])
    .where("p.deleted_at", "is", null)
    .where((eb) => eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("p.id")]), "=", true) as unknown as PostQuery;
  q = base(q);
  if (c) {
    q = q.where((eb) => eb.or([eb("p.created_at", "<", c.createdAt), eb.and([eb("p.created_at", "=", c.createdAt), eb("p.id", "<", c.id)])]));
  }
  const rows = await q.orderBy("p.created_at", "desc").orderBy("p.id", "desc").limit(size + 1).execute();
  const page = toPage(rows, size);
  return { items: await hydratePosts(viewer, page.items.map((r) => r.id)), nextCursor: page.nextCursor };
}

/**
 * Pestaña «Reposts» de un perfil, por fecha del repost. Solo los posts que
 * quien mira PUEDE ver (can_view_post) y nada si no puede ver el perfil (una
 * cuenta privada que no sigue): la privacidad se decide en la BD.
 */
export async function listRepostsByUser(viewer: Viewer, userId: string, cursor?: string | null, limit?: number): Promise<Page<PostView>> {
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  const rows = await db()
    .selectFrom("reposts as r")
    .innerJoin("posts as p", "p.id", "r.post_id")
    .select(["r.post_id as id", "r.created_at as createdAt"])
    .where("r.user_id", "=", userId)
    .where("p.deleted_at", "is", null)
    .where((eb) => eb.fn<boolean>("can_view_profile", [eb.val(viewer.id), eb.val(userId)]), "=", true)
    .where((eb) => eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("p.id")]), "=", true)
    .$if(Boolean(c), (q) =>
      q.where((eb) => eb.or([eb("r.created_at", "<", c!.createdAt), eb.and([eb("r.created_at", "=", c!.createdAt), eb("r.post_id", "<", c!.id)])])),
    )
    .orderBy("r.created_at", "desc")
    .orderBy("r.post_id", "desc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const posts = await hydratePosts(viewer, page.items.map((r) => r.id));
  return { items: posts, nextCursor: page.nextCursor };
}

export const listByAuthor = (viewer: Viewer, authorId: string, cursor?: string | null, limit?: number) =>
  pageOfVisiblePosts(viewer, (q) => q.where("p.author_id", "=", authorId), cursor, limit);

export async function listBySong(viewer: Viewer, songId: string, cursor?: string | null, limit?: number) {
  const ids = await songIdsFor(songId);
  return pageOfVisiblePosts(viewer, (q) => q.where("p.song_id", "in", ids), cursor, limit);
}

export const listByArtist = (viewer: Viewer, artistId: string, cursor?: string | null, limit?: number) =>
  pageOfVisiblePosts(
    viewer,
    (q) => q.where("p.song_id", "in", (eb) => eb.selectFrom("song_artists").select("song_id").where("artist_id", "=", artistId)),
    cursor,
    limit,
  );

export const listByHashtag = (viewer: Viewer, tag: string, cursor?: string | null, limit?: number) =>
  pageOfVisiblePosts(
    viewer,
    (q) =>
      q.where("p.id", "in", (eb) =>
        eb
          .selectFrom("post_hashtags as ph")
          .innerJoin("hashtags as h", "h.id", "ph.hashtag_id")
          .select("ph.post_id")
          .where("h.tag", "=", sql<string>`${String(tag).replace(/^#/, "").toLowerCase().slice(0, 50)}::citext`),
      ),
    cursor,
    limit,
  );

/** Fotos o vídeos subidos que aún no están en ninguna publicación (como máximo). */
const MAX_PENDING_MEDIA = 30;

/**
 * Sube una foto o un vídeo para el carrusel de una publicación que aún no se
 * ha publicado. Devuelve su id para la lista `media` de createPost. Lo que
 * no se publica en 24 h se borra (purgeOrphanPostMedia).
 */
export async function uploadPostMedia(viewer: Viewer, file: Buffer): Promise<{ id: string; kind: "image" | "video"; url: string | null; width: number | null; height: number | null }> {
  await rateLimit("post.media", viewer.id);
  const pending = await db()
    .selectFrom("post_media")
    .select((eb) => eb.fn.countAll<string>().as("n"))
    .where("user_id", "=", viewer.id)
    .where("post_id", "is", null)
    .executeTakeFirstOrThrow();
  if (Number(pending.n) >= MAX_PENDING_MEDIA) throw new AppError("RATE_LIMITED", "Tienes muchos archivos sin publicar: publica o espera un poco");
  const isImage = sniffImageType(file) !== null;
  const isVideo = !isImage && sniffVideoType(file) !== null;
  if (!isImage && !isVideo) throw new AppError("VALIDATION", "Formato no admitido: usa JPG, PNG, WebP, GIF, MP4, MOV o WebM");
  if (isImage && file.byteLength > 10 * 1024 * 1024) throw new AppError("VALIDATION", "La imagen debe pesar menos de 10 MB");
  const saved = isImage ? await uploadImage("post", viewer.id, file) : await uploadVideo(viewer.id, file);
  try {
    const row = await db()
      .insertInto("post_media")
      .values({
        user_id: viewer.id,
        kind: isImage ? "image" : "video",
        path: saved.path,
        width: "width" in saved ? saved.width : null,
        height: "height" in saved ? saved.height : null,
        bytes: saved.bytes,
      })
      .returning(["id"])
      .executeTakeFirstOrThrow();
    const [url] = await publicUrls([saved.path]);
    return { id: row.id, kind: isImage ? "image" : "video", url: url ?? null, width: "width" in saved ? saved.width : null, height: "height" in saved ? saved.height : null };
  } catch (e) {
    await discardUpload(saved.path);
    throw fromDbError(e);
  }
}

/** Borra las subidas del carrusel que nadie publicó en 24 h (worker, diario). Sus archivos van a la cola de borrado. */
export async function purgeOrphanPostMedia(): Promise<number> {
  const r = await db()
    .deleteFrom("post_media")
    .where("post_id", "is", null)
    .where("created_at", "<", sql<Date>`now() - interval '24 hours'`)
    .executeTakeFirst();
  return Number(r.numDeletedRows);
}

