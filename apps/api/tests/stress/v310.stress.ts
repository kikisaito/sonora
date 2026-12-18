/**
 * Estrés y escenarios no previstos, tercera ronda (v3.10): la BD bajo volumen
 * en las limpiezas, el tiempo límite de las consultas, texto venenoso en todos
 * los campos de texto y borrados mientras otras personas usan lo que se borra.
 *
 * Regla común: cualquier fallo es un AppError con un código conocido; nunca un
 * error crudo ni datos huérfanos.
 */
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { addComment } from "@/server/modules/comments";
import { purgeFeedData } from "@/server/modules/feed";
import { like } from "@/server/modules/interactions";
import { purgeOldNotifications } from "@/server/modules/notifications";
import { recordPlay } from "@/server/modules/playback";
import { deletePost, editPost, purgeDeletedPosts } from "@/server/modules/posts";
import { search } from "@/server/modules/search";
import { createGroup } from "@/server/modules/social";
import { saveSpace } from "@/server/modules/space";
import { getMyAccount, isUsernameAvailable, markTourSeen, purgeDeactivatedAccounts, updateProfile } from "@/server/modules/users";
import { findJob } from "@/worker/jobs";
import { resetDb } from "../helpers/db";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

function settledOk(results: PromiseSettledResult<unknown>[], allowed: string[]) {
  for (const r of results) {
    if (r.status === "rejected") {
      expect(r.reason, String(r.reason)).toBeInstanceOf(AppError);
      expect(allowed, `código ${(r.reason as AppError).code}: ${(r.reason as Error).message}`).toContain((r.reason as AppError).code);
    }
  }
}

const count = async (q: ReturnType<typeof sql<{ n: string }>>) => Number((await q.execute(db())).rows[0]!.n);

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
  resetLocalRateLimits();
});
afterEach(() => resetLocalRateLimits());

/** n cuentas y m posts suyos, de golpe (sin pasar por los servicios). */
async function seed(users: number, posts: number) {
  await sql`
    insert into users (email, email_verified, username, display_name, onboarding_completed_at)
    select 'v310_'||i||'@x.test', true, 'v310_'||i, 'V '||i, now() from generate_series(1, ${users}) i`.execute(db());
  await sql`insert into songs (isrc, title) values ('V310SONG0001', 'Canción')`.execute(db());
  await sql`
    insert into posts (author_id, song_id, description, visibility)
    select u.id, (select id from songs where isrc = 'V310SONG0001'), 'Post '||i, 'public'
      from generate_series(1, ${posts}) i
      join (select id, row_number() over () as rn from users where email like 'v310_%') u on u.rn = (i % ${users}) + 1`.execute(db());
}

