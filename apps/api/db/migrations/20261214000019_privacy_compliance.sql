-- migrate:up
-- Cumplimiento de la LFPDPPP (material de Ética y Legislación en TI, Unidad 3):
-- trazabilidad del consentimiento, preferencias (finalidades secundarias y
-- oposición al perfilado) y solicitudes de derechos ARCO dentro de la app.
-- Dueño de las tres tablas: módulo privacy.

-- ───────────── Trazabilidad del consentimiento ─────────────
-- Cada aceptación o retirada queda registrada con fecha, IP (cifrada con
-- AES-256-GCM por la API), navegador y versión del documento aceptado.
CREATE TYPE consent_purpose AS ENUM (
  'terms_privacy',      -- Términos de uso + Aviso de privacidad (obligatorio)
  'age',                -- Declaración de mayoría de edad (obligatorio)
  'secondary_email',    -- Finalidad secundaria: novedades por correo (opcional)
  'personalization'     -- Recomendaciones personalizadas (oposición = false)
);

CREATE TABLE consent_records (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose          consent_purpose NOT NULL,
  granted          boolean NOT NULL,
  document_version text NOT NULL CHECK (char_length(document_version) BETWEEN 1 AND 20),
  ip_encrypted     text CHECK (char_length(ip_encrypted) <= 200),
  user_agent       text CHECK (char_length(user_agent) <= 300),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consent_records_user ON consent_records (user_id, created_at DESC);

-- Registro de auditoría: no se modifica nunca. Se borra solo con la cuenta (cancelación).
CREATE FUNCTION consent_records_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El registro de consentimientos no se puede modificar' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER consent_records_no_update BEFORE UPDATE ON consent_records
  FOR EACH ROW EXECUTE FUNCTION consent_records_immutable();
CREATE TRIGGER consent_records_active_actor BEFORE INSERT ON consent_records
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- ───────────── Preferencias de privacidad ─────────────
-- Finalidades secundarias: desmarcadas por defecto (opt-in).
-- Oposición al perfilado: "Para ti" sin personalizar y sin cálculos de afinidad.
CREATE TABLE privacy_preferences (
  user_id                uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secondary_email        boolean NOT NULL DEFAULT false,
  personalization        boolean NOT NULL DEFAULT true,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Solicitudes de derechos ARCO ─────────────
CREATE TYPE arco_right AS ENUM ('access', 'rectification', 'cancellation', 'opposition', 'revocation');
CREATE TYPE arco_status AS ENUM ('pending', 'in_progress', 'resolved', 'rejected');

CREATE TABLE arco_requests (
  id                uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  right_type        arco_right NOT NULL,
  -- Lo que escribe la persona: cifrado (AES-256-GCM) porque puede contener datos personales
  details_encrypted text NOT NULL CHECK (char_length(details_encrypted) <= 4000),
  status            arco_status NOT NULL DEFAULT 'pending',
  -- Plazo legal: 20 días hábiles desde la recepción (LFPDPPP)
  due_at            timestamptz NOT NULL,
  response          text CHECK (char_length(response) <= 2000),
  resolved_by       uuid REFERENCES users(id) ON DELETE SET NULL,
  resolved_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('resolved', 'rejected')) = (resolved_at IS NOT NULL))
);
-- Panel del staff: pendientes por vencimiento. Ajustes: las mías por fecha.
CREATE INDEX arco_requests_open ON arco_requests (due_at) WHERE status IN ('pending', 'in_progress');
CREATE INDEX arco_requests_user ON arco_requests (user_id, created_at DESC);
CREATE INDEX arco_requests_resolver ON arco_requests (resolved_by) WHERE resolved_by IS NOT NULL;

CREATE TRIGGER arco_requests_active_actor BEFORE INSERT ON arco_requests
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();

-- Las preferencias existen para todas las cuentas (las nuevas, con un trigger)
INSERT INTO privacy_preferences (user_id) SELECT id FROM users ON CONFLICT DO NOTHING;
CREATE FUNCTION users_create_privacy_preferences() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO privacy_preferences (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER users_create_privacy_preferences AFTER INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION users_create_privacy_preferences();

-- Quien se opone al perfilado no conserva afinidades ni sugerencias calculadas
CREATE FUNCTION privacy_preferences_drop_profiling() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.personalization = false AND OLD.personalization = true THEN
    DELETE FROM user_genre_affinity WHERE user_id = NEW.user_id;
    DELETE FROM user_artist_affinity WHERE user_id = NEW.user_id;
    DELETE FROM user_similarity WHERE user_id = NEW.user_id OR similar_user_id = NEW.user_id;
    DELETE FROM pymk_suggestions WHERE user_id = NEW.user_id;
    DELETE FROM feed_sessions WHERE user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER privacy_preferences_drop_profiling AFTER UPDATE OF personalization ON privacy_preferences
  FOR EACH ROW EXECUTE FUNCTION privacy_preferences_drop_profiling();

-- migrate:down
DROP TRIGGER privacy_preferences_drop_profiling ON privacy_preferences;
DROP FUNCTION privacy_preferences_drop_profiling();
DROP TRIGGER users_create_privacy_preferences ON users;
DROP FUNCTION users_create_privacy_preferences();
DROP TABLE arco_requests;
DROP TYPE arco_status;
DROP TYPE arco_right;
DROP TABLE privacy_preferences;
DROP TABLE consent_records;
DROP FUNCTION consent_records_immutable();
DROP TYPE consent_purpose;
