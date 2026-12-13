-- migrate:up
-- Passkeys (WebAuthn): entrar sin contraseña con huella, cara o llave física.
-- Tabla del plugin @better-auth/passkey mapeada a nuestra convención.
CREATE TABLE passkeys (
  id            uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text CHECK (name IS NULL OR char_length(name) <= 60),
  -- Clave PÚBLICA: no es un secreto (la privada nunca sale del dispositivo)
  public_key    text NOT NULL,
  credential_id text NOT NULL UNIQUE,
  counter       bigint NOT NULL DEFAULT 0,
  device_type   text NOT NULL,
  backed_up     boolean NOT NULL DEFAULT false,
  transports    text,
  aaguid        text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX passkeys_user ON passkeys (user_id);

-- Mínimo privilegio: la app gestiona passkeys pero no puede cambiar a quién pertenecen
-- (los privilegios por defecto darían UPDATE en todas las columnas)
REVOKE UPDATE ON passkeys FROM sonora_app;
GRANT SELECT, INSERT, DELETE ON passkeys TO sonora_app;
GRANT UPDATE (name, counter) ON passkeys TO sonora_app;

-- migrate:down
DROP TABLE passkeys;
