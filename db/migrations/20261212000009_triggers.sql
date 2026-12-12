-- migrate:up
-- Integridad dentro de la BD (DISENO_BD.md §8)

-- ───────────── Usuarios ─────────────

-- Al crear un usuario: sus contadores y su grupo "Amigos cercanos"
CREATE FUNCTION users_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO user_stats (user_id) VALUES (NEW.id);
  INSERT INTO audience_groups (owner_id, name, is_close_friends)
  VALUES (NEW.id, 'Amigos cercanos', true);
  RETURN NULL;
END $$;
CREATE TRIGGER users_after_insert AFTER INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION users_after_insert();

-- Cambio de @usuario: máximo uno cada 30 días y el antiguo queda reservado 30 días
CREATE FUNCTION users_username_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.username IS NULL OR NEW.username IS NOT DISTINCT FROM OLD.username THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM username_reservations
             WHERE username = NEW.username AND user_id <> NEW.id AND reserved_until > now()) THEN
    RAISE EXCEPTION 'El nombre de usuario % está reservado', NEW.username
      USING ERRCODE = 'unique_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.username IS NOT NULL THEN
    IF OLD.username_changed_at > now() - interval '30 days' THEN
      RAISE EXCEPTION 'Solo puedes cambiar tu nombre de usuario una vez cada 30 días'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.username_changed_at := now();
    INSERT INTO username_reservations (username, user_id, reserved_until)
    VALUES (OLD.username, NEW.id, now() + interval '30 days')
    ON CONFLICT (username) DO UPDATE
      SET user_id = EXCLUDED.user_id, reserved_until = EXCLUDED.reserved_until;
  END IF;
  -- Si recupera un nombre que tenía reservado, la reserva ya no hace falta
  DELETE FROM username_reservations WHERE username = NEW.username AND user_id = NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER users_username_rules BEFORE INSERT OR UPDATE OF username ON users
  FOR EACH ROW EXECUTE FUNCTION users_username_rules();

