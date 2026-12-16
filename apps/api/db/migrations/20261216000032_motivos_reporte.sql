-- migrate:up
-- Motivos de reporte nuevos: derechos de autor (procedimiento de aviso y
-- retirada de los Términos §3.1, LFDA art. 114 Octies) y menor de edad
-- (Sonora es solo para mayores de 18).
ALTER TYPE report_reason ADD VALUE IF NOT EXISTS 'copyright';
ALTER TYPE report_reason ADD VALUE IF NOT EXISTS 'underage';

-- migrate:down
-- Postgres no permite quitar valores de un enum; se dejan (no rompen nada).
SELECT 1;
