-- migrate:up
-- Vídeos en las publicaciones y GIF de GIPHY en publicaciones, comentarios y
-- el Space. De GIPHY solo se guarda el id y la URL de su CDN (la resuelve la
-- API a partir del id; nunca se acepta una URL del cliente). Los GIF no se
-- descargan ni se alojan aquí (condiciones de GIPHY).

-- Publicaciones: foto, vídeo o GIF (como mucho uno)
ALTER TABLE posts
  ADD COLUMN video_path text,
  ADD COLUMN gif_id text CHECK (gif_id ~ '^[A-Za-z0-9]{1,40}$'),
  ADD COLUMN gif_url text CHECK (gif_url ~ '^https://media[0-9]?\.giphy\.com/'),
  ADD COLUMN gif_width int CHECK (gif_width BETWEEN 1 AND 4000),
  ADD COLUMN gif_height int CHECK (gif_height BETWEEN 1 AND 4000),
  ADD CONSTRAINT posts_gif_complete CHECK ((gif_id IS NULL) = (gif_url IS NULL)),
  ADD CONSTRAINT posts_one_media CHECK (num_nonnulls(image_path, video_path, gif_id) <= 1);

-- Al editar no se cambia lo que acompaña a la canción (igual que la foto)
CREATE FUNCTION posts_media_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.video_path IS DISTINCT FROM OLD.video_path OR NEW.gif_id IS DISTINCT FROM OLD.gif_id
     OR NEW.gif_url IS DISTINCT FROM OLD.gif_url THEN
    RAISE EXCEPTION 'Solo se pueden editar el texto y la visibilidad de una publicación' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_media_immutable BEFORE UPDATE ON posts
  FOR EACH ROW EXECUTE FUNCTION posts_media_immutable();

-- El vídeo se borra del almacenamiento con el post (como la foto)
CREATE FUNCTION posts_video_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue_storage_deletion(OLD.video_path);
  RETURN OLD;
END $$;
CREATE TRIGGER posts_video_cleanup AFTER DELETE ON posts
  FOR EACH ROW EXECUTE FUNCTION posts_video_cleanup();

-- Comentarios: texto, GIF o los dos
ALTER TABLE comments
  ADD COLUMN gif_id text CHECK (gif_id ~ '^[A-Za-z0-9]{1,40}$'),
  ADD COLUMN gif_url text CHECK (gif_url ~ '^https://media[0-9]?\.giphy\.com/'),
  ADD COLUMN gif_width int CHECK (gif_width BETWEEN 1 AND 4000),
  ADD COLUMN gif_height int CHECK (gif_height BETWEEN 1 AND 4000),
  ADD CONSTRAINT comments_gif_complete CHECK ((gif_id IS NULL) = (gif_url IS NULL));
ALTER TABLE comments DROP CONSTRAINT comments_body_check;
ALTER TABLE comments ADD CONSTRAINT comments_body_check
  CHECK (char_length(body) <= 500 AND (char_length(body) >= 1 OR gif_id IS NOT NULL));

-- Space: una ficha de foto puede ser un archivo subido o un GIF de GIPHY
ALTER TABLE profile_tiles
  ADD COLUMN gif_id text CHECK (gif_id ~ '^[A-Za-z0-9]{1,40}$'),
  ADD COLUMN gif_url text CHECK (gif_url ~ '^https://media[0-9]?\.giphy\.com/'),
  ADD COLUMN gif_width int CHECK (gif_width BETWEEN 1 AND 4000),
  ADD COLUMN gif_height int CHECK (gif_height BETWEEN 1 AND 4000),
  ADD CONSTRAINT profile_tiles_gif_complete CHECK ((gif_id IS NULL) = (gif_url IS NULL));
ALTER TABLE profile_tiles DROP CONSTRAINT profile_tiles_refs;
ALTER TABLE profile_tiles ADD CONSTRAINT profile_tiles_refs CHECK (
  (kind IN ('song', 'album') AND song_id IS NOT NULL AND artist_id IS NULL AND text IS NULL AND media_id IS NULL AND gif_id IS NULL)
  OR (kind = 'artist' AND artist_id IS NOT NULL AND song_id IS NULL AND text IS NULL AND media_id IS NULL AND gif_id IS NULL)
  OR (kind IN ('header', 'note') AND text IS NOT NULL AND song_id IS NULL AND artist_id IS NULL AND media_id IS NULL AND gif_id IS NULL)
  -- Foto (archivo subido o GIF de GIPHY) o vídeo, con pie opcional
  OR (kind = 'photo' AND num_nonnulls(media_id, gif_id) = 1 AND song_id IS NULL AND artist_id IS NULL)
  OR (kind = 'video' AND media_id IS NOT NULL AND gif_id IS NULL AND song_id IS NULL AND artist_id IS NULL)
);

-- migrate:down
ALTER TABLE profile_tiles DROP CONSTRAINT profile_tiles_refs;
DELETE FROM profile_tiles WHERE gif_id IS NOT NULL;
ALTER TABLE profile_tiles ADD CONSTRAINT profile_tiles_refs CHECK (
  (kind IN ('song', 'album') AND song_id IS NOT NULL AND artist_id IS NULL AND text IS NULL AND media_id IS NULL)
  OR (kind = 'artist' AND artist_id IS NOT NULL AND song_id IS NULL AND text IS NULL AND media_id IS NULL)
  OR (kind IN ('header', 'note') AND text IS NOT NULL AND song_id IS NULL AND artist_id IS NULL AND media_id IS NULL)
  OR (kind IN ('photo', 'video') AND media_id IS NOT NULL AND song_id IS NULL AND artist_id IS NULL)
);
ALTER TABLE profile_tiles DROP CONSTRAINT profile_tiles_gif_complete,
  DROP COLUMN gif_id, DROP COLUMN gif_url, DROP COLUMN gif_width, DROP COLUMN gif_height;

DELETE FROM comments WHERE char_length(body) = 0;
ALTER TABLE comments DROP CONSTRAINT comments_body_check;
ALTER TABLE comments ADD CONSTRAINT comments_body_check CHECK (char_length(body) BETWEEN 1 AND 500);
ALTER TABLE comments DROP CONSTRAINT comments_gif_complete,
  DROP COLUMN gif_id, DROP COLUMN gif_url, DROP COLUMN gif_width, DROP COLUMN gif_height;

DROP TRIGGER posts_video_cleanup ON posts;
DROP FUNCTION posts_video_cleanup();
DROP TRIGGER posts_media_immutable ON posts;
DROP FUNCTION posts_media_immutable();
ALTER TABLE posts DROP CONSTRAINT posts_one_media, DROP CONSTRAINT posts_gif_complete,
  DROP COLUMN video_path, DROP COLUMN gif_id, DROP COLUMN gif_url, DROP COLUMN gif_width, DROP COLUMN gif_height;
