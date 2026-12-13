-- migrate:up
-- Usuarios, perfil y tablas de login (DISENO_BD.md §4.1 + STACK.md §3)
--
-- Las tablas de login siguen el modelo de Better Auth con nombres propios:
--   user -> users, account -> user_identities, session -> sessions,
--   verification -> verifications.
-- La defensa contra el secuestro de cuentas (hallazgo 2) se aplica en el
-- módulo de auth: una cuenta con email_verified = false nunca se une a
-- un login de Google y se borra si alguien entra con Google con ese email.

CREATE TABLE users (
  id                      uuid PRIMARY KEY DEFAULT uuid_v7(),
  email                   citext NOT NULL UNIQUE,
  email_verified          boolean NOT NULL DEFAULT false,
  username                citext UNIQUE
                          CHECK (username ~ '^[a-z0-9_.]{3,30}$' AND username::text = lower(username::text)),
  username_changed_at     timestamptz,
  display_name            text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 50),
  bio                     text CHECK (char_length(bio) <= 300),
  location                text CHECK (char_length(location) <= 60),
  avatar_path             text,   -- ruta en el almacenamiento, o URL externa (foto de Google)
  banner_path             text,
  accent_color            char(7) CHECK (accent_color ~ '^#[0-9a-f]{6}$'),
  anthem_song_id          uuid REFERENCES songs ON DELETE SET NULL,
  is_private              boolean NOT NULL DEFAULT false,
  role                    user_role NOT NULL DEFAULT 'user',
  status                  account_status NOT NULL DEFAULT 'active',
  deactivated_at          timestamptz,
  suspended_at            timestamptz,
  suspended_by            uuid REFERENCES users ON DELETE SET NULL,
  onboarding_completed_at timestamptz,
  terms_version           text,
  terms_accepted_at       timestamptz,
  welcome_email_sent_at   timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  -- El estado sale de una sola columna (hallazgo 6)
  CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL)),
  CHECK ((status = 'suspended')   = (suspended_at   IS NOT NULL)),
  CHECK (onboarding_completed_at IS NULL OR username IS NOT NULL)
);
CREATE INDEX users_username_trgm ON users USING gin ((username::text) gin_trgm_ops);
CREATE INDEX users_display_name_trgm ON users USING gin (f_unaccent(display_name) gin_trgm_ops);
CREATE INDEX users_deactivated ON users (deactivated_at) WHERE status = 'deactivated';
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Contadores en tabla aparte (hallazgo 13)
CREATE TABLE user_stats (
  user_id         uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  follower_count  int NOT NULL DEFAULT 0 CHECK (follower_count  >= 0),
  following_count int NOT NULL DEFAULT 0 CHECK (following_count >= 0),
  post_count      int NOT NULL DEFAULT 0 CHECK (post_count      >= 0)
);

-- Un @usuario antiguo queda reservado 30 días para su dueño anterior
CREATE TABLE username_reservations (
  username       citext PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  reserved_until timestamptz NOT NULL
);

CREATE TABLE user_favorite_genres (
  user_id  uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  genre_id smallint NOT NULL REFERENCES genres ON DELETE CASCADE,
  PRIMARY KEY (user_id, genre_id)
);

-- Formas de entrar (Better Auth: account). provider_id: 'credential' | 'google'
CREATE TABLE user_identities (
  id                       uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id                  uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  provider_id              text NOT NULL,
  account_id               text NOT NULL,
  password_hash            text,
  access_token             text,
  refresh_token            text,
  id_token                 text,
  access_token_expires_at  timestamptz,
  refresh_token_expires_at timestamptz,
  scope                    text,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX user_identities_user ON user_identities (user_id);
CREATE TRIGGER user_identities_updated_at BEFORE UPDATE ON user_identities FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Sesiones (Better Auth: session)
CREATE TABLE sessions (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token      text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expires ON sessions (expires_at);
CREATE TRIGGER sessions_updated_at BEFORE UPDATE ON sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Tokens de verificación de email y recuperación de contraseña (Better Auth: verification)
CREATE TABLE verifications (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  identifier text NOT NULL,
  value      text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verifications_identifier ON verifications (identifier);
CREATE INDEX verifications_expires ON verifications (expires_at);
CREATE TRIGGER verifications_updated_at BEFORE UPDATE ON verifications FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- migrate:down
DROP TABLE verifications, sessions, user_identities, user_favorite_genres,
  username_reservations, user_stats, users;
