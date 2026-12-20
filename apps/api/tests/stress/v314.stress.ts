/**
 * Estrés y escenarios no previstos (v3.14): Explorar por color con 10 000
 * publicaciones, la tarea post-colors en paralelo, imágenes hostiles
 * (bombas de descompresión, tipos falsos, dominios ajenos, redirecciones) y
 * publicaciones que se borran mientras se calcula su color.
 *
 * Regla común: nunca un 500 ni un detalle interno en la respuesta.
 */
import sharp from "sharp";
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetBreakers } from "@/server/core/http-client";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { explore } from "@/server/modules/feed";
import { dominantColor } from "@/server/modules/media";
import { computePostColors } from "@/server/modules/posts";
import { GET as exploreRoute } from "@/app/api/feed/explore/route";
import { ownerQuery, resetDb } from "../helpers/db";
import { apiUser, call, type ApiUser } from "../helpers/http";
import { createUser } from "../helpers/factories";
import type { Viewer } from "@/server/core/viewer";

const FILTRA = /at .+\(.+:\d+:\d+\)|SELECT |INSERT |relation "|column "|kysely|node_modules|\.ts:\d+/i;
type Handler = (req: Request, ctx?: never) => Promise<Response>;

let viewer: Viewer;
let ana: ApiUser;

/** 10 000 publicaciones (3 de cada 4 públicas) y el color de casi todas. */
beforeAll(async () => {
  await resetDb();
  const t = performance.now();
  await sql`
    insert into users (email, email_verified, username, display_name, onboarding_completed_at)
    select 'color'||i||'@x.test', true, 'color'||i, 'Color '||i, now() from generate_series(1, 200) i`.execute(db());
  await sql`insert into songs (isrc, title, cover_url) select 'COL'||i, 'Canción '||i, 'https://cdn-images.dzcdn.net/images/cover/c'||i||'/1000x1000-000000-80-0-0.jpg' from generate_series(1, 300) i`.execute(db());
  await sql`
    insert into posts (author_id, song_id, visibility, created_at)
    select u.id, s.id, (array['public','public','public','followers'])[1 + i % 4]::post_visibility, now() - make_interval(mins => i)
      from generate_series(1, 10000) i
      join (select id, row_number() over () as rn from users) u on u.rn = (i % 200) + 1
      join (select id, row_number() over () as rn from songs) s on s.rn = (i % 300) + 1`.execute(db());
  // Tonos repartidos; el morado (270°) es raro a propósito: el peor caso del filtro
  await sql`
    insert into post_colors (post_id, hex, hue, sat, lum)
    select id, '#808080',
           case when rn % 500 = 0 then 270 else (rn * 37 % 360) end,
           case when rn % 9 = 0 then 5 else 60 end,
           case when rn % 13 = 0 then 6 else 50 end
      from (select id, row_number() over (order by created_at) as rn from posts where is_discoverable) p
     where rn % 20 <> 0`.execute(db());
  await ownerQuery("analyze");
  const v = await db().selectFrom("users").select(["id", "role"]).where("username", "=", "color7").executeTakeFirstOrThrow();
  viewer = { id: v.id, role: v.role, onboarded: true };
  ana = await apiUser();
  resetLocalRateLimits();
  console.log(`[color] datos sembrados en ${Math.round(performance.now() - t)} ms`);
}, 300_000);
afterAll(() => resetLocalRateLimits());
afterEach(() => {
  vi.unstubAllGlobals();
  resetBreakers();
});

function p95(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length * 0.95)]!;
}

