-- migrate:up
-- Verificación en dos pasos (MFA, OWASP A07 / ASVS 2.7–2.8).
-- TOTP (app autenticadora) + códigos de respaldo, con el plugin twoFactor
-- de Better Auth. Opcional para usuarios; OBLIGATORIO para admin y dev.

ALTER TABLE users ADD COLUMN two_factor_enabled boolean NOT NULL DEFAULT false;

-- Modelo twoFactor de Better Auth. El secreto y los códigos de respaldo se
-- guardan CIFRADOS (BETTER_AUTH_SECRET); nunca en claro.
CREATE TABLE two_factors (
  id                        uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id                   uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  secret                    text NOT NULL,
  backup_codes              text NOT NULL,
  verified                  boolean NOT NULL DEFAULT true,
  -- Bloqueo de la cuenta tras fallos seguidos del segundo factor
  failed_verification_count int NOT NULL DEFAULT 0,
  locked_until              timestamptz
);
CREATE INDEX two_factors_user ON two_factors (user_id);
CREATE INDEX two_factors_secret ON two_factors (secret);

-- ───── El staff solo actúa con MFA activado (defensa en la BD) ─────
-- Aunque la app tuviera un Viewer falsificado, la BD no concede poderes de
-- staff a una cuenta sin segundo factor.

CREATE OR REPLACE FUNCTION is_staff(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE id = p_user AND role IN ('admin', 'dev') AND status = 'active' AND two_factor_enabled);
$$;

CREATE OR REPLACE FUNCTION can_moderate_user(p_actor uuid, p_target uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT p_actor <> p_target AND a.two_factor_enabled AND CASE a.role
      WHEN 'dev'   THEN true
      WHEN 'admin' THEN t.role = 'user'
      ELSE false
    END
  FROM users a, users t
  WHERE a.id = p_actor AND a.status = 'active' AND t.id = p_target;
$$;

CREATE OR REPLACE FUNCTION can_view_post(p_viewer uuid, p_post uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    CASE
      WHEN v.id IS NULL THEN false
      WHEN p.deleted_at IS NOT NULL THEN p.author_id = p_viewer
      WHEN p.author_id = p_viewer THEN true
      -- Staff (con MFA): lo descubrible, o lo reportado
      WHEN v.role IN ('admin', 'dev') AND v.two_factor_enabled AND (p.is_discoverable OR EXISTS (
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

-- Si alguien pierde el rol de staff no pasa nada; si se le da el rol de staff,
-- la app le pedirá activar MFA antes de usar las herramientas.

-- migrate:down
CREATE OR REPLACE FUNCTION can_view_post(p_viewer uuid, p_post uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    CASE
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
CREATE OR REPLACE FUNCTION can_moderate_user(p_actor uuid, p_target uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT p_actor <> p_target AND CASE a.role WHEN 'dev' THEN true WHEN 'admin' THEN t.role = 'user' ELSE false END
  FROM users a, users t WHERE a.id = p_actor AND a.status = 'active' AND t.id = p_target;
$$;
CREATE OR REPLACE FUNCTION is_staff(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM users WHERE id = p_user AND role IN ('admin', 'dev') AND status = 'active');
$$;
DROP TABLE two_factors;
ALTER TABLE users DROP COLUMN two_factor_enabled;
