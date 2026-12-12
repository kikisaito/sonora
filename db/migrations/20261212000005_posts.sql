-- migrate:up
-- Publicaciones (DISENO_BD.md §4.3)

CREATE TABLE posts (
  id                uuid PRIMARY KEY DEFAULT uuid_v7(),
  author_id         uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  song_id           uuid NOT NULL REFERENCES songs,
  track_id          uuid REFERENCES provider_tracks ON DELETE SET NULL,
  image_path        text,
  description       text CHECK (char_length(description) <= 280),
  description_tsv   tsvector GENERATED ALWAYS AS
                    (to_tsvector('spanish'::regconfig, f_unaccent(coalesce(description, '')))) STORED,
  visibility        post_visibility NOT NULL DEFAULT 'public',
  -- Si se borra el grupo queda en NULL y solo el autor ve el post
  audience_group_id uuid REFERENCES audience_groups ON DELETE SET NULL,
  audience_mode     audience_mode,
  -- Derivada (trigger): público + autor público y activo + no oculto ni borrado
  is_discoverable   boolean NOT NULL DEFAULT false,
  hidden_at         timestamptz,
  hidden_by         uuid REFERENCES users ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  edited_at         timestamptz,
  deleted_at        timestamptz,
  CHECK (visibility = 'group' OR audience_group_id IS NULL),
  CHECK ((visibility = 'custom') = (audience_mode IS NOT NULL))
);
-- A1 Explorar
CREATE INDEX posts_discoverable ON posts (created_at DESC, id) WHERE is_discoverable;
-- A2 Siguiendo / A4 perfil
CREATE INDEX posts_author ON posts (author_id, created_at DESC, id) WHERE deleted_at IS NULL;
-- A10 página de canción
CREATE INDEX posts_song ON posts (song_id, created_at DESC, id) WHERE deleted_at IS NULL;
-- A12 búsqueda por texto
CREATE INDEX posts_description_tsv ON posts USING gin (description_tsv);
CREATE INDEX posts_audience_group ON posts (audience_group_id) WHERE audience_group_id IS NOT NULL;
CREATE INDEX posts_deleted ON posts (deleted_at) WHERE deleted_at IS NOT NULL;

-- Contadores en tabla aparte (hallazgo 13). play_count solo suma (hallazgo 10)
CREATE TABLE post_stats (
  post_id    uuid PRIMARY KEY REFERENCES posts ON DELETE CASCADE,
  like_count int NOT NULL DEFAULT 0 CHECK (like_count >= 0),
  save_count int NOT NULL DEFAULT 0 CHECK (save_count >= 0),
  play_count int NOT NULL DEFAULT 0 CHECK (play_count >= 0)
);

-- Lista de personas para visibility = 'custom'
CREATE TABLE post_audience (
  post_id uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX post_audience_user ON post_audience (user_id);

CREATE TABLE hashtags (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tag               citext NOT NULL UNIQUE CHECK (char_length(tag::text) BETWEEN 1 AND 50),
  public_post_count int NOT NULL DEFAULT 0 CHECK (public_post_count >= 0)
);
CREATE INDEX hashtags_tag_trgm ON hashtags USING gin ((tag::text) gin_trgm_ops);

CREATE TABLE post_hashtags (
  post_id    uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  hashtag_id bigint NOT NULL REFERENCES hashtags ON DELETE CASCADE,
  PRIMARY KEY (post_id, hashtag_id)
);
CREATE INDEX post_hashtags_hashtag ON post_hashtags (hashtag_id);

-- Menciones enlazadas por ID y posición en el texto (hallazgo 5)
CREATE TABLE post_mentions (
  post_id           uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  start_offset      smallint NOT NULL CHECK (start_offset >= 0),
  length            smallint NOT NULL CHECK (length > 1),
  mentioned_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (post_id, start_offset)
);
CREATE INDEX post_mentions_user ON post_mentions (mentioned_user_id);

-- Archivos pendientes de borrar del almacenamiento (hallazgo 15)
CREATE TABLE storage_deletions (
  path      text PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT now()
);

-- migrate:down
DROP TABLE storage_deletions, post_mentions, post_hashtags, hashtags, post_audience, post_stats, posts;
