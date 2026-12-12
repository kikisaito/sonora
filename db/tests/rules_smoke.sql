-- Prueba rápida de las reglas de la BD. Se ejecuta en una transacción y se deshace.
-- Funciona aunque la BD tenga otros datos (solo mira los suyos).
-- Uso: docker compose exec -T db-test psql -U sonora -d sonora_test -v ON_ERROR_STOP=1 < db/tests/rules_smoke.sql
BEGIN;

-- Espera que el bloque falle con un mensaje que contenga `expected`
CREATE FUNCTION pg_temp.expect_error(stmt text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RAISE EXCEPTION 'Se esperaba un error (%) y no lo hubo: %', expected, stmt;
EXCEPTION WHEN OTHERS THEN
  IF position(expected IN SQLERRM) = 0 THEN
    RAISE EXCEPTION 'Error inesperado en "%": %', stmt, SQLERRM;
  END IF;
END $$;

INSERT INTO users (id, email, email_verified, username, display_name, is_private, role, two_factor_enabled) VALUES
 ('00000000-0000-0000-0000-00000000000a', 'ana@x.test',   true, 'ana',   'Ana',   false, 'user', false),
 ('00000000-0000-0000-0000-00000000000b', 'beto@x.test',  true, 'beto',  'Beto',  true,  'user', false),
 ('00000000-0000-0000-0000-00000000000c', 'carla@x.test', true, 'carla', 'Carla', false, 'user', false),
 ('00000000-0000-0000-0000-00000000000d', 'dani@x.test',  true, 'dani',  'Dani',  false, 'user', false),
 ('00000000-0000-0000-0000-0000000000ad', 'adm@x.test',   true, 'adm',   'Admin', false, 'admin', true),
 ('00000000-0000-0000-0000-0000000000de', 'dev@x.test',   true, 'dev',   'Dev',   false, 'dev', true);

INSERT INTO songs (id, isrc, title) VALUES ('00000000-0000-0000-0000-000000000501', 'TEST00000001', 'Canción');

DO $$
DECLARE
  ana  uuid := '00000000-0000-0000-0000-00000000000a';
  beto uuid := '00000000-0000-0000-0000-00000000000b';
  carla uuid := '00000000-0000-0000-0000-00000000000c';
  dani uuid := '00000000-0000-0000-0000-00000000000d';
  adm  uuid := '00000000-0000-0000-0000-0000000000ad';
  dev  uuid := '00000000-0000-0000-0000-0000000000de';
  song uuid := '00000000-0000-0000-0000-000000000501';
  cf_ana uuid; p_pub uuid; p_cf uuid; p_ex uuid; p_beto uuid; log_id bigint;
BEGIN
  -- Al crear usuarios: contadores y "Amigos cercanos"
  ASSERT (SELECT count(*) FROM user_stats WHERE user_id IN (ana, beto, carla, dani, adm, dev)) = 6, 'user_stats por usuario';
  SELECT id INTO cf_ana FROM audience_groups WHERE owner_id = ana AND is_close_friends;
  ASSERT cf_ana IS NOT NULL, 'Amigos cercanos creado';

  -- Seguir: público = aceptado, privado = pendiente
  INSERT INTO follows (follower_id, followee_id) VALUES (carla, ana), (carla, beto);
  ASSERT (SELECT status FROM follows WHERE follower_id = carla AND followee_id = ana) = 'accepted';
  ASSERT (SELECT status FROM follows WHERE follower_id = carla AND followee_id = beto) = 'pending';
  ASSERT (SELECT follower_count FROM user_stats WHERE user_id = ana) = 1;
  ASSERT (SELECT follower_count FROM user_stats WHERE user_id = beto) = 0, 'pendiente no cuenta';

  -- Post público descubrible y contador público de la canción
  INSERT INTO posts (author_id, song_id, visibility) VALUES (ana, song, 'public') RETURNING id INTO p_pub;
  ASSERT (SELECT is_discoverable FROM posts WHERE id = p_pub);
  ASSERT (SELECT public_post_count FROM songs WHERE id = song) = 1;
  ASSERT (SELECT count(*) FROM post_stats WHERE post_id = p_pub) = 1;

  -- Perfil privado: el post no es descubrible ni suma al contador público
  INSERT INTO posts (author_id, song_id, visibility) VALUES (beto, song, 'public') RETURNING id INTO p_beto;
  ASSERT NOT (SELECT is_discoverable FROM posts WHERE id = p_beto);
  ASSERT (SELECT public_post_count FROM songs WHERE id = song) = 1, 'privado no cuenta (hallazgo 12)';
  ASSERT NOT can_view_post(carla, p_beto), 'solicitud pendiente no ve';
  UPDATE follows SET status = 'accepted', accepted_at = now() WHERE follower_id = carla AND followee_id = beto;
  ASSERT can_view_post(carla, p_beto), 'aceptada sí ve';
  ASSERT NOT can_view_post(dani, p_beto), 'no seguidor no ve';

  -- Staff: no ve lo no público salvo que esté reportado (decisión 25)
  ASSERT NOT can_view_post(adm, p_beto), 'staff sin reporte no ve';
  INSERT INTO reports (reporter_id, target_post_id, reason) VALUES (carla, p_beto, 'spam');
  ASSERT can_view_post(adm, p_beto), 'staff con reporte (y MFA) ve';
  -- Sin MFA, el staff no tiene poderes (migración _mfa.sql)
  UPDATE users SET two_factor_enabled = false WHERE id = adm;
  ASSERT NOT can_view_post(adm, p_beto), 'staff sin MFA no ve lo reportado';
  ASSERT NOT can_moderate_user(adm, carla), 'staff sin MFA no modera';
  UPDATE users SET two_factor_enabled = true WHERE id = adm;

  -- Grupo "Amigos cercanos": solo seguidores
  INSERT INTO audience_group_members (group_id, member_id) VALUES (cf_ana, carla);
  PERFORM pg_temp.expect_error(format(
    'INSERT INTO audience_group_members (group_id, member_id) VALUES (%L, %L)', cf_ana, dani),
    'personas que te siguen');
  INSERT INTO posts (author_id, song_id, visibility, audience_group_id)
  VALUES (ana, song, 'group', cf_ana) RETURNING id INTO p_cf;
  ASSERT can_view_post(carla, p_cf) AND NOT can_view_post(dani, p_cf), 'grupo';

  -- "Todos excepto" en perfil público: cualquiera menos la lista (decisión 23)
  INSERT INTO posts (author_id, song_id, visibility, audience_mode)
  VALUES (ana, song, 'custom', 'exclude') RETURNING id INTO p_ex;
  INSERT INTO post_audience (post_id, user_id) VALUES (p_ex, dani);
  ASSERT NOT can_view_post(dani, p_ex) AND can_view_post(adm, p_pub) AND can_view_post(dev, p_ex) IS NOT NULL;
  ASSERT can_view_post(beto, p_ex), 'no seguidor ve si no está excluido';

  -- Lista "incluir" en perfil privado: solo seguidores (hallazgo 4)
  PERFORM pg_temp.expect_error(format(
    'INSERT INTO posts (id, author_id, song_id, visibility, audience_mode) VALUES (%L, %L, %L, ''custom'', ''include'');
     INSERT INTO post_audience (post_id, user_id) VALUES (%L, %L)',
    '00000000-0000-0000-0000-0000000009aa', beto, song, '00000000-0000-0000-0000-0000000009aa', dani),
    'personas que te siguen');

  -- Dejar de seguir saca del grupo
  DELETE FROM follows WHERE follower_id = carla AND followee_id = ana;
  ASSERT NOT EXISTS (SELECT 1 FROM audience_group_members WHERE member_id = carla), 'sale del grupo';
  ASSERT (SELECT follower_count FROM user_stats WHERE user_id = ana) = 0;

  -- Público → privado → público
  UPDATE users SET is_private = true WHERE id = ana;
  ASSERT NOT (SELECT is_discoverable FROM posts WHERE id = p_pub);
  ASSERT (SELECT public_post_count FROM songs WHERE id = song) = 0;
  INSERT INTO follows (follower_id, followee_id) VALUES (dani, ana);
  UPDATE users SET is_private = false WHERE id = ana;
  ASSERT (SELECT status FROM follows WHERE follower_id = dani AND followee_id = ana) = 'accepted', 'auto-aceptar';
  ASSERT (SELECT public_post_count FROM songs WHERE id = song) = 1;

  -- Post: solo se edita texto y visibilidad
  UPDATE posts SET description = 'nuevo texto #indie' WHERE id = p_pub;
  PERFORM pg_temp.expect_error(format('UPDATE posts SET image_path = ''x.jpg'' WHERE id = %L', p_pub), 'Solo se pueden editar');

  -- Likes y contadores
  INSERT INTO likes (user_id, post_id) VALUES (carla, p_pub), (dani, p_pub);
  ASSERT (SELECT like_count FROM post_stats WHERE post_id = p_pub) = 2;
  DELETE FROM likes WHERE user_id = carla AND post_id = p_pub;
  ASSERT (SELECT like_count FROM post_stats WHERE post_id = p_pub) = 1;

  -- Reproducción única por día UTC
  INSERT INTO plays (user_id, post_id, played_on, listened_ms)
  VALUES (carla, p_pub, (now() AT TIME ZONE 'UTC')::date, 8000) ON CONFLICT DO NOTHING;
  INSERT INTO plays (user_id, post_id, played_on, listened_ms)
  VALUES (carla, p_pub, (now() AT TIME ZONE 'UTC')::date, 9000) ON CONFLICT DO NOTHING;
  ASSERT (SELECT play_count FROM post_stats WHERE post_id = p_pub) = 1, 'una por día';

  -- @usuario: una vez cada 30 días y el antiguo queda reservado
  UPDATE users SET username = 'ana_m' WHERE id = ana;
  PERFORM pg_temp.expect_error(format('UPDATE users SET username = ''ana_x'' WHERE id = %L', ana), '30 días');
  PERFORM pg_temp.expect_error(format('UPDATE users SET username = ''ana'' WHERE id = %L', dani), 'reservado');

  -- Jerarquía de moderación (decisión 24)
  ASSERT can_moderate_user(adm, carla) AND NOT can_moderate_user(adm, dev) AND NOT can_moderate_user(adm, adm);
  ASSERT can_moderate_user(dev, adm) AND can_moderate_user(dev, carla);

  -- Auditoría inmutable que sobrevive a la purga del actor (hallazgo 1)
  INSERT INTO moderation_log (actor_id, actor_username, action, target_user_id, target_username)
  VALUES (adm, 'adm', 'suspend_user', carla, 'carla') RETURNING id INTO log_id;
  PERFORM pg_temp.expect_error(format('UPDATE moderation_log SET note = ''x'' WHERE id = %s', log_id), 'no se puede modificar');
  PERFORM pg_temp.expect_error(format('DELETE FROM moderation_log WHERE id = %s', log_id), 'no se puede borrar');
  DELETE FROM users WHERE id = adm;
  ASSERT (SELECT actor_id IS NULL AND actor_username = 'adm' FROM moderation_log WHERE id = log_id), 'purga del actor';

  -- Estado de cuenta coherente (hallazgo 6)
  PERFORM pg_temp.expect_error(format('UPDATE users SET status = ''deactivated'' WHERE id = %L', dani), 'check constraint');

  -- "Amigos cercanos" no se borra
  PERFORM pg_temp.expect_error(format('DELETE FROM audience_groups WHERE id = %L', cf_ana), 'no se puede borrar');

  -- Purga de una cuenta con contenido
  DELETE FROM users WHERE id = beto;
  ASSERT NOT EXISTS (SELECT 1 FROM posts WHERE author_id = beto);

  RAISE NOTICE 'OK: todas las reglas pasaron';
END $$;

ROLLBACK;
