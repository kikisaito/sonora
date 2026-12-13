-- migrate:up
-- Hardening de seguridad (docs/SEGURIDAD.md)

-- ───── A04: límites de frecuencia ─────

-- Acciones de la app (ventana fija por clave "acción:usuario")
CREATE TABLE rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count        int NOT NULL DEFAULT 1
);
CREATE INDEX rate_limits_window ON rate_limits (window_start);

-- Incrementa el contador de la clave y devuelve el valor actual
CREATE FUNCTION hit_rate_limit(p_key text, p_window_seconds int) RETURNS int
LANGUAGE sql AS $$
  INSERT INTO rate_limits AS r (key) VALUES (p_key)
  ON CONFLICT (key) DO UPDATE SET
    count        = CASE WHEN r.window_start < now() - make_interval(secs => p_window_seconds) THEN 1 ELSE r.count + 1 END,
    window_start = CASE WHEN r.window_start < now() - make_interval(secs => p_window_seconds) THEN now() ELSE r.window_start END
  RETURNING count;
$$;

-- Rutas de login de Better Auth (modelo rateLimit)
CREATE TABLE auth_rate_limits (
  id           uuid PRIMARY KEY DEFAULT uuid_v7(),
  key          text NOT NULL UNIQUE,
  count        int NOT NULL,
  last_request bigint NOT NULL
);

-- ───── A01: una cuenta que no está activa no puede actuar ─────
-- Defensa en profundidad: aunque la app tenga un Viewer antiguo de una
-- cuenta suspendida o desactivada, la BD rechaza sus escrituras.

CREATE FUNCTION assert_active_actor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid;
BEGIN
  -- IF por tabla: cada rama solo toca columnas que existen en esa tabla
  IF TG_TABLE_NAME = 'posts' THEN actor := NEW.author_id;
  ELSIF TG_TABLE_NAME = 'follows' THEN actor := NEW.follower_id;
  ELSIF TG_TABLE_NAME = 'reports' THEN actor := NEW.reporter_id;
  ELSE actor := NEW.user_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = actor AND status = 'active') THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER posts_active_actor   BEFORE INSERT ON posts   FOR EACH ROW EXECUTE FUNCTION assert_active_actor();
CREATE TRIGGER likes_active_actor   BEFORE INSERT ON likes   FOR EACH ROW EXECUTE FUNCTION assert_active_actor();
CREATE TRIGGER saves_active_actor   BEFORE INSERT ON saves   FOR EACH ROW EXECUTE FUNCTION assert_active_actor();
CREATE TRIGGER follows_active_actor BEFORE INSERT ON follows FOR EACH ROW EXECUTE FUNCTION assert_active_actor();
CREATE TRIGGER reports_active_actor BEFORE INSERT ON reports FOR EACH ROW EXECUTE FUNCTION assert_active_actor();
CREATE TRIGGER plays_active_actor   BEFORE INSERT ON plays   FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- Edición de posts: solo con la cuenta activa
CREATE FUNCTION posts_active_editor() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.description IS DISTINCT FROM OLD.description OR NEW.visibility IS DISTINCT FROM OLD.visibility)
     AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.author_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_active_editor BEFORE UPDATE OF description, visibility ON posts
  FOR EACH ROW EXECUTE FUNCTION posts_active_editor();

-- ───── A01: quien mira también debe estar activo ─────

