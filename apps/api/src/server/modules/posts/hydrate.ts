import type { FontId } from "../../core/fonts";
import { badgeLabel } from "../badges";
import { db } from "../../core/db";
import type { Viewer } from "../../core/viewer";
import { embedUrl } from "../catalog/embed";
import { publicUrls } from "../media";
import { storedGifView } from "../gifs";
import { getUserCards, type UserCard } from "../users";

export type Visibility = "public" | "followers" | "group" | "custom" | "private";

/** Un elemento del carrusel de una publicación. */
export interface PostMediaItem {
  kind: "image" | "video" | "gif";
  url: string;
  width: number | null;
  height: number | null;
}

export interface PostView {
  id: string;
  /** Enlace corto: /p/<shortId>. */
  shortId: string;
  author: UserCard;
  song: {
    id: string;
    title: string;
    albumTitle: string | null;
    coverUrl: string | null;
    artists: { id: string; name: string }[];
    genres: { id: number; name: string; slug: string }[];
  };
  /** De dónde sale la preview: atribución y enlace a la canción completa (términos de los proveedores). */
  source: { provider: "deezer" | "itunes"; url: string | null; embedUrl: string | null } | null;
  /** Foto del post o, si no hay, la portada de la canción. */
  imageUrl: string | null;
  /** Carrusel (hasta 10, en orden). Vacío en las publicaciones de antes, que usan imageUrl/videoUrl/gif. */
  media: PostMediaItem[];
  /** Vídeo corto que acompaña a la canción (URL firmada), si lo hay. */
  videoUrl: string | null;
  /** GIF de GIPHY que acompaña a la canción, si lo hay. */
  gif: { id: string; url: string; width: number; height: number } | null;
  description: string | null;
  style: {
    theme: "glass" | "light" | "dark" | "color";
    color: string | null;
    layout: "stack" | "overlay" | "quote";
    textStyle: "normal" | "headline" | "quiet";
    font: FontId;
    sticker: string | null;
    /** Insignia que luce como sticker (en lugar del emoji). */
    badge: { id: string; label: string; art: string } | null;
  };
  /** Menciones con el @usuario ACTUAL (se enlazan por id, hallazgo 5). */
  mentions: { start: number; length: number; userId: string; username: string }[];
  hashtags: string[];
  /** Segundo de la vista previa en el que empieza a sonar. */
  previewStartSec: number;
  /** Quien publicó marcó dónde empieza la letra: GET /api/posts/:id/lyrics. */
  hasLyrics: boolean;
  /** Milisegundo de la canción que suena al inicio de la vista previa (para editarlo). */
  lyricsOffsetMs: number | null;
  stats: { likes: number; plays: number; saves: number | null; comments: number; reposts: number };
  /** canRepost: publicación descubrible de otra persona (la regla real está en la BD, reposts_rules). */
  viewer: { liked: boolean; saved: boolean; reposted: boolean; canRepost: boolean; isAuthor: boolean };
  /** Solo para el autor. */
  audience: { visibility: Visibility; groupId: string | null; mode: "include" | "exclude" | null } | null;
  createdAt: Date;
  editedAt: Date | null;
}

/**
 * Convierte ids de posts (ya filtrados por can_view_post) en PostView,
 * conservando el orden. Hace un número fijo de consultas, sin importar
 * cuántos posts haya.
 */
