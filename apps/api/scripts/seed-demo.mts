/**
 * Contenido de demostración (SOLO local): personas, publicaciones con
 * canciones reales de Deezer, follows, me gusta y recomendaciones.
 *
 *   npm run seed:demo
 *
 * Todas las cuentas usan la contraseña DEMO_PASSWORD de tu .env y emails
 * @demo.sonora.test. Es idempotente: lo que ya existe se reutiliza.
 */
import { closeDb, db } from "../src/server/core/db.ts";
import { auth } from "../src/server/modules/auth/index.ts";
import { searchTracks } from "../src/server/modules/catalog/index.ts";
import { like, save } from "../src/server/modules/interactions/index.ts";
import { createPost } from "../src/server/modules/posts/index.ts";
import { processRecoQueue } from "../src/server/modules/reco/index.ts";
import { follow } from "../src/server/modules/social/index.ts";
import { completeOnboarding, updateProfile } from "../src/server/modules/users/index.ts";
import type { Viewer } from "../src/server/core/viewer.ts";

const url = process.env.DATABASE_URL ?? "";
// Fuera de local solo con permiso explícito (entornos de PRUEBA, nunca producción real)
const remoteOk = process.env.SEED_ALLOW_REMOTE === "si";
if (!remoteOk && (process.env.NODE_ENV === "production" || !/@(localhost|127\.0\.0\.1)[:/]/.test(url))) {
  console.error("seed:demo solo se ejecuta contra una base de datos local.");
  process.exit(1);
}
const PASSWORD = process.env.DEMO_PASSWORD;
if (!PASSWORD || PASSWORD.length < 12) {
  console.error("Define DEMO_PASSWORD (12+ caracteres) en tu .env para las cuentas de demostración.");
  process.exit(1);
}

interface Persona {
  username: string;
  name: string;
  bio: string;
  location: string;
  accent: string | null;
  genres: string[];
  isPrivate?: boolean;
  posts: { q: string; text: string; visibility?: "public" | "followers" }[];
}

const PEOPLE: Persona[] = [
  { username: "ana.vinilos", name: "Ana Vinilos", bio: "Coleccionista de vinilos y de canciones que nadie conoce (todavía).", location: "CDMX", accent: null, genres: ["indie", "alternativo", "pop"], posts: [
    { q: "tame impala the less i know the better", text: "El bajo de esta canción es de los más reconocibles de la década. #indie #bajo" },
    { q: "arctic monkeys do i wanna know", text: "Ese riff empieza y ya sabes qué canción es. Perfecta para manejar de noche #nocturna" },
  ] },
  { username: "mateo.beats", name: "Mateo Ríos", bio: "Productor de fin de semana. Si tiene sintes, me interesa.", location: "Guadalajara", accent: null, genres: ["electronica", "dance", "hip-hop"], posts: [
    { q: "daft punk get lucky", text: "Nile Rodgers grabó la guitarra en una sola tarde. #funk #electronica" },
    { q: "disclosure latch", text: "Uno de los mejores drops vocales que existen. @ana.vinilos esta te va a gustar" },
  ] },
  { username: "valen.salsa", name: "Valentina Ortiz", bio: "Bailo todo lo que tenga clave. 💃", location: "Cali", accent: null, genres: ["salsa", "latina", "cumbia"], posts: [
    { q: "hector lavoe el cantante", text: "Rubén Blades la escribió, pero Lavoe la hizo suya. #salsa #clasico" },
    { q: "celia cruz la vida es un carnaval", text: "Para los días difíciles. ¡Azúcar! #latina" },
  ] },
  { username: "nico.lofi", name: "Nico Paz", bio: "Música para estudiar, leer y no pensar demasiado.", location: "Montevideo", accent: null, genres: ["lo-fi", "jazz", "ambient"], posts: [
    { q: "nujabes aruarian dance", text: "Nujabes inventó medio género sin proponérselo. #lofi #jazz" },
    { q: "bill evans waltz for debby", text: "Grabada en vivo en el Village Vanguard; se oyen los vasos de fondo. #jazz" },
  ] },
  { username: "carla.rock", name: "Carla Méndez", bio: "Guitarra, distorsión y conciertos en primera fila.", location: "Monterrey", accent: null, genres: ["rock", "metal", "punk"], posts: [
    { q: "soda stereo de musica ligera", text: "\"Gracias totales\" — el último concierto. #rock #rockenespañol" },
    { q: "the strokes last nite", text: "Grabada casi en directo, con todos tocando a la vez. #indie #rock" },
  ] },
  { username: "dani.kpop", name: "Daniela Kim", bio: "Coreografías, fancams y mucho K-Pop.", location: "Bogotá", accent: null, genres: ["k-pop", "pop", "dance"], posts: [
    { q: "newjeans hype boy", text: "El video tiene 4 versiones distintas, una por cada perspectiva. #kpop" },
  ] },
  { username: "leo.folk", name: "Leo Andrade", bio: "Canciones con historia y guitarra acústica.", location: "Quito", accent: null, genres: ["folk", "cantautor", "indie"], isPrivate: true, posts: [
    { q: "mercedes sosa gracias a la vida", text: "Violeta Parra la escribió poco antes de morir. Pesa cada palabra.", visibility: "followers" },
  ] },
  { username: "sofi.pop", name: "Sofía Luna", bio: "Pop sin culpa. Si es pegajosa, la comparto.", location: "Madrid", accent: null, genres: ["pop", "rnb", "dance"], posts: [
    { q: "dua lipa levitating", text: "La versión con DaBaby no, la original. #pop #disco" },
    { q: "rosalia despecha", text: "Mamiii. Nada más que decir #verano" },
  ] },
  { username: "tomas.clasica", name: "Tomás Herrera", bio: "Música clásica para gente que cree que no le gusta la música clásica.", location: "Santiago", accent: null, genres: ["clasica", "bandas-sonoras", "ambient"], posts: [
    { q: "debussy clair de lune", text: "Debussy la revisó durante 15 años antes de publicarla. #clasica #piano" },
    { q: "hans zimmer time inception", text: "Toda la pieza sale de cuatro acordes que se repiten. #bandasonora" },
  ] },
  { username: "rafa.reggaeton", name: "Rafa Cruz", bio: "Perreo con fundamento histórico.", location: "San Juan", accent: null, genres: ["reggaeton", "latina", "hip-hop"], posts: [
    { q: "daddy yankee gasolina", text: "La que llevó el reggaetón a todo el mundo en 2004. #reggaeton #clasico" },
    { q: "bad bunny titi me pregunto", text: "Tiene como cuatro canciones en una. #reggaeton" },
  ] },
];