describe("limpiezas del worker con volumen", () => {
  it("borran por tandas decenas de miles de filas caducadas sin tocar las vigentes", async () => {
    await seed(120, 150);
    // 18 000 impresiones (120 × 150): todas de hace 40 días salvo las del primer usuario
    await sql`
      insert into post_impressions (user_id, post_id, last_seen_at)
      select u.id, p.id, case when u.email = 'v310_1@x.test' then now() else now() - interval '40 days' end
        from users u cross join posts p where u.email like 'v310_%'`.execute(db());
    // 12 000 avisos viejos y 50 recientes
    await sql`
      insert into notifications (user_id, actor_id, kind, created_at)
      select a.id, b.id, 'follow', now() - interval '200 days'
        from (select id, row_number() over () rn from users where email like 'v310_%') a
        join (select id, row_number() over () rn from users where email like 'v310_%') b on b.rn <> a.rn and b.rn <= 101`.execute(db());
    const vigentes = await count(sql`select count(*) n from post_impressions where last_seen_at > now() - interval '1 day'`);
    const t0 = Date.now();
    await purgeFeedData();
    const purged = await purgeOldNotifications();
    const ms = Date.now() - t0;
    expect(await count(sql`select count(*) n from post_impressions`)).toBe(vigentes);
    expect(purged).toBeGreaterThan(10_000);
    expect(await count(sql`select count(*) n from notifications where created_at < now() - interval '100 days'`)).toBe(0);
    console.log(`limpieza: ${18_000 - vigentes} impresiones y ${purged} avisos en ${ms} ms`);
  }, 120_000);

  it("purga 300 cuentas borradas con todo lo suyo en tandas, también con dos purgas a la vez", async () => {
    await seed(320, 640);
    await sql`
      insert into likes (user_id, post_id)
      select u.id, p.id from users u join posts p on p.author_id <> u.id
      where u.email like 'v310_%' and (hashtext(u.id::text || p.id::text) % 40) = 0`.execute(db());
    await sql`
      update users set status = 'deactivated', deactivated_at = now() - interval '60 days'
      where email like 'v310_%' and email not in ('v310_1@x.test', 'v310_2@x.test', 'v310_3@x.test', 'v310_4@x.test', 'v310_5@x.test',
        'v310_6@x.test', 'v310_7@x.test', 'v310_8@x.test', 'v310_9@x.test', 'v310_10@x.test',
        'v310_11@x.test', 'v310_12@x.test', 'v310_13@x.test', 'v310_14@x.test', 'v310_15@x.test',
        'v310_16@x.test', 'v310_17@x.test', 'v310_18@x.test', 'v310_19@x.test', 'v310_20@x.test')`.execute(db());
    const r = await Promise.allSettled([purgeDeactivatedAccounts(), purgeDeactivatedAccounts()]);
    settledOk(r, []);
    const total = r.reduce((a, x) => a + (x.status === "fulfilled" ? (x.value as number) : 0), 0);
    expect(total).toBe(300);
    expect(await count(sql`select count(*) n from users where status = 'deactivated'`)).toBe(0);
    // Nada huérfano: los posts y me gusta de las cuentas borradas se fueron con ellas
    expect(await count(sql`select count(*) n from posts p where not exists (select 1 from users u where u.id = p.author_id)`)).toBe(0);
    expect(await count(sql`select count(*) n from likes l where not exists (select 1 from posts p where p.id = l.post_id)`)).toBe(0);
  }, 180_000);

  it("la purga diaria completa corre dos veces a la vez sin errores", async () => {
    await seed(40, 80);
    await sql`update posts set deleted_at = now() - interval '40 days' where description like 'Post 1%'`.execute(db());
    const job = findJob("daily-purge");
    const r = await Promise.allSettled([job.run(), job.run()]);
    settledOk(r, []);
    expect(await count(sql`select count(*) n from posts where deleted_at is not null`)).toBe(0);
  }, 120_000);
});

describe("la BD nunca se queda colgada", () => {
  it("una consulta que tarda más de 5 s se corta con un error controlado", async () => {
    const t0 = Date.now();
    const err = await sql`select pg_sleep(8)`.execute(db()).then(
      () => null,
      (e: unknown) => e,
    );
    const ms = Date.now() - t0;
    expect(err).toBeInstanceOf(AppError);
    expect(ms).toBeLessThan(7000);
    // Y la conexión vuelve sana al pool
    expect(await count(sql`select 1 n`)).toBe(1);
  }, 20_000);
});

