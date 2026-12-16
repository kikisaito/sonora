/**
 * Módulo lyrics: letras sincronizadas de LRCLIB (lrclib.net).
 * Dueño de: song_lyrics (caché por canción).
 *
 * - Se buscan por título, artista, álbum y duración; se guardan para no
 *   volver a pedirlas (si no hay, se reintenta pasada una semana).
 * - Una publicación solo muestra las líneas de su fragmento de 30 s, nunca la
 *   letra completa. Quien publica ve la letra para elegir dónde empieza.
 * - Texto de terceros: se limpia como cualquier texto (controles, bidi,
 *   invisibles) y se acota en número de líneas y longitud.
 */
import { sql } from "kysely";
import { db } from "../../core/db";
import { AppError } from "../../core/errors";
import { env } from "../../core/env";
import { fetchJson } from "../../core/http-client";
import { UUID_RE } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import { cleanText, truncate } from "../../core/text";
import type { Viewer } from "../../core/viewer";
import { resolveTrack, type ProviderName } from "../catalog";

export interface LyricLine {
  /** Milisegundo en que empieza la línea. */
  t: number;
  text: string;
}

export interface LyricsView {
  lines: LyricLine[];
  /** Atribución: de dónde sale la letra. */
  source: "LRCLIB";
  sourceUrl: string;
}

const API = "https://lrclib.net/api";
const SOURCE_URL = "https://lrclib.net";
const MAX_LINES = 400;
/** Si no había letra, se vuelve a buscar pasado este tiempo. */
const RETRY_DAYS = 7;
/** Longitud de la vista previa del proveedor. */
const CLIP_MS = 30_000;

/** Convierte un LRC («[01:02.34] texto») en líneas ordenadas. Ignora lo que no entiende. */
export function parseLrc(lrc: unknown): LyricLine[] {
  if (typeof lrc !== "string" || lrc.length > 200_000) return [];
  const out: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/).slice(0, 2000)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = truncate(cleanText(raw.replace(/\[[^\]]*\]/g, "")).trim(), 200);
    for (const m of stamps) {
      const ms = (Number(m[1]) * 60 + Number(m[2])) * 1000 + Number((m[3] ?? "0").padEnd(3, "0").slice(0, 3));
      if (Number.isFinite(ms) && ms >= 0 && ms <= 3_600_000) out.push({ t: ms, text });
    }
  }
  out.sort((a, b) => a.t - b.t);
  // Una línea vacía seguida de otra vacía no aporta nada
  return out.filter((l, i) => l.text || out[i - 1]?.text).slice(0, MAX_LINES);
}

type LrclibItem = { syncedLyrics?: unknown; instrumental?: unknown; duration?: unknown };

/** Busca en LRCLIB. null si no hay letra sincronizada (o la canción es instrumental). */
async function fromLrclib(s: { title: string; artist: string; album: string | null; durationMs: number | null }): Promise<LyricLine[] | null> {
  const dur = s.durationMs ? Math.round(s.durationMs / 1000) : null;
  const pick = (it: LrclibItem | undefined) => (it && it.instrumental !== true ? parseLrc(it.syncedLyrics) : []);
  // 1. Coincidencia exacta (necesita álbum y duración)
  if (s.album && dur) {
    const q = new URLSearchParams({ track_name: s.title, artist_name: s.artist, album_name: s.album, duration: String(dur) });
    try {
      const lines = pick(await fetchJson<LrclibItem>(`${API}/get?${q}`, "lrclib"));
      if (lines.length) return lines;
    } catch (e) {
      // 404 = no la tiene; cualquier otro fallo se propaga (no se guarda como «sin letra»)
      if (!(e instanceof AppError && /404/.test(e.message))) throw e;
    }
  }
  // 2. Búsqueda: la primera con letra sincronizada y duración parecida
  const q = new URLSearchParams({ track_name: s.title, artist_name: s.artist });
  const found = await fetchJson<LrclibItem[]>(`${API}/search?${q}`, "lrclib");
  for (const it of Array.isArray(found) ? found.slice(0, 20) : []) {
    if (dur && typeof it.duration === "number" && Math.abs(it.duration - dur) > 3) continue;
    const lines = pick(it);
    if (lines.length) return lines;
  }
  return null;
}

// Varias personas abriendo a la vez una canción sin letra en caché: una sola búsqueda
const inflight = new Map<string, Promise<LyricLine[] | null>>();

/** Letra completa de una canción (de la caché o de LRCLIB). null si no hay. */
export function lyricsForSong(songId: string): Promise<LyricLine[] | null> {
  const pending = inflight.get(songId);
  if (pending) return pending;
  const p = loadLyrics(songId).finally(() => inflight.delete(songId));
  inflight.set(songId, p);
  return p;
}

