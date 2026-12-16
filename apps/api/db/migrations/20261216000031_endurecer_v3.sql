-- migrate:up
-- Endurecimiento de Sonora v3.
-- 1) Enlace corto: si el azar repite uno existente, se genera otro (en vez de
--    fallar la publicación) y no se puede cambiar después (los enlaces
--    compartidos no se rompen ni se pueden «robar»).
CREATE FUNCTION posts_short_id_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.short_id IS DISTINCT FROM OLD.short_id THEN
      RAISE EXCEPTION 'El enlace de una publicación no se puede cambiar' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  WHILE EXISTS (SELECT 1 FROM posts WHERE short_id = NEW.short_id) LOOP
    NEW.short_id := gen_short_id();
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_short_id_guard BEFORE INSERT OR UPDATE OF short_id ON posts
  FOR EACH ROW EXECUTE FUNCTION posts_short_id_guard();

-- 2) Una nota solo a comentarios de publicaciones que siguen publicadas (no en
--    la papelera), aunque quien da la nota sea su autora.
CREATE OR REPLACE FUNCTION comment_likes_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM comments c JOIN posts p ON p.id = c.post_id
    WHERE c.id = NEW.comment_id AND p.deleted_at IS NULL AND can_view_post(NEW.user_id, c.post_id)
  ) THEN
    RAISE EXCEPTION 'Comentario no encontrado' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN NEW;
END $$;

-- 3) El fondo del perfil solo con fotos, GIF animados o vídeos propios (ya
--    lo exige profile_backdrop_check) y nunca con un archivo en cola de borrado.
CREATE OR REPLACE FUNCTION profile_backdrop_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Al borrarse el archivo (ON DELETE SET NULL) la fila queda sin archivo y el
  -- perfil se ve sin fondo: no se bloquea el borrado. Al guardar, sí se exige.
  IF NEW.kind = 'media' AND NOT (TG_OP = 'UPDATE' AND NEW.media_id IS NULL AND OLD.media_id IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM space_media WHERE id = NEW.media_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Sube primero la foto o el vídeo del fondo' USING ERRCODE = 'check_violation';
  END IF;
  -- Los campos que no tocan a cada tipo, vacíos: nada «escondido» en la fila
  IF NEW.kind <> 'gradient' THEN NEW.colors := NULL; END IF;
  IF NEW.kind <> 'media' THEN NEW.media_id := NULL; END IF;
  IF NEW.kind <> 'gif' THEN NEW.gif_id := NULL; NEW.gif_url := NULL; END IF;
  RETURN NEW;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION profile_backdrop_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'media' AND NOT EXISTS (SELECT 1 FROM space_media WHERE id = NEW.media_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Sube primero la foto o el vídeo del fondo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION comment_likes_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM comments c WHERE c.id = NEW.comment_id AND can_view_post(NEW.user_id, c.post_id)) THEN
    RAISE EXCEPTION 'Comentario no encontrado' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER posts_short_id_guard ON posts;
DROP FUNCTION posts_short_id_guard();
