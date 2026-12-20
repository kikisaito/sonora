/**
 * Color de las portadas (para filtrar Explorar por color). Lo ejecuta el
 * worker: calcula el color dominante de la imagen con que se ve cada
 * publicación en Explorar (su foto, la primera foto o GIF del carrusel o la
 * portada del álbum) y lo guarda en post_colors.
 */
import { sql } from "kysely";
import { db } from "../../core/db";
import { fetchImage } from "../../core/http-client";
import { dominantColor, readPostImage } from "../media";

/** Portadas de los proveedores (las únicas que se descargan de fuera). */
const COVER_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(dzcdn\.net|mzstatic\.com)\//i;
const GIPHY = /^https:\/\/media[0-9]?\.giphy\.com\//i;
/** Una portada de 250 px basta para el color y pesa ~15 veces menos. */
function smallCover(url: string): string {
  return url
    .replace(/\/\d{2,4}x\d{2,4}(-\d{6}-\d{1,3}-0-0\.(?:jpg|png|webp))$/, "/250x250$1")
    .replace(/\/\d{2,4}x\d{2,4}(bb\.(?:jpg|png|webp))$/, "/250x250$1");
}

interface Source {
  id: string;
  image_path: string | null;
  media_kind: string | null;
  media_path: string | null;
  media_gif: string | null;
  cover_url: string | null;
}

async function imageOf(s: Source): Promise<Buffer | null> {
  if (s.image_path) return readPostImage(s.image_path);
  if (s.media_kind === "image" && s.media_path) return readPostImage(s.media_path);
  if (s.media_kind === "gif" && s.media_gif && GIPHY.test(s.media_gif)) {
    const gif = await fetchImage(s.media_gif, "giphy").catch(() => null);
    if (gif) return gif;
  }
  if (s.cover_url && COVER_HOSTS.test(s.cover_url)) return fetchImage(smallCover(s.cover_url), "portadas");
  return null;
}

/**
 * Calcula el color de hasta `batch` publicaciones descubribles que aún no lo
 * tienen (las más nuevas primero) y reintenta las que fallaron hace más de un
 * día. Devuelve cuántas procesó.
 */
export async function computePostColors(batch = 40): Promise<number> {
  const pending = await db()
    .selectFrom("posts as p")
    .select("p.id")
    .where("p.is_discoverable", "=", true)
    .where((eb) => eb.not(eb.exists(eb.selectFrom("post_colors as c").select("c.post_id").whereRef("c.post_id", "=", "p.id"))))
    .orderBy("p.created_at", "desc")
    .limit(batch)
    .execute();
  const retry =
    pending.length < batch
      ? await db()
          .selectFrom("post_colors as c")
          .innerJoin("posts as p", "p.id", "c.post_id")
          .select("c.post_id as id")
          .where("c.hex", "is", null)
          .where("c.checked_at", "<", sql<Date>`now() - interval '1 day'`)
          .where("p.is_discoverable", "=", true)
          .orderBy("c.checked_at")
          .limit(batch - pending.length)
          .execute()
      : [];
  const ids = [...pending, ...retry].map((r) => r.id);
  if (!ids.length) return 0;

  const sources = await db()
    .selectFrom("posts as p")
    .innerJoin("songs as s", "s.id", "p.song_id")
    .leftJoin("post_media as m", (j) =>
      j.onRef("m.post_id", "=", "p.id").on("m.kind", "<>", "video").on("m.position", "=", (eb) =>
        eb.selectFrom("post_media as m2").select((e) => e.fn.min("m2.position").as("first")).whereRef("m2.post_id", "=", "p.id").where("m2.kind", "<>", "video"),
      ),
    )
    .select(["p.id", "p.image_path", "m.kind as media_kind", "m.path as media_path", "m.gif_url as media_gif", "s.cover_url"])
    .where("p.id", "in", ids)
    .execute();

  // De cuatro en cuatro: no se satura ni el almacenamiento ni el proveedor
  for (let i = 0; i < sources.length; i += 4) {
    await Promise.all(
      sources.slice(i, i + 4).map(async (s) => {
        const img = await imageOf(s).catch(() => null);
        const c = img ? await dominantColor(img).catch(() => null) : null;
        const row = { hex: c?.hex ?? null, hue: c?.hue ?? null, sat: c?.sat ?? null, lum: c?.lum ?? null, checked_at: new Date() };
        await db()
          .insertInto("post_colors")
          .values({ post_id: s.id, ...row })
          .onConflict((oc) => oc.column("post_id").doUpdateSet(row))
          .execute()
          // la publicación se borró mientras tanto
          .catch(() => undefined);
      }),
    );
  }
  return sources.length;
}