const log = (m: string) => console.log(`[seed] ${m}`);

async function ensureUser(p: Persona): Promise<Viewer> {
  const email = `${p.username.replace(/\./g, "-")}@demo.sonora.test`;
  let row = await db().selectFrom("users").select(["id", "role", "onboarding_completed_at"]).where("email", "=", email).executeTakeFirst();
  if (!row) {
    await auth().api.signUpEmail({ body: { email, password: PASSWORD!, name: p.name } });
    await db().updateTable("users").set({ email_verified: true }).where("email", "=", email).execute();
    row = await db().selectFrom("users").select(["id", "role", "onboarding_completed_at"]).where("email", "=", email).executeTakeFirstOrThrow();
  }
  const viewer: Viewer = { id: row.id, role: row.role, onboarded: true };
  if (!row.onboarding_completed_at) {
    const genres = await db().selectFrom("genres").select("id").where("slug", "in", p.genres).execute();
    await completeOnboarding(viewer, { username: p.username, genreIds: genres.map((g) => g.id), acceptTerms: true, ageConfirmed: true });
    await updateProfile(viewer, { bio: p.bio, location: p.location, accentColor: p.accent });
    if (p.isPrivate) await db().updateTable("users").set({ is_private: true }).where("id", "=", row.id).execute();
    log(`cuenta @${p.username}`);
  }
  return viewer;
}

async function main() {
  const viewers = new Map<string, Viewer>();
  for (const p of PEOPLE) viewers.set(p.username, await ensureUser(p));

  const postIds: string[] = [];
  for (const p of PEOPLE) {
    const v = viewers.get(p.username)!;
    const existing = await db().selectFrom("posts").select("id").where("author_id", "=", v.id).execute();
    if (existing.length) {
      postIds.push(...existing.map((e) => e.id));
      continue;
    }
    for (const post of p.posts) {
      try {
        const [track] = await searchTracks(post.q, 5);
        if (!track) {
          log(`sin resultados para "${post.q}"`);
          continue;
        }
        const created = await createPost(v, { provider: track.provider, providerTrackId: track.providerTrackId, description: post.text, visibility: post.visibility ?? "public" });
        postIds.push(created.id);
        log(`@${p.username} publicó "${track.title}" — ${track.artistNames.join(", ")}`);
      } catch (e) {
        log(`no se pudo publicar "${post.q}": ${(e as Error).message}`);
      }
    }
  }

  // Red social: cada persona sigue a 4 y da me gusta a varias publicaciones
  const all = [...viewers.values()];
  for (const [i, v] of all.entries()) {
    for (let k = 1; k <= 4; k++) await follow(v, all[(i + k * 3) % all.length]!.id).catch(() => undefined);
    for (let k = 0; k < 6; k++) {
      const postId = postIds[(i * 7 + k * 5) % postIds.length];
      if (postId) {
        await like(v, postId).catch(() => undefined);
        if (k % 3 === 0) await save(v, postId).catch(() => undefined);
      }
    }
  }

  let processed = 0;
  for (let n = await processRecoQueue(100); n > 0; n = await processRecoQueue(100)) processed += n;
  log(`listo: ${viewers.size} personas, ${postIds.length} publicaciones, recomendaciones de ${processed} usuarios.`);
  log("Entra con cualquier cuenta @demo.sonora.test y la contraseña DEMO_PASSWORD de tu .env.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
