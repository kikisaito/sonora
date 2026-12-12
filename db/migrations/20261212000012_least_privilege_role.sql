-- migrate:up
-- Mínimo privilegio (OWASP A03/A05, defensa en profundidad contra inyección SQL).
--
-- La app NO debe conectarse como dueña del esquema. Se conecta con un usuario
-- miembro de `sonora_app`, que solo puede leer y escribir DATOS:
--   - sin DROP, ALTER, CREATE ni TRUNCATE (aunque se colara una inyección,
--     no podría destruir ni cambiar el esquema);
--   - sin UPDATE ni DELETE sobre la auditoría de moderación.
-- Las migraciones se ejecutan con el usuario dueño (otra credencial).
--
-- En producción (ver docs/SEGURIDAD.md §8):
--   CREATE ROLE sonora_web LOGIN PASSWORD '...' IN ROLE sonora_app;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sonora_app') THEN
    CREATE ROLE sonora_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

-- Nadie (salvo el dueño) puede crear objetos en el esquema
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sonora_app;

-- Datos: lectura y escritura, nada más (sin TRUNCATE, REFERENCES ni TRIGGER)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sonora_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sonora_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO sonora_app;

-- La auditoría solo admite inserciones (además del trigger que lo impide)
REVOKE UPDATE, DELETE ON moderation_log FROM sonora_app;
-- El historial de migraciones no es asunto de la app
REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM sonora_app;

-- Mantenimiento de particiones de plays: crea y borra tablas, así que se
-- ejecuta con los permisos del dueño (SECURITY DEFINER). Es seguro: solo
-- reciben un número y construyen nombres fijos (plays_AAAA_MM).
ALTER FUNCTION ensure_plays_partitions(int) SECURITY DEFINER SET search_path = public, pg_temp;
ALTER FUNCTION drop_old_plays_partitions(int) SECURITY DEFINER SET search_path = public, pg_temp;

-- Tablas, secuencias y funciones creadas por futuras migraciones heredan los permisos
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sonora_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sonora_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO sonora_app;

-- migrate:down
ALTER FUNCTION drop_old_plays_partitions(int) SECURITY INVOKER RESET search_path;
ALTER FUNCTION ensure_plays_partitions(int) SECURITY INVOKER RESET search_path;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM sonora_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE USAGE, SELECT ON SEQUENCES FROM sonora_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM sonora_app;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM sonora_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM sonora_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sonora_app;
REVOKE USAGE ON SCHEMA public FROM sonora_app;
DROP ROLE IF EXISTS sonora_app;
