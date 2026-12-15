-- migrate:up
-- Insignias v2: las que se ganan usando Sonora se guardan al conseguirlas (no
-- se pierden), avisan con una notificación y cada persona elige la chapa que
-- las representa (solo del catálogo fijo de la web). Dueño: módulo badges.

-- 1. user_badges guarda también las ganadas
ALTER TABLE user_badges DROP CONSTRAINT user_badges_badge_check;
ALTER TABLE user_badges ADD COLUMN source text NOT NULL DEFAULT 'granted' CHECK (source IN ('granted', 'earned'));
-- Cuándo la vio la persona (para el aviso «¡Nueva insignia!» de la web)
ALTER TABLE user_badges ADD COLUMN seen_at timestamptz;
UPDATE user_badges SET seen_at = granted_at;
ALTER TABLE user_badges ADD CONSTRAINT user_badges_badge_check CHECK (
  (source = 'granted' AND badge IN ('socio', 'fundador', 'artista', 'colaborador'))
  OR (source = 'earned' AND badge IN ('primera-cancion', 'melomano', 'eclectico', 'constante', 'curador',
                                      'con-identidad', 'conversador', 'buen-oido', 'descubridor', 'comunidad'))
);

-- Las otorgadas, solo la cuenta dueña (dev con MFA); las ganadas no llevan quien las da
CREATE OR REPLACE FUNCTION user_badges_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source = 'earned' THEN
    IF NEW.granted_by IS NOT NULL THEN
      RAISE EXCEPTION 'Las insignias ganadas no las da nadie' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND status = 'active') THEN
      RAISE EXCEPTION 'Tu cuenta no está activa' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.granted_by IS NULL OR NOT is_staff(NEW.granted_by)
     OR NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.granted_by AND role = 'dev') THEN
    RAISE EXCEPTION 'Solo la cuenta dueña de Sonora puede dar insignias' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
-- Marcar como vista no pasa por la comprobación de quién la dio
DROP TRIGGER user_badges_check ON user_badges;
CREATE TRIGGER user_badges_check BEFORE INSERT OR UPDATE OF user_id, badge, source, granted_by ON user_badges
  FOR EACH ROW EXECUTE FUNCTION user_badges_check();

-- 2. Notificación «Ganaste la insignia…» (sin actor: la da Sonora)
ALTER TYPE notification_kind ADD VALUE IF NOT EXISTS 'badge';
ALTER TABLE notifications ALTER COLUMN actor_id DROP NOT NULL;
ALTER TABLE notifications ADD COLUMN badge text;
-- kind::text: el valor nuevo del enum no se puede usar en esta misma transacción
ALTER TABLE notifications ADD CONSTRAINT notifications_badge_check CHECK ((kind::text = 'badge') = (badge IS NOT NULL));
ALTER TABLE notifications ADD CONSTRAINT notifications_actor_check CHECK (actor_id IS NOT NULL OR kind::text = 'badge');
CREATE UNIQUE INDEX notifications_once_badge ON notifications (user_id, badge) WHERE badge IS NOT NULL;

CREATE FUNCTION user_badges_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications (user_id, actor_id, kind, badge)
  VALUES (NEW.user_id, NULL, 'badge', NEW.badge)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER user_badges_notify AFTER INSERT ON user_badges FOR EACH ROW EXECUTE FUNCTION user_badges_notify();
-- Si se retira una insignia, su aviso también
CREATE FUNCTION user_badges_unnotify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM notifications WHERE user_id = OLD.user_id AND badge = OLD.badge;
  RETURN NULL;
END $$;
CREATE TRIGGER user_badges_unnotify AFTER DELETE ON user_badges FOR EACH ROW EXECUTE FUNCTION user_badges_unnotify();

-- 3. La chapa que cada persona elige para cada insignia (el catálogo lo valida la API)
CREATE TABLE user_badge_art (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge      text NOT NULL CHECK (badge ~ '^[a-z0-9-]{2,30}$'),
  art        text NOT NULL CHECK (art ~ '^[a-z0-9-]{2,30}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, badge)
);
CREATE TRIGGER user_badge_art_active_actor BEFORE INSERT OR UPDATE ON user_badge_art
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- 4. El worker busca quién recibió me gusta, seguidores o descubrimientos hace poco
CREATE INDEX likes_recent ON likes (created_at);
CREATE INDEX follows_recent_accepted ON follows (accepted_at) WHERE accepted_at IS NOT NULL;
CREATE INDEX discoveries_recent ON discoveries (discovered_at) WHERE from_user_id IS NOT NULL;

-- migrate:down
DROP INDEX discoveries_recent;
DROP INDEX follows_recent_accepted;
DROP INDEX likes_recent;
DROP TABLE user_badge_art;
DROP TRIGGER user_badges_unnotify ON user_badges;
DROP FUNCTION user_badges_unnotify();
DROP TRIGGER user_badges_notify ON user_badges;
DROP FUNCTION user_badges_notify();
DELETE FROM notifications WHERE badge IS NOT NULL;
DROP INDEX notifications_once_badge;
ALTER TABLE notifications DROP CONSTRAINT notifications_actor_check;
ALTER TABLE notifications DROP CONSTRAINT notifications_badge_check;
ALTER TABLE notifications DROP COLUMN badge;
ALTER TABLE notifications ALTER COLUMN actor_id SET NOT NULL;
DELETE FROM user_badges WHERE source = 'earned';
DROP TRIGGER user_badges_check ON user_badges;
CREATE OR REPLACE FUNCTION user_badges_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.granted_by IS NULL OR NOT is_staff(NEW.granted_by)
     OR NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.granted_by AND role = 'dev') THEN
    RAISE EXCEPTION 'Solo la cuenta dueña de Sonora puede dar insignias' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER user_badges_check BEFORE INSERT OR UPDATE ON user_badges
  FOR EACH ROW EXECUTE FUNCTION user_badges_check();
ALTER TABLE user_badges DROP CONSTRAINT user_badges_badge_check;
ALTER TABLE user_badges DROP COLUMN seen_at;
ALTER TABLE user_badges DROP COLUMN source;
ALTER TABLE user_badges ADD CONSTRAINT user_badges_badge_check CHECK (badge IN ('socio', 'fundador', 'artista', 'colaborador'));