CREATE OR REPLACE FUNCTION can_view_profile(p_viewer uuid, p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    EXISTS (SELECT 1 FROM users v WHERE v.id = p_viewer AND v.status = 'active')
    AND (
      (o.status = 'active' AND (
          o.id = p_viewer
          OR NOT o.is_private
          OR is_follower(p_viewer, o.id)))
      OR (is_staff(p_viewer) AND EXISTS (
          SELECT 1 FROM reports r WHERE r.target_user_id = o.id)))
  FROM users o
  WHERE o.id = p_owner;
$$;

CREATE OR REPLACE FUNCTION can_view_post(p_viewer uuid, p_post uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    CASE
      -- 0. Quien mira debe tener la cuenta activa
      WHEN v.id IS NULL THEN false
      WHEN p.deleted_at IS NOT NULL THEN p.author_id = p_viewer
      WHEN p.author_id = p_viewer THEN true
      WHEN v.role IN ('admin', 'dev') AND (p.is_discoverable OR EXISTS (
             SELECT 1 FROM reports r
             WHERE r.target_post_id = p.id OR r.target_user_id = p.author_id)) THEN true
      WHEN a.status <> 'active' OR p.hidden_at IS NOT NULL THEN false
      WHEN a.is_private AND NOT is_follower(p_viewer, a.id) THEN false
      WHEN p.visibility = 'public'    THEN true
      WHEN p.visibility = 'followers' THEN is_follower(p_viewer, a.id)
      WHEN p.visibility = 'group'     THEN p.audience_group_id IS NOT NULL AND EXISTS (
             SELECT 1 FROM audience_group_members m
             WHERE m.group_id = p.audience_group_id AND m.member_id = p_viewer)
      WHEN p.audience_mode = 'include' THEN EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
      WHEN p.audience_mode = 'exclude' THEN NOT EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
      ELSE false
    END
  FROM posts p
  JOIN users a ON a.id = p.author_id
  LEFT JOIN users v ON v.id = p_viewer AND v.status = 'active'
  WHERE p.id = p_post;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION can_view_post(p_viewer uuid, p_post uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    CASE
      WHEN p.deleted_at IS NOT NULL THEN p.author_id = p_viewer
      WHEN p.author_id = p_viewer THEN true
      WHEN v.role IN ('admin', 'dev') AND (p.is_discoverable OR EXISTS (
             SELECT 1 FROM reports r
             WHERE r.target_post_id = p.id OR r.target_user_id = p.author_id)) THEN true
      WHEN a.status <> 'active' OR p.hidden_at IS NOT NULL THEN false
      WHEN a.is_private AND NOT is_follower(p_viewer, a.id) THEN false
      WHEN p.visibility = 'public'    THEN true
      WHEN p.visibility = 'followers' THEN is_follower(p_viewer, a.id)
      WHEN p.visibility = 'group'     THEN p.audience_group_id IS NOT NULL AND EXISTS (
             SELECT 1 FROM audience_group_members m
             WHERE m.group_id = p.audience_group_id AND m.member_id = p_viewer)
      WHEN p.audience_mode = 'include' THEN EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
      WHEN p.audience_mode = 'exclude' THEN NOT EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
      ELSE false
    END
  FROM posts p
  JOIN users a ON a.id = p.author_id
  LEFT JOIN users v ON v.id = p_viewer AND v.status = 'active'
  WHERE p.id = p_post;
$$;
CREATE OR REPLACE FUNCTION can_view_profile(p_viewer uuid, p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    (o.status = 'active' AND (o.id = p_viewer OR NOT o.is_private OR is_follower(p_viewer, o.id)))
    OR (is_staff(p_viewer) AND EXISTS (SELECT 1 FROM reports r WHERE r.target_user_id = o.id))
  FROM users o WHERE o.id = p_owner;
$$;
DROP TRIGGER posts_active_editor ON posts;
DROP FUNCTION posts_active_editor();
DROP TRIGGER plays_active_actor ON plays;
DROP TRIGGER reports_active_actor ON reports;
DROP TRIGGER follows_active_actor ON follows;
DROP TRIGGER saves_active_actor ON saves;
DROP TRIGGER likes_active_actor ON likes;
DROP TRIGGER posts_active_actor ON posts;
DROP FUNCTION assert_active_actor();
DROP TABLE auth_rate_limits;
DROP FUNCTION hit_rate_limit(text, int);
DROP TABLE rate_limits;
