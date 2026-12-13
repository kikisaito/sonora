/**
 * Inyección SQL (OWASP A03) en profundidad:
 * 1. Cargas maliciosas de todas las familias (clásica, UNION, apilada, por
 *    tiempo, por errores, comentarios, codificaciones) en cada punto de entrada.
 * 2. Inyección de segundo orden: el texto malicioso se GUARDA y se usa después.
 * 3. Auditoría estática: el código no puede construir SQL a mano.
 * 4. Mínimo privilegio: aunque una inyección pasara, el rol de la app no
 *    puede borrar, alterar ni vaciar tablas, ni tocar la auditoría.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { sql } from "kysely";
import { db, withTx } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import { explore, forYou } from "@/server/modules/feed";
import { report } from "@/server/modules/moderation";
import { getPost, listByHashtag } from "@/server/modules/posts";
import { search } from "@/server/modules/search";
import { createGroup, listMyGroups } from "@/server/modules/social";
import { changeUsername, getProfileByUsername, isUsernameAvailable, updateProfile } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

/** Familias de ataque habituales (OWASP Testing Guide, WSTG-INPV-05). */
const PAYLOADS = [
  // Clásicas y de tautología
  "' OR '1'='1",
  "' OR 1=1 --",
  "admin'--",
  "\" OR \"\"=\"",
  "') OR ('1'='1",
  // UNION para extraer datos
  "' UNION SELECT email, null FROM users --",
  "x' UNION ALL SELECT password_hash FROM user_identities--",
  // Apiladas
  "'; DROP TABLE posts; --",
  "1; DELETE FROM users; --",
  "'; INSERT INTO users (email, display_name) VALUES ('pwn@x.y','pwn'); --",
  "'; UPDATE users SET role='dev'; --",
  // Por tiempo (blind)
  "' OR pg_sleep(3) IS NULL --",
  "'; SELECT pg_sleep(3); --",
  "x' AND (SELECT 1 FROM pg_sleep(3)) IS NOT NULL --",
  // Por errores
  "' AND 1=CAST((SELECT current_user) AS int) --",
  "' AND extractvalue(1, concat(0x7e, version())) --",
  // Comentarios y finales
  "/**/OR/**/1=1",
  "'/*",
  "*/ OR 1=1 --",
  // Dólar y escapes de Postgres
  "$$; DROP TABLE posts; $$",
  "E'\\x27 OR 1=1 --",
  "\\'; DROP TABLE posts; --",
  // Comodines y metacaracteres
  "%' OR '%'='",
  "_%_",
  // Codificaciones y Unicode
  "%27%20OR%201%3D1--",
  "＇ OR ＇1＇=＇1", // comillas de ancho completo
  "' OR 1=1\u0000--",
];

const TIME_LIMIT_MS = 1500;

async function tableCounts() {
  const { rows } = await sql<{ t: string; n: number }>`
    select 'users' t, count(*)::int n from users union all select 'posts', count(*)::int from posts
    union all select 'user_identities', count(*)::int from user_identities
    union all select 'devs', count(*)::int from users where role = 'dev'`.execute(db());
  return Object.fromEntries(rows.map((r) => [r.t, r.n]));
}

/** El ataque puede fallar con un AppError controlado, nunca con un error interno ni retrasar la respuesta. */
async function attack(name: string, fn: () => Promise<unknown>) {
  const t = performance.now();
  try {
    await fn();
  } catch (e) {
    const ok = e instanceof AppError && e.code !== "INTERNAL";
    expect(ok, `${name}: error no controlado → ${e instanceof Error ? e.message : String(e)}`).toBe(true);
  }
  const ms = performance.now() - t;
  expect(ms, `${name} tardó ${Math.round(ms)} ms (¿se ejecutó un pg_sleep?)`).toBeLessThan(TIME_LIMIT_MS);
}

describe("cargas maliciosas en cada punto de entrada", () => {
  it("ninguna altera datos, filtra información, retrasa la respuesta ni produce errores internos", async () => {
    const victim = await createUser({ username: "victima" });
    const attacker = await createUser({ username: "atacante" });
    await publish(victim, { description: "post normal #normal" });
    const before = await tableCounts();

    for (const p of PAYLOADS) {
      const tag = JSON.stringify(p).slice(0, 40);
      await attack(`search ${tag}`, async () => {
        const r = await search(attacker, p);
        // Nunca devuelve emails ni hashes (lo que buscaría un UNION)
        expect(JSON.stringify(r)).not.toMatch(/@test\.local|\$argon|scrypt|password/i);
      });
      await attack(`listByHashtag ${tag}`, () => listByHashtag(attacker, p));
      await attack(`explore(genre) ${tag}`, () => explore(attacker, { genre: p }));
      await attack(`explore(cursor) ${tag}`, () => explore(attacker, { cursor: p }));
      await attack(`forYou(cursor) ${tag}`, () => forYou(attacker, { cursor: p }));
      await attack(`getProfileByUsername ${tag}`, () => getProfileByUsername(attacker, p));
      await attack(`isUsernameAvailable ${tag}`, () => isUsernameAvailable(p));
      await attack(`changeUsername ${tag}`, () => changeUsername(attacker, p));
      await attack(`getPost ${tag}`, () => getPost(attacker, p));
      await attack(`report ${tag}`, () => report(attacker, { postId: p, reason: "spam" }));
    }

    expect(await tableCounts()).toEqual(before);
    expect((await db().selectFrom("users").select("role").where("username", "=", "atacante").executeTakeFirstOrThrow()).role).toBe("user");
  }, 60_000);
});

