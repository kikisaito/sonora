/**
 * Crea (o actualiza) el usuario con el que se conecta la API en un entorno
 * desplegado: miembro de sonora_app (solo DML, ver migración 0012).
 * Se ejecuta con la conexión del DUEÑO (DATABASE_URL) después de migrar.
 *
 *   APP_DB_USER=sonora_web APP_DB_PASSWORD=… npx tsx scripts/ensure-app-role.mts
 */
import pg from "pg";

const user = process.env.APP_DB_USER ?? "sonora_web";
const password = process.env.APP_DB_PASSWORD ?? "";
if (!/^[a-z_][a-z0-9_]{2,40}$/.test(user)) throw new Error("APP_DB_USER no válido");
if (password.length < 24) throw new Error("APP_DB_PASSWORD debe tener al menos 24 caracteres");

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  // El nombre está validado arriba; la contraseña va como literal escapado por Postgres (%L)
  const exists = (await client.query("select 1 from pg_roles where rolname = $1", [user])).rowCount;
  const verb = exists ? "ALTER" : "CREATE";
  const { rows } = await client.query(`select format('${verb} ROLE %I LOGIN PASSWORD %L', $1::text, $2::text) as q`, [user, password]);
  await client.query(rows[0].q);
  await client.query(`GRANT sonora_app TO ${user}`);
  console.log(`rol ${user}: ${exists ? "actualizado" : "creado"} y miembro de sonora_app`);

  // Alta del staff sin tocar la BD a mano: STAFF_EMAIL=correo de una cuenta ya
  // registrada y verificada. Recibe el rol "dev" (puede moderar y responder ARCO);
  // sus poderes solo se activan cuando además tiene la verificación en dos pasos.
  const staffEmail = (process.env.STAFF_EMAIL ?? "").trim().toLowerCase();
  if (staffEmail) {
    const { rows: found } = await client.query(
      "select id, role, username from users where email = $1 and email_verified and status = 'active'",
      [staffEmail],
    );
    const u = found[0] as { id: string; role: string; username: string | null } | undefined;
    if (!u) console.log("[staff] STAFF_EMAIL no corresponde a una cuenta activa y verificada: no se cambia nada");
    else if (u.role === "dev") console.log("[staff] la cuenta ya es staff (dev)");
    else {
      await client.query("begin");
      await client.query("update users set role = 'dev' where id = $1", [u.id]);
      await client.query(
        "insert into moderation_log (actor_id, actor_username, action, target_user_id, target_username, note) values (null, 'sistema', 'change_role', $1, $2, 'Alta de staff por STAFF_EMAIL')",
        [u.id, u.username ?? staffEmail],
      );
      await client.query("commit");
      console.log("[staff] rol dev asignado; activa la verificación en dos pasos para usar /staff");
    }
  }
} finally {
  await client.end();
}
