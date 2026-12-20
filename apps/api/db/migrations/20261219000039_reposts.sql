-- migrate:up
-- Reposts: compartir la publicación de otra persona en tu perfil (pestaña
-- «Reposts»). Reglas en la BD:
--  - solo publicaciones descubribles (públicas, sin ocultar ni borrar, de una
--    cuenta activa y pública) y nunca las propias: un repost no puede sacar a la
--    luz algo de seguidores, de «Solo yo» o de una cuenta privada;
--  - una cuenta suspendida no puede compartir (assert_active_actor);
--  - quien ve la pestaña solo ve los reposts cuyos posts PUEDE ver
--    (can_view_post al listar), y si el post deja de ser visible, desaparece.
ALTER TYPE notification_kind ADD VALUE 'repost';

CREATE TABLE reposts (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id    uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, post_id)
);
-- Pestaña del perfil (lo más reciente primero, con cursor) y borrados en cascada del post
CREATE INDEX reposts_profile ON reposts (user_id, created_at DESC, post_id DESC);
CREATE INDEX reposts_post ON reposts (post_id);

ALTER TABLE post_stats ADD COLUMN repost_count int NOT NULL DEFAULT 0 CHECK (repost_count >= 0);

CREATE FUNCTION reposts_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM posts p
    WHERE p.id = NEW.post_id AND p.is_discoverable AND p.author_id <> NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Solo puedes compartir publicaciones públicas de otras personas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reposts_rules BEFORE INSERT ON reposts FOR EACH ROW EXECUTE FUNCTION reposts_rules();
CREATE TRIGGER reposts_active_actor BEFORE INSERT ON reposts FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- Contador (con la guarda de cascadas: el post puede haberse ido ya en la misma sentencia)
CREATE FUNCTION reposts_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET repost_count = repost_count + 1 WHERE post_id = NEW.post_id;
    PERFORM enqueue_reco(NEW.user_id);
  ELSE
    UPDATE post_stats SET repost_count = greatest(repost_count - 1, 0)
    WHERE post_id = OLD.post_id AND EXISTS (SELECT 1 FROM posts WHERE id = OLD.post_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER reposts_after_change AFTER INSERT OR DELETE ON reposts FOR EACH ROW EXECUTE FUNCTION reposts_after_change();

-- Aviso a la autora; al quitar el repost, el aviso desaparece
CREATE FUNCTION reposts_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM notify((SELECT author_id FROM posts WHERE id = NEW.post_id), NEW.user_id, 'repost', NEW.post_id, NULL);
  ELSE
    DELETE FROM notifications WHERE actor_id = OLD.user_id AND post_id = OLD.post_id AND kind::text = 'repost';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER reposts_notify AFTER INSERT OR DELETE ON reposts FOR EACH ROW EXECUTE FUNCTION reposts_notify();

-- Los avisos de repost llevan post. El índice que evita duplicados va en la
-- migración siguiente: un valor nuevo de un enum no se puede usar en esta.
ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1
  CHECK ((kind::text IN ('like', 'save', 'comment', 'mention', 'comment_like', 'repost')) = (post_id IS NOT NULL));

-- migrate:down
DELETE FROM notifications WHERE kind::text = 'repost';
ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1
  CHECK ((kind::text IN ('like', 'save', 'comment', 'mention', 'comment_like')) = (post_id IS NOT NULL));
DROP TABLE reposts;
DROP FUNCTION reposts_notify();
DROP FUNCTION reposts_after_change();
DROP FUNCTION reposts_rules();
ALTER TABLE post_stats DROP COLUMN repost_count;
-- (el valor 'repost' del enum se queda: Postgres no permite quitar valores de un enum)