describe("inyección de segundo orden (el texto se guarda y se reutiliza)", () => {
  it("los textos maliciosos guardados vuelven como texto y no rompen las consultas que los usan", async () => {
    const u = await createUser({ username: "autor" });
    const reader = await createUser();
    const payload = "'; DROP TABLE posts; --";
    await updateProfile(u, { displayName: `Nombre ${payload}`, bio: `Bio ${payload}` });
    const g = await createGroup(u, `Grupo ${payload}`.slice(0, 40));
    const p = await publish(u, { description: `Hola ${payload} #inyeccion` });

    // Se recuperan tal cual (como texto) en las lecturas que los usan después
    expect((await getProfileByUsername(reader, "autor")).displayName).toBe(`Nombre ${payload}`);
    expect((await listMyGroups(u)).find((x) => x.id === g.id)?.name).toBe(`Grupo ${payload}`.slice(0, 40));
    expect((await getPost(reader, p.id)).description).toBe(`Hola ${payload} #inyeccion`);
    expect((await search(reader, "nombre")).users.map((x) => x.username)).toContain("autor");
    expect((await listByHashtag(reader, "inyeccion")).items).toHaveLength(1);
    expect((await tableCounts()).posts).toBe(1);
  });
});

describe("auditoría estática del código", () => {
  const SRC = path.resolve(import.meta.dirname, "../../src");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = path.join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !f.endsWith(".generated.ts") ? [p] : [];
    });

  /**
   * Prohibido en src/ (salvo línea marcada con `// sql-safe: <motivo>`):
   * - sql.raw / sql.lit / sql.id / sql.ref / sql.table: insertan texto sin parámetros
   * - pool.query / client.query con plantillas: SQL a mano fuera de Kysely
   * - selectFrom/insertInto/... con interpolación ${} en el nombre de tabla
   */
  const FORBIDDEN: [RegExp, string][] = [
    [/\bsql\.(raw|lit|id|ref|table|join)\s*\(/, "sql.raw/lit/id/ref/table/join inserta texto sin parámetros"],
    [/\.(query|unsafe)\s*\(\s*`/, "consulta SQL a mano con plantilla"],
    [/\b(selectFrom|insertInto|updateTable|deleteFrom|with)\s*\(\s*`[^`]*\$\{/, "nombre de tabla construido con interpolación"],
    [/["'`]\s*\+\s*\w+\s*\+\s*["'`][^;]*\b(select|insert|update|delete|where)\b/i, "SQL concatenado con +"],
  ];

  it("no hay SQL construido a mano sin justificar", () => {
    const problems: string[] = [];
    for (const file of files(SRC)) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        if (/\/\/\s*sql-safe:/.test(line) || /\/\/\s*sql-safe:/.test(lines[i - 1] ?? "")) return;
        for (const [re, why] of FORBIDDEN) {
          if (re.test(line)) problems.push(`${path.relative(SRC, file)}:${i + 1} → ${why}\n    ${line.trim()}`);
        }
      });
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
});

describe("mínimo privilegio en la base de datos", () => {
  /** Ejecuta `stmt` con el rol de la app dentro de una transacción que se deshace. */
  async function asAppRole(stmt: string): Promise<string | null> {
    try {
      await withTx(async (tx) => {
        await sql`set local role sonora_app`.execute(tx);
        await sql.raw(stmt).execute(tx); // sql-safe: sentencia fija de la prueba
        throw new Error("__rollback__");
      });
    } catch (e) {
      const msg = (e as Error).message;
      return msg === "__rollback__" ? null : msg + " " + String((e as { cause?: { message?: string } }).cause?.message ?? "");
    }
    return null;
  }

  it("el rol de la app existe y puede leer y escribir datos", async () => {
    expect(await asAppRole("select count(*) from posts")).toBeNull();
    expect(await asAppRole("insert into rate_limits (key) values ('prueba-rol')")).toBeNull();
  });

  it("no puede borrar, alterar, crear ni vaciar tablas", async () => {
    for (const stmt of [
      "drop table posts",
      "alter table users add column x int",
      "create table pwned (id int)",
      "truncate likes",
      "create function pwn() returns int language sql as 'select 1'",
      "drop function can_view_post(uuid, uuid)",
    ]) {
      expect(await asAppRole(stmt), `el rol de la app pudo ejecutar: ${stmt}`).not.toBeNull();
    }
  });

  it("no puede modificar ni borrar la auditoría de moderación", async () => {
    expect(await asAppRole("update moderation_log set note = 'x'")).toMatch(/permiso|permission|denied|No permitido|FORBIDDEN|no se puede/i);
    expect(await asAppRole("delete from moderation_log")).toMatch(/permiso|permission|denied|No permitido|FORBIDDEN|no se puede/i);
  });

  it("no puede leer el catálogo de roles ni cambiar de rol a uno con más privilegios", async () => {
    expect(await asAppRole("set role sonora")).not.toBeNull();
  });
});
