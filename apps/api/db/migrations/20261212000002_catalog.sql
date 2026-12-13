-- migrate:up
-- Catálogo musical canónico (DISENO_BD.md §4.2)

CREATE TABLE genres (
  id   smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE
);

-- Traduce el género de cada proveedor al canónico
CREATE TABLE genre_aliases (
  provider     music_provider NOT NULL,
  provider_key text NOT NULL,
  genre_id     smallint NOT NULL REFERENCES genres ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_key)
);

CREATE TABLE artists (
  id                uuid PRIMARY KEY DEFAULT uuid_v7(),
  name              text NOT NULL,
  normalized_name   text NOT NULL,
  image_url         text,
  public_post_count int  NOT NULL DEFAULT 0 CHECK (public_post_count >= 0),
  merged_into_id    uuid REFERENCES artists ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (merged_into_id IS DISTINCT FROM id)
);
CREATE INDEX artists_name_trgm ON artists USING gin (f_unaccent(name) gin_trgm_ops);
CREATE INDEX artists_normalized_name ON artists (normalized_name);
CREATE TRIGGER artists_updated_at BEFORE UPDATE ON artists FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ID del artista en cada proveedor
CREATE TABLE artist_aliases (
  provider           music_provider NOT NULL,
  provider_artist_id text NOT NULL,
  artist_id          uuid NOT NULL REFERENCES artists ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_artist_id)
);
CREATE INDEX artist_aliases_artist ON artist_aliases (artist_id);

-- Canción canónica: una grabación, agrupada por ISRC
CREATE TABLE songs (
  id                uuid PRIMARY KEY DEFAULT uuid_v7(),
  isrc              text UNIQUE,
  title             text NOT NULL,
  album_title       text,
  cover_url         text,
  duration_ms       int CHECK (duration_ms > 0),
  public_post_count int NOT NULL DEFAULT 0 CHECK (public_post_count >= 0),
  merged_into_id    uuid REFERENCES songs ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (merged_into_id IS DISTINCT FROM id)
);
CREATE INDEX songs_title_trgm ON songs USING gin (f_unaccent(title) gin_trgm_ops);
CREATE TRIGGER songs_updated_at BEFORE UPDATE ON songs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Versión concreta de la canción en un proveedor
CREATE TABLE provider_tracks (
  id                 uuid PRIMARY KEY DEFAULT uuid_v7(),
  song_id            uuid NOT NULL REFERENCES songs ON DELETE CASCADE,
  provider           music_provider NOT NULL,
  provider_track_id  text NOT NULL,
  isrc               text,
  provider_url       text,
  preview_url        text,
  preview_expires_at timestamptz,
  availability       track_availability NOT NULL DEFAULT 'available',
  checked_at         timestamptz NOT NULL DEFAULT now(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_track_id)
);
CREATE INDEX provider_tracks_song ON provider_tracks (song_id);
CREATE INDEX provider_tracks_isrc ON provider_tracks (isrc) WHERE isrc IS NOT NULL;
CREATE INDEX provider_tracks_checked ON provider_tracks (checked_at);

CREATE TABLE song_artists (
  song_id   uuid NOT NULL REFERENCES songs ON DELETE CASCADE,
  artist_id uuid NOT NULL REFERENCES artists ON DELETE CASCADE,
  position  smallint NOT NULL DEFAULT 0,
  is_main   boolean NOT NULL DEFAULT true,
  PRIMARY KEY (song_id, artist_id)
);
CREATE INDEX song_artists_artist ON song_artists (artist_id);

CREATE TABLE song_genres (
  song_id  uuid NOT NULL REFERENCES songs ON DELETE CASCADE,
  genre_id smallint NOT NULL REFERENCES genres ON DELETE CASCADE,
  PRIMARY KEY (song_id, genre_id)
);
CREATE INDEX song_genres_genre ON song_genres (genre_id, song_id);

-- migrate:down
DROP TABLE song_genres, song_artists, provider_tracks, songs, artist_aliases, artists, genre_aliases, genres;
