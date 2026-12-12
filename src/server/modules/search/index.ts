/**
 * Módulo search: una búsqueda para canciones, artistas, usuarios, hashtags y
 * texto de los posts. No es dueño de ninguna tabla (solo lee).
 * Trigram (pg_trgm) sin tildes para nombres; búsqueda de texto en español
 * para las descripciones. Los posts pasan siempre por can_view_post.
 */
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../../core/db";
import { rateLimit } from "../../core/rate-limit";
import { cleanText } from "../../core/text";
import { validate } from "../../core/validate";
import type { Viewer } from "../../core/viewer";
import { hydratePosts, type PostView } from "../posts";
import { getUserCards, type UserCard } from "../users";

export type SearchType = "songs" | "artists" | "users" | "hashtags" | "posts";
const ALL: SearchType[] = ["songs", "artists", "users", "hashtags", "posts"];

const querySchema = z
  .string()
  .max(400)
  .transform((s) => cleanText(s))
  .pipe(z.string().min(2, "Escribe al menos 2 caracteres").max(100, "La búsqueda admite como máximo 100 caracteres"));

export interface SearchResults {
  songs: { id: string; title: string; coverUrl: string | null; artists: string[]; postCount: number }[];
  artists: { id: string; name: string; imageUrl: string | null; postCount: number }[];
  users: UserCard[];
  hashtags: { tag: string; postCount: number }[];
  posts: PostView[];
}

/** Escapa % y _ para usar el texto dentro de un ILIKE. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function search(viewer: Viewer, rawQuery: string, opts: { types?: SearchType[]; limit?: number } = {}): Promise<SearchResults> {
  const q = validate(querySchema, rawQuery);
  await rateLimit("search", viewer.id);
  const types = new Set(opts.types?.length ? opts.types : ALL);
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 30);
  const contains = `%${likeEscape(q)}%`;
  const text = sql`f_unaccent(${q})`;

  const [songs, artists, users, hashtags, posts] = await Promise.all([
    types.has("songs")
      ? db()
          .selectFrom("songs as s")
          .select(["s.id", "s.title", "s.cover_url", "s.public_post_count"])
          .select((eb) =>
            eb
              .selectFrom("song_artists as sa")
              .innerJoin("artists as a", "a.id", "sa.artist_id")
              .select(sql<string[]>`array_agg(a.name order by sa.position)`.as("names"))
              .whereRef("sa.song_id", "=", "s.id")
              .as("artist_names"),
          )
          .where("s.merged_into_id", "is", null)
          .where(sql<boolean>`(f_unaccent(s.title) ilike f_unaccent(${contains}) or f_unaccent(s.title) % ${text})`)
          .orderBy(sql`similarity(f_unaccent(s.title), ${text})`, "desc")
          .orderBy("s.public_post_count", "desc")
          .limit(limit)
          .execute()
      : [],
    types.has("artists")
      ? db()
          .selectFrom("artists")
          .select(["id", "name", "image_url", "public_post_count"])
          .where("merged_into_id", "is", null)
          .where(sql<boolean>`(f_unaccent(name) ilike f_unaccent(${contains}) or f_unaccent(name) % ${text})`)
          .orderBy(sql`similarity(f_unaccent(name), ${text})`, "desc")
          .orderBy("public_post_count", "desc")
          .limit(limit)
          .execute()
      : [],
    types.has("users")
      ? db()
          .selectFrom("users")
          .select("id")
          .where("status", "=", "active")
          .where("username", "is not", null)
          .where(sql<boolean>`(username::text ilike ${contains} or f_unaccent(display_name) ilike f_unaccent(${contains}) or f_unaccent(display_name) % ${text})`)
          .orderBy(sql`greatest(similarity(username::text, ${q}), similarity(f_unaccent(display_name), ${text}))`, "desc")
          .limit(limit)
          .execute()
      : [],
    types.has("hashtags")
      ? db()
          .selectFrom("hashtags")
          .select(["tag", "public_post_count"])
          .where(sql<boolean>`tag::text ilike ${`${likeEscape(q.replace(/^#/, ""))}%`}`)
          .where("public_post_count", ">", 0)
          .orderBy("public_post_count", "desc")
          .limit(limit)
          .execute()
      : [],
    types.has("posts")
      ? db()
          .selectFrom("posts as p")
          .select("p.id")
          .where("p.deleted_at", "is", null)
          .where(sql<boolean>`p.description_tsv @@ websearch_to_tsquery('spanish', f_unaccent(${q}))`)
          .where((eb) => eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("p.id")]), "=", true)
          .orderBy(sql`ts_rank(p.description_tsv, websearch_to_tsquery('spanish', f_unaccent(${q})))`, "desc")
          .orderBy("p.created_at", "desc")
          .limit(limit)
          .execute()
      : [],
  ]);

  const cards = await getUserCards(users.map((u) => u.id));
  return {
    songs: songs.map((s) => ({ id: s.id, title: s.title, coverUrl: s.cover_url, artists: s.artist_names ?? [], postCount: s.public_post_count })),
    artists: artists.map((a) => ({ id: a.id, name: a.name, imageUrl: a.image_url, postCount: a.public_post_count })),
    users: users.flatMap((u) => (cards.has(u.id) ? [cards.get(u.id)!] : [])),
    hashtags: hashtags.map((h) => ({ tag: h.tag, postCount: h.public_post_count })),
    posts: await hydratePosts(viewer, posts.map((p) => p.id)),
  };
}
