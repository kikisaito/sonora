-- migrate:up
-- Desde qué segundo de la vista previa (30 s que da el proveedor) empieza a sonar
-- un post. Máximo 25 s: siempre quedan al menos 5 s para escuchar.
ALTER TABLE posts ADD COLUMN preview_start_ms int NOT NULL DEFAULT 0 CHECK (preview_start_ms BETWEEN 0 AND 25000);

-- migrate:down
ALTER TABLE posts DROP COLUMN preview_start_ms;
