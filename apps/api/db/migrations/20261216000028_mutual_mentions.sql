-- migrate:up
-- Menciones solo entre personas que se siguen mutuamente (las dos con el
-- seguimiento aceptado), en publicaciones y ahora también en comentarios.
-- La API ya solo enlaza a quien cumple la regla; la BD lo vuelve a exigir.

-- ¿Se siguen las dos personas (seguimiento aceptado en ambos sentidos)?
CREATE FUNCTION are_mutuals(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM follows WHERE follower_id = a AND followee_id = b AND status = 'accepted')
     AND EXISTS (SELECT 1 FROM follows WHERE follower_id = b AND followee_id = a AND status = 'accepted')
$$;

-- IF por tabla: cada rama solo toca columnas que existen en esa tabla
CREATE FUNCTION mentions_require_mutuals() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE autor uuid;
BEGIN
  IF TG_TABLE_NAME = 'post_mentions' THEN
    SELECT author_id INTO autor FROM posts WHERE id = NEW.post_id;
  ELSE
    SELECT author_id INTO autor FROM comments WHERE id = NEW.comment_id;
  END IF;
  IF autor IS NULL OR autor = NEW.mentioned_user_id OR NOT are_mutuals(autor, NEW.mentioned_user_id) THEN
    RAISE EXCEPTION 'Solo puedes mencionar a personas que te siguen y a las que sigues' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER post_mentions_mutuals BEFORE INSERT ON post_mentions
  FOR EACH ROW EXECUTE FUNCTION mentions_require_mutuals();

-- Menciones en comentarios: enlazadas por id y posición, como en los posts
CREATE TABLE comment_mentions (
  comment_id        uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  start_offset      smallint NOT NULL CHECK (start_offset >= 0),
  length            smallint NOT NULL CHECK (length > 1),
  mentioned_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, start_offset)
);
CREATE INDEX comment_mentions_user ON comment_mentions (mentioned_user_id);
CREATE TRIGGER comment_mentions_mutuals BEFORE INSERT ON comment_mentions
  FOR EACH ROW EXECUTE FUNCTION mentions_require_mutuals();

-- Avisos: una mención en un comentario lleva también el comentario
ALTER TABLE notifications DROP CONSTRAINT notifications_check2;
ALTER TABLE notifications ADD CONSTRAINT notifications_comment_check
  CHECK ((kind <> 'comment' OR comment_id IS NOT NULL) AND (comment_id IS NULL OR kind IN ('comment', 'mention')));
-- Una sola por publicación para me gusta y guardados; las menciones se separan
-- (en el post, una por autor; en comentarios, una por comentario)
DROP INDEX notifications_once_per_post;
CREATE UNIQUE INDEX notifications_once_per_post ON notifications (user_id, actor_id, kind, post_id) WHERE kind IN ('like', 'save');
CREATE UNIQUE INDEX notifications_once_post_mention ON notifications (user_id, actor_id, post_id) WHERE kind = 'mention' AND comment_id IS NULL;
CREATE UNIQUE INDEX notifications_once_comment_mention ON notifications (user_id, comment_id) WHERE kind = 'mention' AND comment_id IS NOT NULL;

-- Aviso «te mencionó en un comentario», solo si quien es mencionado puede ver el post
CREATE FUNCTION comment_mentions_notify() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c comments%ROWTYPE;
BEGIN
  SELECT * INTO c FROM comments WHERE id = NEW.comment_id;
  IF can_view_post(NEW.mentioned_user_id, c.post_id) THEN
    PERFORM notify(NEW.mentioned_user_id, c.author_id, 'mention', c.post_id, c.id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER comment_mentions_notify AFTER INSERT ON comment_mentions
  FOR EACH ROW EXECUTE FUNCTION comment_mentions_notify();

-- migrate:down
DROP TRIGGER comment_mentions_notify ON comment_mentions;
DROP FUNCTION comment_mentions_notify();
DELETE FROM notifications WHERE kind = 'mention' AND comment_id IS NOT NULL;
DROP INDEX notifications_once_comment_mention;
DROP INDEX notifications_once_post_mention;
DROP INDEX notifications_once_per_post;
CREATE UNIQUE INDEX notifications_once_per_post ON notifications (user_id, actor_id, kind, post_id) WHERE kind IN ('like', 'save', 'mention');
ALTER TABLE notifications DROP CONSTRAINT notifications_comment_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_check2 CHECK ((kind = 'comment') = (comment_id IS NOT NULL));
DROP TABLE comment_mentions;
DROP TRIGGER post_mentions_mutuals ON post_mentions;
DROP FUNCTION mentions_require_mutuals();
DROP FUNCTION are_mutuals(uuid, uuid);
