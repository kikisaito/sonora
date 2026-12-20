import { sql } from "kysely";
import { db, withTx, type Db, type Tx } from "../../core/db";
import { AppError } from "../../core/errors";
import { rateLimit } from "../../core/rate-limit";
import type { Viewer } from "../../core/viewer";
import { genreKey, normalizeName, slugify } from "./normalize";
import { deezer } from "./providers/deezer";
import { itunes } from "./providers/itunes";
import type { MusicProvider, ProviderName, ProviderTrack } from "./providers/types";
import { embedUrl, playerMode } from "./embed";

const PROVIDERS: Record<ProviderName, MusicProvider> = { deezer, itunes };
/** Orden de preferencia: Deezer principal, iTunes respaldo. */
const SEARCH_ORDER: ProviderName[] = ["deezer", "itunes"];

// ───────────────────────── Búsqueda ─────────────────────────

export interface TrackSearchResult {
  provider: ProviderName;
  providerTrackId: string;
  title: string;
  artistNames: string[];
  albumTitle: string | null;
  coverUrl: string | null;
  durationMs: number | null;
  /** null en modo "embed": las previews solo suenan en el reproductor oficial. */
  previewUrl: string | null;
  /** Reproductor oficial del proveedor (siempre que se pueda construir). */
  embedUrl: string | null;
}

const SEARCH_TTL_MS = 5 * 60_000;
const SEARCH_CACHE_MAX = 200;
const searchCache = new Map<string, { at: number; results: TrackSearchResult[] }>();

/** Solo para pruebas. */
export function clearSearchCache(): void {
  searchCache.clear();
}

function toResult(t: ProviderTrack): TrackSearchResult {
  return {
    provider: t.provider,
    providerTrackId: t.providerTrackId,
    title: t.title,
    artistNames: t.artists.map((a) => a.name),
    albumTitle: t.albumTitle,
    coverUrl: t.coverUrl,
    durationMs: t.durationMs,
    previewUrl: playerMode() === "preview" ? t.previewUrl : null,
    embedUrl: embedUrl(t.provider, t.providerTrackId, t.providerUrl),
  };
}

/**
 * Busca canciones en el proveedor (no guarda nada). Si Deezer falla o no
 * encuentra nada, prueba con iTunes. Resultados en caché 5 minutos.
 */