describe("texto venenoso en todos los campos de texto", () => {
  const VENENOS = [
    "\u0000",
    "a\u0000b\u0000c",
    "hola\uD800mundo", // sustituto suelto (UTF-16 roto)
    "‮etneverp‬",
    "​".repeat(400),
    "Z" + "́̂̃̄".repeat(200),
    "𝕊𝕠𝕟𝕠𝕣𝕒 ".repeat(30),
    "👨‍👩‍👧‍👦".repeat(60),
    "   \n\n\n\t   ",
    "%s%n%x {{7*7}} ${7*7} <script>alert(1)</script>",
  ];

  it("cada campo acepta el texto limpio o lo rechaza con un error de validación; nunca guarda controles", async () => {
    const u = await createUser();
    const post = await publish(u);
    const errores: string[] = [];
    for (const v of VENENOS) {
      resetLocalRateLimits();
      const intentos: [string, () => Promise<unknown>][] = [
        ["publicar", () => publish(u, { description: v })],
        ["editar", () => editPost(u, post.id, { description: v })],
        ["comentar", () => addComment(u, post.id, { body: v })],
        ["perfil", () => updateProfile(u, { displayName: v, bio: v, location: v })],
        ["grupo", () => createGroup(u, v)],
        ["space", () => saveSpace(u, { tiles: [{ kind: "note", text: v }, { kind: "header", text: v }] } as never)],
        ["buscar", () => search(u, v)],
        ["@usuario", () => isUsernameAvailable(v)],
      ];
      for (const [campo, fn] of intentos) {
        try {
          await fn();
        } catch (e) {
          if (!(e instanceof AppError) || !["VALIDATION", "RATE_LIMITED", "CONFLICT"].includes(e.code)) {
            errores.push(`${campo} ${JSON.stringify(v.slice(0, 20))}: ${String(e).slice(0, 140)}`);
          }
        }
      }
    }
    expect(errores, errores.join("\n")).toEqual([]);
    // Nada guardado lleva NUL, sustitutos sueltos ni marcas bidi
    const malos = await count(sql`
      select count(*) n from (
        select description t from posts union all select body from comments
        union all select display_name from users union all select bio from users
        union all select name from audience_groups union all select text from profile_tiles
      ) x where t ~ '[‪-‮⁦-⁩​]' or t like '%' || chr(65533) || '%'`);
    expect(malos).toBe(0);
  }, 120_000);
});

describe("borrar mientras otros lo usan", () => {
  it("un post que se borra y se purga mientras 60 personas le dan me gusta, lo comentan y lo escuchan", async () => {
    const autora = await createUser();
    const post = await publish(autora);
    const gente = await Promise.all(Array.from({ length: 60 }, () => createUser()));
    const r = await Promise.allSettled([
      ...gente.map((g, i) => (i % 3 === 0 ? like(g, post.id) : i % 3 === 1 ? addComment(g, post.id, { body: "¡temazo!" }) : recordPlay(g, post.id, 12_000))),
      (async () => {
        await deletePost(autora, post.id);
        await sql`update posts set deleted_at = now() - interval '40 days' where id = ${post.id}`.execute(db());
        await purgeDeletedPosts();
      })(),
    ]);
    settledOk(r, ["NOT_FOUND", "FORBIDDEN", "CONFLICT", "VALIDATION"]);
    expect(await count(sql`select count(*) n from posts where id = ${post.id}`)).toBe(0);
    expect(await count(sql`select count(*) n from likes where post_id = ${post.id}`)).toBe(0);
    expect(await count(sql`select count(*) n from comments where post_id = ${post.id}`)).toBe(0);
  }, 60_000);

  it("una cuenta que se purga mientras la siguen y le dan me gusta a sus posts", async () => {
    const ella = await createUser();
    const posts = await Promise.all(Array.from({ length: 5 }, () => publish(ella)));
    const gente = await Promise.all(Array.from({ length: 40 }, () => createUser()));
    await sql`update users set status = 'deactivated', deactivated_at = now() - interval '60 days' where id = ${ella.id}`.execute(db());
    const r = await Promise.allSettled([
      ...gente.map((g, i) => (i % 2 ? like(g, posts[i % 5]!.id) : follow(g, ella))),
      purgeDeactivatedAccounts(),
    ]);
    // follow() es una ayuda de prueba que inserta directo: puede chocar con la FK (error crudo de la ayuda, no de la app)
    const crudos = r.filter((x, i) => x.status === "rejected" && !(x.reason instanceof AppError) && i % 2 === 1);
    expect(crudos.map((x) => String((x as PromiseRejectedResult).reason))).toEqual([]);
    expect(await count(sql`select count(*) n from users where id = ${ella.id}`)).toBe(0);
    expect(await count(sql`select count(*) n from follows where followee_id = ${ella.id}`)).toBe(0);
  }, 60_000);
});

describe("tutorial guardado en la cuenta", () => {
  it("30 peticiones a la vez para marcarlo visto: una sola escritura y sin errores crudos", async () => {
    const u = await createUser();
    await sql`update users set tour_seen_at = null where id = ${u.id}`.execute(db());
    const r = await Promise.allSettled(Array.from({ length: 30 }, () => markTourSeen(u)));
    settledOk(r, ["RATE_LIMITED"]);
    expect((await getMyAccount(u)).tourPending).toBe(false);
  });
});
