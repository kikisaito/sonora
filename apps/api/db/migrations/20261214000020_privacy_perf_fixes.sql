-- migrate:up
-- Hallazgos de las pruebas de estrés (docs/SEGURIDAD.md §15):
--
-- 1. discoveries solo recibe filas del trigger de likes, que ya exige una
--    cuenta activa (likes_active_actor). Repetir la comprobación costaba una
--    consulta más por cada me gusta: con 60 000 me gusta de golpe se pasaba
--    del tiempo máximo por sentencia.
DROP TRIGGER discoveries_active_actor ON discoveries;

-- 2. now() es la hora de INICIO de la transacción: con cambios simultáneos,
--    el historial de consentimientos salía desordenado. clock_timestamp() es
--    la hora real de la escritura (la API además ordena por id).
ALTER TABLE consent_records ALTER COLUMN created_at SET DEFAULT clock_timestamp();

-- migrate:down
ALTER TABLE consent_records ALTER COLUMN created_at SET DEFAULT now();
CREATE TRIGGER discoveries_active_actor BEFORE INSERT ON discoveries
  FOR EACH ROW EXECUTE FUNCTION assert_active_actor();
