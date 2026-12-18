-- migrate:up
-- El recorrido guiado se recuerda en la cuenta (antes, solo en el dispositivo:
-- quien se registraba en el móvil lo volvía a tener «pendiente» en otro lado o
-- no lo veía nunca). NULL = pendiente. Las cuentas que ya habían terminado el
-- registro se dan por enteradas para no abrirles el tutorial de golpe.
ALTER TABLE users ADD COLUMN tour_seen_at timestamptz;
UPDATE users SET tour_seen_at = onboarding_completed_at WHERE onboarding_completed_at IS NOT NULL;

-- migrate:down
ALTER TABLE users DROP COLUMN tour_seen_at;
