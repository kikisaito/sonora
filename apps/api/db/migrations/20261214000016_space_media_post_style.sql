-- migrate:up
-- Personalización: fotos, GIFs y vídeos en el Space; fichas de ancho, alto y
-- color libres; estilo propio de cada publicación.

-- ───────────── Archivos del Space ─────────────
CREATE TYPE space_media_kind AS ENUM ('image', 'animated', 'video');

CREATE TABLE space_media (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       space_media_kind NOT NULL,
  -- Ruta del bucket privado; la genera la API (nunca el cliente)
  path       text NOT NULL UNIQUE
             CHECK (path ~ '^space/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|mp4|webm|mov)$'),
  mime       text NOT NULL CHECK (mime IN ('image/webp', 'video/mp4', 'video/webm', 'video/quicktime')),
  width      integer CHECK (width BETWEEN 1 AND 10000),
  height     integer CHECK (height BETWEEN 1 AND 10000),
  bytes      integer NOT NULL CHECK (bytes BETWEEN 1 AND 26214400),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'video') = (mime LIKE 'video/%'))
);
CREATE INDEX space_media_user ON space_media (user_id, created_at);

CREATE TRIGGER space_media_active_actor BEFORE INSERT ON space_media
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- Al borrar la fila, el archivo se encola para borrarlo del bucket
CREATE FUNCTION space_media_after_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue_storage_deletion(OLD.path);
  RETURN NULL;
END $$;
CREATE TRIGGER space_media_after_delete AFTER DELETE ON space_media
  FOR EACH ROW EXECUTE FUNCTION space_media_after_delete();

-- ───────────── Fichas del Space ─────────────
-- Nuevos tipos "photo" (foto o GIF) y "video". Un enum nuevo en lugar de
-- ADD VALUE: el valor nuevo no se puede usar en la misma transacción.
CREATE TYPE space_tile_kind_v2 AS ENUM ('song', 'album', 'artist', 'header', 'note', 'photo', 'video');
ALTER TABLE profile_tiles DROP CONSTRAINT profile_tiles_check;
ALTER TABLE profile_tiles ALTER COLUMN kind TYPE space_tile_kind_v2 USING kind::text::space_tile_kind_v2;
DROP TYPE space_tile_kind;
ALTER TYPE space_tile_kind_v2 RENAME TO space_tile_kind;