describe("Explorar por color con 10 000 publicaciones", () => {
  it("cada color de la paleta (también el raro y el neutro) responde rápido", async () => {
    const tiempos: Record<string, number> = {};
    for (const hex of ["e5383b", "3a86ff", "8338ec", "000000", "8d8d8d", "ffffff", "2dc653"]) {
      const ms: number[] = [];
      for (let i = 0; i < 8; i++) {
        resetLocalRateLimits();
        const t = performance.now();
        const r = await explore(viewer, { color: hex, limit: 50 });
        ms.push(performance.now() - t);
        expect(r.items.length).toBeLessThanOrEqual(50);
      }
      tiempos[hex] = Math.round(p95(ms));
    }
    console.log("[color] p95 por color (ms):", tiempos);
    for (const t of Object.values(tiempos)) expect(t).toBeLessThan(400);
  }, 120_000);

  it("paginar todo un color no repite ni salta publicaciones", async () => {
    const vistos = new Set<string>();
    let cursor: string | null = null;
    let paginas = 0;
    do {
      resetLocalRateLimits();
      const r = await explore(viewer, { color: "e5383b", cursor, limit: 50 });
      for (const p of r.items) {
        expect(vistos.has(p.id)).toBe(false);
        vistos.add(p.id);
      }
      cursor = r.nextCursor;
      paginas++;
    } while (cursor && paginas < 100);
    const esperado = await db()
      .selectFrom("post_colors as pc")
      .innerJoin("posts as p", "p.id", "pc.post_id")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("p.is_discoverable", "=", true)
      .where(sql<boolean>`pc.sat >= 22 and pc.lum between 12 and 90 and least(abs(pc.hue - 359), 360 - abs(pc.hue - 359)) <= 24`)
      .executeTakeFirstOrThrow();
    expect(vistos.size).toBe(Number(esperado.n));
  }, 120_000);

  it("200 peticiones por HTTP a la vez con colores válidos y hostiles: nunca un 500 ni detalles internos", async () => {
    const colores = ["e5383b", "%23ffffff", "", "zzzzzz", "e5383b00", "'%20OR%201=1--", "%00", "ffffff%0a", "a".repeat(5000), "%F0%9F%8E%A8", "-1", "e5383b&color=000000"];
    const r = await Promise.all(
      Array.from({ length: 200 }, (_, i) => call(exploreRoute as Handler, { user: ana, path: `/api/feed/explore?limit=20&color=${colores[i % colores.length]}` })),
    );
    expect(r.filter((x) => x.status >= 500)).toEqual([]);
    expect(r.filter((x) => FILTRA.test(JSON.stringify(x.body)))).toEqual([]);
    expect(r.every((x) => [200, 422, 429].includes(x.status))).toBe(true);
    expect(r.some((x) => x.status === 200) && r.some((x) => x.status === 422)).toBe(true);
  }, 60_000);
});