async function loadLyrics(songId: string): Promise<LyricLine[] | null> {
  const cached = await db().selectFrom("song_lyrics").select(["lines", "fetched_at"]).where("song_id", "=", songId).executeTakeFirst();
  if (cached && (cached.lines || cached.fetched_at > new Date(Date.now() - RETRY_DAYS * 86_400_000))) {
    return (cached.lines as LyricLine[] | null) ?? null;
  }
  const song = await db()
    .selectFrom("songs as s")
    .select(["s.title", "s.album_title", "s.duration_ms"])
    .select(
      sql<string | null>`(select a.name from song_artists sa join artists a on a.id = sa.artist_id where sa.song_id = s.id order by sa.position limit 1)`.as("artist"),
    )
    .where("s.id", "=", songId)
    .executeTakeFirst();
  if (!song?.artist) return null;
  let lines: LyricLine[] | null;
  try {
    lines = await fromLrclib({ title: song.title, artist: song.artist, album: song.album_title, durationMs: song.duration_ms });
  } catch {
    // LRCLIB caído o lento: sin letra por ahora, sin guardar nada
    return null;
  }
  await db()
    .insertInto("song_lyrics")
    .values({ song_id: songId, lines: lines ? JSON.stringify(lines) : null, source: lines ? "lrclib" : null })
    .onConflict((oc) => oc.column("song_id").doUpdateSet({ lines: lines ? JSON.stringify(lines) : null, source: lines ? "lrclib" : null, fetched_at: sql`now()` }))
    .execute();
  return lines;
}

const view = (lines: LyricLine[]): LyricsView => ({ lines, source: "LRCLIB", sourceUrl: SOURCE_URL });

/**
 * Para quien publica o edita: la letra completa con sus tiempos, para elegir
 * la línea con la que empieza el fragmento. Por canción ya conocida o por la
 * pista del proveedor.
 */
/** ¿Están activadas las letras? (LYRICS_ENABLED; por defecto sí). */
export function lyricsEnabled(): boolean {
  return env().LYRICS_ENABLED !== "false";
}

export async function lyricsForPicker(viewer: Viewer, ref: { songId?: string | null; provider?: string | null; trackId?: string | null }): Promise<LyricsView | null> {
  if (!lyricsEnabled()) return null;
  await rateLimit("catalog.search", viewer.id);
  let songId: string;
  if (ref.songId) {
    if (!UUID_RE.test(ref.songId)) throw new AppError("NOT_FOUND", "Canción no encontrada");
    songId = ref.songId;
  } else {
    if ((ref.provider !== "deezer" && ref.provider !== "itunes") || !/^[0-9]{1,20}$/.test(ref.trackId ?? "")) throw new AppError("VALIDATION", "Canción no válida");
    songId = (await resolveTrack(ref.provider as ProviderName, ref.trackId!)).songId;
  }
  const lines = await lyricsForSong(songId);
  return lines?.length ? view(lines) : null;
}

/**
 * Letra del fragmento de una publicación, con los tiempos ya en segundos de la
 * vista previa (0 = inicio del archivo de 30 s). Solo si puedes ver el post y
 * quien lo publicó marcó dónde empieza.
 */
export async function lyricsForPost(viewer: Viewer, postId: string): Promise<LyricsView | null> {
  if (!lyricsEnabled()) return null;
  if (!UUID_RE.test(postId)) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  await rateLimit("feed", viewer.id);
  const p = await db()
    .selectFrom("posts as p")
    .select(["p.song_id", "p.lyrics_offset_ms"])
    .where("p.id", "=", postId)
    .where("p.deleted_at", "is", null)
    .where((eb) => eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("p.id")]))
    .executeTakeFirst();
  if (!p) throw new AppError("NOT_FOUND", "Publicación no encontrada");
  if (p.lyrics_offset_ms === null) return null;
  const all = await lyricsForSong(p.song_id);
  if (!all?.length) return null;
  return view(clipLines(all, p.lyrics_offset_ms));
}

/** Solo las líneas del fragmento: la que ya sonaba al empezar y las de los 30 s siguientes. */
export function clipLines(all: LyricLine[], offsetMs: number): LyricLine[] {
  const shifted = all.map((l) => ({ t: l.t - offsetMs, text: l.text }));
  const firstIn = shifted.findIndex((l) => l.t > 0);
  const start = firstIn === -1 ? shifted.length - 1 : Math.max(0, firstIn - 1);
  return shifted
    .slice(start)
    .filter((l) => l.t <= CLIP_MS)
    .map((l) => ({ t: Math.max(0, l.t), text: l.text }));
}