export async function searchTracks(query: string, limit = 20, viewer?: Viewer): Promise<TrackSearchResult[]> {
  const q = String(query ?? "").trim();
  limit = Math.min(Math.max(Math.floor(Number(limit) || 20), 1), 25);
  // Cada búsqueda llama a un tercero: se limita por usuario (A04, evita usarnos como amplificador)
  if (viewer) await rateLimit("catalog.search", viewer.id);
  if (q.length < 2 || q.length > 100) throw new AppError("VALIDATION", "La búsqueda debe tener entre 2 y 100 caracteres");
  const key = `${q.toLowerCase()}|${limit}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL_MS) return hit.results;

  let lastError: unknown;
  for (const name of SEARCH_ORDER) {
    try {
      // Deezer a veces repite la misma pista en los resultados: se quitan duplicados
      const seen = new Set<string>();
      const found = (await PROVIDERS[name].search(q, limit))
        .filter((t) => t.previewUrl && !seen.has(t.providerTrackId) && seen.add(t.providerTrackId))
        .map(toResult);
      if (found.length) {
        if (searchCache.size >= SEARCH_CACHE_MAX) searchCache.delete(searchCache.keys().next().value!);
        searchCache.set(key, { at: Date.now(), results: found });
        return found;
      }
    } catch (e) {
      lastError = e;
    }
  }
  if (lastError) throw lastError;
  return [];
}

// ───────────────────────── Éxitos para Explorar ─────────────────────────

/** Una canción de la lista de éxitos del proveedor (no está en Sonora todavía). */
export interface DiscoverTrack extends TrackSearchResult {
  /** La canción completa en el proveedor (atribución obligatoria, docs/PROVEEDORES.md). */
  providerUrl: string | null;
}

const CHART_TTL_MS = 60 * 60_000;
let chartCache: { at: number; value: Promise<DiscoverTrack[]> } | null = null;

/**
 * Éxitos del momento en Deezer para rellenar Explorar cuando hay pocas
 * publicaciones. La lista es la misma para todo el mundo: se pide al proveedor
 * como mucho una vez por hora y se comparte (una consulta en curso también).
 * Sin preview (en el lienzo no suenan y las URLs firmadas caducan). Si el
 * proveedor falla, el lienzo simplemente no se rellena.
 */
export async function discoverTracks(viewer: Viewer): Promise<DiscoverTrack[]> {
  await rateLimit("catalog.chart", viewer.id);
  return chartTracks();
}

async function chartTracks(): Promise<DiscoverTrack[]> {
  if (chartCache && Date.now() - chartCache.at < CHART_TTL_MS) return chartCache.value;
  const value = (async () => {
    const seen = new Set<string>();
    const tracks = (await PROVIDERS.deezer.chart?.(60)) ?? [];
    return tracks
      .filter((t) => t.coverUrl && !seen.has(t.providerTrackId) && seen.add(t.providerTrackId))
      .map((t) => ({ ...toResult(t), previewUrl: null, providerUrl: t.providerUrl }));
  })();
  chartCache = { at: Date.now(), value };
  try {
    return await value;
  } catch {
    chartCache = null; // un fallo no se queda guardado
    return [];
  }
}

/** Vistas previas de los éxitos ya pedidas (las URLs firmadas duran más que esto). */
const PREVIEW_TTL_MS = 10 * 60_000;
const PREVIEW_CACHE_MAX = 200;
const previewCache = new Map<string, { at: number; url: string | null }>();

/** Solo para pruebas. */
export function resetChartCache() {
  previewCache.clear();
  chartCache = null;
}

/**
 * Vista previa de un éxito de Explorar, pedida al pulsar «Escuchar» (la lista
 * de éxitos va sin ella porque las URLs firmadas caducan). Solo sirve para las
 * canciones de la lista actual: no se puede usar para pedir al proveedor
 * cualquier pista. En modo embed no hay previews (suena el reproductor oficial).
 */
export async function discoverPreview(viewer: Viewer, providerTrackId: string): Promise<{ previewUrl: string | null }> {
  await rateLimit("catalog.preview", viewer.id);
  const id = String(providerTrackId ?? "");
  if (!/^[0-9]{1,20}$/.test(id)) throw new AppError("VALIDATION", "Canción no válida");
  if (playerMode() !== "preview") return { previewUrl: null };
  const chart = await chartTracks();
  if (!chart.some((t) => t.providerTrackId === id)) throw new AppError("NOT_FOUND", "Esa canción ya no está entre los éxitos");
  const hit = previewCache.get(id);
  if (hit && Date.now() - hit.at < PREVIEW_TTL_MS) return { previewUrl: hit.url };
  let url: string | null;
  try {
    url = (await PROVIDERS.deezer.getTrack(id))?.previewUrl ?? null;
  } catch {
    return { previewUrl: null }; // un fallo del proveedor no se queda guardado
  }
  if (previewCache.size >= PREVIEW_CACHE_MAX) previewCache.delete(previewCache.keys().next().value!);
  previewCache.set(id, { at: Date.now(), url });
  return { previewUrl: url };
}

// ───────────────────────── Resolución canónica ─────────────────────────

export interface ResolvedTrack {
  songId: string;
  trackId: string;
}

/** Sigue la cadena de uniones (merged_into_id) hasta la canción vigente. */
async function canonicalSongId(q: Db | Tx, songId: string): Promise<string> {
  let id = songId;
  for (let i = 0; i < 10; i++) {
    const row = await q.selectFrom("songs").select("merged_into_id").where("id", "=", id).executeTakeFirst();
    if (!row?.merged_into_id) return id;
    id = row.merged_into_id;
  }
  return id;
}

async function resolveArtist(tx: Tx, t: ProviderTrack, a: ProviderTrack["artists"][number], songId: string): Promise<string> {
  const alias = await tx
    .selectFrom("artist_aliases")
    .select("artist_id")
    .where("provider", "=", t.provider)
    .where("provider_artist_id", "=", a.providerArtistId)
    .executeTakeFirst();
  if (alias) return alias.artist_id;

  const norm = normalizeName(a.name);
  // 1) Un artista de esta misma canción (misma grabación vía ISRC) con el mismo nombre
  const sameSong = await tx
    .selectFrom("song_artists as sa")
    .innerJoin("artists as ar", "ar.id", "sa.artist_id")
    .select("ar.id")
    .where("sa.song_id", "=", songId)
    .where("ar.normalized_name", "=", norm)
    .executeTakeFirst();
  // 2) Si no, un único artista vigente con ese nombre exacto (si hay varios, no adivinamos)
  let artistId = sameSong?.id;
  if (!artistId) {
    const candidates = await tx
      .selectFrom("artists")
      .select("id")
      .where("normalized_name", "=", norm)
      .where("merged_into_id", "is", null)
      .limit(2)
      .execute();
    if (candidates.length === 1) artistId = candidates[0]!.id;
  }
  if (!artistId) {
    artistId = (
      await tx
        .insertInto("artists")
        .values({ name: a.name, normalized_name: norm, image_url: a.imageUrl })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  }
  await tx
    .insertInto("artist_aliases")
    .values({ provider: t.provider, provider_artist_id: a.providerArtistId, artist_id: artistId })
    .onConflict((oc) => oc.doNothing())
    .execute();
  return artistId;
}

async function resolveGenre(tx: Tx, provider: ProviderName, name: string): Promise<number> {
  const key = genreKey(name);
  const alias = await tx
    .selectFrom("genre_aliases")
    .select("genre_id")
    .where("provider", "=", provider)
    .where("provider_key", "=", key)
    .executeTakeFirst();
  if (alias) return alias.genre_id;

  // Género desconocido: se crea uno canónico (el staff puede reorganizarlos después)
  const slug = slugify(name);
  await tx.insertInto("genres").values({ name: name.trim(), slug }).onConflict((oc) => oc.column("slug").doNothing()).execute();
  const genre = await tx.selectFrom("genres").select("id").where("slug", "=", slug).executeTakeFirstOrThrow();
  await tx
    .insertInto("genre_aliases")
    .values({ provider, provider_key: key, genre_id: genre.id })
    .onConflict((oc) => oc.doNothing())
    .execute();
  return genre.id;
}

/**
 * Convierte una pista del proveedor en canción canónica + versión del
 * proveedor, sin duplicados (DISENO_BD.md §4.2). Es idempotente.
 */
export async function resolveTrack(provider: ProviderName, providerTrackId: string): Promise<ResolvedTrack> {
  if (!(provider in PROVIDERS)) throw new AppError("VALIDATION", "Proveedor desconocido");
  if (!/^[0-9]{1,20}$/.test(String(providerTrackId))) throw new AppError("NOT_FOUND", "Canción no encontrada");
  const existing = await db()
    .selectFrom("provider_tracks")
    .select(["id", "song_id"])
    .where("provider", "=", provider)
    .where("provider_track_id", "=", providerTrackId)
    .executeTakeFirst();
  if (existing) return { songId: await canonicalSongId(db(), existing.song_id), trackId: existing.id };

  const t = await PROVIDERS[provider].getTrack(providerTrackId);
  if (!t) throw new AppError("NOT_FOUND", "Esta canción ya no está disponible en el proveedor");

  return withTx(async (tx) => {
    // Bloqueos de transacción contra carreras (estrés: 10 publicaciones simultáneas
    // de la misma canción nueva creaban 10 canciones). Orden fijo para no
    // provocar interbloqueos: primero la pista, luego los artistas ordenados.
    const lockKeys = [
      `track:${t.provider}:${t.providerTrackId}`,
      ...[...new Set(t.artists.map((a) => `artist:${normalizeName(a.name)}`))].sort(),
    ];
    for (const key of lockKeys) await sql`select pg_advisory_xact_lock(hashtext(${key}))`.execute(tx);

    // Con el bloqueo puesto, otra petición pudo haberla creado ya
    const already = await tx
      .selectFrom("provider_tracks")
      .select(["id", "song_id"])
      .where("provider", "=", t.provider)
      .where("provider_track_id", "=", t.providerTrackId)
      .executeTakeFirst();
    if (already) return { songId: await canonicalSongId(tx, already.song_id), trackId: already.id };

    // Canción: por ISRC si lo hay (la misma grabación en otro proveedor)
    let songId: string | undefined;
    if (t.isrc) {
      const bySong = await tx.selectFrom("songs").select("id").where("isrc", "=", t.isrc).executeTakeFirst();
      if (bySong) songId = await canonicalSongId(tx, bySong.id);
    }
    if (!songId) {
      songId = (
        await tx
          .insertInto("songs")
          .values({ isrc: t.isrc, title: t.title, album_title: t.albumTitle, cover_url: t.coverUrl, duration_ms: t.durationMs })
          // Carrera con otra petición por el mismo ISRC: nos quedamos con la existente
          .onConflict((oc) => oc.column("isrc").doUpdateSet((eb) => ({ title: eb.ref("songs.title") })))
          .returning("id")
          .executeTakeFirstOrThrow()
      ).id;
    } else {
      // Completa datos que la canción no tenga
      await tx
        .updateTable("songs")
        .set((eb) => ({
          album_title: eb.fn.coalesce("album_title", eb.val(t.albumTitle)),
          cover_url: eb.fn.coalesce("cover_url", eb.val(t.coverUrl)),
          duration_ms: eb.fn.coalesce("duration_ms", eb.val(t.durationMs)),
        }))
        .where("id", "=", songId)
        .execute();
    }

    const track = await tx
      .insertInto("provider_tracks")
      .values({
        song_id: songId,
        provider: t.provider,
        provider_track_id: t.providerTrackId,
        isrc: t.isrc,
        provider_url: t.providerUrl,
        preview_url: t.previewUrl,
        preview_expires_at: t.previewExpiresAt,
      })
      .onConflict((oc) =>
        oc.columns(["provider", "provider_track_id"]).doUpdateSet({ preview_url: t.previewUrl, preview_expires_at: t.previewExpiresAt }),
      )
      .returning(["id", "song_id"])
      .executeTakeFirstOrThrow();
    songId = track.song_id;

    for (const [i, a] of t.artists.entries()) {
      const artistId = await resolveArtist(tx, t, a, songId);
      await tx
        .insertInto("song_artists")
        .values({ song_id: songId, artist_id: artistId, position: i, is_main: a.isMain })
        .onConflict((oc) => oc.doNothing())
        .execute();
    }
    for (const g of t.genres) {
      const genreId = await resolveGenre(tx, t.provider, g);
      await tx.insertInto("song_genres").values({ song_id: songId, genre_id: genreId }).onConflict((oc) => oc.doNothing()).execute();
    }
    return { songId, trackId: track.id };
  });
}

// ───────────────────────── Previews ─────────────────────────

export interface Playable {
  url: string;
  provider: ProviderName;
  providerUrl: string | null;
  trackId: string;
}

const EXPIRY_MARGIN_MS = 60_000;

/** Devuelve una preview válida de esa versión, refrescándola si caducó. */
async function playableFromTrack(trackId: string): Promise<Playable | null> {
  const tr = await db().selectFrom("provider_tracks").selectAll().where("id", "=", trackId).executeTakeFirst();
  if (!tr || tr.availability === "unavailable") return null;

  const fresh = tr.preview_url && (!tr.preview_expires_at || tr.preview_expires_at.getTime() > Date.now() + EXPIRY_MARGIN_MS);
  if (fresh) return { url: tr.preview_url!, provider: tr.provider, providerUrl: tr.provider_url, trackId: tr.id };

  const t = await PROVIDERS[tr.provider].getTrack(tr.provider_track_id);
  await db()
    .updateTable("provider_tracks")
    .set(
      t?.previewUrl
        ? { preview_url: t.previewUrl, preview_expires_at: t.previewExpiresAt, availability: "available", checked_at: new Date() }
        : { availability: "unavailable", checked_at: new Date() },
    )
    .where("id", "=", tr.id)
    .execute();
  return t?.previewUrl ? { url: t.previewUrl, provider: tr.provider, providerUrl: tr.provider_url, trackId: tr.id } : null;
}

/**
 * Preview reproducible de una canción: primero la versión preferida (la del
 * post) y, si no está disponible, cualquier otra versión de la misma canción.
 * `null` = "Audio no disponible".
 */
export async function getPlayable(songId: string, preferredTrackId?: string | null): Promise<Playable | null> {
  const canonical = await canonicalSongId(db(), songId);
  const ids = new Set<string>();
  if (preferredTrackId) ids.add(preferredTrackId);
  const others = await db()
    .selectFrom("provider_tracks")
    .select("id")
    .where("availability", "=", "available")
    .where((eb) => eb.or([eb("song_id", "=", canonical), eb("song_id", "=", songId)]))
    .orderBy("provider") // deezer antes que itunes
    .execute();
  others.forEach((o) => ids.add(o.id));

  for (const id of ids) {
    try {
      const p = await playableFromTrack(id);
      if (p) return p;
    } catch {
      // Proveedor caído: probamos la siguiente versión
    }
  }
  return null;
}

/** Revisa las versiones comprobadas hace más de un día (lo ejecuta el worker). */
export async function checkAvailability(batch = 50): Promise<{ checked: number; unavailable: number }> {
  const rows = await db()
    .selectFrom("provider_tracks")
    .select("id")
    .where("checked_at", "<", new Date(Date.now() - 86_400_000))
    .orderBy("checked_at")
    .limit(batch)
    .execute();
  let unavailable = 0;
  for (const r of rows) {
    // Forzamos la comprobación marcando la preview como caducada
    await db().updateTable("provider_tracks").set({ preview_expires_at: new Date(0) }).where("id", "=", r.id).execute();
    const p = await playableFromTrack(r.id).catch(() => undefined);
    if (p === null) unavailable++;
  }
  return { checked: rows.length, unavailable };
}

// ───────────────────────── Lectura del catálogo ─────────────────────────

export interface SongInfo {
  id: string;
  title: string;
  albumTitle: string | null;
  coverUrl: string | null;
  durationMs: number | null;
  publicPostCount: number;
  artists: { id: string; name: string; isMain: boolean }[];
  genres: { id: number; name: string; slug: string }[];
}

export async function getSong(songId: string): Promise<SongInfo> {
  const id = await canonicalSongId(db(), songId);
  const song = await db().selectFrom("songs").selectAll().where("id", "=", id).executeTakeFirst();
  if (!song) throw new AppError("NOT_FOUND", "Canción no encontrada");
  const [artists, genres] = await Promise.all([
    db()
      .selectFrom("song_artists as sa")
      .innerJoin("artists as a", "a.id", "sa.artist_id")
      .select(["a.id", "a.name", "sa.is_main"])
      .where("sa.song_id", "=", id)
      .orderBy("sa.position")
      .execute(),
    db()
      .selectFrom("song_genres as sg")
      .innerJoin("genres as g", "g.id", "sg.genre_id")
      .select(["g.id", "g.name", "g.slug"])
      .where("sg.song_id", "=", id)
      .orderBy("g.name")
      .execute(),
  ]);
  return {
    id: song.id,
    title: song.title,
    albumTitle: song.album_title,
    coverUrl: song.cover_url,
    durationMs: song.duration_ms,
    publicPostCount: song.public_post_count,
    artists: artists.map((a) => ({ id: a.id, name: a.name, isMain: a.is_main })),
    genres,
  };
}

export interface ArtistInfo {
  id: string;
  name: string;
  imageUrl: string | null;
  publicPostCount: number;
}

export async function getArtist(artistId: string): Promise<ArtistInfo> {
  let id = artistId;
  for (let i = 0; i < 10; i++) {
    const row = await db().selectFrom("artists").selectAll().where("id", "=", id).executeTakeFirst();
    if (!row) throw new AppError("NOT_FOUND", "Artista no encontrado");
    if (!row.merged_into_id) {
      return { id: row.id, name: row.name, imageUrl: row.image_url, publicPostCount: row.public_post_count };
    }
    id = row.merged_into_id;
  }
  throw new AppError("INTERNAL", "Cadena de uniones demasiado larga");
}

/** Ids de canción que cuentan como la misma (la vigente y las unidas a ella). */
export async function songIdsFor(songId: string): Promise<string[]> {
  const id = await canonicalSongId(db(), songId);
  const merged = await db().selectFrom("songs").select("id").where("merged_into_id", "=", id).execute();
  return [id, ...merged.map((m) => m.id)];
}

/**
 * Los géneros solo cambian con una migración: se guardan 10 min en memoria. La
 * ruta es pública (la pide el registro), así que además deja de ser una forma
 * barata de cargar la BD sin sesión. Una consulta en curso se comparte.
 */
const GENRES_TTL_MS = 10 * 60_000;
let genresCache: { at: number; value: Promise<{ id: number; name: string; slug: string }[]> } | null = null;

export function listGenres(): Promise<{ id: number; name: string; slug: string }[]> {
  if (genresCache && Date.now() - genresCache.at < GENRES_TTL_MS) return genresCache.value;
  const value = db().selectFrom("genres").select(["id", "name", "slug"]).orderBy("name").execute();
  genresCache = { at: Date.now(), value };
  value.catch(() => {
    genresCache = null; // un fallo no se queda guardado
  });
  return value;
}

// ───────────────────────── Unión de duplicados (staff) ─────────────────────────

/**
 * Une la canción `fromId` en `intoId`. Los posts no se tocan (su canción no
 * se puede cambiar): los lectores siguen `merged_into_id`. Lo llama el módulo
 * moderation dentro de su transacción.
 */
export async function mergeSongs(tx: Tx, fromId: string, intoId: string): Promise<void> {
  if (fromId === intoId) throw new AppError("VALIDATION", "No se puede unir una canción consigo misma");
  const from = await tx.selectFrom("songs").select(["public_post_count"]).where("id", "=", fromId).executeTakeFirst();
  if (!from) throw new AppError("NOT_FOUND", "Canción no encontrada");
  await tx.updateTable("songs").set({ merged_into_id: intoId, public_post_count: 0 }).where("id", "=", fromId).execute();
  await tx
    .updateTable("songs")
    .set((eb) => ({ public_post_count: eb("public_post_count", "+", from.public_post_count) }))
    .where("id", "=", intoId)
    .execute();
  await tx.updateTable("provider_tracks").set({ song_id: intoId }).where("song_id", "=", fromId).execute();
  await tx
    .insertInto("song_artists")
    .columns(["song_id", "artist_id", "position", "is_main"])
    .expression((eb) =>
      eb.selectFrom("song_artists").select([eb.val(intoId).as("song_id"), "artist_id", "position", "is_main"]).where("song_id", "=", fromId),
    )
    .onConflict((oc) => oc.doNothing())
    .execute();
  await tx
    .insertInto("song_genres")
    .columns(["song_id", "genre_id"])
    .expression((eb) => eb.selectFrom("song_genres").select([eb.val(intoId).as("song_id"), "genre_id"]).where("song_id", "=", fromId))
    .onConflict((oc) => oc.doNothing())
    .execute();
}

/** Une el artista `fromId` en `intoId`: alias y canciones pasan al vigente. */
export async function mergeArtists(tx: Tx, fromId: string, intoId: string): Promise<void> {
  if (fromId === intoId) throw new AppError("VALIDATION", "No se puede unir un artista consigo mismo");
  const from = await tx.selectFrom("artists").select("public_post_count").where("id", "=", fromId).executeTakeFirst();
  if (!from) throw new AppError("NOT_FOUND", "Artista no encontrado");
  await tx.updateTable("artist_aliases").set({ artist_id: intoId }).where("artist_id", "=", fromId).execute();
  await tx
    .insertInto("song_artists")
    .columns(["song_id", "artist_id", "position", "is_main"])
    .expression((eb) =>
      eb.selectFrom("song_artists").select(["song_id", eb.val(intoId).as("artist_id"), "position", "is_main"]).where("artist_id", "=", fromId),
    )
    .onConflict((oc) => oc.doNothing())
    .execute();
  await tx.deleteFrom("song_artists").where("artist_id", "=", fromId).execute();
  await tx.updateTable("artists").set({ merged_into_id: intoId, public_post_count: 0 }).where("id", "=", fromId).execute();
  await tx
    .updateTable("artists")
    .set((eb) => ({ public_post_count: eb("public_post_count", "+", from.public_post_count) }))
    .where("id", "=", intoId)
    .execute();
}