ALTER TABLE profile_tiles
  ADD COLUMN media_id uuid REFERENCES space_media(id) ON DELETE CASCADE,
  -- Rejilla de 4 columnas: ancho y alto en celdas
  ADD COLUMN cols  smallint NOT NULL DEFAULT 1 CHECK (cols BETWEEN 1 AND 4),
  ADD COLUMN rows  smallint NOT NULL DEFAULT 1 CHECK (rows BETWEEN 1 AND 4),
  -- Color de fondo elegido por la persona (#rrggbb)
  ADD COLUMN color text CHECK (color ~ '^#[0-9a-f]{6}$');

UPDATE profile_tiles SET cols = 2 WHERE size = 'wide';
ALTER TABLE profile_tiles DROP COLUMN size;
DROP TYPE space_tile_size;

ALTER TABLE profile_tiles ADD CONSTRAINT profile_tiles_refs CHECK (
  (kind IN ('song', 'album') AND song_id IS NOT NULL AND artist_id IS NULL AND text IS NULL AND media_id IS NULL)
  OR (kind = 'artist' AND artist_id IS NOT NULL AND song_id IS NULL AND text IS NULL AND media_id IS NULL)
  OR (kind IN ('header', 'note') AND text IS NOT NULL AND song_id IS NULL AND artist_id IS NULL AND media_id IS NULL)
  -- Foto o vídeo con pie opcional
  OR (kind IN ('photo', 'video') AND media_id IS NOT NULL AND song_id IS NULL AND artist_id IS NULL)
);
CREATE INDEX profile_tiles_media ON profile_tiles (media_id) WHERE media_id IS NOT NULL;

-- El archivo tiene que ser de la misma persona y del tipo correcto
CREATE FUNCTION profile_tiles_media_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE m space_media%ROWTYPE;
BEGIN
  IF NEW.media_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO m FROM space_media WHERE id = NEW.media_id;
  IF NOT FOUND OR m.user_id <> NEW.user_id THEN
    RAISE EXCEPTION 'Archivo no encontrado' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF (NEW.kind = 'video') <> (m.kind = 'video') THEN
    RAISE EXCEPTION 'El archivo no coincide con el tipo de ficha' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER profile_tiles_media_check BEFORE INSERT OR UPDATE ON profile_tiles
  FOR EACH ROW EXECUTE FUNCTION profile_tiles_media_check();

-- ───────────── Estilo de las publicaciones ─────────────
CREATE TYPE post_card_theme  AS ENUM ('glass', 'light', 'dark', 'color');
CREATE TYPE post_card_layout AS ENUM ('stack', 'overlay', 'quote');
CREATE TYPE post_text_style  AS ENUM ('normal', 'headline', 'quiet');

ALTER TABLE posts
  ADD COLUMN card_theme  post_card_theme  NOT NULL DEFAULT 'glass',
  ADD COLUMN card_layout post_card_layout NOT NULL DEFAULT 'stack',
  ADD COLUMN text_style  post_text_style  NOT NULL DEFAULT 'normal',
  ADD COLUMN card_color  text CHECK (card_color ~ '^#[0-9a-f]{6}$'),
  -- Un emoji (con modificadores puede ocupar varios puntos de código)
  ADD COLUMN sticker     text CHECK (char_length(sticker) BETWEEN 1 AND 16),
  ADD CONSTRAINT posts_card_color_needed CHECK (card_theme <> 'color' OR card_color IS NOT NULL);

-- migrate:down
ALTER TABLE posts DROP CONSTRAINT posts_card_color_needed,
  DROP COLUMN sticker, DROP COLUMN card_color, DROP COLUMN text_style, DROP COLUMN card_layout, DROP COLUMN card_theme;
DROP TYPE post_text_style;
DROP TYPE post_card_layout;
DROP TYPE post_card_theme;

DROP TRIGGER profile_tiles_media_check ON profile_tiles;
DROP FUNCTION profile_tiles_media_check();
DELETE FROM profile_tiles WHERE kind IN ('photo', 'video');
ALTER TABLE profile_tiles DROP CONSTRAINT profile_tiles_refs;
DROP INDEX profile_tiles_media;
CREATE TYPE space_tile_size AS ENUM ('square', 'wide');
ALTER TABLE profile_tiles ADD COLUMN size space_tile_size NOT NULL DEFAULT 'square';
UPDATE profile_tiles SET size = 'wide' WHERE cols > 1;
ALTER TABLE profile_tiles DROP COLUMN color, DROP COLUMN rows, DROP COLUMN cols, DROP COLUMN media_id;
CREATE TYPE space_tile_kind_v1 AS ENUM ('song', 'album', 'artist', 'header', 'note');
ALTER TABLE profile_tiles ALTER COLUMN kind TYPE space_tile_kind_v1 USING kind::text::space_tile_kind_v1;
DROP TYPE space_tile_kind;
ALTER TYPE space_tile_kind_v1 RENAME TO space_tile_kind;
ALTER TABLE profile_tiles ADD CONSTRAINT profile_tiles_check CHECK (
  (kind IN ('song', 'album') AND song_id IS NOT NULL AND artist_id IS NULL AND text IS NULL)
  OR (kind = 'artist' AND artist_id IS NOT NULL AND song_id IS NULL AND text IS NULL)
  OR (kind IN ('header', 'note') AND text IS NOT NULL AND song_id IS NULL AND artist_id IS NULL)
);

DROP TRIGGER space_media_after_delete ON space_media;
DROP FUNCTION space_media_after_delete();
DROP TABLE space_media;
DROP TYPE space_media_kind;
