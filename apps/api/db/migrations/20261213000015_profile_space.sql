-- migrate:up
-- Space del perfil: cada persona compone su propio espacio con fichas de
-- canciones, álbumes, artistas, encabezados y notas. Más un estado corto
-- ("qué estoy escuchando / haciendo") que caduca a las 24 h.
-- Dueño: módulo space.

CREATE TYPE space_tile_kind AS ENUM ('song', 'album', 'artist', 'header', 'note');
CREATE TYPE space_tile_size AS ENUM ('square', 'wide');
CREATE TYPE space_tile_theme AS ENUM ('cover', 'glass', 'light', 'dark');

CREATE TABLE profile_tiles (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position   smallint NOT NULL CHECK (position BETWEEN 0 AND 23),
  kind       space_tile_kind NOT NULL,
  song_id    uuid REFERENCES songs(id) ON DELETE CASCADE,
  artist_id  uuid REFERENCES artists(id) ON DELETE CASCADE,
  text       text CHECK (text IS NULL OR char_length(text) BETWEEN 1 AND 140),
  size       space_tile_size NOT NULL DEFAULT 'square',
  theme      space_tile_theme NOT NULL DEFAULT 'cover',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, position),
  -- Cada tipo lleva exactamente su referencia
  CHECK (
    (kind IN ('song', 'album') AND song_id IS NOT NULL AND artist_id IS NULL AND text IS NULL)
    OR (kind = 'artist' AND artist_id IS NOT NULL AND song_id IS NULL AND text IS NULL)
    OR (kind IN ('header', 'note') AND text IS NOT NULL AND song_id IS NULL AND artist_id IS NULL)
  )
);
CREATE INDEX profile_tiles_user ON profile_tiles (user_id, position);

CREATE TABLE profile_status (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  text    text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 80),
  song_id uuid REFERENCES songs(id) ON DELETE SET NULL,
  set_at  timestamptz NOT NULL DEFAULT now()
);

-- Una cuenta suspendida o desactivada no puede escribir (assert_active_actor usa user_id)
CREATE TRIGGER profile_tiles_active_actor  BEFORE INSERT ON profile_tiles  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();
CREATE TRIGGER profile_status_active_actor BEFORE INSERT ON profile_status FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- migrate:down
DROP TABLE profile_status;
DROP TABLE profile_tiles;
DROP TYPE space_tile_theme;
DROP TYPE space_tile_size;
DROP TYPE space_tile_kind;
