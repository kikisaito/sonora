-- migrate:up
-- Optimización de la BD (auditoría v3.10, producción y local).
--
-- 1) Índice duplicado: profile_tiles_user indexaba lo mismo que la restricción
--    única (user_id, position). Cada escritura del Space actualizaba los dos.
DROP INDEX profile_tiles_user;

-- 2) Claves foráneas con borrado en cascada (o SET NULL) sin índice en la
--    columna que referencia: al borrar un post o una cuenta, Postgres recorría
--    la tabla ENTERA para encontrar las filas hijas. Son las tablas que más
--    crecen (impresiones, sesiones del feed, reco). Las del catálogo (canciones,
--    artistas, géneros) no se borran nunca y no necesitan índice.
CREATE INDEX post_impressions_post ON post_impressions (post_id);
CREATE INDEX feed_session_items_post ON feed_session_items (post_id);
CREATE INDEX user_similarity_similar ON user_similarity (similar_user_id);
CREATE INDEX pymk_suggestions_suggested ON pymk_suggestions (suggested_user_id);
CREATE INDEX pymk_dismissed_suggested ON pymk_dismissed (suggested_user_id);
CREATE INDEX moderation_log_target_post ON moderation_log (target_post_id) WHERE target_post_id IS NOT NULL;
-- Al borrar una cuenta del staff: posts ocultados y cuentas suspendidas por ella
-- (parciales: casi todas las filas tienen NULL y el índice queda diminuto).
CREATE INDEX posts_hidden_by ON posts (hidden_by) WHERE hidden_by IS NOT NULL;
CREATE INDEX users_suspended_by ON users (suspended_by) WHERE suspended_by IS NOT NULL;

-- 3) Filtros de las limpiezas del worker que no tenían índice (recorrían toda
--    la tabla cada noche): avisos antiguos y registros sin verificar.
CREATE INDEX notifications_created ON notifications (created_at);
CREATE INDEX users_unverified ON users (created_at) WHERE NOT email_verified;

ANALYZE posts, post_impressions, feed_session_items, user_similarity, pymk_suggestions, pymk_dismissed, moderation_log, notifications, users, profile_tiles;

-- migrate:down
DROP INDEX users_suspended_by;
DROP INDEX posts_hidden_by;
DROP INDEX users_unverified;
DROP INDEX notifications_created;
DROP INDEX moderation_log_target_post;
DROP INDEX pymk_dismissed_suggested;
DROP INDEX pymk_suggestions_suggested;
DROP INDEX user_similarity_similar;
DROP INDEX feed_session_items_post;
DROP INDEX post_impressions_post;
CREATE INDEX profile_tiles_user ON profile_tiles (user_id, position);