export async function hydratePosts(viewer: Viewer, ids: string[]): Promise<PostView[]> {
  if (!ids.length) return [];
  const posts = await db()
    .selectFrom("posts as p")
    .innerJoin("post_stats as s", "s.post_id", "p.id")
    .innerJoin("songs as so", "so.id", "p.song_id")
    .leftJoin("provider_tracks as pt", "pt.id", "p.track_id")
    .select([
      "p.id", "p.author_id", "p.song_id", "p.image_path", "p.description", "p.visibility", "p.audience_group_id",
      "p.audience_mode", "p.created_at", "p.edited_at", "s.like_count", "s.play_count", "s.save_count", "s.comment_count", "s.repost_count", "p.is_discoverable", "p.preview_start_ms", "p.lyrics_offset_ms",
      "so.title", "so.album_title", "so.cover_url", "pt.provider", "pt.provider_url", "pt.provider_track_id",
      "p.card_theme", "p.card_color", "p.card_layout", "p.text_style", "p.text_font", "p.sticker", "p.sticker_badge", "p.sticker_badge_art", "p.short_id",
      "p.video_path", "p.gif_id", "p.gif_url", "p.gif_width", "p.gif_height",
    ])
    .where("p.id", "in", ids)
    .execute();
  const songIds = [...new Set(posts.map((p) => p.song_id))];

  const [cards, artists, genres, tags, mentions, liked, saved, reposted] = await Promise.all([
    getUserCards(posts.map((p) => p.author_id)),
    db()
      .selectFrom("song_artists as sa")
      .innerJoin("artists as a", "a.id", "sa.artist_id")
      .select(["sa.song_id", "a.id", "a.name"])
      .where("sa.song_id", "in", songIds)
      .orderBy("sa.position")
      .execute(),
    db()
      .selectFrom("song_genres as sg")
      .innerJoin("genres as g", "g.id", "sg.genre_id")
      .select(["sg.song_id", "g.id", "g.name", "g.slug"])
      .where("sg.song_id", "in", songIds)
      .execute(),
    db()
      .selectFrom("post_hashtags as ph")
      .innerJoin("hashtags as h", "h.id", "ph.hashtag_id")
      .select(["ph.post_id", "h.tag"])
      .where("ph.post_id", "in", ids)
      .execute(),
    db()
      .selectFrom("post_mentions as m")
      .innerJoin("users as u", "u.id", "m.mentioned_user_id")
      .select(["m.post_id", "m.start_offset", "m.length", "m.mentioned_user_id", "u.username"])
      .where("m.post_id", "in", ids)
      .where("u.status", "=", "active")
      .orderBy("m.start_offset")
      .execute(),
    db().selectFrom("likes").select("post_id").where("user_id", "=", viewer.id).where("post_id", "in", ids).execute(),
    db().selectFrom("saves").select("post_id").where("user_id", "=", viewer.id).where("post_id", "in", ids).execute(),
    db().selectFrom("reposts").select("post_id").where("user_id", "=", viewer.id).where("post_id", "in", ids).execute(),
  ]);

  const images = new Map(posts.map((p, i) => [p.id, i]));
  // Carrusel (posts nuevos): en orden; las URLs se firman todas a la vez
  const mediaRows = await db()
    .selectFrom("post_media")
    .select(["post_id", "position", "kind", "path", "width", "height", "gif_url"])
    .where("post_id", "in", ids)
    .orderBy("post_id")
    .orderBy("position")
    .execute();
  const [imageUrls, videoUrls, mediaUrls] = await Promise.all([
    publicUrls(posts.map((p) => p.image_path)),
    publicUrls(posts.map((p) => p.video_path)),
    publicUrls(mediaRows.map((m) => m.path)),
  ]);
  const carousel = new Map<string, PostMediaItem[]>();
  mediaRows.forEach((m, i) => {
    const url = m.kind === "gif" ? m.gif_url : (mediaUrls[i] ?? null);
    if (!url || !m.post_id) return;
    const list = carousel.get(m.post_id) ?? [];
    list.push({ kind: m.kind as PostMediaItem["kind"], url, width: m.width, height: m.height });
    carousel.set(m.post_id, list);
  });
  const likedSet = new Set(liked.map((l) => l.post_id));
  const savedSet = new Set(saved.map((s) => s.post_id));
  const repostedSet = new Set(reposted.map((r) => r.post_id));
  const byId = new Map(posts.map((p) => [p.id, p]));

  return ids.flatMap((id) => {
    const p = byId.get(id);
    const author = p && cards.get(p.author_id);
    if (!p || !author) return [];
    const isAuthor = p.author_id === viewer.id;
    return [
      {
        id: p.id,
        shortId: p.short_id,
        author,
        song: {
          id: p.song_id,
          title: p.title,
          albumTitle: p.album_title,
          coverUrl: p.cover_url,
          artists: artists.filter((a) => a.song_id === p.song_id).map((a) => ({ id: a.id, name: a.name })),
          genres: genres.filter((g) => g.song_id === p.song_id).map((g) => ({ id: g.id, name: g.name, slug: g.slug })),
        },
        source: p.provider
          ? { provider: p.provider, url: p.provider_url, embedUrl: embedUrl(p.provider, p.provider_track_id!, p.provider_url) }
          : null,
        media: carousel.get(p.id) ?? [],
        // Portada: la foto del post, o la primera foto/GIF del carrusel, o la del álbum
        imageUrl: imageUrls[images.get(p.id)!] ?? carousel.get(p.id)?.find((m) => m.kind !== "video")?.url ?? p.cover_url,
        videoUrl: videoUrls[images.get(p.id)!] ?? null,
        gif: storedGifView(p),
        description: p.description,
        style: { theme: p.card_theme, color: p.card_color, layout: p.card_layout, textStyle: p.text_style, font: p.text_font as FontId, sticker: p.sticker, badge: p.sticker_badge ? badgeLabel(p.sticker_badge, p.sticker_badge_art) : null },
        mentions: mentions
          .filter((m) => m.post_id === p.id && m.username)
          .map((m) => ({ start: m.start_offset, length: m.length, userId: m.mentioned_user_id, username: m.username! })),
        hashtags: tags.filter((t) => t.post_id === p.id).map((t) => t.tag),
        previewStartSec: Math.round(p.preview_start_ms / 1000),
        hasLyrics: p.lyrics_offset_ms !== null,
        lyricsOffsetMs: p.lyrics_offset_ms,
        stats: { likes: p.like_count, plays: p.play_count, saves: isAuthor ? p.save_count : null, comments: p.comment_count, reposts: p.repost_count },
        viewer: { liked: likedSet.has(p.id), saved: savedSet.has(p.id), reposted: repostedSet.has(p.id), canRepost: p.is_discoverable && !isAuthor, isAuthor },
        audience: isAuthor ? { visibility: p.visibility, groupId: p.audience_group_id, mode: p.audience_mode } : null,
        createdAt: p.created_at,
        editedAt: p.edited_at,
      },
    ];
  });
}
