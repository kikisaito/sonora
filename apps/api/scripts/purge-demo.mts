/**
 * Borra el contenido de demostración (las cuentas @demo.sonora.test y todo lo
 * suyo: publicaciones, follows, me gusta, Space…, en cascada). Las canciones
 * y artistas del catálogo se quedan: son datos reales del proveedor.
 * Solo con permiso explícito y con la conexión del dueño:
 *
 *   PURGE_DEMO=si npx tsx scripts/purge-demo.mts
 */
import pg from "pg";

if (process.env.PURGE_DEMO !== "si") {
  console.log("[purge-demo] sin PURGE_DEMO=si: no se borra nada");
  process.exit(0);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("begin");
  const demo = "select id from users where email like '%@demo.sonora.test'";
  // Primero los me gusta y guardados que tocan cuentas o posts demo: si se borran en
  // cascada junto con el post, el trigger de contadores actualiza post_stats de un post
  // ya borrado en la misma sentencia y la clave foránea lo rechaza.
  for (const table of ["likes", "saves"]) {
    await client.query(`delete from ${table} where user_id in (${demo}) or post_id in (select id from posts where author_id in (${demo}))`);
  }
  const { rowCount } = await client.query("delete from users where email like '%@demo.sonora.test'");
  // Contadores públicos del catálogo: recalculados por si algún trigger no cubre el borrado en cascada
  await client.query(`update songs s set public_post_count = (select count(*) from posts p where p.song_id = s.id and p.is_discoverable) where public_post_count > 0`);
  await client.query(`update artists a set public_post_count = (select count(*) from posts p join song_artists sa on sa.song_id = p.song_id where sa.artist_id = a.id and p.is_discoverable) where public_post_count > 0`);
  await client.query(`update hashtags h set public_post_count = (select count(*) from post_hashtags ph join posts p on p.id = ph.post_id where ph.hashtag_id = h.id and p.is_discoverable) where public_post_count > 0`);
  await client.query("commit");
  console.log(`[purge-demo] cuentas demo borradas: ${rowCount}`);
} catch (err) {
  await client.query("rollback");
  throw err;
} finally {
  await client.end();
}
