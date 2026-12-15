/**
 * Módulo metrics: panel de métricas para el staff. Solo lee; no tiene tablas.
 *
 * Minimización de datos (LFPDPPP): devuelve conteos y, de cada persona, solo
 * lo que ya es público en su perfil (nombre, @usuario y avatar) más la fecha en
 * que se unió. Nunca correos, teléfonos, IP, dispositivos, mensajes ni
 * contenido de perfiles privados. Cada consulta queda registrada (securityLog).
 *
 * Acceso: solo el rol dev (la cuenta dueña) con verificación en dos pasos,
 * comprobado en la API (requireStaff) y en la BD (is_staff exige two_factor_enabled).
 */
import { sql } from "kysely";
import { db } from "../../core/db";
import { AppError } from "../../core/errors";
import { securityLog } from "../../core/log";
import { decodeCursor, pageSize, toPage, type Page } from "../../core/pagination";
import { rateLimit } from "../../core/rate-limit";
import { requireStaff, type Viewer } from "../../core/viewer";
import { getUserCards, type UserCard } from "../users";

export interface DayCount {
  /** Día en formato AAAA-MM-DD (hora de la Ciudad de México). */
  day: string;
  count: number;
}

export interface StaffMetrics {
  totals: {
    /** Cuentas activas (sin las suspendidas ni las borradas). */
    users: number;
    /** Cuentas que terminaron el alta (eligieron @usuario y géneros). */
    onboarded: number;
    newLast7Days: number;
    newLast30Days: number;
    /** Personas que usaron la app en los últimos 7 días (sesión renovada). */
    activeLast7Days: number;
    posts: number;
    comments: number;
    likes: number;
    plays: number;
    follows: number;
  };
  /** Altas y publicaciones por día, últimos 30 días (incluye los días en cero). */
  signupsByDay: DayCount[];
  postsByDay: DayCount[];
  /** Canciones más publicadas en los últimos 30 días. */
  topSongs: { id: string; title: string; artists: string; coverUrl: string | null; posts: number }[];
  generatedAt: Date;
}

export interface NewMember {
  user: UserCard;
  joinedAt: Date;
  /** Terminó el alta (tiene @usuario). */
  onboarded: boolean;
  posts: number;
}

/**
 * Solo la cuenta dueña de Sonora (rol dev) con verificación en dos pasos. Los
 * moderadores (admin) no ven el panel. La BD lo vuelve a comprobar.
 */
async function assertStaff(viewer: Viewer | null): Promise<Viewer> {
  const staff = requireStaff(viewer);
  if (staff.role !== "dev") throw new AppError("FORBIDDEN", "Solo la cuenta dueña de Sonora puede ver las métricas");
  const { rows } = await sql<{ ok: boolean }>`select (is_staff(${staff.id}) and exists (select 1 from users where id = ${staff.id} and role = 'dev')) as ok`.execute(db());
  if (!rows[0]?.ok) throw new AppError("FORBIDDEN", "Activa la verificación en dos pasos para ver las métricas");
  return staff;
}

const TZ = "America/Mexico_City";

function byDay(rows: { day: string; count: string | number }[]): DayCount[] {
  const map = new Map(rows.map((r) => [r.day, Number(r.count)]));
  const out: DayCount[] = [];
  const today = new Date(new Date().toLocaleString("en-US", { timeZone: TZ }));
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push({ day, count: map.get(day) ?? 0 });
  }
  return out;
}

