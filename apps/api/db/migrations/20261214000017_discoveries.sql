-- migrate:up
-- Nuevos descubrimientos: cada canción que te gustó en una publicación de
-- OTRA persona queda guardada una sola vez, aunque el post se borre después.
-- Dueño: módulo interactions. Las filas las crea la BD al insertar un me gusta.

CREATE TABLE discoveries (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id       uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  -- De dónde salió: se conservan aunque el post o la cuenta desaparezcan
  from_post_id  uuid REFERENCES posts(id) ON DELETE SET NULL,
  from_user_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  discovered_at timestamptz NOT NULL DEFAULT now(),
  -- Una vez por canción: la PK también resuelve "¿ya la descubrí?"
  PRIMARY KEY (user_id, song_id),
  CHECK (from_user_id IS NULL OR from_user_id <> user_id)
);
-- La lista se lee por persona, de lo más reciente a lo más antiguo, con cursor (fecha, canción)
CREATE INDEX discoveries_user_recent ON discoveries (user_id, discovered_at DESC, song_id DESC);
-- Para que borrar un post o purgar una cuenta no recorra la tabla entera (ON DELETE SET NULL)
CREATE INDEX discoveries_from_post ON discoveries (from_post_id) WHERE from_post_id IS NOT NULL;
CREATE INDEX discoveries_from_user ON discoveries (from_user_id) WHERE from_user_id IS NOT NULL;

-- Una cuenta suspendida o desactivada no puede escribir
CREATE TRIGGER discoveries_active_actor BEFORE INSERT ON discoveries
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- Al dar me gusta a un post ajeno, su canción pasa a "Nuevos descubrimientos".
-- Quitar el me gusta no la borra: ya la descubriste.
CREATE FUNCTION likes_record_discovery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO discoveries (user_id, song_id, from_post_id, from_user_id, discovered_at)
  SELECT NEW.user_id, p.song_id, p.id, p.author_id, NEW.created_at
  FROM posts p
  WHERE p.id = NEW.post_id AND p.author_id <> NEW.user_id
  ON CONFLICT (user_id, song_id) DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER likes_record_discovery AFTER INSERT ON likes
  FOR EACH ROW EXECUTE FUNCTION likes_record_discovery();

-- Los me gusta que ya existían cuentan como descubrimientos (el primero de cada canción)
INSERT INTO discoveries (user_id, song_id, from_post_id, from_user_id, discovered_at)
SELECT DISTINCT ON (l.user_id, p.song_id) l.user_id, p.song_id, p.id, p.author_id, l.created_at
FROM likes l
JOIN posts p ON p.id = l.post_id
JOIN users u ON u.id = l.user_id AND u.status = 'active'
WHERE p.author_id <> l.user_id
ORDER BY l.user_id, p.song_id, l.created_at;

-- migrate:down
DROP TRIGGER likes_record_discovery ON likes;
DROP FUNCTION likes_record_discovery();
DROP TABLE discoveries;
