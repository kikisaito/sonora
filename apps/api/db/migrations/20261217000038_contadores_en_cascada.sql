-- migrate:up
-- Contadores en borrados en cascada (estrés v3.10). Al purgar dos cuentas que se
-- daban me gusta (o se seguían) en la misma sentencia, la cascada borraba el
-- post de B y LUEGO el trigger del me gusta de A intentaba descontarlo en
-- post_stats: la fila del post ya no existía y la clave foránea fallaba. La
-- purga diaria quedaba atascada para siempre con esas cuentas. Ahora cada
-- descuento solo toca la fila si su padre sigue existiendo (si no, esa fila de
-- contadores se borra igualmente en la misma cascada).
CREATE OR REPLACE FUNCTION likes_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET like_count = like_count + 1 WHERE post_id = NEW.post_id;
    PERFORM enqueue_reco(NEW.user_id);
  ELSE
    -- En cascada (se borra el post o su autora en la misma sentencia) el post
    -- puede haber desaparecido ya: tocar su fila de post_stats rompería la FK
    UPDATE post_stats SET like_count = like_count - 1
    WHERE post_id = OLD.post_id AND EXISTS (SELECT 1 FROM posts WHERE id = OLD.post_id);
    PERFORM enqueue_reco(OLD.user_id);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION saves_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET save_count = save_count + 1 WHERE post_id = NEW.post_id;
    PERFORM enqueue_reco(NEW.user_id);
  ELSE
    UPDATE post_stats SET save_count = save_count - 1
    WHERE post_id = OLD.post_id AND EXISTS (SELECT 1 FROM posts WHERE id = OLD.post_id);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION comments_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET comment_count = comment_count + 1 WHERE post_id = NEW.post_id;
  ELSE
    UPDATE post_stats SET comment_count = greatest(comment_count - 1, 0)
    WHERE post_id = OLD.post_id AND EXISTS (SELECT 1 FROM posts WHERE id = OLD.post_id);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION comment_likes_after() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c comments%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE comments SET like_count = like_count + 1 WHERE id = NEW.comment_id RETURNING * INTO c;
    PERFORM notify(c.author_id, NEW.user_id, 'comment_like', c.post_id, c.id);
  ELSE
    -- El comentario puede ir camino de borrarse en cascada (su post, su autora o
    -- el comentario al que responde): solo se descuenta si todo sigue ahí
    UPDATE comments cm SET like_count = greatest(cm.like_count - 1, 0)
    WHERE cm.id = OLD.comment_id
      AND EXISTS (SELECT 1 FROM posts p WHERE p.id = cm.post_id)
      AND EXISTS (SELECT 1 FROM users u WHERE u.id = cm.author_id)
      AND (cm.parent_id IS NULL OR EXISTS (SELECT 1 FROM comments pc WHERE pc.id = cm.parent_id));
    DELETE FROM notifications WHERE actor_id = OLD.user_id AND comment_id = OLD.comment_id AND kind::text = 'comment_like';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION follows_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  delta int := 0;
  r follows%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    r := NEW; delta := CASE WHEN NEW.status = 'accepted' THEN 1 ELSE 0 END;
  ELSIF TG_OP = 'DELETE' THEN
    r := OLD; delta := CASE WHEN OLD.status = 'accepted' THEN -1 ELSE 0 END;
  ELSE
    r := NEW;
    delta := (CASE WHEN NEW.status = 'accepted' THEN 1 ELSE 0 END)
           - (CASE WHEN OLD.status = 'accepted' THEN 1 ELSE 0 END);
  END IF;
  IF delta <> 0 THEN
    -- Al borrar una cuenta, la otra persona del seguimiento puede estar borrándose
    -- en la misma sentencia: solo se actualiza el contador de quien sigue existiendo
    UPDATE user_stats SET follower_count  = follower_count  + delta
    WHERE user_id = r.followee_id AND EXISTS (SELECT 1 FROM users WHERE id = r.followee_id);
    UPDATE user_stats SET following_count = following_count + delta
    WHERE user_id = r.follower_id AND EXISTS (SELECT 1 FROM users WHERE id = r.follower_id);
  END IF;
  INSERT INTO reco_queue (user_id)
  SELECT u FROM unnest(ARRAY[r.follower_id, r.followee_id]) u
  WHERE EXISTS (SELECT 1 FROM users WHERE id = u)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION posts_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  disc_delta int;
  live_delta int;
  r posts%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO post_stats (post_id) VALUES (NEW.id);
    r := NEW;
    disc_delta := NEW.is_discoverable::int;
    live_delta := (NEW.deleted_at IS NULL)::int;
  ELSIF TG_OP = 'DELETE' THEN
    r := OLD;
    disc_delta := -OLD.is_discoverable::int;
    live_delta := -(OLD.deleted_at IS NULL)::int;
    PERFORM queue_storage_deletion(OLD.image_path);
  ELSE
    r := NEW;
    disc_delta := NEW.is_discoverable::int - OLD.is_discoverable::int;
    live_delta := (NEW.deleted_at IS NULL)::int - (OLD.deleted_at IS NULL)::int;
  END IF;

  IF live_delta <> 0 THEN
    UPDATE user_stats SET post_count = post_count + live_delta
    WHERE user_id = r.author_id AND EXISTS (SELECT 1 FROM users WHERE id = r.author_id);
  END IF;
  IF disc_delta <> 0 THEN
    UPDATE songs SET public_post_count = public_post_count + disc_delta WHERE id = r.song_id;
    UPDATE artists a SET public_post_count = a.public_post_count + disc_delta
    FROM song_artists sa WHERE sa.song_id = r.song_id AND sa.artist_id = a.id;
    UPDATE hashtags h SET public_post_count = h.public_post_count + disc_delta
    FROM post_hashtags ph WHERE ph.post_id = r.id AND ph.hashtag_id = h.id;
  END IF;
  RETURN NULL;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION likes_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET like_count = like_count + 1 WHERE post_id = NEW.post_id;
    PERFORM enqueue_reco(NEW.user_id);
  ELSE
    UPDATE post_stats SET like_count = like_count - 1 WHERE post_id = OLD.post_id;
    PERFORM enqueue_reco(OLD.user_id);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION saves_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET save_count = save_count + 1 WHERE post_id = NEW.post_id;
    PERFORM enqueue_reco(NEW.user_id);
  ELSE
    UPDATE post_stats SET save_count = save_count - 1 WHERE post_id = OLD.post_id;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION comments_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE post_stats SET comment_count = comment_count + 1 WHERE post_id = NEW.post_id;
  ELSE
    UPDATE post_stats SET comment_count = greatest(comment_count - 1, 0) WHERE post_id = OLD.post_id;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION comment_likes_after() RETURNS trigger LANGUAGE plpgsql AS $$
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

