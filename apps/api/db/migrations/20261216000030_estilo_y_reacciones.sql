-- migrate:up
-- Sonora v3: tipografías a elegir, enlaces cortos, «me gusta» en comentarios
-- (una nota musical), insignias como sticker y el fondo del perfil.

-- ── Tipografías (catálogo en src/server/core/fonts.ts; 'sonora' = la de siempre)
CREATE FUNCTION is_font(f text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT f IN ('sonora', 'revista', 'poster', 'clasica', 'manuscrita', 'maquina', 'redonda', 'artistica')
$$;
ALTER TABLE posts         ADD COLUMN text_font text NOT NULL DEFAULT 'sonora' CHECK (is_font(text_font));
ALTER TABLE profile_tiles ADD COLUMN font      text NOT NULL DEFAULT 'sonora' CHECK (is_font(font));
ALTER TABLE users         ADD COLUMN name_font text NOT NULL DEFAULT 'sonora' CHECK (is_font(name_font));

-- ── Enlaces cortos: /p/<10 caracteres> en lugar del uuid. Aleatorios (no se
-- pueden adivinar ni recorrer en orden); ~59 bits de azar de gen_random_uuid.
CREATE FUNCTION gen_short_id() RETURNS text LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  abc constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  b bytea := uuid_send(gen_random_uuid());
  out text := '';
  i int;
BEGIN
  -- Bytes 0-5 y 9-12: los 6 y 8 llevan los bits fijos de versión y variante
  FOREACH i IN ARRAY ARRAY[0, 1, 2, 3, 4, 5, 9, 10, 11, 12] LOOP
    out := out || substr(abc, get_byte(b, i) % 62 + 1, 1);
  END LOOP;
  RETURN out;
END $$;
ALTER TABLE posts ADD COLUMN short_id text NOT NULL DEFAULT gen_short_id() CHECK (short_id ~ '^[0-9A-Za-z]{10}$');
CREATE UNIQUE INDEX posts_short_id ON posts (short_id);

-- ── Insignia como sticker: solo una que la persona tenga (lo comprueba la API
-- con el módulo badges); se guarda también la chapa con que se mostraba.
ALTER TABLE posts
  ADD COLUMN sticker_badge     text CHECK (sticker_badge ~ '^[a-z0-9_-]{1,40}$'),
  ADD COLUMN sticker_badge_art text CHECK (sticker_badge_art ~ '^[a-z0-9_-]{1,40}$'),
  ADD CONSTRAINT posts_one_sticker CHECK (sticker IS NULL OR sticker_badge IS NULL),
  ADD CONSTRAINT posts_badge_art CHECK ((sticker_badge IS NULL) = (sticker_badge_art IS NULL));

-- ── «Me gusta» en comentarios (una nota musical). Dueño: comments.
ALTER TYPE notification_kind ADD VALUE IF NOT EXISTS 'comment_like';
CREATE TABLE comment_likes (
  comment_id uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX comment_likes_user ON comment_likes (user_id, created_at DESC);
ALTER TABLE comments ADD COLUMN like_count int NOT NULL DEFAULT 0 CHECK (like_count >= 0);

CREATE TRIGGER comment_likes_active_actor BEFORE INSERT ON comment_likes
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- Solo da «me gusta» quien puede ver la publicación del comentario
CREATE FUNCTION comment_likes_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM comments c WHERE c.id = NEW.comment_id AND can_view_post(NEW.user_id, c.post_id)) THEN
    RAISE EXCEPTION 'Comentario no encontrado' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comment_likes_check BEFORE INSERT ON comment_likes
  FOR EACH ROW EXECUTE FUNCTION comment_likes_check();

-- Contador y aviso al autor del comentario (al quitarlo, el aviso desaparece).
-- kind::text: el valor nuevo del enum no puede usarse como literal en esta transacción.
ALTER TABLE notifications DROP CONSTRAINT notifications_comment_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_comment_check
  CHECK ((kind <> 'comment' OR comment_id IS NOT NULL) AND (comment_id IS NULL OR kind::text IN ('comment', 'mention', 'comment_like')));
ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1
  CHECK ((kind::text IN ('like', 'save', 'comment', 'mention', 'comment_like')) = (post_id IS NOT NULL));
-- Sin índice único propio: la clave de comment_likes ya impide dos avisos (al quitarlo se borra)

CREATE FUNCTION comment_likes_after() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c comments%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE comments SET like_count = like_count + 1 WHERE id = NEW.comment_id RETURNING * INTO c;
    PERFORM notify(c.author_id, NEW.user_id, 'comment_like', c.post_id, c.id);
  ELSE
    UPDATE comments SET like_count = greatest(like_count - 1, 0) WHERE id = OLD.comment_id;
    DELETE FROM notifications WHERE actor_id = OLD.user_id AND comment_id = OLD.comment_id AND kind::text = 'comment_like';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER comment_likes_after AFTER INSERT OR DELETE ON comment_likes
  FOR EACH ROW EXECUTE FUNCTION comment_likes_after();

-- ── Fondo del perfil (detrás de la tarjeta): degradado, foto, vídeo o GIF
-- difuminados. Dueño: space. La foto o el vídeo son archivos de space_media.
CREATE FUNCTION are_hex_colors(cs text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(bool_and(c ~ '^#[0-9a-f]{6}$'), false) FROM unnest(cs) c
$$;
CREATE TABLE profile_backdrop (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('gradient', 'media', 'gif')),
  colors     text[] CHECK (colors IS NULL OR (array_length(colors, 1) BETWEEN 2 AND 3 AND are_hex_colors(colors))),
  angle      smallint NOT NULL DEFAULT 160 CHECK (angle BETWEEN 0 AND 359),
  media_id   uuid REFERENCES space_media(id) ON DELETE SET NULL,
  gif_id     text CHECK (gif_id ~ '^[A-Za-z0-9]{1,40}$'),
  gif_url    text CHECK (gif_url ~ '^https://media[0-9]?\.giphy\.com/'),
  blur       smallint NOT NULL DEFAULT 24 CHECK (blur BETWEEN 0 AND 60),
  dim        smallint NOT NULL DEFAULT 45 CHECK (dim BETWEEN 0 AND 90),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'gradient' OR colors IS NOT NULL),
  CHECK (kind <> 'gif' OR (gif_id IS NOT NULL AND gif_url IS NOT NULL))
);
CREATE INDEX profile_backdrop_media ON profile_backdrop (media_id) WHERE media_id IS NOT NULL;
CREATE TRIGGER profile_backdrop_active_actor BEFORE INSERT ON profile_backdrop
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- El archivo tiene que ser de la misma persona
CREATE FUNCTION profile_backdrop_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'media' AND NOT EXISTS (SELECT 1 FROM space_media WHERE id = NEW.media_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Sube primero la foto o el vídeo del fondo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER profile_backdrop_check BEFORE INSERT OR UPDATE ON profile_backdrop
  FOR EACH ROW EXECUTE FUNCTION profile_backdrop_check();

-- migrate:down
DROP TABLE profile_backdrop;
DROP FUNCTION profile_backdrop_check();
DROP FUNCTION are_hex_colors(text[]);
DELETE FROM notifications WHERE kind::text = 'comment_like';
ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1
  CHECK ((kind IN ('like', 'save', 'comment', 'mention')) = (post_id IS NOT NULL));
ALTER TABLE notifications DROP CONSTRAINT notifications_comment_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_comment_check
  CHECK ((kind <> 'comment' OR comment_id IS NOT NULL) AND (comment_id IS NULL OR kind IN ('comment', 'mention')));
DROP TABLE comment_likes;
DROP FUNCTION comment_likes_after();
DROP FUNCTION comment_likes_check();
ALTER TABLE comments DROP COLUMN like_count;
ALTER TABLE posts DROP CONSTRAINT posts_badge_art, DROP CONSTRAINT posts_one_sticker,
  DROP COLUMN sticker_badge_art, DROP COLUMN sticker_badge;
DROP INDEX posts_short_id;
ALTER TABLE posts DROP COLUMN short_id;
DROP FUNCTION gen_short_id();
ALTER TABLE users DROP COLUMN name_font;
ALTER TABLE profile_tiles DROP COLUMN font;
ALTER TABLE posts DROP COLUMN text_font;
DROP FUNCTION is_font(text);