describe("tarea post-colors bajo presión", () => {
  const png = (r: number, g: number, b: number, w = 32) => sharp({ create: { width: w, height: w, channels: 3, background: { r, g, b } } }).png().toBuffer();

  async function conPortadas(n: number, servir: (u: URL) => Promise<Response>) {
    await db().deleteFrom("post_colors").execute();
    const autora = await createUser();
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const s = await db().insertInto("songs").values({ title: `P${i}`, cover_url: `https://cdn-images.dzcdn.net/images/cover/p${i}/1000x1000-000000-80-0-0.jpg` }).returning("id").executeTakeFirstOrThrow();
      const p = await db().insertInto("posts").values({ author_id: autora.id, song_id: s.id, visibility: "public" }).returning("id").executeTakeFirstOrThrow();
      ids.push(p.id);
    }
    // Solo estas publicaciones quedan sin color: las demás ya lo tienen
    await sql`insert into post_colors (post_id, checked_at) select id, now() from posts where id <> all(${ids}::uuid[]) on conflict do nothing`.execute(db());
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const u = new URL(String(input));
        calls.push(u.toString());
        return servir(u);
      }),
    );
    return { ids, calls };
  }

  it("tres pasadas a la vez: una fila por publicación, sin errores", async () => {
    const { ids } = await conPortadas(30, async () => new Response(new Uint8Array(await png(200, 30, 30)), { headers: { "content-type": "image/png" } }));
    await Promise.all([computePostColors(40), computePostColors(40), computePostColors(40)]);
    const filas = await db().selectFrom("post_colors").select(["post_id", "hex"]).where("post_id", "in", ids).execute();
    expect(filas).toHaveLength(30);
    expect(filas.every((f) => f.hex !== null)).toBe(true);
  }, 60_000);

  it("imágenes hostiles: bomba de descompresión, tipo falso, HTML, vacío y 5 MB; ninguna rompe la pasada", async () => {
    const bomba = await sharp({ create: { width: 12000, height: 12000, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png({ compressionLevel: 9 }).toBuffer();
    const respuestas = [
      () => new Response(new Uint8Array(bomba), { headers: { "content-type": "image/png" } }),
      () => new Response("<html>hola</html>", { headers: { "content-type": "image/png" } }),
      () => new Response("<html>hola</html>", { headers: { "content-type": "text/html" } }),
      () => new Response(new Uint8Array(0), { headers: { "content-type": "image/jpeg" } }),
      () => new Response(new Uint8Array(5 * 1024 * 1024), { headers: { "content-type": "image/jpeg" } }),
      () => new Response("no", { status: 404 }),
    ];
    let i = 0;
    const { ids } = await conPortadas(6, async () => respuestas[i++ % respuestas.length]!());
    const t = performance.now();
    expect(await computePostColors(40)).toBe(6);
    expect(performance.now() - t).toBeLessThan(15_000);
    const filas = await db().selectFrom("post_colors").select("hex").where("post_id", "in", ids).execute();
    expect(filas).toHaveLength(6);
    expect(filas.every((f) => f.hex === null)).toBe(true);
  }, 60_000);

  it("portadas de dominios ajenos o disfrazados nunca se descargan", async () => {
    const autora = await createUser();
    await db().deleteFrom("post_colors").execute();
    const malas = [
      "https://evil.example/cover.jpg",
      "https://dzcdn.net.evil.example/x.jpg",
      "https://cdn-images.dzcdn.net@evil.example/x.jpg",
      "http://cdn-images.dzcdn.net/x.jpg",
      "https://169.254.169.254/latest/meta-data",
      "javascript:alert(1)",
    ];
    for (const [k, url] of malas.entries()) {
      const s = await db().insertInto("songs").values({ title: `M${k}`, cover_url: url }).returning("id").executeTakeFirstOrThrow();
      await db().insertInto("posts").values({ author_id: autora.id, song_id: s.id, visibility: "public" }).execute();
    }
    await sql`insert into post_colors (post_id, checked_at) select p.id, now() from posts p join songs s on s.id = p.song_id where s.title not like 'M%' on conflict do nothing`.execute(db());
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        calls.push(String(input));
        return new Response("no", { status: 500 });
      }),
    );
    expect(await computePostColors(40)).toBe(malas.length);
    expect(calls).toEqual([]);
  }, 60_000);

  it("una portada que redirige a otro sitio no se sigue", async () => {
    const { ids, calls } = await conPortadas(1, async () => new Response(null, { status: 302, headers: { location: "https://evil.example/x.png" } }));
    await computePostColors(40);
    expect(calls.some((c) => c.includes("evil"))).toBe(false);
    expect((await db().selectFrom("post_colors").select("hex").where("post_id", "=", ids[0]!).executeTakeFirstOrThrow()).hex).toBeNull();
  }, 30_000);

  it("una publicación que se borra mientras se calcula su color no rompe la pasada", async () => {
    let borrar: string | null = null;
    const { ids } = await conPortadas(4, async () => {
      if (borrar) {
        await db().deleteFrom("posts").where("id", "=", borrar).execute();
        borrar = null;
      }
      return new Response(new Uint8Array(await png(30, 30, 200)), { headers: { "content-type": "image/png" } });
    });
    borrar = ids[0]!;
    expect(await computePostColors(40)).toBe(4);
    const filas = await db().selectFrom("post_colors").select("post_id").where("post_id", "in", ids).execute();
    expect(filas.map((f) => f.post_id).sort()).toEqual(ids.slice(1).sort());
  }, 30_000);

  it("el cortacircuitos: si el proveedor de portadas cae, la pasada termina rápido", async () => {
    await conPortadas(30, async () => new Response("caído", { status: 503 }));
    const t = performance.now();
    expect(await computePostColors(40)).toBe(30);
    expect(performance.now() - t).toBeLessThan(10_000);
  }, 30_000);
});

describe("color dominante: entradas extremas", () => {
  it("1×1, 1×4000, transparente, escala de grises y animación: siempre un color válido o null", async () => {
    const casos = [
      await sharp({ create: { width: 1, height: 1, channels: 3, background: { r: 10, g: 200, b: 30 } } }).png().toBuffer(),
      await sharp({ create: { width: 1, height: 4000, channels: 3, background: { r: 250, g: 250, b: 250 } } }).png().toBuffer(),
      await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer(),
      await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 120, g: 120, b: 120 } } }).toColourspace("b-w").png().toBuffer(),
      await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 200, g: 0, b: 0, alpha: 1 } } }).webp().toBuffer(),
    ];
    for (const c of casos) {
      const r = await dominantColor(c).catch(() => null);
      if (r) {
        expect(r.hex).toMatch(/^#[0-9a-f]{6}$/);
        expect(r.hue).toBeGreaterThanOrEqual(0);
        expect(r.hue).toBeLessThan(360);
      }
    }
    expect((await dominantColor(casos[3]!))!.sat).toBe(0);
  }, 30_000);
});