CREATE OR REPLACE FUNCTION follows_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  delta int := 0;
  r follows%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    r := NEW; delta := CASE WHEN NEW.status = 'accepted' THEN 1 ELSE 0 END;
  ELSIF TG_OP = 'DELETE' THEN
    r := OLD; delta := CASE WHEN OLD.status = 'accepted' THEN -1 ELSE 0 END;
  ELSE
    r := NEW;
    delta := (CASE WHEN NEW.status = 'accepted' THEN 1 ELSE 0 END)
           - (CASE WHEN OLD.status = 'accepted' THEN 1 ELSE 0 END);
  END IF;
  IF delta <> 0 THEN
    UPDATE user_stats SET follower_count  = follower_count  + delta WHERE user_id = r.followee_id;
    UPDATE user_stats SET following_count = following_count + delta WHERE user_id = r.follower_id;
  END IF;
  INSERT INTO reco_queue (user_id)
  SELECT u FROM unnest(ARRAY[r.follower_id, r.followee_id]) u
  WHERE EXISTS (SELECT 1 FROM users WHERE id = u)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION posts_after_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  disc_delta int;
  live_delta int;
  r posts%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO post_stats (post_id) VALUES (NEW.id);
    r := NEW;
    disc_delta := NEW.is_discoverable::int;
    live_delta := (NEW.deleted_at IS NULL)::int;
  ELSIF TG_OP = 'DELETE' THEN
    r := OLD;
    disc_delta := -OLD.is_discoverable::int;
    live_delta := -(OLD.deleted_at IS NULL)::int;
    PERFORM queue_storage_deletion(OLD.image_path);
  ELSE
    r := NEW;
    disc_delta := NEW.is_discoverable::int - OLD.is_discoverable::int;
    live_delta := (NEW.deleted_at IS NULL)::int - (OLD.deleted_at IS NULL)::int;
  END IF;

  IF live_delta <> 0 THEN
    UPDATE user_stats SET post_count = post_count + live_delta WHERE user_id = r.author_id;
  END IF;
  IF disc_delta <> 0 THEN
    UPDATE songs SET public_post_count = public_post_count + disc_delta WHERE id = r.song_id;
    UPDATE artists a SET public_post_count = a.public_post_count + disc_delta
    FROM song_artists sa WHERE sa.song_id = r.song_id AND sa.artist_id = a.id;
    UPDATE hashtags h SET public_post_count = h.public_post_count + disc_delta
    FROM post_hashtags ph WHERE ph.post_id = r.id AND ph.hashtag_id = h.id;
  END IF;
  RETURN NULL;
END $$;

