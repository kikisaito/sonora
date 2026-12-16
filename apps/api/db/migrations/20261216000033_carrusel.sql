-- migrate:up
-- Carrusel: hasta 10 archivos por publicación (como máximo 8 fotos o GIF y 2
-- vídeos). Dueño: posts. Cada foto o vídeo se sube antes de publicar (fila sin
-- post_id, de quien la subió); al publicar se asignan al post en orden. Las que
-- nadie usa se borran a las 24 h. Los posts anteriores siguen con sus columnas
-- image_path / video_path / gif_* de siempre.
CREATE TABLE post_media (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id    uuid REFERENCES posts(id) ON DELETE CASCADE,
  position   smallint CHECK (position BETWEEN 0 AND 9),
  kind       text NOT NULL CHECK (kind IN ('image', 'video', 'gif')),
  path       text CHECK (path ~ '^(posts/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp|space/[0-9a-f-]{36}/[0-9a-f-]{36}\.(mp4|webm|mov))$'),
  width      integer CHECK (width BETWEEN 1 AND 10000),
  height     integer CHECK (height BETWEEN 1 AND 10000),
  bytes      integer CHECK (bytes BETWEEN 1 AND 26214400),
  gif_id     text CHECK (gif_id ~ '^[A-Za-z0-9]{1,40}$'),
  gif_url    text CHECK (gif_url ~ '^https://media[0-9]?\.giphy\.com/'),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Un GIF no tiene archivo propio; una foto o un vídeo sí
  CHECK ((kind = 'gif') = (gif_id IS NOT NULL AND gif_url IS NOT NULL AND path IS NULL)),
  CHECK (kind = 'gif' OR path IS NOT NULL),
  -- Asignado a un post ⇔ con posición
  CHECK ((post_id IS NULL) = (position IS NULL))
);
CREATE UNIQUE INDEX post_media_order ON post_media (post_id, position) WHERE post_id IS NOT NULL;
CREATE INDEX post_media_pending ON post_media (user_id, created_at) WHERE post_id IS NULL;
CREATE TRIGGER post_media_active_actor BEFORE INSERT ON post_media
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- Reglas del carrusel: el archivo es de quien publica, máximo 10, 8 fotos/GIF y 2 vídeos
CREATE FUNCTION post_media_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE autor uuid; total int; videos int;
BEGIN
  IF NEW.post_id IS NULL THEN RETURN NEW; END IF;
  SELECT author_id INTO autor FROM posts WHERE id = NEW.post_id;
  IF autor IS DISTINCT FROM NEW.user_id THEN
    RAISE EXCEPTION 'Ese archivo no es tuyo' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE kind = 'video') INTO total, videos
    FROM post_media WHERE post_id = NEW.post_id AND id <> NEW.id;
  total := total + 1;
  IF NEW.kind = 'video' THEN videos := videos + 1; END IF;
  IF total > 10 THEN RAISE EXCEPTION 'Como máximo 10 fotos, vídeos o GIF por publicación' USING ERRCODE = 'check_violation'; END IF;
  IF videos > 2 THEN RAISE EXCEPTION 'Como máximo 2 vídeos por publicación' USING ERRCODE = 'check_violation'; END IF;
  IF total - videos > 8 THEN RAISE EXCEPTION 'Como máximo 8 fotos o GIF por publicación' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER post_media_check BEFORE INSERT OR UPDATE OF post_id, kind ON post_media
  FOR EACH ROW EXECUTE FUNCTION post_media_check();

-- Al borrar una fila (post purgado, cuenta borrada o subida sin usar), su archivo a la cola de borrado
CREATE FUNCTION post_media_storage_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue_storage_deletion(OLD.path);
  RETURN NULL;
END $$;
CREATE TRIGGER post_media_storage_cleanup AFTER DELETE ON post_media
  FOR EACH ROW EXECUTE FUNCTION post_media_storage_cleanup();

-- migrate:down
DROP TABLE post_media;
DROP FUNCTION post_media_storage_cleanup();
DROP FUNCTION post_media_check();
