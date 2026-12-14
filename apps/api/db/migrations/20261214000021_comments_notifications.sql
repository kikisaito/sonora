-- migrate:up
-- Comentarios en las publicaciones y notificaciones (seguidores, me gusta,
-- guardados, comentarios y menciones). Dueños: módulos comments y notifications.

-- ───────────── Comentarios ─────────────
CREATE TABLE comments (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  post_id    uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Lista de un post en orden de llegada (cursor por fecha e id)
CREATE INDEX comments_post ON comments (post_id, created_at, id);
-- Borrado en cascada de una cuenta y exportación de mis datos
CREATE INDEX comments_author ON comments (author_id, created_at DESC);

ALTER TABLE post_stats ADD COLUMN comment_count int NOT NULL DEFAULT 0 CHECK (comment_count >= 0);

-- Solo comenta quien puede ver el post (la privacidad se decide en la BD)
CREATE FUNCTION comments_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT can_view_post(NEW.author_id, NEW.post_id) THEN
    RAISE EXCEPTION 'Publicación no encontrada' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM posts WHERE id = NEW.post_id AND (deleted_at IS NOT NULL OR hidden_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'No se puede comentar esta publicación' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comments_before_insert BEFORE INSERT ON comments
  FOR EACH ROW EXECUTE FUNCTION comments_before_insert();
-- assert_active_actor busca al autor en user_id; en comments es author_id
CREATE OR REPLACE FUNCTION assert_active_actor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid;
BEGIN
  -- IF por tabla: cada rama solo toca columnas que existen en esa tabla
  IF TG_TABLE_NAME = 'posts' THEN actor := NEW.author_id;
  ELSIF TG_TABLE_NAME = 'comments' THEN actor := NEW.author_id;
  ELSIF TG_TABLE_NAME = 'follows' THEN actor := NEW.follower_id;
  ELSIF TG_TABLE_NAME = 'reports' THEN actor := NEW.reporter_id;
  ELSE actor := NEW.user_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = actor AND status = 'active') THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comments_active_actor BEFORE INSERT ON comments
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

CREATE FUNCTION comments_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET comment_count = comment_count + 1 WHERE post_id = NEW.post_id;
  ELSE
    UPDATE post_stats SET comment_count = greatest(comment_count - 1, 0) WHERE post_id = OLD.post_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER comments_after_change AFTER INSERT OR DELETE ON comments
  FOR EACH ROW EXECUTE FUNCTION comments_after_change();

-- ───────────── Notificaciones ─────────────
CREATE TYPE notification_kind AS ENUM ('follow', 'follow_request', 'follow_accepted', 'like', 'save', 'comment', 'mention');

CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- quien la recibe
  actor_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- quien hizo la acción
  kind       notification_kind NOT NULL,
  post_id    uuid REFERENCES posts(id) ON DELETE CASCADE,
  comment_id uuid REFERENCES comments(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at    timestamptz,
  CHECK (user_id <> actor_id),
  CHECK ((kind IN ('like', 'save', 'comment', 'mention')) = (post_id IS NOT NULL)),
  CHECK ((kind = 'comment') = (comment_id IS NOT NULL))
);
-- Bandeja: lo más reciente primero, con cursor
CREATE INDEX notifications_inbox ON notifications (user_id, created_at DESC, id DESC);
-- Contador de no leídas (parcial: solo las no leídas)
CREATE INDEX notifications_unread ON notifications (user_id) WHERE read_at IS NULL;
-- Borrados en cascada sin recorrer la tabla
CREATE INDEX notifications_actor ON notifications (actor_id);
CREATE INDEX notifications_post ON notifications (post_id) WHERE post_id IS NOT NULL;
CREATE INDEX notifications_comment ON notifications (comment_id) WHERE comment_id IS NOT NULL;
-- Sin duplicados: dar y quitar me gusta varias veces deja una sola notificación
CREATE UNIQUE INDEX notifications_once_per_post ON notifications (user_id, actor_id, kind, post_id) WHERE kind IN ('like', 'save', 'mention');
CREATE UNIQUE INDEX notifications_once_follow ON notifications (user_id, actor_id, kind) WHERE kind IN ('follow', 'follow_request', 'follow_accepted');

-- Crea una notificación (nunca a uno mismo; sin duplicados)
CREATE FUNCTION notify(p_user uuid, p_actor uuid, p_kind notification_kind, p_post uuid, p_comment uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_user IS NULL OR p_user = p_actor THEN RETURN; END IF;
  INSERT INTO notifications (user_id, actor_id, kind, post_id, comment_id)
  VALUES (p_user, p_actor, p_kind, p_post, p_comment)
  ON CONFLICT DO NOTHING;
END $$;

-- Me gusta y guardados: al autor del post. Al quitarlos, la notificación desaparece.
CREATE FUNCTION notify_post_interaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k notification_kind := CASE TG_TABLE_NAME WHEN 'likes' THEN 'like'::notification_kind ELSE 'save'::notification_kind END;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM notify((SELECT author_id FROM posts WHERE id = NEW.post_id), NEW.user_id, k, NEW.post_id, NULL);
  ELSE
    DELETE FROM notifications WHERE actor_id = OLD.user_id AND post_id = OLD.post_id AND kind = k;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER likes_notify AFTER INSERT OR DELETE ON likes FOR EACH ROW EXECUTE FUNCTION notify_post_interaction();
CREATE TRIGGER saves_notify AFTER INSERT OR DELETE ON saves FOR EACH ROW EXECUTE FUNCTION notify_post_interaction();

-- Comentarios: al autor del post
CREATE FUNCTION comments_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM notify((SELECT author_id FROM posts WHERE id = NEW.post_id), NEW.author_id, 'comment', NEW.post_id, NEW.id);
  RETURN NULL;
END $$;
CREATE TRIGGER comments_notify AFTER INSERT ON comments FOR EACH ROW EXECUTE FUNCTION comments_notify();

-- Menciones en un post: solo si la persona mencionada puede ver ese post
CREATE FUNCTION post_mentions_notify() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE autor uuid;
BEGIN
  SELECT author_id INTO autor FROM posts WHERE id = NEW.post_id;
  IF can_view_post(NEW.mentioned_user_id, NEW.post_id) THEN
    PERFORM notify(NEW.mentioned_user_id, autor, 'mention', NEW.post_id, NULL);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER post_mentions_notify AFTER INSERT ON post_mentions FOR EACH ROW EXECUTE FUNCTION post_mentions_notify();

-- Seguidores: nuevo seguidor, solicitud (perfil privado) y solicitud aceptada
CREATE FUNCTION follows_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM notify(NEW.followee_id, NEW.follower_id, CASE WHEN NEW.status = 'accepted' THEN 'follow'::notification_kind ELSE 'follow_request'::notification_kind END, NULL, NULL);
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      DELETE FROM notifications WHERE user_id = NEW.followee_id AND actor_id = NEW.follower_id AND kind = 'follow_request';
      PERFORM notify(NEW.followee_id, NEW.follower_id, 'follow', NULL, NULL);
      PERFORM notify(NEW.follower_id, NEW.followee_id, 'follow_accepted', NULL, NULL);
    END IF;
  ELSE
    DELETE FROM notifications
     WHERE (user_id = OLD.followee_id AND actor_id = OLD.follower_id AND kind IN ('follow', 'follow_request'))
        OR (user_id = OLD.follower_id AND actor_id = OLD.followee_id AND kind = 'follow_accepted');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER follows_notify AFTER INSERT OR UPDATE OF status OR DELETE ON follows FOR EACH ROW EXECUTE FUNCTION follows_notify();

-- migrate:down
DROP TRIGGER follows_notify ON follows;
DROP FUNCTION follows_notify();
DROP TRIGGER post_mentions_notify ON post_mentions;
DROP FUNCTION post_mentions_notify();
DROP TRIGGER comments_notify ON comments;
DROP FUNCTION comments_notify();
DROP TRIGGER saves_notify ON saves;
DROP TRIGGER likes_notify ON likes;
DROP FUNCTION notify_post_interaction();
DROP FUNCTION notify(uuid, uuid, notification_kind, uuid, uuid);
DROP TABLE notifications;
DROP TYPE notification_kind;
DROP TRIGGER comments_after_change ON comments;
DROP FUNCTION comments_after_change();
DROP TRIGGER comments_active_actor ON comments;
DROP TRIGGER comments_before_insert ON comments;
DROP FUNCTION comments_before_insert();
ALTER TABLE post_stats DROP COLUMN comment_count;
DROP TABLE comments;
CREATE OR REPLACE FUNCTION assert_active_actor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid;
BEGIN
  IF TG_TABLE_NAME = 'posts' THEN actor := NEW.author_id;
  ELSIF TG_TABLE_NAME = 'follows' THEN actor := NEW.follower_id;
  ELSIF TG_TABLE_NAME = 'reports' THEN actor := NEW.reporter_id;
  ELSE actor := NEW.user_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = actor AND status = 'active') THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
