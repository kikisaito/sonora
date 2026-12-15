-- migrate:up
-- Insignias que da a mano la cuenta dueña de Sonora (rol dev con MFA). Las de
-- rol (Dev, Moderación) y las que se ganan personalizando el perfil no se
-- guardan: se calculan (módulo badges). Dueño: módulo badges.
CREATE TABLE user_badges (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge      text NOT NULL CHECK (badge IN ('socio', 'fundador', 'artista', 'colaborador')),
  granted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, badge)
);

-- Solo la cuenta dueña (dev, activa y con verificación en dos pasos) puede dar insignias
CREATE FUNCTION user_badges_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.granted_by IS NULL OR NOT is_staff(NEW.granted_by)
     OR NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.granted_by AND role = 'dev') THEN
    RAISE EXCEPTION 'Solo la cuenta dueña de Sonora puede dar insignias' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER user_badges_check BEFORE INSERT OR UPDATE ON user_badges
  FOR EACH ROW EXECUTE FUNCTION user_badges_check();

-- migrate:down
DROP TABLE user_badges;
DROP FUNCTION user_badges_check();
