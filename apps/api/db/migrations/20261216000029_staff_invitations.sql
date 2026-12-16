-- migrate:up
-- Invitaciones a moderar: la cuenta dueña (dev con MFA) invita a alguien; esa
-- persona recibe un aviso y decide si acepta. Solo al aceptar pasa a tener el
-- rol de moderación (admin), que da acceso a reportes y solicitudes ARCO
-- (siempre con verificación en dos pasos, como exige is_staff). Dueño: moderation.
ALTER TYPE notification_kind ADD VALUE IF NOT EXISTS 'staff_invite';

CREATE TABLE staff_invitations (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  invited_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'revoked')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK ((status = 'pending') = (responded_at IS NULL))
);

-- Solo la cuenta dueña invita, y solo a cuentas activas que no son staff
CREATE FUNCTION staff_invitations_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'pending' THEN
    IF NEW.invited_by IS NULL OR NOT is_staff(NEW.invited_by)
       OR NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.invited_by AND role = 'dev') THEN
      RAISE EXCEPTION 'Solo la cuenta dueña de Sonora puede invitar a moderar' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND status = 'active' AND role = 'user') THEN
      RAISE EXCEPTION 'Esa cuenta no se puede invitar' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER staff_invitations_check BEFORE INSERT OR UPDATE ON staff_invitations
  FOR EACH ROW EXECUTE FUNCTION staff_invitations_check();

-- Aviso al invitar; al responder o retirar la invitación, el aviso se quita
CREATE FUNCTION staff_invitations_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM notifications WHERE user_id = NEW.user_id AND kind::text = 'staff_invite';
  IF NEW.status = 'pending' THEN
    PERFORM notify(NEW.user_id, NEW.invited_by, 'staff_invite', NULL, NULL);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER staff_invitations_notify AFTER INSERT OR UPDATE OF status, created_at ON staff_invitations
  FOR EACH ROW EXECUTE FUNCTION staff_invitations_notify();

-- Aceptar: solo con una invitación pendiente, y pasa de user a admin (nunca a dev)
CREATE FUNCTION accept_staff_invitation(p_user uuid) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  UPDATE staff_invitations SET status = 'accepted', responded_at = now()
   WHERE user_id = p_user AND status = 'pending';
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE users SET role = 'admin' WHERE id = p_user AND role = 'user' AND status = 'active';
  RETURN FOUND;
END $$;

-- migrate:down
DROP FUNCTION accept_staff_invitation(uuid);
DELETE FROM notifications WHERE kind::text = 'staff_invite';
DROP TABLE staff_invitations;
DROP FUNCTION staff_invitations_notify();
DROP FUNCTION staff_invitations_check();