export async function getMetrics(viewer: Viewer | null): Promise<StaffMetrics> {
  const staff = await assertStaff(viewer);
  await rateLimit("staff.metrics", staff.id);
  securityLog("info", "staff_metrics_viewed", { actorId: staff.id });

  const [totals, signups, posts, topSongs] = await Promise.all([
    sql<{
      users: string; onboarded: string; new7: string; new30: string; active7: string;
      posts: string; comments: string; likes: string; plays: string; follows: string;
    }>`
      select
        (select count(*) from users where status = 'active') as users,
        (select count(*) from users where status = 'active' and onboarding_completed_at is not null) as onboarded,
        (select count(*) from users where status = 'active' and created_at >= now() - interval '7 days') as new7,
        (select count(*) from users where status = 'active' and created_at >= now() - interval '30 days') as new30,
        (select count(distinct user_id) from sessions where updated_at >= now() - interval '7 days') as active7,
        (select count(*) from posts where deleted_at is null) as posts,
        (select count(*) from comments) as comments,
        (select count(*) from likes) as likes,
        (select coalesce(sum(play_count), 0) from post_stats) as plays,
        (select count(*) from follows where status = 'accepted') as follows
    `.execute(db()),
    sql<{ day: string; count: string }>`
      select to_char(created_at at time zone ${TZ}, 'YYYY-MM-DD') as day, count(*) as count
      from users where status = 'active' and created_at >= now() - interval '30 days'
      group by 1
    `.execute(db()),
    sql<{ day: string; count: string }>`
      select to_char(created_at at time zone ${TZ}, 'YYYY-MM-DD') as day, count(*) as count
      from posts where deleted_at is null and created_at >= now() - interval '30 days'
      group by 1
    `.execute(db()),
    // Solo publicaciones visibles para cualquiera: el panel no revela lo que comparten los perfiles privados
    sql<{ id: string; title: string; cover_url: string | null; artists: string | null; posts: string }>`
      select s.id, s.title, s.cover_url,
             (select string_agg(a.name, ', ' order by sa.position) from song_artists sa join artists a on a.id = sa.artist_id where sa.song_id = s.id) as artists,
             count(*) as posts
      from posts p join songs s on s.id = p.song_id
      where p.is_discoverable and p.created_at >= now() - interval '30 days'
      group by s.id
      order by count(*) desc, s.title
      limit 5
    `.execute(db()),
  ]);

  const t = totals.rows[0]!;
  return {
    totals: {
      users: Number(t.users),
      onboarded: Number(t.onboarded),
      newLast7Days: Number(t.new7),
      newLast30Days: Number(t.new30),
      activeLast7Days: Number(t.active7),
      posts: Number(t.posts),
      comments: Number(t.comments),
      likes: Number(t.likes),
      plays: Number(t.plays),
      follows: Number(t.follows),
    },
    signupsByDay: byDay(signups.rows),
    postsByDay: byDay(posts.rows),
    topSongs: topSongs.rows.map((r) => ({ id: r.id, title: r.title, artists: r.artists ?? "", coverUrl: r.cover_url, posts: Number(r.posts) })),
    generatedAt: new Date(),
  };
}

/** Quién se ha unido, de lo más reciente a lo más antiguo. Solo datos públicos del perfil. */
export async function listNewMembers(viewer: Viewer | null, cursor?: string | null, limit?: number): Promise<Page<NewMember>> {
  const staff = await assertStaff(viewer);
  await rateLimit("staff.metrics", staff.id);
  const size = pageSize(limit);
  const c = decodeCursor(cursor);
  const rows = await db()
    .selectFrom("users as u")
    .select(["u.id", "u.created_at as createdAt", "u.onboarding_completed_at"])
    .select((eb) =>
      eb.selectFrom("posts as p").select((e) => e.fn.countAll<string>().as("n")).whereRef("p.author_id", "=", "u.id").where("p.deleted_at", "is", null).as("posts"),
    )
    .where("u.status", "=", "active")
    .$if(Boolean(c), (q) => q.where((eb) => eb.or([eb("u.created_at", "<", c!.createdAt), eb.and([eb("u.created_at", "=", c!.createdAt), eb("u.id", "<", c!.id)])])))
    .orderBy("u.created_at", "desc")
    .orderBy("u.id", "desc")
    .limit(size + 1)
    .execute();
  const page = toPage(rows, size);
  const cards = await getUserCards(page.items.map((r) => r.id));
  return {
    nextCursor: page.nextCursor,
    items: page.items.flatMap((r) =>
      cards.has(r.id) ? [{ user: cards.get(r.id)!, joinedAt: r.createdAt, onboarded: r.onboarding_completed_at !== null, posts: Number(r.posts ?? 0) }] : [],
    ),
  };
}