-- Cambios de privacidad o de estado de la cuenta
CREATE FUNCTION users_after_privacy_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Privado → público: se aceptan las solicitudes pendientes
  IF OLD.is_private AND NOT NEW.is_private THEN
    UPDATE follows SET status = 'accepted', accepted_at = now()
    WHERE followee_id = NEW.id AND status = 'pending';
  END IF;
  -- Público → privado: fuera de las listas "incluir" quien no sigue (hallazgo 4)
  IF NOT OLD.is_private AND NEW.is_private THEN
    DELETE FROM post_audience pa
    USING posts p
    WHERE pa.post_id = p.id AND p.author_id = NEW.id AND p.audience_mode = 'include'
      AND NOT is_follower(pa.user_id, NEW.id);
  END IF;
  -- Recalcular qué posts son descubribles
  UPDATE posts SET is_discoverable =
      (visibility = 'public' AND hidden_at IS NULL AND deleted_at IS NULL
       AND NEW.status = 'active' AND NOT NEW.is_private)
  WHERE author_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER users_after_privacy_change AFTER UPDATE OF is_private, status ON users
  FOR EACH ROW
  WHEN (OLD.is_private IS DISTINCT FROM NEW.is_private OR OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION users_after_privacy_change();

-- Fotos reemplazadas o de usuarios purgados → cola de borrado (hallazgo 15)
CREATE FUNCTION queue_storage_deletion(p_path text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO storage_deletions (path)
  SELECT p_path WHERE p_path IS NOT NULL AND p_path !~ '^https?://'
  ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION users_storage_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM queue_storage_deletion(OLD.avatar_path);
    PERFORM queue_storage_deletion(OLD.banner_path);
  ELSE
    IF OLD.avatar_path IS DISTINCT FROM NEW.avatar_path THEN PERFORM queue_storage_deletion(OLD.avatar_path); END IF;
    IF OLD.banner_path IS DISTINCT FROM NEW.banner_path THEN PERFORM queue_storage_deletion(OLD.banner_path); END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER users_storage_cleanup AFTER UPDATE OF avatar_path, banner_path OR DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION users_storage_cleanup();

-- ───────────── Follows ─────────────

-- El estado inicial lo decide la BD: aceptado si el perfil es público
CREATE FUNCTION follows_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target users%ROWTYPE;
BEGIN
  SELECT * INTO target FROM users WHERE id = NEW.followee_id;
  IF target.status <> 'active' THEN
    RAISE EXCEPTION 'No se puede seguir a esta cuenta' USING ERRCODE = 'check_violation';
  END IF;
  IF target.is_private THEN
    NEW.status := 'pending';  NEW.accepted_at := NULL;
  ELSE
    NEW.status := 'accepted'; NEW.accepted_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER follows_before_insert BEFORE INSERT ON follows
  FOR EACH ROW EXECUTE FUNCTION follows_before_insert();

-- Contadores de seguidores y seguidos (solo aceptados) + cola de recomendaciones
CREATE FUNCTION follows_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  delta int := 0;
  r follows%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    r := NEW; delta := CASE WHEN NEW.status = 'accepted' THEN 1 ELSE 0 END;
  ELSIF TG_OP = 'DELETE' THEN
    r := OLD; delta := CASE WHEN OLD.status = 'accepted' THEN -1 ELSE 0 END;
  ELSE
    r := NEW;
    delta := (CASE WHEN NEW.status = 'accepted' THEN 1 ELSE 0 END)
           - (CASE WHEN OLD.status = 'accepted' THEN 1 ELSE 0 END);
  END IF;
  IF delta <> 0 THEN
    UPDATE user_stats SET follower_count  = follower_count  + delta WHERE user_id = r.followee_id;
    UPDATE user_stats SET following_count = following_count + delta WHERE user_id = r.follower_id;
  END IF;
  INSERT INTO reco_queue (user_id)
  SELECT u FROM unnest(ARRAY[r.follower_id, r.followee_id]) u
  WHERE EXISTS (SELECT 1 FROM users WHERE id = u)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER follows_after_change AFTER INSERT OR UPDATE OF status OR DELETE ON follows
  FOR EACH ROW EXECUTE FUNCTION follows_after_change();

-- Al dejar de seguir: fuera de los grupos del seguido y de sus listas "incluir" si es privado
CREATE FUNCTION follows_after_delete_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM audience_group_members m
  USING audience_groups g
  WHERE m.group_id = g.id AND g.owner_id = OLD.followee_id AND m.member_id = OLD.follower_id;

  DELETE FROM post_audience pa
  USING posts p, users u
  WHERE pa.post_id = p.id AND p.author_id = OLD.followee_id AND pa.user_id = OLD.follower_id
    AND p.audience_mode = 'include' AND u.id = p.author_id AND u.is_private;
  RETURN NULL;
END $$;
CREATE TRIGGER follows_after_delete_cleanup AFTER DELETE ON follows
  FOR EACH ROW EXECUTE FUNCTION follows_after_delete_cleanup();

-- ───────────── Grupos de audiencia ─────────────

-- Solo se añaden seguidores aceptados del dueño
CREATE FUNCTION audience_group_members_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM audience_groups g
    WHERE g.id = NEW.group_id AND is_follower(NEW.member_id, g.owner_id)) THEN
    RAISE EXCEPTION 'Solo puedes añadir a un grupo a personas que te siguen'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER audience_group_members_check BEFORE INSERT ON audience_group_members
  FOR EACH ROW EXECUTE FUNCTION audience_group_members_check();

-- "Amigos cercanos" no se puede borrar (salvo al purgar al dueño)
CREATE FUNCTION audience_groups_protect_close_friends() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.is_close_friends AND EXISTS (SELECT 1 FROM users WHERE id = OLD.owner_id) THEN
    RAISE EXCEPTION 'El grupo "Amigos cercanos" no se puede borrar' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER audience_groups_protect_close_friends BEFORE DELETE ON audience_groups
  FOR EACH ROW EXECUTE FUNCTION audience_groups_protect_close_friends();

-- ───────────── Posts ─────────────

-- Validaciones, campos que no se pueden cambiar e is_discoverable
CREATE FUNCTION posts_before_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE author users%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.visibility = 'group' AND NOT EXISTS (
        SELECT 1 FROM audience_groups WHERE id = NEW.audience_group_id AND owner_id = NEW.author_id) THEN
      RAISE EXCEPTION 'El grupo no existe o no es tuyo' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF NEW.author_id <> OLD.author_id OR NEW.song_id <> OLD.song_id
       OR NEW.track_id IS DISTINCT FROM OLD.track_id AND NEW.track_id IS NOT NULL
       OR NEW.image_path IS DISTINCT FROM OLD.image_path THEN
      RAISE EXCEPTION 'Solo se pueden editar el texto y la visibilidad de una publicación'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.visibility = 'group' AND NEW.audience_group_id IS DISTINCT FROM OLD.audience_group_id
       AND NOT EXISTS (SELECT 1 FROM audience_groups
                       WHERE id = NEW.audience_group_id AND owner_id = NEW.author_id) THEN
      RAISE EXCEPTION 'El grupo no existe o no es tuyo' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  SELECT * INTO author FROM users WHERE id = NEW.author_id;
  NEW.is_discoverable := NEW.visibility = 'public' AND NEW.hidden_at IS NULL
    AND NEW.deleted_at IS NULL AND author.status = 'active' AND NOT author.is_private;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_before_write BEFORE INSERT OR UPDATE ON posts
  FOR EACH ROW EXECUTE FUNCTION posts_before_write();

-- Contadores: post_stats, post_count del autor y contadores públicos (hallazgo 12)
CREATE FUNCTION posts_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  disc_delta int;
  live_delta int;
  r posts%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO post_stats (post_id) VALUES (NEW.id);
    r := NEW;
    disc_delta := NEW.is_discoverable::int;
    live_delta := (NEW.deleted_at IS NULL)::int;
  ELSIF TG_OP = 'DELETE' THEN
    r := OLD;
    disc_delta := -OLD.is_discoverable::int;
    live_delta := -(OLD.deleted_at IS NULL)::int;
    PERFORM queue_storage_deletion(OLD.image_path);
  ELSE
    r := NEW;
    disc_delta := NEW.is_discoverable::int - OLD.is_discoverable::int;
    live_delta := (NEW.deleted_at IS NULL)::int - (OLD.deleted_at IS NULL)::int;
  END IF;

  IF live_delta <> 0 THEN
    UPDATE user_stats SET post_count = post_count + live_delta WHERE user_id = r.author_id;
  END IF;
  IF disc_delta <> 0 THEN
    UPDATE songs SET public_post_count = public_post_count + disc_delta WHERE id = r.song_id;
    UPDATE artists a SET public_post_count = a.public_post_count + disc_delta
    FROM song_artists sa WHERE sa.song_id = r.song_id AND sa.artist_id = a.id;
    UPDATE hashtags h SET public_post_count = h.public_post_count + disc_delta
    FROM post_hashtags ph WHERE ph.post_id = r.id AND ph.hashtag_id = h.id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER posts_after_change AFTER INSERT OR UPDATE OR DELETE ON posts
  FOR EACH ROW EXECUTE FUNCTION posts_after_change();

-- Hashtags añadidos o quitados al editar un post descubrible
CREATE FUNCTION post_hashtags_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r post_hashtags%ROWTYPE; delta int;
BEGIN
  IF TG_OP = 'INSERT' THEN r := NEW; delta := 1; ELSE r := OLD; delta := -1; END IF;
  UPDATE hashtags h SET public_post_count = h.public_post_count + delta
  WHERE h.id = r.hashtag_id
    AND EXISTS (SELECT 1 FROM posts p WHERE p.id = r.post_id AND p.is_discoverable);
  RETURN NULL;
END $$;
CREATE TRIGGER post_hashtags_after_change AFTER INSERT OR DELETE ON post_hashtags
  FOR EACH ROW EXECUTE FUNCTION post_hashtags_after_change();

-- Lista personalizada: en perfiles privados solo seguidores (hallazgo 4)
CREATE FUNCTION post_audience_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE author users%ROWTYPE;
BEGIN
  SELECT u.* INTO author FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = NEW.post_id;
  IF NEW.user_id = author.id THEN
    RAISE EXCEPTION 'No puedes añadirte a tu propia lista' USING ERRCODE = 'check_violation';
  END IF;
  IF author.is_private AND NOT is_follower(NEW.user_id, author.id) THEN
    RAISE EXCEPTION 'Con perfil privado solo puedes elegir a personas que te siguen'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER post_audience_check BEFORE INSERT ON post_audience
  FOR EACH ROW EXECUTE FUNCTION post_audience_check();

-- ───────────── Interacciones ─────────────

CREATE FUNCTION enqueue_reco(p_user uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO reco_queue (user_id)
  SELECT p_user WHERE EXISTS (SELECT 1 FROM users WHERE id = p_user)
  ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION likes_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET like_count = like_count + 1 WHERE post_id = NEW.post_id;
    PERFORM enqueue_reco(NEW.user_id);
  ELSE
    UPDATE post_stats SET like_count = like_count - 1 WHERE post_id = OLD.post_id;
    PERFORM enqueue_reco(OLD.user_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER likes_after_change AFTER INSERT OR DELETE ON likes
  FOR EACH ROW EXECUTE FUNCTION likes_after_change();

CREATE FUNCTION saves_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET save_count = save_count + 1 WHERE post_id = NEW.post_id;
    PERFORM enqueue_reco(NEW.user_id);
  ELSE
    UPDATE post_stats SET save_count = save_count - 1 WHERE post_id = OLD.post_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER saves_after_change AFTER INSERT OR DELETE ON saves
  FOR EACH ROW EXECUTE FUNCTION saves_after_change();

-- Reproducciones: solo suman, nunca restan (hallazgo 10)
CREATE FUNCTION plays_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE post_stats SET play_count = play_count + 1 WHERE post_id = NEW.post_id;
  PERFORM enqueue_reco(NEW.user_id);
  RETURN NULL;
END $$;
CREATE TRIGGER plays_after_insert AFTER INSERT ON plays
  FOR EACH ROW EXECUTE FUNCTION plays_after_insert();

CREATE FUNCTION favorite_genres_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM enqueue_reco(COALESCE(NEW.user_id, OLD.user_id));
  RETURN NULL;
END $$;
CREATE TRIGGER favorite_genres_after_change AFTER INSERT OR DELETE ON user_favorite_genres
  FOR EACH ROW EXECUTE FUNCTION favorite_genres_after_change();

-- ───────────── Moderación ─────────────

CREATE FUNCTION reports_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF num_nonnulls(NEW.target_post_id, NEW.target_user_id) <> 1 THEN
    RAISE EXCEPTION 'Un reporte debe tener exactamente un objetivo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reports_before_insert BEFORE INSERT ON reports
  FOR EACH ROW EXECUTE FUNCTION reports_before_insert();

-- Auditoría inmutable. Única excepción: la BD pone en NULL una FK al purgar (hallazgo 1)
CREATE FUNCTION moderation_log_protect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'La auditoría de moderación no se puede borrar' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.id = OLD.id AND NEW.actor_username = OLD.actor_username AND NEW.action = OLD.action
     AND NEW.target_username IS NOT DISTINCT FROM OLD.target_username
     AND NEW.note IS NOT DISTINCT FROM OLD.note AND NEW.created_at = OLD.created_at
     AND (NEW.actor_id       IS NOT DISTINCT FROM OLD.actor_id       OR NEW.actor_id       IS NULL)
     AND (NEW.target_post_id IS NOT DISTINCT FROM OLD.target_post_id OR NEW.target_post_id IS NULL)
     AND (NEW.target_user_id IS NOT DISTINCT FROM OLD.target_user_id OR NEW.target_user_id IS NULL)
     AND (NEW.report_id      IS NOT DISTINCT FROM OLD.report_id      OR NEW.report_id      IS NULL) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'La auditoría de moderación no se puede modificar' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER moderation_log_protect BEFORE UPDATE OR DELETE ON moderation_log
  FOR EACH ROW EXECUTE FUNCTION moderation_log_protect();

-- migrate:down
DROP TRIGGER moderation_log_protect ON moderation_log;
DROP TRIGGER reports_before_insert ON reports;
DROP TRIGGER favorite_genres_after_change ON user_favorite_genres;
DROP TRIGGER plays_after_insert ON plays;
DROP TRIGGER saves_after_change ON saves;
DROP TRIGGER likes_after_change ON likes;
DROP TRIGGER post_audience_check ON post_audience;
DROP TRIGGER post_hashtags_after_change ON post_hashtags;
DROP TRIGGER posts_after_change ON posts;
DROP TRIGGER posts_before_write ON posts;
DROP TRIGGER audience_groups_protect_close_friends ON audience_groups;
DROP TRIGGER audience_group_members_check ON audience_group_members;
DROP TRIGGER follows_after_delete_cleanup ON follows;
DROP TRIGGER follows_after_change ON follows;
DROP TRIGGER follows_before_insert ON follows;
DROP TRIGGER users_storage_cleanup ON users;
DROP TRIGGER users_after_privacy_change ON users;
DROP TRIGGER users_username_rules ON users;
DROP TRIGGER users_after_insert ON users;
DROP FUNCTION moderation_log_protect(), reports_before_insert(), favorite_genres_after_change(),
  plays_after_insert(), saves_after_change(), likes_after_change(), enqueue_reco(uuid),
  post_audience_check(), post_hashtags_after_change(), posts_after_change(), posts_before_write(),
  audience_groups_protect_close_friends(), audience_group_members_check(),
  follows_after_delete_cleanup(), follows_after_change(), follows_before_insert(),
  users_storage_cleanup(), queue_storage_deletion(text), users_after_privacy_change(),
  users_username_rules(), users_after_insert();
