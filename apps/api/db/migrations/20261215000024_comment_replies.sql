-- migrate:up
-- Respuestas a comentarios: un solo nivel (como en otras redes). La respuesta
-- es un comentario más del mismo post con parent_id; al borrar el comentario
-- se borran sus respuestas.
ALTER TABLE comments ADD COLUMN parent_id uuid REFERENCES comments(id) ON DELETE CASCADE;
CREATE INDEX comments_parent ON comments (parent_id) WHERE parent_id IS NOT NULL;

CREATE FUNCTION comments_reply_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent comments%ROWTYPE;
BEGIN
  IF NEW.parent_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO parent FROM comments WHERE id = NEW.parent_id;
  IF NOT FOUND OR parent.post_id <> NEW.post_id THEN
    RAISE EXCEPTION 'Ese comentario ya no existe' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF parent.parent_id IS NOT NULL THEN
    RAISE EXCEPTION 'Solo se puede responder a un comentario, no a una respuesta' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comments_reply_check BEFORE INSERT ON comments
  FOR EACH ROW EXECUTE FUNCTION comments_reply_check();

-- Avisos: el autor del post recibe «comentó tu publicación» y, si es una
-- respuesta, el autor del comentario recibe «respondió a tu comentario»
-- (la API lo distingue porque el comentario tiene parent_id). Nunca dos
-- avisos a la misma persona por la misma respuesta.
CREATE OR REPLACE FUNCTION comments_notify() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  post_author uuid := (SELECT author_id FROM posts WHERE id = NEW.post_id);
  parent_author uuid;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    parent_author := (SELECT author_id FROM comments WHERE id = NEW.parent_id);
    PERFORM notify(parent_author, NEW.author_id, 'comment', NEW.post_id, NEW.id);
  END IF;
  IF post_author IS DISTINCT FROM parent_author THEN
    PERFORM notify(post_author, NEW.author_id, 'comment', NEW.post_id, NEW.id);
  END IF;
  RETURN NULL;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION comments_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM notify((SELECT author_id FROM posts WHERE id = NEW.post_id), NEW.author_id, 'comment', NEW.post_id, NEW.id);
  RETURN NULL;
END $$;
DROP TRIGGER comments_reply_check ON comments;
DROP FUNCTION comments_reply_check();
DELETE FROM comments WHERE parent_id IS NOT NULL;
ALTER TABLE comments DROP COLUMN parent_id;
