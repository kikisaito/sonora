/**
 * Módulo feed: Explorar, Siguiendo y Para ti.
 * Dueño de: feed_sessions, feed_session_items, post_impressions.
 */
import { inBatches } from "../../core/batch";
import { sql } from "kysely";
import { db, withTx } from "../../core/db";
import { AppError } from "../../core/errors";
import { rateLimit } from "../../core/rate-limit";
import { decodeCursor, pageSize, toPage, UUID_RE, type Page } from "../../core/pagination";
import type { Viewer } from "../../core/viewer";
import { rgbToHsl } from "../media";
import { hydratePosts, pageOfVisiblePosts, type PostView } from "../posts";
import { rankForYou } from "../reco";

// ───────────────────────── Explorar ─────────────────────────

/** Color pedido (6 cifras hexadecimales, con o sin #) a HSL; null si no es válido. */
export function parseColor(raw: string | null | undefined): { hue: number; sat: number; lum: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(raw ?? "").trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/**
 * Todo lo público y descubrible, por fecha, con filtros opcionales de género y
 * de color (portadas de un color parecido, ver post_colors). Un color que no
 * es válido se rechaza: nunca «quita el filtro».
 * `is_discoverable` ya garantiza que cualquier usuario puede verlo, así que
 * no hace falta evaluar can_view_post fila por fila (índice posts_discoverable).
 */
export async function explore(viewer: Viewer, opts: { genre?: string | null; color?: string | null; cursor?: string | null; limit?: number } = {}): Promise<Page<PostView>> {
  const size = pageSize(opts.limit);
  const c = decodeCursor(opts.cursor);
  await rateLimit("feed", viewer.id);
  let q = db()
    .selectFrom("posts as p")
    .select(["p.id", "p.created_at as createdAt"])
    .where("p.is_discoverable", "=", true);
  if (opts.genre) {
    q = q.where("p.song_id", "in", (eb) =>
      eb.selectFrom("song_genres as sg").innerJoin("genres as g", "g.id", "sg.genre_id").select("sg.song_id").where("g.slug", "=", String(opts.genre).slice(0, 60)),
    );
  }
  if (opts.color) {
    const t = parseColor(opts.color);
    if (!t) throw new AppError("VALIDATION", "Color no válido");
    q = q.where((eb) => eb.exists(eb.selectFrom("post_colors as pc").select("pc.post_id").whereRef("pc.post_id", "=", "p.id").where(colorMatch(t))));
  }
  if (c) q = q.where((eb) => eb.or([eb("p.created_at", "<", c.createdAt), eb.and([eb("p.created_at", "=", c.createdAt), eb("p.id", "<", c.id)])]));
  const rows = await q.orderBy("p.created_at", "desc").orderBy("p.id", "desc").limit(size + 1).execute();
  const page = toPage(rows, size);
  return { items: await hydratePosts(viewer, page.items.map((r) => r.id)), nextCursor: page.nextCursor };
}

/**
 * ¿La portada es «de ese color»? Si el color pedido casi no tiene saturación
 * (negro, gris, blanco) se compara la luminosidad; si tiene color, el tono
 * (a 24° como mucho, dando la vuelta al círculo) y una luminosidad parecida.
 */
function colorMatch(t: { hue: number; sat: number; lum: number }) {
  if (t.sat < 15) {
    if (t.lum < 25) return sql<boolean>`pc.lum <= 22`;
    if (t.lum > 80) return sql<boolean>`pc.lum >= 78 AND (pc.sat < 35 OR pc.lum >= 90)`;
    return sql<boolean>`pc.sat < 22 AND pc.lum BETWEEN ${t.lum - 20} AND ${t.lum + 20}`;
  }
  return sql<boolean>`pc.sat >= 22 AND pc.lum BETWEEN ${Math.max(12, t.lum - 35)} AND ${Math.min(90, t.lum + 35)}
    AND least(abs(pc.hue - ${t.hue}), 360 - abs(pc.hue - ${t.hue})) <= 24`;
}

// ───────────────────────── Siguiendo ─────────────────────────

/** Posts de la gente que sigo (aceptado) que puedo ver, por fecha. */
export async function following(viewer: Viewer, opts: { cursor?: string | null; limit?: number } = {}): Promise<Page<PostView>> {
  decodeCursor(opts.cursor); // valida antes de contar el uso
  await rateLimit("feed", viewer.id);
  return pageOfVisiblePosts(
    viewer,
    (q) =>
      q.where("p.author_id", "in", (eb) =>
        eb.selectFrom("follows").select("followee_id").where("follower_id", "=", viewer.id).where("status", "=", "accepted"),
      ),
    opts.cursor,
    opts.limit,
  );
}

// ───────────────────────── Para ti ─────────────────────────

const SESSION_MINUTES = 30;

export interface ForYouPage extends Page<PostView> {
  /** Id de la sesión de feed: hay que reenviarlo al pedir la página siguiente. */
  sessionId: string;
}

/** Ventana en la que abrir "Para ti" otra vez reutiliza el ranking ya calculado. */
const REUSE_SECONDS = 60;
/** Cálculos en curso por usuario: las aperturas simultáneas comparten uno solo. */
const inflight = new Map<string, Promise<string>>();

/**
 * Sesión para empezar "Para ti" desde arriba (anti-DoS): reutiliza una sesión
 * creada hace menos de un minuto; si no hay, calcula el ranking una sola vez
 * aunque lleguen varias peticiones a la vez, y como mucho 6 veces por minuto.
 */
async function freshOrRecentSession(viewer: Viewer): Promise<string> {
  const recent = await db()
    .selectFrom("feed_sessions")
    .select("id")
    .where("user_id", "=", viewer.id)
    .where("created_at", ">", new Date(Date.now() - REUSE_SECONDS * 1000))
    .where("expires_at", ">", new Date())
    .orderBy("created_at", "desc")
    .executeTakeFirst();
  if (recent) return recent.id;

  let p = inflight.get(viewer.id);
  if (!p) {
    p = (async () => {
      await rateLimit("feed.rank", viewer.id);
      return createSession(viewer);
    })().finally(() => inflight.delete(viewer.id));
    inflight.set(viewer.id, p);
  }
  return p;
}

async function createSession(viewer: Viewer): Promise<string> {
  const ranked = await rankForYou(viewer);
  return withTx(async (tx) => {
    const s = await tx
      .insertInto("feed_sessions")
      .values({ user_id: viewer.id, expires_at: new Date(Date.now() + SESSION_MINUTES * 60_000) })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (ranked.length) {
      await tx
        .insertInto("feed_session_items")
        .values(ranked.map((post_id, position) => ({ session_id: s.id, position, post_id })))
        .execute();
    }
    return s.id;
  });
}

/**
 * "Para ti". Sin sessionId (o caducado) calcula un ranking nuevo y lo fija:
 * así el scroll no repite ni salta posts aunque las puntuaciones cambien
 * (hallazgo 9). Cada página vuelve a comprobar can_view_post y registra
 * impresiones para no repetir posts en los próximos días.
 */
export async function forYou(viewer: Viewer, opts: { sessionId?: string | null; cursor?: string | null; limit?: number } = {}): Promise<ForYouPage> {
  const size = pageSize(opts.limit);
  await rateLimit("feed", viewer.id);
  // Un sessionId con formato inválido se rechaza sin llegar a la BD
  if (opts.sessionId && !UUID_RE.test(opts.sessionId)) throw new AppError("VALIDATION", "Sesión de feed inválida");
  if (opts.cursor && !/^\d{1,6}$/.test(opts.cursor)) throw new AppError("VALIDATION", "Cursor inválido");
  let sessionId = opts.sessionId ?? null;
  let from = 0;

  if (sessionId) {
    const s = await db()
      .selectFrom("feed_sessions")
      .select("id")
      .where("id", "=", sessionId)
      .where("user_id", "=", viewer.id)
      .where("expires_at", ">", new Date())
      .executeTakeFirst();
    if (s) {
      if (opts.cursor && !/^\d{1,6}$/.test(opts.cursor)) throw new AppError("VALIDATION", "Cursor inválido");
      from = opts.cursor ? Number(opts.cursor) : 0;
      if (!Number.isInteger(from) || from < 0) throw new AppError("VALIDATION", "Cursor inválido");
    } else {
      sessionId = null; // caducada: se empieza de nuevo
    }
  }
  sessionId ??= await freshOrRecentSession(viewer);

  const rows = await db()
    .selectFrom("feed_session_items as i")
    .innerJoin("posts as p", "p.id", "i.post_id")
    .select(["i.position", "i.post_id"])
    .where("i.session_id", "=", sessionId)
    .where("i.position", ">=", from)
    .where("p.deleted_at", "is", null)
    .where((eb) => eb.fn<boolean>("can_view_post", [eb.val(viewer.id), eb.ref("p.id")]), "=", true)
    .orderBy("i.position")
    .limit(size + 1)
    .execute();
  const pageRows = rows.slice(0, size);
  const ids = pageRows.map((r) => r.post_id);

  if (ids.length) {
    await db()
      .insertInto("post_impressions")
      .values(ids.map((post_id) => ({ user_id: viewer.id, post_id })))
      .onConflict((oc) => oc.columns(["user_id", "post_id"]).doUpdateSet({ last_seen_at: sql`now()` }))
      .execute();
  }
  return {
    sessionId,
    items: await hydratePosts(viewer, ids),
    nextCursor: rows.length > size ? String(rows[size]!.position) : null,
  };
}

/** Borra sesiones caducadas e impresiones de más de 30 días (worker, diario). */
export async function purgeFeedData(): Promise<void> {
  const now = new Date();
  const seenBefore = new Date(Date.now() - 30 * 86_400_000);
  // Las dos tablas que más crecen: por tandas para no chocar con statement_timeout
  await inBatches(async (n) => {
    const r = await db().deleteFrom("feed_sessions").where("id", "in", (eb) => eb.selectFrom("feed_sessions").select("id").where("expires_at", "<", now).limit(n)).executeTakeFirst();
    return Number(r.numDeletedRows);
  }, { batch: 500 });
  await inBatches(async (n) => {
    // Sin columna id (la clave es usuario + post): se borra por ctid
    const old = db().selectFrom("post_impressions").select(sql`ctid`.as("c")).where("last_seen_at", "<", seenBefore).limit(n);
    const r = await db().deleteFrom("post_impressions").where(sql<boolean>`ctid = any(array(${old}))`).executeTakeFirst();
    return Number(r.numDeletedRows);
  }, { batch: 5000 });
}
