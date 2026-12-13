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
  const { rowCount } = await client.query("delete from users where email like '%@demo.sonora.test'");
  // Contadores públicos del catálogo: recalculados por si algún trigger no cubre el borrado en cascada
  await client.query(`update songs s set public_post_count = (select count(*) from posts p where p.song_id = s.id and p.deleted_at is null and p.visibility = 'public' and p.hidden_at is null) where public_post_count > 0`);
  await client.query(`update artists a set public_post_count = (select count(*) from posts p join song_artists sa on sa.song_id = p.song_id where sa.artist_id = a.id and p.deleted_at is null and p.visibility = 'public' and p.hidden_at is null) where public_post_count > 0`);
  await client.query(`update hashtags h set public_post_count = (select count(*) from post_hashtags ph join posts p on p.id = ph.post_id where ph.hashtag_id = h.id and p.deleted_at is null and p.visibility = 'public' and p.hidden_at is null) where public_post_count > 0`);
  console.log(`[purge-demo] cuentas demo borradas: ${rowCount}`);
} finally {
  await client.end();
}
