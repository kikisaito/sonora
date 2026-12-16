/**
 * Estrés de Sonora v3: carga, concurrencia y escenarios inesperados en los
 * módulos nuevos (enlaces cortos, nota en comentarios, canción del estado,
 * fondo del perfil, tipografías).
 *
 * Volumen: 1 000 usuarios · 10 000 posts (cada uno con su enlace corto) ·
 * 3 000 comentarios en un post viral · 20 000 notas.
 */
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import type { Viewer } from "@/server/core/viewer";
import { addComment, likeComment, listComments } from "@/server/modules/comments";
import { listNotifications } from "@/server/modules/notifications";
import { exportMyData } from "@/server/modules/privacy";
import { getPost } from "@/server/modules/posts";
import { getSpace, setBackdrop, setStatus, statusPlayable } from "@/server/modules/space";
import { resetDb } from "../helpers/db";
import { timed } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { mockFetch } from "../helpers/fetch";
import { mockDeezerCatalog, publish } from "../helpers/posts";

const report: { prueba: string; ms: number; limite: number }[] = [];
async function measure<T>(name: string, limit: number, fn: () => Promise<T>): Promise<T> {
  await fn(); // en frío
  const { ms, result } = await timed(fn);
  report.push({ prueba: name, ms, limite: limit });
  expect(ms, `${name} tardó ${ms} ms (límite ${limit})`).toBeLessThan(limit);
  return result;
}
const asViewer = (id: string): Viewer => ({ id, role: "user", onboarded: true, mfa: false });
/** Cualquier fallo debe ser un AppError con código conocido, nunca un error crudo (500). */
function settledOk(results: PromiseSettledResult<unknown>[], allowed: string[]) {
  for (const r of results) {
    if (r.status === "rejected") {
      expect(r.reason, String(r.reason)).toBeInstanceOf(AppError);
      expect(allowed).toContain((r.reason as AppError).code);
    }
  }
}

let author: Viewer & { username: string };
let hotPostId: string;
let hotShortId: string;
let hotCommentId: string;
let heavy: Viewer;

beforeAll(async () => {
  await resetDb();
  resetLocalRateLimits();
  const t = performance.now();
  await sql`
    insert into users (email, email_verified, username, display_name, onboarding_completed_at)
    select 'v3u'||i||'@stress.test', true, 'v3user'||i, 'Usuario '||i, now() from generate_series(1, 1000) i`.execute(db());
  await sql`insert into songs (isrc, title) select 'V3S'||i, 'Canción '||i from generate_series(1, 200) i`.execute(db());
  // 10 000 posts: cada inserción pasa por gen_short_id y posts_short_id_guard
  await sql`
    insert into posts (author_id, song_id, description, visibility)
    select u.id, s.id, 'Post '||i, 'public'
      from generate_series(1, 10000) i
      join (select id, row_number() over () as rn from users) u on u.rn = (i % 1000) + 1
      join (select id, row_number() over () as rn from songs) s on s.rn = (i % 200) + 1`.execute(db());
  const seedPostsMs = Math.round(performance.now() - t);
  report.push({ prueba: "sembrar 10 000 posts con enlace corto", ms: seedPostsMs, limite: 60_000 });

  const a = await db().selectFrom("users").select(["id", "username"]).where("username", "=", "v3user1").executeTakeFirstOrThrow();
  author = { ...asViewer(a.id), username: a.username! };
  const hot = await db().selectFrom("posts").select(["id", "short_id"]).where("author_id", "=", a.id).limit(1).executeTakeFirstOrThrow();
  hotPostId = hot.id;
  hotShortId = hot.short_id;
  // Post viral: 3 000 comentarios de 1 000 personas
  await sql`
    insert into comments (post_id, author_id, body, created_at)
    select ${hotPostId}, u.id, 'Comentario '||i, now() - make_interval(secs => 3000 - i)
      from generate_series(1, 3000) i
      join (select id, row_number() over () as rn from users) u on u.rn = (i % 1000) + 1`.execute(db());
  // 20 000 notas: 1 000 personas × los 20 primeros comentarios (pasan por los triggers)
  const t2 = performance.now();
  // Por tandas de 1 000 (un comentario cada vez): cada fila comprueba la
  // privacidad y crea un aviso, y una sola sentencia gigante pasaría del
  // statement_timeout. En la app las notas llegan de una en una.
  const top = await db().selectFrom("comments").select("id").where("post_id", "=", hotPostId).orderBy("created_at").limit(20).execute();
  for (const c of top) {
    await sql`
      insert into comment_likes (comment_id, user_id)
      select ${c.id}, u.id from users u where u.email like '%@stress.test'`.execute(db());
  }
  report.push({ prueba: "sembrar 20 000 notas (con contador y aviso)", ms: Math.round(performance.now() - t2), limite: 120_000 });
  hotCommentId = (await db().selectFrom("comments").select("id").where("post_id", "=", hotPostId).orderBy("created_at").limit(1).executeTakeFirstOrThrow()).id;
  heavy = asViewer((await db().selectFrom("users").select("id").where("username", "=", "v3user2").executeTakeFirstOrThrow()).id);
}, 300_000);

