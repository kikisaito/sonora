#!/usr/bin/env bash
# Migración de cuenta (2/2): carga la copia en el entorno NUEVO (base de datos VACÍA).
# Requiere Docker. Ejecutar ANTES del primer despliegue del worker. Ver docs/MIGRACION.md.
#
#   MIGRACION_DIR=./migracion-… \
#   DESTINO_DATABASE_URL='postgresql://postgres:…@….proxy.rlwy.net:PUERTO/railway' \
#   DESTINO_S3_ENDPOINT='https://…' DESTINO_S3_BUCKET='…' \
#   DESTINO_S3_ACCESS_KEY='…' DESTINO_S3_SECRET_KEY='…' \
#   ./deploy/migracion/importar.sh
set -euo pipefail
: "${MIGRACION_DIR:?Falta MIGRACION_DIR (la carpeta que creó exportar.sh)}"
: "${DESTINO_DATABASE_URL:?Falta DESTINO_DATABASE_URL (DATABASE_PUBLIC_URL del Postgres nuevo)}"
[ -f "$MIGRACION_DIR/sonora.dump" ] || { echo "No encuentro $MIGRACION_DIR/sonora.dump"; exit 1; }
DIR_ABS="$(cd "$MIGRACION_DIR" && pwd -W 2>/dev/null || pwd)"
run() { MSYS_NO_PATHCONV=1 docker run --rm -i -v "$DIR_ABS:/in" postgres:18 "$@"; }

echo "Comprobando que la base de datos de destino está vacía…"
TABLAS=$(run psql "$DESTINO_DATABASE_URL" -tAc "select count(*) from information_schema.tables where table_schema = 'public'")
[ "$TABLAS" = "0" ] || { echo "El destino ya tiene $TABLAS tablas: usa una base de datos nueva y vacía."; exit 1; }

echo "1/2 Rol de mínimo privilegio y restauración de datos"
# pg_dump no copia roles: sonora_app debe existir para que sus permisos se restauren
run psql "$DESTINO_DATABASE_URL" -v ON_ERROR_STOP=1 -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sonora_app') THEN CREATE ROLE sonora_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END \$\$;"
# Los "DEFAULT ACL" nombran al dueño ORIGINAL (puede no existir aquí): se omiten y se recrean abajo
run sh -c 'pg_restore --list /in/sonora.dump | grep -v "DEFAULT ACL" > /tmp/lista && pg_restore --no-owner --exit-on-error --use-list=/tmp/lista --dbname="$0" /in/sonora.dump' "$DESTINO_DATABASE_URL"
run psql "$DESTINO_DATABASE_URL" -v ON_ERROR_STOP=1 -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sonora_app; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sonora_app; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO sonora_app;"
run psql "$DESTINO_DATABASE_URL" -tAc "select 'usuarios: ' || count(*) from users union all select 'publicaciones: ' || count(*) from posts"

if [ -n "${DESTINO_S3_ENDPOINT:-}" ] && [ -d "$MIGRACION_DIR/imagenes" ]; then
  : "${DESTINO_S3_BUCKET:?Falta DESTINO_S3_BUCKET}" "${DESTINO_S3_ACCESS_KEY:?}" "${DESTINO_S3_SECRET_KEY:?}"
  echo "2/2 Imágenes y vídeos → bucket nuevo"
  MSYS_NO_PATHCONV=1 docker run --rm -v "$DIR_ABS/imagenes:/data" \
    -e RCLONE_CONFIG_DESTINO_TYPE=s3 -e RCLONE_CONFIG_DESTINO_PROVIDER=Other \
    -e RCLONE_CONFIG_DESTINO_ENDPOINT="$DESTINO_S3_ENDPOINT" \
    -e RCLONE_CONFIG_DESTINO_ACCESS_KEY_ID="$DESTINO_S3_ACCESS_KEY" \
    -e RCLONE_CONFIG_DESTINO_SECRET_ACCESS_KEY="$DESTINO_S3_SECRET_KEY" \
    -e RCLONE_CONFIG_DESTINO_FORCE_PATH_STYLE="${DESTINO_S3_PATH_STYLE:-false}" \
    rclone/rclone:1 copy /data "destino:$DESTINO_S3_BUCKET" --progress
else
  echo "2/2 Sin DESTINO_S3_ENDPOINT o sin carpeta de imágenes: se omiten"
fi
echo "Listo. Ahora despliega sonora-worker (aplica migraciones pendientes y crea el usuario de la API) y después sonora-api."