afterAll(() => {
  console.table(report);
});
afterEach(() => vi.unstubAllGlobals());

describe("carga: tiempos con volumen", () => {
  it("los enlaces cortos son únicos y bien formados en 10 000 posts", async () => {
    const r = await sql<{ total: string; distintos: string; malos: string }>`
      select count(*) total, count(distinct short_id) distintos,
             count(*) filter (where short_id !~ '^[0-9A-Za-z]{10}$') malos from posts`.execute(db());
    expect(Number(r.rows[0]!.total)).toBeGreaterThanOrEqual(10_000);
    expect(r.rows[0]!.distintos).toBe(r.rows[0]!.total);
    expect(Number(r.rows[0]!.malos)).toBe(0);
  });

  it("los contadores de notas cuadran con las filas reales", async () => {
    const r = await sql<{ malos: string }>`
      select count(*) malos from comments c
       where c.like_count <> (select count(*) from comment_likes l where l.comment_id = c.id)`.execute(db());
    expect(Number(r.rows[0]!.malos)).toBe(0);
  });

  it("abrir un post por su enlace corto", async () => {
    await measure("getPost por enlace corto", 300, () => getPost(author, hotShortId));
  });

  it("primera página de comentarios del post viral (con notas)", async () => {
    const page = await measure("listComments (3 000 comentarios)", 300, () => listComments(author, hotPostId));
    expect(page.items[0]!.likes).toBe(1000);
  });

  it("dar y quitar la nota en un comentario con 1 000 notas", async () => {
    const fan = await createUser();
    await measure("likeComment en comentario caliente", 200, async () => {
      await likeComment(fan, hotCommentId, true);
      await likeComment(fan, hotCommentId, false);
    });
  });

  it("avisos de la autora con miles de notas recibidas", async () => {
    await measure("listNotifications (20 000 notas recibidas)", 400, () => listNotifications(author));
  });

  it("exportar los datos de alguien con muchas notas dadas", async () => {
    await measure("exportMyData (20 notas + posts)", 2500, () => exportMyData(heavy, { ip: null, userAgent: null } as never));
  });

  it("perfil con fondo", async () => {
    await setBackdrop(author, { kind: "gradient", colors: ["#ff3d9a", "#7b2cff", "#1e6bff"] });
    const s = await measure("getSpace con fondo", 300, () => getSpace(heavy, author.username));
    expect(s.backdrop?.kind).toBe("gradient");
  });
});

describe("concurrencia", () => {
  it("100 personas dan la nota al mismo comentario a la vez → contador exacto", async () => {
    mockDeezerCatalog();
    const fans = await Promise.all(Array.from({ length: 100 }, () => createUser()));
    const post = await publish(fans[0]!);
    const c = await addComment(fans[0]!, post.id, { body: "Concurrencia" });
    settledOk(await Promise.allSettled(fans.map((f) => likeComment(f, c.id, true))), []);
    const row = await db().selectFrom("comments").select("like_count").where("id", "=", c.id).executeTakeFirstOrThrow();
    expect(row.like_count).toBe(100);
  });

  it("dar y quitar alternado en paralelo → contador = filas reales", async () => {
    mockDeezerCatalog();
    const fans = await Promise.all(Array.from({ length: 60 }, () => createUser()));
    const post = await publish(fans[0]!);
    const c = await addComment(fans[0]!, post.id, { body: "Alternado" });
    await Promise.allSettled(fans.flatMap((f) => [likeComment(f, c.id, true), likeComment(f, c.id, false), likeComment(f, c.id, true)]));
    const row = await db().selectFrom("comments").select("like_count").where("id", "=", c.id).executeTakeFirstOrThrow();
    const real = await db().selectFrom("comment_likes").select((eb) => eb.fn.countAll<string>().as("n")).where("comment_id", "=", c.id).executeTakeFirstOrThrow();
    expect(row.like_count).toBe(Number(real.n));
  });

  it("borrar el comentario mientras llegan 50 notas → sin errores crudos", async () => {
    mockDeezerCatalog();
    const fans = await Promise.all(Array.from({ length: 50 }, () => createUser()));
    const post = await publish(fans[0]!);
    const c = await addComment(fans[0]!, post.id, { body: "Se borra" });
    const results = await Promise.allSettled([
      ...fans.map((f) => likeComment(f, c.id, true)),
      db().deleteFrom("comments").where("id", "=", c.id).execute(),
    ]);
    settledOk(results, ["NOT_FOUND"]);
    expect(await db().selectFrom("comment_likes").selectAll().where("comment_id", "=", c.id).execute()).toEqual([]);
  });

  it("50 publicaciones simultáneas → 50 enlaces distintos", async () => {
    mockDeezerCatalog();
    const people = await Promise.all(Array.from({ length: 50 }, () => createUser()));
    const posts = await Promise.all(people.map((p) => publish(p)));
    expect(new Set(posts.map((p) => p.shortId)).size).toBe(50);
  });

  it("20 cambios de fondo a la vez de la misma persona → una fila coherente", async () => {
    const ana = await createUser();
    const kinds = Array.from({ length: 20 }, (_, i) =>
      i % 2 ? setBackdrop(ana, { kind: "gradient", colors: ["#000000", `#0000${String(i).padStart(2, "0")}`] }) : setBackdrop(ana, { kind: "none" }),
    );
    settledOk(await Promise.allSettled(kinds), ["RATE_LIMITED"]);
    const rows = await db().selectFrom("profile_backdrop").selectAll().where("user_id", "=", ana.id).execute();
    expect(rows.length).toBeLessThanOrEqual(1);
    if (rows[0]) expect(rows[0]).toMatchObject({ kind: "gradient", media_id: null, gif_id: null });
  });

  it("50 personas escuchan el mismo estado a la vez", async () => {
    mockDeezerCatalog();
    const ana = await createUser();
    await setStatus(ana, { track: { provider: "deezer", providerTrackId: "90909" } });
    const listeners = await Promise.all(Array.from({ length: 50 }, () => createUser()));
    const results = await Promise.allSettled(listeners.map((l) => statusPlayable(l, ana.username)));
    settledOk(results, []);
    expect(results.every((r) => r.status === "fulfilled" && r.value?.url)).toBe(true);
  });
});

describe("escenarios inesperados", () => {
  it("Deezer caído: escuchar un estado no revienta (responde vacío o con un error claro)", async () => {
    mockDeezerCatalog();
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await setStatus(ana, { track: { provider: "deezer", providerTrackId: "55555" } });
    // Que la preview guardada caduque y haya que pedirla de nuevo… con Deezer caído
    await db().updateTable("provider_tracks").set({ preview_expires_at: new Date(Date.now() - 3600_000) }).execute().catch(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    const r = await Promise.allSettled([statusPlayable(beto, ana.username)]);
    settledOk(r, ["UPSTREAM", "UNAVAILABLE", "NOT_FOUND"]);
  });

  it("Deezer lento o respondiendo basura: tampoco", async () => {
    mockDeezerCatalog();
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    await setStatus(ana, { track: { provider: "deezer", providerTrackId: "66666" } });
    await db().updateTable("provider_tracks").set({ preview_expires_at: new Date(Date.now() - 3600_000) }).execute().catch(() => undefined);
    mockFetch(() => "<html>no es json</html>");
    settledOk(await Promise.allSettled([statusPlayable(beto, ana.username)]), ["UPSTREAM", "UNAVAILABLE", "NOT_FOUND"]);
  });

  it("GIPHY caído al poner un GIF de fondo → error claro, el fondo anterior se queda", async () => {
    const ana = await createUser();
    await setBackdrop(ana, { kind: "gradient", colors: ["#111111", "#222222"] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })));
    settledOk(await Promise.allSettled([setBackdrop(ana, { kind: "gif", gifId: "abc123" })]), ["UPSTREAM", "UNAVAILABLE", "NOT_FOUND", "VALIDATION"]);
    const row = await db().selectFrom("profile_backdrop").select("kind").where("user_id", "=", ana.id).executeTakeFirstOrThrow();
    expect(row.kind).toBe("gradient");
  });

  it("una cuenta suspendida a mitad de una ráfaga de notas → las siguientes se rechazan sin errores crudos", async () => {
    mockDeezerCatalog();
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    const comments = await Promise.all(Array.from({ length: 10 }, (_, i) => addComment(ana, post.id, { body: `c${i}` })));
    const results = await Promise.allSettled([
      ...comments.slice(0, 5).map((c) => likeComment(beto, c.id, true)),
      db().updateTable("users").set({ status: "suspended", suspended_at: new Date() }).where("id", "=", beto.id).execute(),
      ...comments.slice(5).map((c) => likeComment(beto, c.id, true)),
    ]);
    settledOk(results, ["FORBIDDEN", "NOT_FOUND"]);
  });
});
